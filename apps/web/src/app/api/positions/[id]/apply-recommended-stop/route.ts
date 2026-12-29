import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildPositionsCookieHeader,
  readPositionsFromCookie,
} from '@/lib/watchlistCookie';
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
      activeStopLoss?: number;
      notificationId?: string;
    };

    const repo = getUserPortfolioRepository();
    const storage = repo.getStorageInfo();
    const all = !storage.persistent
      ? readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId))
      : await repo.listPositions(userId);
    const idx = all.findIndex((p) => p.id === id);
    if (idx === -1) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }
    const pos = all[idx];

    const enriched = await enrichPortfolioWithRiskAndMonitor(userId, [pos], {
      preferPositionCookieFields: !storage.persistent,
    });
    const risk = enriched.riskByPositionId[pos.id];
    const store = getScannerStore();
    const existing = await store.getPositionProfile(pos.id);
    const vectorType = risk?.vectorType ?? existing?.vectorType ?? pos.vectorType ?? 'LONG';

    const requestedRaw =
      typeof body.stopPrice === 'number' && Number.isFinite(body.stopPrice) && body.stopPrice > 0
        ? body.stopPrice
        : typeof body.activeStopLoss === 'number' &&
            Number.isFinite(body.activeStopLoss) &&
            body.activeStopLoss > 0
          ? body.activeStopLoss
          : null;

    const latestRecommended =
      risk?.stopCalc.recommendedStopLoss ?? existing?.recommendedStopLoss ?? pos.avgCost;

    // Enforce Ratchet Rule against latest live recommended stop so a slight tick never leaves shouldUpgradeStop stuck true
    let nextStop: number;
    if (requestedRaw !== null) {
      nextStop =
        vectorType === 'LONG'
          ? Number(Math.max(requestedRaw, latestRecommended).toFixed(2))
          : Number(Math.min(requestedRaw, latestRecommended).toFixed(2));
    } else {
      nextStop = Number(latestRecommended.toFixed(2));
    }

    const nextExtreme =
      risk?.stopCalc.extremePriceSinceEntry ??
      existing?.extremePriceSinceEntry ??
      pos.extremePriceSinceEntry ??
      pos.avgCost;
    const stopMode = risk?.stopMode ?? existing?.stopMode ?? pos.stopMode ?? 'ATR';
    const atrMultiplier = risk?.atrMultiplier ?? existing?.atrMultiplier ?? pos.atrMultiplier ?? 2.0;
    const fixedTrailPct = risk?.fixedTrailPct ?? existing?.fixedTrailPct ?? pos.fixedTrailPct ?? 8.0;
    const lockedProfitPct =
      pos.avgCost > 0
        ? Number(
            (
              (vectorType === 'LONG'
                ? (nextStop - pos.avgCost) / pos.avgCost
                : (pos.avgCost - nextStop) / pos.avgCost) * 100
            ).toFixed(2)
          )
        : 0;
    const nowIso = new Date().toISOString();

    const updated = await store.upsertPositionProfile({
      positionId: pos.id,
      userId,
      symbol: pos.symbol,
      vectorType,
      extremePriceSinceEntry: nextExtreme,
      activeStopLoss: nextStop,
      recommendedStopLoss: nextStop,
      stopMode,
      atrMultiplier,
      fixedTrailPct,
      lockedProfitPct,
      updatedAt: nowIso,
    });

    // Mark related STOP_UPGRADE notification read if provided
    if (body.notificationId) {
      await store.markNotificationsRead(userId, body.notificationId);
    }

    const updatedPos = {
      ...pos,
      vectorType,
      stopMode,
      activeStopLoss: updated.activeStopLoss,
      extremePriceSinceEntry: updated.extremePriceSinceEntry,
      atrMultiplier,
      fixedTrailPct,
      updatedAt: nowIso,
    };

    const refreshed = await enrichPortfolioWithRiskAndMonitor(userId, [updatedPos], {
      preferPositionCookieFields: !storage.persistent,
    });
    const refreshedStopCalc = refreshed.riskByPositionId[pos.id]?.stopCalc;

    const payload = {
      applied: true,
      positionId: pos.id,
      symbol: pos.symbol,
      activeStopLoss: updated.activeStopLoss,
      lockedProfitPct: refreshedStopCalc?.lockedProfitPct ?? updated.lockedProfitPct,
      profile: updated,
      stopCalc: refreshedStopCalc,
    };

    // On stateless serverless environments (e.g. Vercel without Postgres), persist upgraded SL into HTTP cookie
    if (!storage.persistent) {
      const nextAll = [...all];
      nextAll[idx] = updatedPos;
      return jsonWithCompliance(payload, 200, {
        'Set-Cookie': buildPositionsCookieHeader(nextAll),
      });
    }

    return jsonWithCompliance(payload);
  } catch (err) {
    console.error('[Meridian API] POST /api/positions/[id]/apply-recommended-stop error:', err);
    return jsonWithCompliance({ error: 'Failed to apply recommended stop-loss.' }, 500);
  }
}
