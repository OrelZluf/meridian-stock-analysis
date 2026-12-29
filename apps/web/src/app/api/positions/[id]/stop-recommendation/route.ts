import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import { readPositionsFromCookie } from '@/lib/watchlistCookie';
import { enrichPortfolioWithRiskAndMonitor } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const repo = getUserPortfolioRepository();
    const storage = repo.getStorageInfo();
    const all = !storage.persistent
      ? readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId))
      : await repo.listPositions(userId);
    const pos = all.find((p) => p.id === id);
    if (!pos) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }

    const enriched = await enrichPortfolioWithRiskAndMonitor(userId, [pos], {
      preferPositionCookieFields: !storage.persistent,
    });
    const risk = enriched.riskByPositionId[pos.id];
    return jsonWithCompliance({
      positionId: pos.id,
      symbol: pos.symbol,
      stopRecommendation: risk?.stopCalc ?? null,
      radarRecommendation: risk?.radarRecommendation ?? 'HOLD',
      radarScore: risk?.radarScore ?? 50,
    });
  } catch (err) {
    console.error('[Meridian API] GET /api/positions/[id]/stop-recommendation error:', err);
    return jsonWithCompliance({ error: 'Failed to compute stop recommendation.' }, 500);
  }
}
