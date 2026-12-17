import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import { readPositionsFromCookie } from '@/lib/watchlistCookie';
import { enrichPortfolioWithRiskAndMonitor, getScannerStore } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as {
      stopPrice?: number;
      notificationId?: string;
    };

    const repo = getUserPortfolioRepository();
    const storage = repo.getStorageInfo();
    const all = !storage.persistent
      ? readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId))
      : await repo.listPositions(userId);
    const pos = all.find((p) => p.id === id);
    if (!pos) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }

    const enriched = await enrichPortfolioWithRiskAndMonitor(userId, [pos]);
    const risk = enriched.riskByPositionId[pos.id];
    const store = getScannerStore();
    const existing = await store.getPositionProfile(pos.id);
    const nextStop =
      typeof body.stopPrice === 'number' && body.stopPrice > 0
        ? Number(body.stopPrice.toFixed(2))
        : (risk?.stopCalc.recommendedStopLoss ?? existing?.recommendedStopLoss ?? pos.avgCost);

    const updated = await store.upsertPositionProfile({
      positionId: pos.id,
      userId,
      symbol: pos.symbol,
      vectorType: existing?.vectorType ?? risk?.vectorType ?? 'LONG',
      extremePriceSinceEntry: risk?.stopCalc.extremePriceSinceEntry ?? existing?.extremePriceSinceEntry ?? pos.avgCost,
      activeStopLoss: nextStop,
      recommendedStopLoss: nextStop,
      stopMode: existing?.stopMode ?? risk?.stopMode ?? 'ATR',
      atrMultiplier: existing?.atrMultiplier ?? 2.0,
      fixedTrailPct: existing?.fixedTrailPct ?? 8.0,
      lockedProfitPct: risk?.stopCalc.lockedProfitPct ?? 0,
      updatedAt: new Date().toISOString(),
    });

    // Mark related STOP_UPGRADE notification read if provided
    if (body.notificationId) {
      await store.markNotificationsRead(userId, body.notificationId);
    }

    return jsonWithCompliance({
      applied: true,
      positionId: pos.id,
      symbol: pos.symbol,
      activeStopLoss: updated.activeStopLoss,
      lockedProfitPct: updated.lockedProfitPct,
      profile: updated,
    });
  } catch (err) {
    console.error('[Meridian API] POST /api/positions/[id]/apply-recommended-stop error:', err);
    return jsonWithCompliance({ error: 'Failed to apply recommended stop-loss.' }, 500);
  }
}
