import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import { getScannerStore } from '@/lib/scannerDb';
import {
  buildPositionsCookieHeader,
  readPositionsFromCookie,
} from '@/lib/watchlistCookie';
import { enrichPositions } from '../route';

export const dynamic = 'force-dynamic';

async function resetProfileOnCostChange(
  positionId: string,
  userId: string,
  symbol: string,
  newAvgCost: number
) {
  const store = getScannerStore();
  const existing = await store.getPositionProfile(positionId);
  if (!existing) return;
  await store.upsertPositionProfile({
    ...existing,
    userId,
    symbol: symbol.toUpperCase(),
    extremePriceSinceEntry: newAvgCost,
    activeStopLoss: null,
    recommendedStopLoss: null,
    lockedProfitPct: 0,
    updatedAt: new Date().toISOString(),
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const patch = (await req.json().catch(() => ({}))) as {
    shares?: number;
    avgCost?: number;
    notes?: string;
  };

  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();

  if (!storage.persistent) {
    const base = readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId));
    const idx = base.findIndex((p) => p.id === id);
    if (idx === -1) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }
    const prev = base[idx];
    const nextShares =
      typeof patch.shares === 'number' && patch.shares > 0 ? patch.shares : prev.shares;
    const nextAvg =
      typeof patch.avgCost === 'number' && patch.avgCost > 0 ? patch.avgCost : prev.avgCost;
    const costChanged = nextAvg !== prev.avgCost;
    const updated = {
      ...prev,
      shares: nextShares,
      avgCost: nextAvg,
      notes: patch.notes !== undefined ? patch.notes.trim() : prev.notes,
      ...(costChanged
        ? { activeStopLoss: null, extremePriceSinceEntry: nextAvg }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    const nextList = [...base];
    nextList[idx] = updated;
    await repo.updatePosition(id, userId, patch).catch(() => {});
    if (costChanged) {
      await resetProfileOnCostChange(id, userId, updated.symbol, nextAvg);
    }
    const { enriched, summary } = await enrichPositions(nextList);
    return jsonWithCompliance(
      { position: updated, positions: enriched, summary, storage },
      200,
      { 'Set-Cookie': buildPositionsCookieHeader(nextList) }
    );
  }

  const prevPositions = await repo.listPositions(userId);
  const prevMatch = prevPositions.find((p) => p.id === id);
  const updated = await repo.updatePosition(id, userId, patch);
  if (!updated) {
    return jsonWithCompliance({ error: 'Position not found.' }, 404);
  }
  if (
    typeof patch.avgCost === 'number' &&
    patch.avgCost > 0 &&
    (!prevMatch || prevMatch.avgCost !== updated.avgCost)
  ) {
    await resetProfileOnCostChange(id, userId, updated.symbol, updated.avgCost);
  }
  const all = await repo.listPositions(userId);
  const { enriched, summary } = await enrichPositions(all);
  return jsonWithCompliance({ position: updated, positions: enriched, summary, storage });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();

  if (!storage.persistent) {
    const base = readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId));
    const nextList = base.filter((p) => p.id !== id);
    if (nextList.length === base.length) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }
    await repo.deletePosition(id, userId).catch(() => {});
    await getScannerStore().deletePositionProfile(id).catch(() => {});
    const { enriched, summary } = await enrichPositions(nextList);
    return jsonWithCompliance(
      { deleted: true, id, positions: enriched, summary, storage },
      200,
      { 'Set-Cookie': buildPositionsCookieHeader(nextList) }
    );
  }

  const ok = await repo.deletePosition(id, userId);
  if (!ok) {
    return jsonWithCompliance({ error: 'Position not found.' }, 404);
  }
  await getScannerStore().deletePositionProfile(id).catch(() => {});
  const all = await repo.listPositions(userId);
  const { enriched, summary } = await enrichPositions(all);
  return jsonWithCompliance({ deleted: true, id, positions: enriched, summary, storage });
}
