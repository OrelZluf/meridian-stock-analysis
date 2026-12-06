import type { Watchlist } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildWatchlistsCookieHeader,
  readWatchlistsFromCookie,
} from '@/lib/watchlistCookie';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const patch = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: Watchlist['category'];
    symbols?: string[];
  };
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();
  const session = getSessionFromRequest(req);

  if (!storage.persistent) {
    const base = readWatchlistsFromCookie(req) ?? (await engine.listWatchlists());
    const idx = base.findIndex((w) => w.id === id);
    if (idx === -1) {
      return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
    }
    const prev = base[idx];
    const nextSymbols = patch.symbols
      ? Array.from(
          new Set(
            patch.symbols
              .map((s) => s.trim().toUpperCase())
              .filter((s) => /^[A-Z0-9.-]{1,10}$/.test(s))
          )
        )
      : prev.symbols;
    const updated: Watchlist = {
      ...prev,
      name: patch.name?.trim() || prev.name,
      category: patch.category || prev.category,
      symbols: nextSymbols,
      updatedAt: new Date().toISOString(),
    };
    const nextList = [...base];
    nextList[idx] = updated;
    await engine.updateWatchlist(id, patch).catch(() => {});
    await engine.hydrateMissingSymbols(updated.symbols);
    if (session) {
      void getUserPortfolioRepository()
        .upsertUserWatchlistRecord(session.userId, updated.id, updated.name, updated.symbols)
        .catch(() => {});
    }
    return jsonWithCompliance(
      { watchlist: updated, watchlists: nextList, storage },
      200,
      { 'Set-Cookie': buildWatchlistsCookieHeader(nextList) }
    );
  }

  const updated = await engine.updateWatchlist(id, patch);
  if (!updated) {
    return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
  }
  if (session) {
    void getUserPortfolioRepository()
      .upsertUserWatchlistRecord(session.userId, updated.id, updated.name, updated.symbols)
      .catch(() => {});
  }
  return jsonWithCompliance({ watchlist: updated, storage });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();

  void getUserPortfolioRepository().deleteUserWatchlistRecord(id).catch(() => {});

  if (!storage.persistent) {
    const base = readWatchlistsFromCookie(req) ?? (await engine.listWatchlists());
    const nextList = base.filter((w) => w.id !== id);
    if (nextList.length === base.length) {
      return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
    }
    await engine.deleteWatchlist(id).catch(() => {});
    return jsonWithCompliance(
      { deleted: true, id, watchlists: nextList, storage },
      200,
      { 'Set-Cookie': buildWatchlistsCookieHeader(nextList) }
    );
  }

  const ok = await engine.deleteWatchlist(id);
  if (!ok) {
    return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
  }
  return jsonWithCompliance({ deleted: true, id });
}
