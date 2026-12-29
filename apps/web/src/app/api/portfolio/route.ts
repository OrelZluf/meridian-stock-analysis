import crypto from 'node:crypto';
import type {
  EquitySummary,
  PortfolioRiskAnalysis,
  StopCalculationResult,
  StopMode,
  VectorType,
} from '@meridian/core';
import { getSessionFromRequest, type PortfolioPosition } from '@/lib/auth';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildPositionsCookieHeader,
  clearPositionsCookieHeader,
  readPositionsFromCookie,
} from '@/lib/watchlistCookie';
import {
  enrichPortfolioWithRiskAndMonitor,
  getScannerStore,
  type EnrichedPositionRisk,
  type UserEntitlement,
} from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export interface EnrichedPortfolioPosition extends PortfolioPosition {
  name: string;
  sector: string;
  livePrice: number;
  dayChangePct: number;
  targetMean: number;
  meanSpreadPct: number;
  trend: string;
  ratingLabel: string;
  costBasis: number;
  marketValue: number;
  unrealizedPl: number;
  unrealizedPlPct: number;
  projectedValueAtTarget: number;
  projectedPlAtTarget: number;
  projectedUpsideFromSpot: number;
  weightPct: number;
  vectorType: VectorType;
  stopMode?: StopMode;
  stopCalc?: StopCalculationResult;
  radarRecommendation?: 'BUY' | 'HOLD' | 'SELL';
  radarScore?: number;
  radarReasonTag?: string;
  instFlowStatus?: string;
  lastSampledAt?: string;
}

export interface PortfolioSummary {
  totalCostBasis: number;
  totalMarketValue: number;
  totalUnrealizedPl: number;
  totalUnrealizedPlPct: number;
  projectedValueAtTarget: number;
  projectedUpsideDollar: number;
  projectedUpsidePct: number;
  positionsCount: number;
  topHoldingSymbol: string | null;
  topHoldingWeightPct: number;
}

