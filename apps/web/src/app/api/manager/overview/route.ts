import type { EquitySummary } from '@meridian/core';
import { getSessionFromRequest, isManagerEmail, MANAGER_EMAIL } from '@/lib/auth';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return jsonWithCompliance(
      { error: 'Authentication required. Please sign in with your Google account.' },
      401
    );
  }

  if (!isManagerEmail(session.email)) {
    return jsonWithCompliance(
      { error: `Access denied. Manager Dashboard is restricted to ${MANAGER_EMAIL}.` },
      403
    );
  }

  const repo = getUserPortfolioRepository();
  const engine = getServerEngine();
  const storage = repo.getStorageInfo();

  // Ensure the signed-in manager exists in DB
  await repo.upsertUser({
    email: session.email,
    name: session.name,
    avatarUrl: session.avatarUrl,
    provider: session.provider,
  });

  const [users, allPositions, allUserWatchlists] = await Promise.all([
    repo.listAllUsers(),
    repo.listAllPositions(),
    repo.listAllUserWatchlistRecords(),
  ]);

  // Hydrate all symbols referenced across any user's positions or watchlists
  const referencedSymbols = Array.from(
    new Set([
      ...allPositions.map((p) => p.symbol),
      ...allUserWatchlists.flatMap((w) => w.symbols),
    ])
  );
  if (referencedSymbols.length > 0) {
    await engine.hydrateMissingSymbols(referencedSymbols);
  }

  const equities = await engine.listEquitiesAsync(false);
  const eqMap = new Map<string, EquitySummary>();
  for (const eq of equities) {
    eqMap.set(eq.symbol, eq);
  }

  const nowMs = Date.now();
  const activeLast24hCount = users.filter(
    (u) => nowMs - new Date(u.lastLoginAt).getTime() <= 24 * 60 * 60 * 1000
  ).length;

  // Aggregate per-stock stats across all users
  const stockAggMap = new Map<
    string,
    {
      symbol: string;
      name: string;
      livePrice: number;
      targetMean: number;
      meanSpreadPct: number;
      trend: string;
      holdersSet: Set<string>;
      watchersSet: Set<string>;
      totalShares: number;
      combinedMarketValue: number;
    }
  >();

  const ensureStockAgg = (symbol: string) => {
    let entry = stockAggMap.get(symbol);
    if (!entry) {
      const eq = eqMap.get(symbol);
      entry = {
        symbol,
        name: eq?.name ?? symbol,
        livePrice: eq?.tick.lastPrice ?? 0,
        targetMean: eq?.consensus.targetMean ?? 0,
        meanSpreadPct: eq?.spread.meanSpreadPct ?? 0,
        trend: eq?.technical1D.trend ?? 'Consolidating',
        holdersSet: new Set<string>(),
        watchersSet: new Set<string>(),
        totalShares: 0,
        combinedMarketValue: 0,
      };
      stockAggMap.set(symbol, entry);
    }
    return entry;
  };

  for (const w of allUserWatchlists) {
    for (const sym of w.symbols) {
      const agg = ensureStockAgg(sym);
      agg.watchersSet.add(w.userId);
    }
  }

  let totalTrackedAum = 0;
  let totalCostBasisAll = 0;
  let totalProjectedAum = 0;

  const enrichedUsers = users.map((u) => {
    const userPositions = allPositions.filter((p) => p.userId === u.id);
    const userWatchlists = allUserWatchlists.filter((w) => w.userId === u.id);

    let costBasis = 0;
    let marketValue = 0;
    let projectedValue = 0;

    const positionsDetail = userPositions.map((pos) => {
      const eq = eqMap.get(pos.symbol);
      const livePrice = eq?.tick.lastPrice ?? pos.avgCost;
      const targetMean = eq?.consensus.targetMean ?? livePrice;
      const posCost = Number((pos.shares * pos.avgCost).toFixed(2));
      const posVal = Number((pos.shares * livePrice).toFixed(2));
      const posPl = Number((posVal - posCost).toFixed(2));
      const posPlPct = posCost > 0 ? Number(((posPl / posCost) * 100).toFixed(2)) : 0;
      const posProj = Number((pos.shares * targetMean).toFixed(2));

      costBasis += posCost;
      marketValue += posVal;
      projectedValue += posProj;

      const agg = ensureStockAgg(pos.symbol);
      agg.holdersSet.add(u.id);
      agg.totalShares = Number((agg.totalShares + pos.shares).toFixed(4));
      agg.combinedMarketValue = Number((agg.combinedMarketValue + posVal).toFixed(2));

      return {
        id: pos.id,
        symbol: pos.symbol,
        name: eq?.name ?? pos.symbol,
        shares: pos.shares,
        avgCost: pos.avgCost,
        livePrice,
        marketValue: posVal,
        unrealizedPl: posPl,
        unrealizedPlPct: posPlPct,
        targetMean,
        meanSpreadPct: eq?.spread.meanSpreadPct ?? 0,
        notes: pos.notes,
        updatedAt: pos.updatedAt,
      };
    });

    totalTrackedAum += marketValue;
    totalCostBasisAll += costBasis;
    totalProjectedAum += projectedValue;

    const unrealizedPl = Number((marketValue - costBasis).toFixed(2));
    const unrealizedPlPct = costBasis > 0 ? Number(((unrealizedPl / costBasis) * 100).toFixed(2)) : 0;

    return {
      ...u,
      holdingsCount: positionsDetail.length,
      watchlistsCount: userWatchlists.length,
      totalCostBasis: Number(costBasis.toFixed(2)),
      totalMarketValue: Number(marketValue.toFixed(2)),
      totalUnrealizedPl: unrealizedPl,
      totalUnrealizedPlPct: unrealizedPlPct,
      projectedValueAtTarget: Number(projectedValue.toFixed(2)),
      positions: positionsDetail.sort((a, b) => b.marketValue - a.marketValue),
      watchlists: userWatchlists,
    };
  });

  const topStocks = Array.from(stockAggMap.values())
    .map((s) => ({
      symbol: s.symbol,
      name: s.name,
      livePrice: s.livePrice,
      targetMean: s.targetMean,
      meanSpreadPct: s.meanSpreadPct,
      trend: s.trend,
      holdersCount: s.holdersSet.size,
      watchersCount: s.watchersSet.size,
      totalShares: s.totalShares,
      combinedMarketValue: s.combinedMarketValue,
    }))
    .sort(
      (a, b) =>
        b.combinedMarketValue - a.combinedMarketValue ||
        b.holdersCount - a.holdersCount ||
        b.watchersCount - a.watchersCount
    );

  const totalPlAll = Number((totalTrackedAum - totalCostBasisAll).toFixed(2));
  const totalPlPctAll =
    totalCostBasisAll > 0 ? Number(((totalPlAll / totalCostBasisAll) * 100).toFixed(2)) : 0;

  return jsonWithCompliance({
    manager: {
      email: session.email,
      name: session.name,
    },
    storage,
    stats: {
      totalUsers: users.length,
      activeLast24h: activeLast24hCount,
      totalPositions: allPositions.length,
      totalUserWatchlists: allUserWatchlists.length,
      totalTrackedAum: Number(totalTrackedAum.toFixed(2)),
      totalCostBasis: Number(totalCostBasisAll.toFixed(2)),
      totalUnrealizedPl: totalPlAll,
      totalUnrealizedPlPct: totalPlPctAll,
      totalProjectedAum: Number(totalProjectedAum.toFixed(2)),
      uniqueSymbolsHeld: topStocks.filter((s) => s.holdersCount > 0).length,
    },
    users: enrichedUsers,
    topStocks,
  });
}
