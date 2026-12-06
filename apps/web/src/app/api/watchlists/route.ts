import type { Watchlist } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildWatchlistsCookieHeader,
  clearWatchlistsCookieHeader,
  readWatchlistsFromCookie,
} from '@/lib/watchlistCookie';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();
  const cookieLists = readWatchlistsFromCookie(req);

  if (!storage.persistent) {
    // On Vercel serverless without Postgres yet, read persisted lists from browser cookie
    const lists = cookieLists && cookieLists.length > 0 ? cookieLists : await engine.listWatchlists();
    const allSymbols = Array.from(new Set(lists.flatMap((w) => w.symbols)));
    await engine.hydrateMissingSymbols(allSymbols);
    return jsonWithCompliance({ watchlists: lists, storage });
  }

  // Persistent DB (PostgreSQL or local SQLite): auto-migrate any browser-saved watchlists
  let dbLists = await engine.listWatchlists();
  if (cookieLists && cookieLists.length > 0) {
    const existingIds = new Set(dbLists.map((w) => w.id));
    const existingNames = new Set(dbLists.map((w) => w.name.toLowerCase()));
    let migrated = false;
    for (const cw of cookieLists) {
      if (!existingIds.has(cw.id) && !existingNames.has(cw.name.toLowerCase())) {
        await engine.createWatchlist(cw.name, cw.category, cw.symbols);
        migrated = true;
      }
    }
    if (migrated) {
      dbLists = await engine.listWatchlists();
    }
    return jsonWithCompliance(
      { watchlists: dbLists, storage },
      200,
      { 'Set-Cookie': clearWatchlistsCookieHeader() }
    );
  }

  return jsonWithCompliance({ watchlists: dbLists, storage });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: Watchlist['category'];
    symbols?: string[];
  };
  if (!body.name || !body.name.trim()) {
    return jsonWithCompliance({ error: 'Watchlist name is required.' }, 400);
  }
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();
  const created = await engine.createWatchlist(
    body.name,
    body.category ?? 'Custom',
    Array.isArray(body.symbols) ? body.symbols : []
  );

  const session = getSessionFromRequest(req);
  if (session) {
    void getUserPortfolioRepository()
      .upsertUserWatchlistRecord(session.userId, created.id, created.name, created.symbols)
      .catch(() => {});
  }

  if (!storage.persistent) {
    const prev = readWatchlistsFromCookie(req) ?? (await engine.listWatchlists()).filter((w) => w.id !== created.id);
    const next = [...prev.filter((w) => w.id !== created.id), created];
    return jsonWithCompliance(
      { watchlist: created, watchlists: next, storage },
      201,
      { 'Set-Cookie': buildWatchlistsCookieHeader(next) }
    );
  }

  return jsonWithCompliance({ watchlist: created, storage }, 201);
}
