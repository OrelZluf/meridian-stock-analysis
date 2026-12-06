import crypto from 'node:crypto';
import type { EquitySummary } from '@meridian/core';
import { getSessionFromRequest, type PortfolioPosition } from '@/lib/auth';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import {
  buildPositionsCookieHeader,
  clearPositionsCookieHeader,
  readPositionsFromCookie,
} from '@/lib/watchlistCookie';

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
  positions: PortfolioPosition[]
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
    const livePrice = eq?.tick.lastPrice ?? pos.avgCost;
    const targetMean = eq?.consensus.targetMean ?? livePrice;
    const costBasis = Number((pos.shares * pos.avgCost).toFixed(2));
    const marketValue = Number((pos.shares * livePrice).toFixed(2));
    const unrealizedPl = Number((marketValue - costBasis).toFixed(2));
    const unrealizedPlPct = costBasis > 0 ? Number(((unrealizedPl / costBasis) * 100).toFixed(2)) : 0;
    const projectedValue = Number((pos.shares * targetMean).toFixed(2));
    const projectedPlAtTarget = Number((projectedValue - costBasis).toFixed(2));
    const projectedUpsideFromSpot = Number((projectedValue - marketValue).toFixed(2));

    totalCostBasis += costBasis;
    totalMarketValue += marketValue;
    projectedValueAtTarget += projectedValue;

    return {
      ...pos,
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
    };
  });

  const enriched: EnrichedPortfolioPosition[] = rawRows
    .map((r) => ({
      ...r,
      weightPct:
        totalMarketValue > 0 ? Number(((r.marketValue / totalMarketValue) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);

  const totalUnrealizedPl = Number((totalMarketValue - totalCostBasis).toFixed(2));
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

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();
  const cookiePositions = readPositionsFromCookie(req, userId);

  if (!storage.persistent) {
    const positions = cookiePositions ?? (await repo.listPositions(userId));
    const { enriched, summary } = await enrichPositions(positions);
    return jsonWithCompliance({
      positions: enriched,
      summary,
      authenticated: Boolean(session),
      storage,
    });
  }

  let dbPositions = await repo.listPositions(userId);
  if (cookiePositions && cookiePositions.length > 0) {
    const existingSyms = new Set(dbPositions.map((p) => p.symbol));
    let migrated = false;
    for (const cp of cookiePositions) {
      if (!existingSyms.has(cp.symbol)) {
        await repo.createOrMergePosition(userId, {
          symbol: cp.symbol,
          shares: cp.shares,
          avgCost: cp.avgCost,
          notes: cp.notes,
        });
        migrated = true;
      }
    }
    if (migrated) dbPositions = await repo.listPositions(userId);
    const { enriched, summary } = await enrichPositions(dbPositions);
    return jsonWithCompliance(
      {
        positions: enriched,
        summary,
        authenticated: Boolean(session),
        storage,
      },
      200,
      { 'Set-Cookie': clearPositionsCookieHeader() }
    );
  }

  const { enriched, summary } = await enrichPositions(dbPositions);
  return jsonWithCompliance({
    positions: enriched,
    summary,
    authenticated: Boolean(session),
    storage,
  });
}

export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const body = (await req.json().catch(() => ({}))) as {
    symbol?: string;
    shares?: number;
    avgCost?: number;
    notes?: string;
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
    // Ensure user exists in DB even on cold serverless starts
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

  if (!storage.persistent) {
    const base = readPositionsFromCookie(req, userId) ?? [];
    const idx = base.findIndex((p) => p.symbol === symbol);
    const now = new Date().toISOString();
    let next: PortfolioPosition[];
    if (idx !== -1) {
      const prev = base[idx];
      const totalShares = Number((prev.shares + shares).toFixed(4));
      const weightedAvg = Number(
        ((prev.shares * prev.avgCost + shares * avgCost) / totalShares).toFixed(4)
      );
      next = [...base];
      next[idx] = {
        ...prev,
        shares: totalShares,
        avgCost: weightedAvg,
        notes: body.notes?.trim() || prev.notes,
        updatedAt: now,
      };
    } else {
      next = [
        {
          id: saved.id || `pos-${crypto.randomUUID().slice(0, 8)}`,
          userId,
          symbol,
          shares,
          avgCost,
          notes: (body.notes ?? '').trim(),
          createdAt: now,
          updatedAt: now,
        },
        ...base,
      ];
    }
    const { enriched, summary } = await enrichPositions(next);
    return jsonWithCompliance(
      { position: saved, positions: enriched, summary, storage },
      201,
      { 'Set-Cookie': buildPositionsCookieHeader(next) }
    );
  }

  const all = await repo.listPositions(userId);
  const { enriched, summary } = await enrichPositions(all);
  return jsonWithCompliance({ position: saved, positions: enriched, summary, storage }, 201);
}
