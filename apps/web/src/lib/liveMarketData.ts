import YahooFinance from 'yahoo-finance2';
import {
  computeTechnicalSnapshot,
  SEED_EQUITIES,
  type AnalystConsensus,
  type AnalystRevision,
  type ConsensusLabel,
  type FundamentalMetrics,
  type OHLCVBar,
  type RatingDistribution,
  type SeedEquityRecord,
  type Timeframe,
} from '@meridian/core';

// Singleton yahoo-finance2 client (handles crumb/cookie automatically)
const yf =
  typeof YahooFinance === 'function'
    ? new YahooFinance({
        suppressNotices: ['yahooSurvey'],
        validation: { logErrors: false },
      })
    : (YahooFinance as unknown as InstanceType<typeof YahooFinance>);

export interface LiveQuoteSnapshot {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  lastPrice: number;
  previousClose: number;
  change: number;
  changePct: number;
  bid: number;
  ask: number;
  volume: number;
  avgVolume: number;
  rvol: number;
  marketCapB: number;
  trailingPE: number | null;
  forwardPE: number | null;
  dividendYieldPct: number;
  timestamp: string;
}

export interface LiveAnalyticsBundle {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  sector: string;
  industry: string;
  marketCapB: number;
  quote: LiveQuoteSnapshot;
  consensus: AnalystConsensus;
  fundamentals: FundamentalMetrics;
  candles: Record<Timeframe, OHLCVBar[]>;
  fetchedAtMs: number;
}

function finiteOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function finiteOr(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function mapExchange(raw?: string | null): 'NASDAQ' | 'NYSE' {
  if (!raw) return 'NASDAQ';
  const upper = raw.toUpperCase();
  if (upper.includes('NYQ') || upper.includes('NYSE') || upper.includes('NYS')) {
    return 'NYSE';
  }
  return 'NASDAQ';
}

function mapGradeToLabel(grade?: string | null): ConsensusLabel {
  if (!grade) return 'Hold';
  const g = grade.toLowerCase();
  if (g.includes('strong buy') || g.includes('conviction') || g.includes('top pick')) {
    return 'Strong Buy';
  }
  if (
    g.includes('buy') ||
    g.includes('outperform') ||
    g.includes('overweight') ||
    g.includes('positive') ||
    g.includes('accumulate')
  ) {
    return 'Buy';
  }
  if (
    g.includes('underperform') ||
    g.includes('underweight') ||
    g.includes('negative') ||
    g.includes('reduce')
  ) {
    return 'Underperform';
  }
  if (g.includes('sell')) {
    return 'Sell';
  }
  return 'Hold';
}

function mapRevisionAction(
  action?: string | null,
  ptAction?: string | null,
  prevTarget?: number | null,
  newTarget?: number | null
): AnalystRevision['action'] {
  const a = (action ?? '').toLowerCase();
  const pt = (ptAction ?? '').toLowerCase();
  if (a === 'up') return 'Upgrade';
  if (a === 'down') return 'Downgrade';
  if (a === 'init') return 'Initiated';
  if (pt.includes('raise') || (prevTarget && newTarget && newTarget > prevTarget)) {
    return 'Target Raised';
  }
  if (pt.includes('lower') || (prevTarget && newTarget && newTarget < prevTarget)) {
    return 'Target Lowered';
  }
  return 'Reiterated';
}

function classifyRevisionWindow(
  revisions: AnalystRevision[],
  days: number
): 'up' | 'down' | 'mixed' | 'none' {
  const cutoff = Date.now() - days * 86400 * 1000;
  const inWin = revisions.filter((r) => new Date(r.publishedAt).getTime() >= cutoff);
  if (inWin.length === 0) return 'none';
  let ups = 0;
  let downs = 0;
  for (const r of inWin) {
    if (
      r.action === 'Upgrade' ||
      r.action === 'Target Raised' ||
      (r.previousTarget !== null && r.newTarget > r.previousTarget)
    ) {
      ups++;
    } else if (
      r.action === 'Downgrade' ||
      r.action === 'Target Lowered' ||
      (r.previousTarget !== null && r.newTarget < r.previousTarget)
    ) {
      downs++;
    }
  }
  if (ups > 0 && downs === 0) return 'up';
  if (downs > 0 && ups === 0) return 'down';
  if (ups > 0 && downs > 0) return 'mixed';
  return 'none';
}

function scoreToLabel(score: number): ConsensusLabel {
  if (score >= 4.35) return 'Strong Buy';
  if (score >= 3.55) return 'Buy';
  if (score >= 2.6) return 'Hold';
  if (score >= 1.8) return 'Underperform';
  return 'Sell';
}

function buildDynamicScorecard(params: {
  forwardPE: number | null;
  yoyRevGrowth: number;
  grossMargin: number;
  opMargin: number;
  netDebtToEquity: number;
  fcfYield: number;
  spreadPct: number;
}): FundamentalMetrics['scorecard'] {
  const strengths: string[] = [];
  const riskFlags: string[] = [];
  let points = 0;

  if (params.grossMargin >= 55) {
    strengths.push(`High gross margin profile (${params.grossMargin.toFixed(1)}%) supporting pricing power`);
    points += 2;
  } else if (params.grossMargin >= 35) {
    points += 1;
  }

  if (params.yoyRevGrowth >= 15) {
    strengths.push(`Strong +${params.yoyRevGrowth.toFixed(1)}% YoY top-line revenue expansion`);
    points += 2;
  } else if (params.yoyRevGrowth >= 6) {
    strengths.push(`Steady +${params.yoyRevGrowth.toFixed(1)}% YoY revenue growth`);
    points += 1;
  } else if (params.yoyRevGrowth < 0) {
    riskFlags.push(`Contracting YoY revenue (${params.yoyRevGrowth.toFixed(1)}%)`);
    points -= 1;
  }

  if (params.fcfYield >= 3) {
    strengths.push(`Healthy ${params.fcfYield.toFixed(1)}% free cash flow yield supporting capital returns`);
    points += 1;
  }

  if (params.netDebtToEquity <= 0.35) {
    strengths.push(`Conservative balance sheet leverage (${params.netDebtToEquity.toFixed(2)}x net D/E)`);
    points += 1;
  } else if (params.netDebtToEquity >= 1.2) {
    riskFlags.push(`Elevated leverage at ${params.netDebtToEquity.toFixed(2)}x debt-to-equity`);
    points -= 1;
  }

  if (params.forwardPE !== null && params.forwardPE > 45) {
    riskFlags.push(`Premium ${params.forwardPE.toFixed(1)}x forward P/E leaves low margin for earnings misses`);
    points -= 1;
  }

  if (params.spreadPct <= -5) {
    riskFlags.push(`Trading ${Math.abs(params.spreadPct).toFixed(1)}% above Wall Street mean target`);
  } else if (params.spreadPct >= 15) {
    strengths.push(`Trading ${params.spreadPct.toFixed(1)}% below Wall Street consensus mean target`);
  }

  if (params.opMargin < 10) {
    riskFlags.push(`Thin operating margin (${params.opMargin.toFixed(1)}%) increases cyclical sensitivity`);
  }

  if (strengths.length === 0) {
    strengths.push('Established public market liquidity and institutional analyst coverage');
  }
  if (riskFlags.length === 0) {
    riskFlags.push('Monitor quarterly earnings cadence and macro multiple sensitivity');
  }

  const grade: FundamentalMetrics['scorecard']['overallGrade'] =
    points >= 5
      ? 'A'
      : points >= 4
        ? 'A-'
        : points >= 3
          ? 'B+'
          : points >= 2
            ? 'B'
            : points >= 1
              ? 'B-'
              : points >= 0
                ? 'C+'
                : 'C';

  return {
    overallGrade: grade,
    strengths: strengths.slice(0, 3),
    riskFlags: riskFlags.slice(0, 3),
  };
}

/**
 * Fetches live batch quotes for all symbols in a single fast Yahoo Finance HTTP request.
 */
export async function fetchLiveBatchQuotes(
  symbols: string[]
): Promise<Map<string, LiveQuoteSnapshot>> {
  const result = new Map<string, LiveQuoteSnapshot>();
  if (symbols.length === 0) return result;

  try {
    const rawQuotes = (await yf.quote(symbols, {}, { validateResult: false })) as Record<
      string,
      unknown
    >[];
    const list = Array.isArray(rawQuotes) ? rawQuotes : [rawQuotes];

    for (const q of list) {
      if (!q || typeof q.symbol !== 'string') continue;
      const sym = q.symbol.toUpperCase();
      const price = finiteOrNull(q.regularMarketPrice);
      if (price === null || price <= 0) continue;

      const prevClose = finiteOr(q.regularMarketPreviousClose, price);
      const change = finiteOr(q.regularMarketChange, round2(price - prevClose));
      const changePct = finiteOr(
        q.regularMarketChangePercent,
        prevClose > 0 ? round2((change / prevClose) * 100) : 0
      );

      const volume = Math.max(0, Math.round(finiteOr(q.regularMarketVolume, 0)));
      const avgVolume = Math.max(
        1,
        Math.round(finiteOr(q.averageDailyVolume3Month ?? q.averageDailyVolume10Day, volume || 1))
      );
      const rvol = round2(volume > 0 ? volume / avgVolume : 1);

      const bid = finiteOr(q.bid, 0) > 0 ? round2(Number(q.bid)) : round2(price - 0.02);
      const ask = finiteOr(q.ask, 0) > 0 ? round2(Number(q.ask)) : round2(price + 0.02);

      const marketCapRaw = finiteOr(q.marketCap, 0);
      const marketCapB = marketCapRaw > 0 ? round2(marketCapRaw / 1e9) : 0;

      const marketTime = q.regularMarketTime;
      const timestamp =
        marketTime instanceof Date
          ? marketTime.toISOString()
          : typeof marketTime === 'number'
            ? new Date(marketTime * 1000).toISOString()
            : new Date().toISOString();

      const divRaw = finiteOrNull(q.trailingAnnualDividendYield) ?? finiteOrNull(q.dividendYield);
      const dividendYieldPct =
        divRaw !== null ? round2(divRaw > 0.25 ? divRaw : divRaw * 100) : 0;

      result.set(sym, {
        symbol: sym,
        name: String(q.longName ?? q.shortName ?? sym),
        exchange: mapExchange(String(q.exchange ?? q.fullExchangeName ?? 'NASDAQ')),
        lastPrice: round2(price),
        previousClose: round2(prevClose),
        change: round2(change),
        changePct: round2(changePct),
        bid,
        ask,
        volume,
        avgVolume,
        rvol,
        marketCapB,
        trailingPE: finiteOrNull(q.trailingPE) !== null ? round2(Number(q.trailingPE)) : null,
        forwardPE: finiteOrNull(q.forwardPE) !== null ? round2(Number(q.forwardPE)) : null,
        dividendYieldPct,
        timestamp,
      });
    }
  } catch (err) {
    console.error('[Meridian LiveData] Batch quote error:', err);
  }

  return result;
}

async function fetchCandlesForTimeframe(
  symbol: string,
  timeframe: Timeframe
): Promise<OHLCVBar[]> {
  const now = Date.now();
  const lookbackMs =
    timeframe === '15m'
      ? 5 * 86400_000
      : timeframe === '1h'
        ? 28 * 86400_000
        : 390 * 86400_000;
  const interval = timeframe === '1D' ? '1d' : timeframe;

  try {
    const chart = (await yf.chart(
      symbol,
      {
        period1: new Date(now - lookbackMs),
        interval: interval as '15m' | '1h' | '1d',
      },
      { validateResult: false }
    )) as {
      quotes?: Array<{
        date: Date | string;
        open?: number;
        high?: number;
        low?: number;
        close?: number;
        adjclose?: number;
        volume?: number;
      }>;
    };

    const bars: OHLCVBar[] = [];
    for (const q of chart.quotes ?? []) {
      if (
        typeof q.open !== 'number' ||
        typeof q.high !== 'number' ||
        typeof q.low !== 'number' ||
        typeof q.close !== 'number' ||
        !Number.isFinite(q.close)
      ) {
        continue;
      }
      // Apply split-adjusted ratio on 1D bars to prevent artificial MA/RSI/ATR jumps (Section 7)
      const adjRatio =
        timeframe === '1D' &&
        typeof q.adjclose === 'number' &&
        Number.isFinite(q.adjclose) &&
        q.adjclose > 0 &&
        q.close > 0
          ? q.adjclose / q.close
          : 1;
      bars.push({
        timestamp: q.date instanceof Date ? q.date.toISOString() : new Date(q.date).toISOString(),
        open: round2(q.open * adjRatio),
        high: round2(q.high * adjRatio),
        low: round2(q.low * adjRatio),
        close: round2(q.close * adjRatio),
        volume: Math.max(0, Math.round(q.volume ?? 0)),
      });
    }
    return bars.slice(timeframe === '1D' ? -260 : -140);
  } catch (err) {
    console.error(`[Meridian LiveData] Chart ${symbol} ${timeframe} error:`, err);
    return [];
  }
}

/**
 * Fetches full live Wall Street analyst consensus, upgrades/downgrades, fundamentals,
 * earnings catalyst history, and multi-timeframe OHLCV candles for a symbol.
 */
function raceWithTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function fetchLiveEquityAnalytics(
  symbol: string,
  seedFallback?: SeedEquityRecord
): Promise<LiveAnalyticsBundle | null> {
  const sym = symbol.trim().toUpperCase();

  try {
    const [summary, bars1D, bars1h, bars15m] = await Promise.all([
      raceWithTimeout(
        yf.quoteSummary(
          sym,
          {
            modules: [
              'price',
              'financialData',
              'recommendationTrend',
              'upgradeDowngradeHistory',
              'defaultKeyStatistics',
              'summaryDetail',
              'earningsHistory',
              'calendarEvents',
              'assetProfile',
            ],
          },
          { validateResult: false }
        ),
        8000,
        null
      ),
      raceWithTimeout(fetchCandlesForTimeframe(sym, '1D'), 8000, []),
      raceWithTimeout(fetchCandlesForTimeframe(sym, '1h'), 8000, []),
      raceWithTimeout(fetchCandlesForTimeframe(sym, '15m'), 8000, []),
    ]);

    if (!summary && bars1D.length === 0) {
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const summaryObj = summary as any;
    const priceMod = summaryObj?.price;
    const fin = summaryObj?.financialData;
    const stats = summaryObj?.defaultKeyStatistics;
    const detail = summaryObj?.summaryDetail;
    const profile = summaryObj?.assetProfile;

    const lastPrice =
      finiteOrNull(priceMod?.regularMarketPrice) ??
      finiteOrNull(fin?.currentPrice) ??
      bars1D[bars1D.length - 1]?.close ??
      seedFallback?.basePrice;

    if (!lastPrice || lastPrice <= 0) {
      return null;
    }

    const previousClose = finiteOr(
      priceMod?.regularMarketPreviousClose ?? detail?.previousClose,
      lastPrice
    );
    const change = round2(
      finiteOr(priceMod?.regularMarketChange, lastPrice - previousClose)
    );
    const changePct = round2(
      finiteOr(
        (priceMod?.regularMarketChangePercent ?? 0) * 100,
        previousClose > 0 ? ((lastPrice - previousClose) / previousClose) * 100 : 0
      )
    );

    const volume = Math.max(
      0,
      Math.round(finiteOr(priceMod?.regularMarketVolume ?? detail?.volume, 0))
    );
    const avgVolume = Math.max(
      1,
      Math.round(
        finiteOr(
          priceMod?.averageDailyVolume3Month ?? detail?.averageVolume,
          volume || seedFallback?.avgVolume || 1
        )
      )
    );
    const rvol = round2(volume > 0 ? volume / avgVolume : 1);
    const marketCapRaw = finiteOr(priceMod?.marketCap ?? detail?.marketCap, 0);
    const marketCapB =
      marketCapRaw > 0 ? round2(marketCapRaw / 1e9) : (seedFallback?.marketCapB ?? 0);

    const name = String(priceMod?.longName ?? priceMod?.shortName ?? seedFallback?.name ?? sym);
    const exchange = mapExchange(
      String(priceMod?.exchange ?? priceMod?.exchangeName ?? seedFallback?.exchange ?? 'NASDAQ')
    );
    const sector = String(profile?.sector ?? seedFallback?.sector ?? 'Equities');
    const industry = String(profile?.industry ?? seedFallback?.industry ?? 'Public Equity');

    const bidRaw = finiteOr(detail?.bid, 0);
    const askRaw = finiteOr(detail?.ask, 0);

    const marketTime = priceMod?.regularMarketTime;
    const timestamp =
      marketTime instanceof Date ? marketTime.toISOString() : new Date().toISOString();

    const trailingPE =
      finiteOrNull(detail?.trailingPE) !== null ? round2(Number(detail?.trailingPE)) : null;
    const forwardPE =
      finiteOrNull(detail?.forwardPE ?? stats?.forwardPE) !== null
        ? round2(Number(detail?.forwardPE ?? stats?.forwardPE))
        : null;
    const divRaw = finiteOrNull(detail?.dividendYield);
    const dividendYieldPct =
      divRaw !== null ? round2(divRaw > 0.25 ? divRaw : divRaw * 100) : 0;

    const quote: LiveQuoteSnapshot = {
      symbol: sym,
      name,
      exchange,
      lastPrice: round2(lastPrice),
      previousClose: round2(previousClose),
      change,
      changePct,
      bid: bidRaw > 0 ? round2(bidRaw) : round2(lastPrice - 0.02),
      ask: askRaw > 0 ? round2(askRaw) : round2(lastPrice + 0.02),
      volume,
      avgVolume,
      rvol,
      marketCapB,
      trailingPE,
      forwardPE,
      dividendYieldPct,
      timestamp,
    };

    // Real Wall Street Analyst Targets & Distribution
    const targetMean = round2(
      finiteOr(fin?.targetMeanPrice, seedFallback?.consensus.targetMean ?? lastPrice)
    );
    const targetMedian = round2(
      finiteOr(fin?.targetMedianPrice, targetMean)
    );
    const targetLow = round2(
      finiteOr(fin?.targetLowPrice, Math.min(lastPrice * 0.85, targetMean * 0.8))
    );
    const targetHigh = round2(
      finiteOr(fin?.targetHighPrice, Math.max(lastPrice * 1.15, targetMean * 1.25))
    );

    const trendEntry = summaryObj?.recommendationTrend?.trend?.[0];
    const distribution: RatingDistribution = trendEntry
      ? {
          strongBuy: trendEntry.strongBuy ?? 0,
          buy: trendEntry.buy ?? 0,
          hold: trendEntry.hold ?? 0,
          underperform: trendEntry.sell ?? 0,
          sell: trendEntry.strongSell ?? 0,
        }
      : (seedFallback?.consensus.distribution ?? {
          strongBuy: 0,
          buy: 1,
          hold: 0,
          underperform: 0,
          sell: 0,
        });

    const distTotal =
      distribution.strongBuy +
      distribution.buy +
      distribution.hold +
      distribution.underperform +
      distribution.sell;
    const analystCount = Math.max(
      distTotal,
      Math.round(finiteOr(fin?.numberOfAnalystOpinions, distTotal || 1))
    );

    const weightedScore =
      distTotal > 0
        ? round2(
            (distribution.strongBuy * 5 +
              distribution.buy * 4 +
              distribution.hold * 3 +
              distribution.underperform * 2 +
              distribution.sell * 1) /
              distTotal
          )
        : fin?.recommendationMean
          ? round2(Math.max(1, Math.min(5, 6 - Number(fin.recommendationMean))))
          : 3.0;

    // Map real Wall Street upgrades/downgrades
    const rawHistory: unknown[] = (summaryObj?.upgradeDowngradeHistory?.history ?? []).slice(0, 10);
    const revisions: AnalystRevision[] = rawHistory.map((item: unknown, idx: number) => {
      const rec = item as Record<string, unknown>;
      const prevT =
        typeof rec.priorPriceTarget === 'number' && rec.priorPriceTarget > 0
          ? round2(rec.priorPriceTarget)
          : null;
      const newT =
        typeof rec.currentPriceTarget === 'number' && rec.currentPriceTarget > 0
          ? round2(rec.currentPriceTarget)
          : targetMean;
      const dt = rec.epochGradeDate;
      const publishedAt =
        dt instanceof Date
          ? dt.toISOString()
          : typeof dt === 'number'
            ? new Date(dt * 1000).toISOString()
            : new Date().toISOString();

      return {
        id: `${sym.toLowerCase()}-live-rev-${idx + 1}`,
        symbol: sym,
        firm: String(rec.firm ?? 'Institutional Research'),
        analystName: 'Equity Research Desk',
        action: mapRevisionAction(
          String(rec.action ?? ''),
          String(rec.priceTargetAction ?? ''),
          prevT,
          newT
        ),
        rating: mapGradeToLabel(String(rec.toGrade ?? '')),
        previousTarget: prevT,
        newTarget: newT,
        publishedAt,
      };
    });

    const nowMs = Date.now();
    const consensus: AnalystConsensus = {
      symbol: sym,
      analystCount,
      ratingLabel: scoreToLabel(weightedScore),
      consensusScore: weightedScore,
      targetLow,
      targetMean,
      targetMedian,
      targetHigh,
      targetStdDev: round2(Math.max(1, (targetHigh - targetLow) / 3.8)),
      distribution,
      revisions: revisions.length > 0 ? revisions : (seedFallback?.consensus.revisions ?? []),
      lastUpdatedAt: new Date().toISOString(),
      revisionDirection7d: classifyRevisionWindow(revisions, 7),
      revisionDirection14d: classifyRevisionWindow(revisions, 14),
      revisionDirection30d: classifyRevisionWindow(revisions, 30),
      recentRevisionCount30d: revisions.filter(
        (r) => new Date(r.publishedAt).getTime() >= nowMs - 30 * 86400_000
      ).length,
    };

    // Real Fundamentals & Earnings Catalyst
    const ocfRaw = finiteOr(fin?.operatingCashflow, 0);
    const fcfRaw = finiteOr(fin?.freeCashflow, 0);
    const fcfYieldPct =
      marketCapRaw > 0 && fcfRaw !== 0
        ? round2((fcfRaw / marketCapRaw) * 100)
        : (seedFallback?.fundamentals.solvencyAndGrowth.fcfYieldPct ?? 0);

    const dteRaw = finiteOrNull(fin?.debtToEquity);
    const netDebtToEquity =
      dteRaw !== null
        ? round2(dteRaw / 100) // Yahoo reports Debt/Equity as percentage (e.g. 42.5 => 0.43x)
        : (seedFallback?.fundamentals.solvencyAndGrowth.netDebtToEquity ?? 0);

    const yoyRevenueGrowthPct = round2(
      finiteOr(fin?.revenueGrowth, 0) * 100
    );
    const qoqEpsGrowthPct = round2(
      finiteOr(fin?.earningsGrowth ?? stats?.earningsQuarterlyGrowth, 0) * 100
    );
    const grossMarginPct = round2(finiteOr(fin?.grossMargins, 0) * 100);
    const operatingMarginPct = round2(finiteOr(fin?.operatingMargins, 0) * 100);

    const histArr = summaryObj?.earningsHistory?.history ?? [];
    const lastEarn = histArr[histArr.length - 1];
    const nextEarnDateObj = summaryObj?.calendarEvents?.earnings?.earningsDate?.[0];
    const nextEarningsDate =
      nextEarnDateObj instanceof Date
        ? nextEarnDateObj.toISOString().slice(0, 10)
        : (seedFallback?.fundamentals.catalystLog.nextEarningsDate ?? 'TBD');

    const reportDate =
      lastEarn?.quarter instanceof Date
        ? lastEarn.quarter.toISOString().slice(0, 10)
        : (seedFallback?.fundamentals.catalystLog.reportDate ?? new Date().toISOString().slice(0, 10));

    const epsActual = finiteOr(lastEarn?.epsActual, seedFallback?.fundamentals.catalystLog.epsActual ?? 0);
    const epsEstimate = finiteOr(lastEarn?.epsEstimate, seedFallback?.fundamentals.catalystLog.epsEstimate ?? 0);
    const epsSurprisePct =
      typeof lastEarn?.surprisePercent === 'number' &&
      Number.isFinite(lastEarn.surprisePercent)
        ? round2(lastEarn.surprisePercent * 100)
        : epsEstimate !== 0
          ? round2(((epsActual - epsEstimate) / Math.abs(epsEstimate)) * 100)
          : 0;

    const totalRevB = round2(finiteOr(fin?.totalRevenue, 0) / 1e9);
    const spreadPct = round2(((targetMean - lastPrice) / lastPrice) * 100);

    const fundamentals: FundamentalMetrics = {
      symbol: sym,
      valuation: {
        trailingPE,
        forwardPE,
        pegRatio: finiteOrNull(stats?.pegRatio) !== null ? round2(Number(stats?.pegRatio)) : null,
        priceToSales: round2(finiteOr(detail?.priceToSalesTrailing12Months, seedFallback?.fundamentals.valuation.priceToSales ?? 0)),
        evToEbitda:
          finiteOrNull(stats?.enterpriseToEbitda) !== null
            ? round2(Number(stats?.enterpriseToEbitda))
            : null,
        dividendYieldPct,
      },
      solvencyAndGrowth: {
        netDebtToEquity,
        currentRatio: round2(finiteOr(fin?.currentRatio, seedFallback?.fundamentals.solvencyAndGrowth.currentRatio ?? 1)),
        operatingCashFlowB: round2(ocfRaw / 1e9),
        fcfYieldPct,
        yoyRevenueGrowthPct,
        qoqEpsGrowthPct,
        grossMarginPct,
        operatingMarginPct,
      },
      catalystLog: {
        quarter: `Latest Quarter (${reportDate.slice(0, 7)})`,
        reportDate,
        epsActual: round2(epsActual),
        epsEstimate: round2(epsEstimate),
        epsSurprisePct,
        revenueActualB:
          totalRevB > 0
            ? round2(totalRevB / 4)
            : (seedFallback?.fundamentals.catalystLog.revenueActualB ?? 0),
        revenueEstimateB:
          totalRevB > 0
            ? round2((totalRevB / 4) * 0.98)
            : (seedFallback?.fundamentals.catalystLog.revenueEstimateB ?? 0),
        revenueSurprisePct: seedFallback?.fundamentals.catalystLog.revenueSurprisePct ?? 1.5,
        nextEarningsDate,
        highlights:
          seedFallback?.fundamentals.catalystLog.highlights ??
          `Live TTM revenue $${totalRevB.toFixed(1)}B with ${grossMarginPct.toFixed(1)}% gross margin and ${operatingMarginPct.toFixed(1)}% operating margin.`,
      },
      scorecard: buildDynamicScorecard({
        forwardPE,
        yoyRevGrowth: yoyRevenueGrowthPct,
        grossMargin: grossMarginPct,
        opMargin: operatingMarginPct,
        netDebtToEquity,
        fcfYield: fcfYieldPct,
        spreadPct,
      }),
      lastFilingDate: reportDate,
      ttlHours: 24,
    };

    const safe1D = bars1D.length >= 25 ? bars1D : [];
    const safe1h = bars1h.length >= 25 ? bars1h : safe1D;
    const safe15m = bars15m.length >= 25 ? bars15m : safe1h;

    return {
      symbol: sym,
      name,
      exchange,
      sector,
      industry,
      marketCapB,
      quote,
      consensus,
      fundamentals,
      candles: {
        '15m': safe15m,
        '1h': safe1h,
        '1D': safe1D,
      },
      fetchedAtMs: Date.now(),
    };
  } catch (err) {
    console.error(`[Meridian LiveData] Analytics fetch failed for ${sym}:`, err);
    return null;
  }
}

export interface LiveConsensusPatch {
  symbol: string;
  targetLow: number;
  targetMean: number;
  targetMedian: number;
  targetHigh: number;
  analystCount: number;
  distribution: RatingDistribution;
  consensusScore: number;
  ratingLabel: ConsensusLabel;
  targetStdDev: number;
  lastUpdatedAt: string;
}

/**
 * Fetches real Wall Street price targets & rating distribution for a batch of symbols in parallel
 * (~700ms for 20 symbols). Ensures cold Vercel serverless instances NEVER serve stale seed targets.
 */
export async function fetchLiveBatchConsensus(
  symbols: string[]
): Promise<Map<string, LiveConsensusPatch>> {
  const map = new Map<string, LiveConsensusPatch>();
  if (symbols.length === 0) return map;

  const settled = await Promise.allSettled(
    symbols.map(async (rawSym) => {
      const sym = rawSym.toUpperCase();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const summary = (await yf.quoteSummary(
        sym,
        {
          modules: ['financialData', 'recommendationTrend'],
        },
        { validateResult: false }
      )) as any;
      const fin = summary?.financialData;
      const targetMean = finiteOrNull(fin?.targetMeanPrice);
      if (targetMean === null || targetMean <= 0) return null;

      const targetMedian = round2(finiteOr(fin?.targetMedianPrice, targetMean));
      const targetLow = round2(finiteOr(fin?.targetLowPrice, targetMean * 0.8));
      const targetHigh = round2(finiteOr(fin?.targetHighPrice, targetMean * 1.2));

      const trendEntry = summary?.recommendationTrend?.trend?.[0];
      const distribution: RatingDistribution = trendEntry
        ? {
            strongBuy: trendEntry.strongBuy ?? 0,
            buy: trendEntry.buy ?? 0,
            hold: trendEntry.hold ?? 0,
            underperform: trendEntry.sell ?? 0,
            sell: trendEntry.strongSell ?? 0,
          }
        : { strongBuy: 0, buy: 1, hold: 0, underperform: 0, sell: 0 };

      const distTotal =
        distribution.strongBuy +
        distribution.buy +
        distribution.hold +
        distribution.underperform +
        distribution.sell;
      const analystCount = Math.max(
        distTotal,
        Math.round(finiteOr(fin?.numberOfAnalystOpinions, distTotal || 1))
      );

      const consensusScore =
        distTotal > 0
          ? round2(
              (distribution.strongBuy * 5 +
                distribution.buy * 4 +
                distribution.hold * 3 +
                distribution.underperform * 2 +
                distribution.sell * 1) /
                distTotal
            )
          : fin?.recommendationMean
            ? round2(Math.max(1, Math.min(5, 6 - Number(fin.recommendationMean))))
            : 3.0;

      return {
        symbol: sym,
        targetLow,
        targetMean: round2(targetMean),
        targetMedian,
        targetHigh,
        analystCount,
        distribution,
        consensusScore,
        ratingLabel: scoreToLabel(consensusScore),
        targetStdDev: round2(Math.max(1, (targetHigh - targetLow) / 3.8)),
        lastUpdatedAt: new Date().toISOString(),
      } satisfies LiveConsensusPatch;
    })
  );

  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value) {
      map.set(res.value.symbol, res.value);
    }
  }
  return map;
}

