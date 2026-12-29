import type { StopMode, VectorType } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildPositionsCookieHeader,
  readPositionsFromCookie,
} from '@/lib/watchlistCookie';
import { enrichPortfolioWithRiskAndMonitor, getScannerStore } from '@/lib/scannerDb';
import { GET as portfolioGet, POST as portfolioPost } from '@/app/api/portfolio/route';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return portfolioGet(req);
}

export async function POST(req: Request) {
  return portfolioPost(req);
}

export async function PUT(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as {
      positionId?: string;
      vectorType?: VectorType;
      activeStopLoss?: number;
      stopMode?: StopMode;
      atrMultiplier?: number;
      fixedTrailPct?: number;
    };

    const positionId = (body.positionId || '').trim();
    if (!positionId) {
      return jsonWithCompliance({ error: 'positionId is required.' }, 400);
    }

    const repo = getUserPortfolioRepository();
    const storage = repo.getStorageInfo();
    const all = !storage.persistent
      ? readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId))
      : await repo.listPositions(userId);
    const idx = all.findIndex((p) => p.id === positionId);
    if (idx === -1) {
      return jsonWithCompliance({ error: 'Position not found.' }, 404);
    }
    const pos = all[idx];

    const store = getScannerStore();
    const existing = await store.getPositionProfile(positionId);
    const nowIso = new Date().toISOString();
    const updatedProfile = await store.upsertPositionProfile({
      positionId,
      userId,
      symbol: pos.symbol,
      vectorType:
        body.vectorType === 'SHORT'
          ? 'SHORT'
          : body.vectorType === 'LONG'
            ? 'LONG'
            : (existing?.vectorType ?? pos.vectorType ?? 'LONG'),
      extremePriceSinceEntry:
        existing?.extremePriceSinceEntry ?? pos.extremePriceSinceEntry ?? pos.avgCost,
      activeStopLoss:
        typeof body.activeStopLoss === 'number' && body.activeStopLoss > 0
          ? Number(body.activeStopLoss.toFixed(2))
          : (existing?.activeStopLoss ?? pos.activeStopLoss ?? null),
      recommendedStopLoss: existing?.recommendedStopLoss ?? null,
      stopMode:
        body.stopMode === 'FIXED_PCT' || body.stopMode === 'PROFIT_TIERS' || body.stopMode === 'ATR'
          ? body.stopMode
          : (existing?.stopMode ?? pos.stopMode ?? 'ATR'),
      atrMultiplier:
        typeof body.atrMultiplier === 'number' && body.atrMultiplier >= 0.5
          ? body.atrMultiplier
          : (existing?.atrMultiplier ?? pos.atrMultiplier ?? 2.0),
      fixedTrailPct:
        typeof body.fixedTrailPct === 'number' && body.fixedTrailPct >= 1
          ? body.fixedTrailPct
          : (existing?.fixedTrailPct ?? pos.fixedTrailPct ?? 8.0),
      lockedProfitPct: existing?.lockedProfitPct ?? 0,
      updatedAt: nowIso,
    });

    const updatedPos = {
      ...pos,
      vectorType: updatedProfile.vectorType,
      stopMode: updatedProfile.stopMode,
      activeStopLoss: updatedProfile.activeStopLoss,
      extremePriceSinceEntry: updatedProfile.extremePriceSinceEntry,
      atrMultiplier: updatedProfile.atrMultiplier,
      fixedTrailPct: updatedProfile.fixedTrailPct,
      updatedAt: nowIso,
    };

    const enriched = await enrichPortfolioWithRiskAndMonitor(userId, [updatedPos], {
      preferPositionCookieFields: !storage.persistent,
    });
    const respBody = {
      profile: updatedProfile,
      risk: enriched.riskByPositionId[positionId] ?? null,
    };

    if (!storage.persistent) {
      const nextAll = [...all];
      nextAll[idx] = updatedPos;
      return jsonWithCompliance(respBody, 200, {
        'Set-Cookie': buildPositionsCookieHeader(nextAll),
      });
    }

    return jsonWithCompliance(respBody);
  } catch (err) {
    console.error('[Meridian API] PUT /api/positions error:', err);
    return jsonWithCompliance({ error: 'Failed to update position risk settings.' }, 500);
  }
}