export async function enrichPositions(
  positions: PortfolioPosition[],
  riskByPositionId?: Record<string, EnrichedPositionRisk>
): Promise<{ enriched: EnrichedPortfolioPosition[]; summary: PortfolioSummary }> {
  const engine = getServerEngine();
  const syms = Array.from(new Set(positions.map((p) => p.symbol)));
  if (syms.length > 0) {
    await engine.hydrateMissingSymbols(syms);
  }
  const equities = await engine.listEquitiesAsync(false);
  const eqMap = new Map<string, EquitySummary>();
  for (const eq of equities) {
    eqMap.set(eq.symbol, eq);
  }

  let totalCostBasis = 0;
  let totalMarketValue = 0;
  let projectedValueAtTarget = 0;

  const rawRows = positions.map((pos) => {
    const eq = eqMap.get(pos.symbol);
    const risk = riskByPositionId?.[pos.id];
    const vectorType: VectorType = risk?.vectorType ?? pos.vectorType ?? 'LONG';
    const livePrice = eq?.tick.lastPrice ?? pos.avgCost;
    const targetMean = eq?.consensus.targetMean ?? livePrice;
    const costBasis = Number((pos.shares * pos.avgCost).toFixed(2));
    const marketValue = Number((pos.shares * livePrice).toFixed(2));
    const unrealizedPl =
      vectorType === 'SHORT'
        ? Number((costBasis - marketValue).toFixed(2))
        : Number((marketValue - costBasis).toFixed(2));
    const unrealizedPlPct = costBasis > 0 ? Number(((unrealizedPl / costBasis) * 100).toFixed(2)) : 0;
    const projectedValue = Number((pos.shares * targetMean).toFixed(2));
    const projectedPlAtTarget =
      vectorType === 'SHORT'
        ? Number((costBasis - projectedValue).toFixed(2))
        : Number((projectedValue - costBasis).toFixed(2));
    const projectedUpsideFromSpot =
      vectorType === 'SHORT'
        ? Number((marketValue - projectedValue).toFixed(2))
        : Number((projectedValue - marketValue).toFixed(2));

    totalCostBasis += costBasis;
    totalMarketValue += marketValue;
    projectedValueAtTarget += projectedValue;

    return {
      ...pos,
      vectorType,
      name: eq?.name ?? pos.symbol,
      sector: eq?.sector ?? 'Equity',
      livePrice,
      dayChangePct: eq?.tick.changePct ?? 0,
      targetMean,
      meanSpreadPct: eq?.spread.meanSpreadPct ?? 0,
      trend: eq?.technical1D.trend ?? 'Consolidating',
      ratingLabel: eq?.consensus.ratingLabel ?? 'Hold',
      costBasis,
      marketValue,
      unrealizedPl,
      unrealizedPlPct,
      projectedValueAtTarget: projectedValue,
      projectedPlAtTarget,
      projectedUpsideFromSpot,
      weightPct: 0,
      stopMode: risk?.stopMode ?? pos.stopMode ?? 'ATR',
      stopCalc: risk?.stopCalc,
      radarRecommendation: risk?.radarRecommendation,
      radarScore: risk?.radarScore,
      radarReasonTag: risk?.radarReasonTag,
      instFlowStatus: risk?.instFlowStatus,
      lastSampledAt: risk?.lastSampledAt,
    };
  });

  const enriched: EnrichedPortfolioPosition[] = rawRows
    .map((r) => ({
      ...r,
      weightPct:
        totalMarketValue > 0 ? Number(((r.marketValue / totalMarketValue) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);

  const totalUnrealizedPl = Number(
    enriched.reduce((sum, r) => sum + r.unrealizedPl, 0).toFixed(2)
  );
  const totalUnrealizedPlPct =
    totalCostBasis > 0 ? Number(((totalUnrealizedPl / totalCostBasis) * 100).toFixed(2)) : 0;
  const projectedUpsideDollar = Number((projectedValueAtTarget - totalMarketValue).toFixed(2));
  const projectedUpsidePct =
    totalMarketValue > 0
      ? Number(((projectedUpsideDollar / totalMarketValue) * 100).toFixed(2))
      : 0;

  return {
    enriched,
    summary: {
      totalCostBasis: Number(totalCostBasis.toFixed(2)),
      totalMarketValue: Number(totalMarketValue.toFixed(2)),
      totalUnrealizedPl,
      totalUnrealizedPlPct,
      projectedValueAtTarget: Number(projectedValueAtTarget.toFixed(2)),
      projectedUpsideDollar,
      projectedUpsidePct,
      positionsCount: enriched.length,
      topHoldingSymbol: enriched[0]?.symbol ?? null,
      topHoldingWeightPct: enriched[0]?.weightPct ?? 0,
    },
  };
}

async function buildFullPortfolioPayload(
  userId: string,
  positions: PortfolioPosition[],
  authenticated: boolean,
  storage: ReturnType<ReturnType<typeof getUserPortfolioRepository>['getStorageInfo']>
): Promise<{
  positions: EnrichedPortfolioPosition[];
  summary: PortfolioSummary;
  portfolioRisk: PortfolioRiskAnalysis;
  entitlement: UserEntitlement;
  authenticated: boolean;
  storage: typeof storage;
}> {
  const riskBundle = await enrichPortfolioWithRiskAndMonitor(userId, positions, {
    runMonitorSweep: false,
    preferPositionCookieFields: !storage.persistent,
  });
  const { enriched, summary } = await enrichPositions(positions, riskBundle.riskByPositionId);
  return {
    positions: enriched,
    summary,
    portfolioRisk: riskBundle.portfolioRisk,
    entitlement: riskBundle.entitlement,
    authenticated,
    storage,
  };
}

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();
  const cookiePositions = readPositionsFromCookie(req, userId);

  if (!storage.persistent) {
    const positions = cookiePositions ?? (await repo.listPositions(userId));
    const payload = await buildFullPortfolioPayload(userId, positions, Boolean(session), storage);
    return jsonWithCompliance(payload);
  }

  let dbPositions = await repo.listPositions(userId);

  // If the signed-in account owner has no DB rows yet, claim any orphaned 'guest' rows
  // (e.g. transferred before signing in) along with their Stop-Loss risk profiles so
  // holdings stay private to the owner's account and sync across Mobile & PC.
  if (session && session.role === 'manager' && dbPositions.length === 0) {
    const guestPositions = await repo.listPositions('guest');
    if (guestPositions.length > 0) {
      const store = getScannerStore();
      for (const gp of guestPositions) {
        const created = await repo.createOrMergePosition(userId, {
          symbol: gp.symbol,
          shares: gp.shares,
          avgCost: gp.avgCost,
          notes: gp.notes,
        });
        const guestRisk = await store.getPositionProfile(gp.id);
        if (guestRisk) {
          await store.upsertPositionProfile({
            ...guestRisk,
            positionId: created.id,
            userId,
            updatedAt: new Date().toISOString(),
          });
          await store.deletePositionProfile(gp.id);
        }
        await repo.deletePosition('guest', gp.id);
      }
      dbPositions = await repo.listPositions(userId);
    }
  }

  if (cookiePositions && cookiePositions.length > 0) {
    const existingSyms = new Set(dbPositions.map((p) => p.symbol));
    const store = getScannerStore();
    let migrated = false;
    for (const cp of cookiePositions) {
      if (!existingSyms.has(cp.symbol)) {
        const created = await repo.createOrMergePosition(userId, {
          symbol: cp.symbol,
          shares: cp.shares,
          avgCost: cp.avgCost,
          notes: cp.notes,
        });
        await store.upsertPositionProfile({
          positionId: created.id,
          userId,
          symbol: cp.symbol,
          vectorType: cp.vectorType ?? 'LONG',
          extremePriceSinceEntry: cp.extremePriceSinceEntry ?? cp.avgCost,
          activeStopLoss: cp.activeStopLoss ?? null,
          recommendedStopLoss: null,
          stopMode: cp.stopMode ?? 'ATR',
          atrMultiplier: cp.atrMultiplier ?? 2.0,
          fixedTrailPct: cp.fixedTrailPct ?? 8.0,
          lockedProfitPct: 0,
          updatedAt: new Date().toISOString(),
        });
        migrated = true;
      }
    }
    if (migrated) dbPositions = await repo.listPositions(userId);
    const payload = await buildFullPortfolioPayload(userId, dbPositions, Boolean(session), storage);
    return jsonWithCompliance(payload, 200, { 'Set-Cookie': clearPositionsCookieHeader() });
  }

  const payload = await buildFullPortfolioPayload(userId, dbPositions, Boolean(session), storage);
  return jsonWithCompliance(payload);
}

export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const body = (await req.json().catch(() => ({}))) as {
    symbol?: string;
    shares?: number;
    avgCost?: number;
    notes?: string;
    vectorType?: VectorType;
    stopMode?: StopMode;
    atrMultiplier?: number;
    fixedTrailPct?: number;
    activeStopLoss?: number;
  };

  const symbol = (body.symbol || '').trim().toUpperCase();
  const shares = Number(body.shares);
  const avgCost = Number(body.avgCost);

  if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
    return jsonWithCompliance({ error: 'Valid ticker symbol is required.' }, 400);
  }
  if (!Number.isFinite(shares) || shares <= 0) {
    return jsonWithCompliance({ error: 'Shares must be a positive number.' }, 400);
  }
  if (!Number.isFinite(avgCost) || avgCost <= 0) {
    return jsonWithCompliance({ error: 'Average buy price must be a positive number.' }, 400);
  }

  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();

  if (session) {
    await repo.upsertUser({
      email: session.email,
      name: session.name,
      avatarUrl: session.avatarUrl,
      provider: session.provider,
    });
  }

  const saved = await repo.createOrMergePosition(userId, {
    symbol,
    shares,
    avgCost,
    notes: body.notes ?? '',
  });

  const store = getScannerStore();
  const resolvedStopMode: StopMode | undefined =
    body.stopMode === 'FIXED_PCT' || body.stopMode === 'PROFIT_TIERS' || body.stopMode === 'ATR'
      ? body.stopMode
      : undefined;
  const resolvedAtrMult =
    typeof body.atrMultiplier === 'number' && body.atrMultiplier >= 0.5
      ? body.atrMultiplier
      : undefined;
  const resolvedFixedPct =
    typeof body.fixedTrailPct === 'number' && body.fixedTrailPct >= 1
      ? body.fixedTrailPct
      : undefined;
  const resolvedActiveStop =
    typeof body.activeStopLoss === 'number' && body.activeStopLoss > 0
      ? Number(body.activeStopLoss.toFixed(2))
      : undefined;

  if (!storage.persistent) {
    const base = readPositionsFromCookie(req, userId) ?? [];
    const idx = base.findIndex((p) => p.symbol === symbol);
    const now = new Date().toISOString();
    let next: PortfolioPosition[];
    let targetPos: PortfolioPosition;
    if (idx !== -1) {
      const prev = base[idx];
      const totalShares = Number((prev.shares + shares).toFixed(4));
      const weightedAvg = Number(
        ((prev.shares * prev.avgCost + shares * avgCost) / totalShares).toFixed(4)
      );
      const vectorType: VectorType =
        body.vectorType === 'SHORT'
          ? 'SHORT'
          : body.vectorType === 'LONG'
            ? 'LONG'
            : (prev.vectorType ?? 'LONG');
      targetPos = {
        ...prev,
        shares: totalShares,
        avgCost: weightedAvg,
        notes: body.notes?.trim() || prev.notes,
        vectorType,
        stopMode: resolvedStopMode ?? prev.stopMode ?? 'ATR',
        atrMultiplier: resolvedAtrMult ?? prev.atrMultiplier ?? 2.0,
        fixedTrailPct: resolvedFixedPct ?? prev.fixedTrailPct ?? 8.0,
        activeStopLoss: resolvedActiveStop ?? prev.activeStopLoss ?? null,
        extremePriceSinceEntry: prev.extremePriceSinceEntry ?? weightedAvg,
        updatedAt: now,
      };
      next = [...base];
      next[idx] = targetPos;
    } else {
      const vectorType: VectorType = body.vectorType === 'SHORT' ? 'SHORT' : 'LONG';
      targetPos = {
        id: saved.id || `pos-${crypto.randomUUID().slice(0, 8)}`,
        userId,
        symbol,
        shares,
        avgCost,
        notes: (body.notes ?? '').trim(),
        vectorType,
        stopMode: resolvedStopMode ?? 'ATR',
        atrMultiplier: resolvedAtrMult ?? 2.0,
        fixedTrailPct: resolvedFixedPct ?? 8.0,
        activeStopLoss: resolvedActiveStop ?? null,
        extremePriceSinceEntry: avgCost,
        createdAt: now,
        updatedAt: now,
      };
      next = [targetPos, ...base];
    }

    await store.upsertPositionProfile({
      positionId: targetPos.id,
      userId,
      symbol,
      vectorType: targetPos.vectorType ?? 'LONG',
      extremePriceSinceEntry: targetPos.extremePriceSinceEntry ?? targetPos.avgCost,
      activeStopLoss: targetPos.activeStopLoss ?? null,
      recommendedStopLoss: null,
      stopMode: targetPos.stopMode ?? 'ATR',
      atrMultiplier: targetPos.atrMultiplier ?? 2.0,
      fixedTrailPct: targetPos.fixedTrailPct ?? 8.0,
      lockedProfitPct: 0,
      updatedAt: now,
    });

    const payload = await buildFullPortfolioPayload(userId, next, Boolean(session), storage);
    return jsonWithCompliance(
      { position: targetPos, ...payload },
      201,
      { 'Set-Cookie': buildPositionsCookieHeader(next) }
    );
  }

  // Persistent DB mode: persist initial Long/Short vector & trailing stop profile for this position
  const existingProfile = await store.getPositionProfile(saved.id);
  const vectorType: VectorType =
    body.vectorType === 'SHORT'
      ? 'SHORT'
      : body.vectorType === 'LONG'
        ? 'LONG'
        : (existingProfile?.vectorType ?? 'LONG');
  await store.upsertPositionProfile({
    positionId: saved.id,
    userId,
    symbol,
    vectorType,
    extremePriceSinceEntry: existingProfile?.extremePriceSinceEntry ?? avgCost,
    activeStopLoss: resolvedActiveStop ?? existingProfile?.activeStopLoss ?? null,
    recommendedStopLoss: existingProfile?.recommendedStopLoss ?? null,
    stopMode: resolvedStopMode ?? existingProfile?.stopMode ?? 'ATR',
    atrMultiplier: resolvedAtrMult ?? existingProfile?.atrMultiplier ?? 2.0,
    fixedTrailPct: resolvedFixedPct ?? existingProfile?.fixedTrailPct ?? 8.0,
    lockedProfitPct: existingProfile?.lockedProfitPct ?? 0,
    updatedAt: new Date().toISOString(),
  });

  const all = await repo.listPositions(userId);
  const payload = await buildFullPortfolioPayload(userId, all, Boolean(session), storage);
  return jsonWithCompliance({ position: saved, ...payload }, 201);
}