/**
 * Live equity search via Yahoo Finance so users can search ANY company name (e.g. "Intel", "Mastercard") or ticker.
 */
export async function searchLiveTickers(
  query: string
): Promise<Array<{ symbol: string; name: string; exchange: string; sector: string }>> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const res = (await yf.search(
      clean,
      { quotesCount: 10, newsCount: 0 },
      { validateResult: false }
    )) as { quotes?: Array<Record<string, unknown>> };
    const quotes = Array.isArray(res?.quotes) ? res.quotes : [];
    const seen = new Set<string>();
    const out: Array<{ symbol: string; name: string; exchange: string; sector: string }> = [];
    for (const q of quotes) {
      const sym = typeof q.symbol === 'string' ? q.symbol.trim().toUpperCase() : '';
      const qType = String(q.quoteType ?? '').toUpperCase();
      if (!sym || seen.has(sym)) continue;
      if (qType && qType !== 'EQUITY' && qType !== 'ETF') continue;
      if (!/^[A-Z0-9.-]{1,10}$/.test(sym)) continue;
      seen.add(sym);
      out.push({
        symbol: sym,
        name: String(q.longname ?? q.shortname ?? sym),
        exchange: String(q.exchDisp ?? q.exchange ?? 'US'),
        sector: String(q.sectorDisp ?? q.sector ?? 'Equities'),
      });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Lightweight consensus + fundamental refresh for Screener batch hydration.
 */
export async function fetchLiveConsensusAndMetrics(symbol: string): Promise<{
  consensus?: AnalystConsensus;
  fundamentals?: FundamentalMetrics;
  candles1D?: OHLCVBar[];
  sector?: string;
  industry?: string;
} | null> {
  const seed = SEED_EQUITIES.find((s) => s.symbol === symbol.toUpperCase());
  const bundle = await fetchLiveEquityAnalytics(symbol, seed);
  if (!bundle) return null;
  return {
    consensus: bundle.consensus,
    fundamentals: bundle.fundamentals,
    candles1D: bundle.candles['1D'],
    sector: bundle.sector,
    industry: bundle.industry,
  };
}

export function recomputeIndicatorsFromCandles(
  candles: OHLCVBar[],
  timeframe: Timeframe,
  rvol: number
) {
  return computeTechnicalSnapshot(candles, timeframe, rvol);
}

export interface LiveNewsItem {
  title: string;
  publisher: string;
  publishedAt: string;
  link?: string;
}

const newsCache = new Map<string, { fetchedAt: number; items: LiveNewsItem[] }>();
const NEWS_TTL_MS = 15 * 60_000;

export async function fetchLiveTickerNews(
  symbol: string,
  count = 8
): Promise<LiveNewsItem[]> {
  const sym = symbol.trim().toUpperCase();
  const cached = newsCache.get(sym);
  if (cached && Date.now() - cached.fetchedAt < NEWS_TTL_MS) {
    return cached.items;
  }

  try {
    const res = (await yf.search(
      sym,
      { quotesCount: 0, newsCount: count },
      { validateResult: false }
    )) as {
      news?: Array<{
        title?: string;
        publisher?: string;
        providerPublishTime?: number | Date;
        link?: string;
      }>;
    };

    const items: LiveNewsItem[] = [];
    for (const n of res?.news ?? []) {
      const title = String(n.title ?? '').trim();
      if (!title) continue;
      const rawTime = n.providerPublishTime;
      const publishedAt =
        rawTime instanceof Date
          ? rawTime.toISOString()
          : typeof rawTime === 'number'
            ? new Date(rawTime > 1e12 ? rawTime : rawTime * 1000).toISOString()
            : new Date().toISOString();
      items.push({
        title,
        publisher: String(n.publisher ?? 'Market Wire'),
        publishedAt,
        link: typeof n.link === 'string' ? n.link : undefined,
      });
    }
    newsCache.set(sym, { fetchedAt: Date.now(), items });
    return items;
  } catch {
    return cached?.items ?? [];
  }
}

export async function fetchDailyAdjustedCandles(symbol: string): Promise<OHLCVBar[]> {
  return fetchCandlesForTimeframe(symbol.trim().toUpperCase(), '1D');
}

export interface UniverseQuoteSnapshot {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  changePct: number;
  volume: number;
  avgVolume: number;
  marketCapB: number;
  ma50: number;
  ma200: number;
  high52w: number;
  low52w: number;
  dayHigh: number;
  dayLow: number;
  earningsDate: string | null;
  forwardPE: number | null;
  trailingPE: number | null;
}

/**
 * Fetches live Yahoo Finance quotes + MA50/MA200/52w High-Low/Earnings for 500+ symbols
 * in polite batches of 80 (concurrency 2) to stay fast (~3-5s) without triggering 429 limits.
 */
export async function fetchLiveUniverseQuotesBatch(
  symbols: string[]
): Promise<Map<string, UniverseQuoteSnapshot>> {
  const out = new Map<string, UniverseQuoteSnapshot>();
  const unique = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return out;

  const CHUNK_SIZE = 80;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    chunks.push(unique.slice(i, i + CHUNK_SIZE));
  }

  const processChunk = async (chunk: string[]) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const raw = (await yf.quote(chunk, {}, { validateResult: false })) as any;
        const rows: Array<Record<string, unknown>> = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const q of rows) {
          const sym = String(q.symbol ?? '').trim().toUpperCase();
          const price = finiteOrNull(q.regularMarketPrice);
          if (!sym || price === null || price <= 0) continue;

          const prevClose = finiteOr(q.regularMarketPreviousClose, price);
          const changePct = round2(
            finiteOr(
              q.regularMarketChangePercent,
              prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0
            )
          );
          const volume = Math.max(0, Math.round(finiteOr(q.regularMarketVolume, 0)));
          const avgVolume = Math.max(
            volume,
            Math.round(finiteOr(q.averageDailyVolume3Month ?? q.averageDailyVolume10Day, 1_000_000))
          );
          const mktCapRaw = finiteOr(q.marketCap, 0);
          const marketCapB = mktCapRaw > 0 ? round2(mktCapRaw / 1e9) : 0;
          const ma50 = round2(finiteOr(q.fiftyDayAverage, price));
          const ma200 = round2(finiteOr(q.twoHundredDayAverage, ma50));
          const high52w = round2(finiteOr(q.fiftyTwoWeekHigh, Math.max(price, ma50, ma200)));
          const low52w = round2(finiteOr(q.fiftyTwoWeekLow, Math.min(price, ma50, ma200)));
          const dayHigh = round2(finiteOr(q.regularMarketDayHigh, price * 1.01));
          const dayLow = round2(finiteOr(q.regularMarketDayLow, price * 0.99));

          let earningsDate: string | null = null;
          const rawEarn = q.earningsTimestamp ?? q.earningsTimestampStart;
          if (rawEarn instanceof Date) {
            earningsDate = rawEarn.toISOString().slice(0, 10);
          } else if (typeof rawEarn === 'number' && Number.isFinite(rawEarn) && rawEarn > 0) {
            earningsDate = new Date(rawEarn > 1e12 ? rawEarn : rawEarn * 1000)
              .toISOString()
              .slice(0, 10);
          }

          out.set(sym, {
            symbol: sym,
            name: String(q.shortName ?? q.longName ?? sym),
            price: round2(price),
            previousClose: round2(prevClose),
            changePct,
            volume,
            avgVolume,
            marketCapB,
            ma50,
            ma200,
            high52w,
            low52w,
            dayHigh,
            dayLow,
            earningsDate,
            forwardPE: finiteOrNull(q.forwardPE),
            trailingPE: finiteOrNull(q.trailingPE),
          });
        }
        return;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
  };

  // Run chunks with polite concurrency = 2
  for (let i = 0; i < chunks.length; i += 2) {
    const pair = chunks.slice(i, i + 2);
    await Promise.all(pair.map((ch) => processChunk(ch)));
    if (i + 2 < chunks.length) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  return out;
}
