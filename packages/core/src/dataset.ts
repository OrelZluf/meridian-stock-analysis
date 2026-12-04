import type {
  AnalystConsensus,
  AnalystRevision,
  ConsensusLabel,
  FundamentalMetrics,
  OHLCVBar,
  RatingDistribution,
  Timeframe,
} from './types.js';

export interface SeedEquityRecord {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  sector: string;
  industry: string;
  marketCapB: number;
  basePrice: number;
  previousClose: number;
  avgVolume: number;
  volatility: number;
  trendBias: number; // positive = bullish drift, negative = bearish drift, near 0 = consolidating
  consensus: AnalystConsensus;
  fundamentals: FundamentalMetrics;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function hashSymbol(symbol: string): number {
  let h = 2166136261;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates realistic OHLCV candlestick history ending cleanly at the seed equity's basePrice.
 */
export function generateHistoricalCandles(
  equity: SeedEquityRecord,
  timeframe: Timeframe,
  count = 120
): OHLCVBar[] {
  const stepMs =
    timeframe === '15m'
      ? 15 * 60 * 1000
      : timeframe === '1h'
        ? 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;

  const scaleVol =
    timeframe === '15m'
      ? equity.volatility * 0.22
      : timeframe === '1h'
        ? equity.volatility * 0.45
        : equity.volatility;

  const scaleDrift =
    timeframe === '15m'
      ? equity.trendBias * 0.0005
      : timeframe === '1h'
        ? equity.trendBias * 0.0012
        : equity.trendBias * 0.0032;

  const rng = seededRandom(hashSymbol(`${equity.symbol}:${timeframe}`));
  const rawCloses: number[] = [100];

  for (let i = 1; i < count; i++) {
    const u1 = Math.max(1e-6, rng());
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    // Add slight mean reversion + directional bias in the final 45 bars
    const phaseBias = i > count - 45 ? scaleDrift * 1.45 : scaleDrift * 0.65;
    const pctMove = phaseBias + z * scaleVol;
    const next = Math.max(5, rawCloses[i - 1] * (1 + pctMove));
    rawCloses.push(next);
  }

  // Rescale path so final close matches equity.basePrice exactly
  const ratio = equity.basePrice / rawCloses[rawCloses.length - 1];
  const now = Date.now();
  const baseVolPerBar =
    timeframe === '15m'
      ? equity.avgVolume / 26
      : timeframe === '1h'
        ? equity.avgVolume / 6.5
        : equity.avgVolume;

  const bars: OHLCVBar[] = [];
  for (let i = 0; i < count; i++) {
    const close = Number((rawCloses[i] * ratio).toFixed(2));
    const prevClose = i === 0 ? close * (1 - scaleDrift) : bars[i - 1].close;
    const open = Number((prevClose * (1 + (rng() - 0.5) * scaleVol * 0.35)).toFixed(2));
    const wickUp = Math.abs(rng() * scaleVol * 0.9);
    const wickDown = Math.abs(rng() * scaleVol * 0.9);
    const high = Number((Math.max(open, close) * (1 + wickUp)).toFixed(2));
    const low = Number(Math.max(0.5, Math.min(open, close) * (1 - wickDown)).toFixed(2));
    const volMultiplier = 0.65 + rng() * 0.85 + (Math.abs(close - open) / Math.max(open, 1)) * 18;
    const volume = Math.round(baseVolPerBar * volMultiplier);

    bars.push({
      timestamp: new Date(now - (count - 1 - i) * stepMs).toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });
  }

  return bars;
}

function buildConsensus(params: {
  symbol: string;
  targetLow: number;
  targetMean: number;
  targetMedian: number;
  targetHigh: number;
  distribution: RatingDistribution;
  revisions: Omit<AnalystRevision, 'id' | 'symbol'>[];
}): AnalystConsensus {
  const { distribution } = params;
  const analystCount =
    distribution.strongBuy +
    distribution.buy +
    distribution.hold +
    distribution.underperform +
    distribution.sell;

  const weightedSum =
    distribution.strongBuy * 5 +
    distribution.buy * 4 +
    distribution.hold * 3 +
    distribution.underperform * 2 +
    distribution.sell * 1;
  const consensusScore = Number((weightedSum / Math.max(1, analystCount)).toFixed(2));

  let ratingLabel: ConsensusLabel = 'Hold';
  if (consensusScore >= 4.4) ratingLabel = 'Strong Buy';
  else if (consensusScore >= 3.6) ratingLabel = 'Buy';
  else if (consensusScore >= 2.6) ratingLabel = 'Hold';
  else if (consensusScore >= 1.8) ratingLabel = 'Underperform';
  else ratingLabel = 'Sell';

  const targetStdDev = Number(
    ((params.targetHigh - params.targetLow) / 3.8).toFixed(2)
  );

  const revisions: AnalystRevision[] = params.revisions.map((r, idx) => ({
    ...r,
    id: `${params.symbol.toLowerCase()}-rev-${idx + 1}`,
    symbol: params.symbol,
  }));

  const nowMs = Date.now();
  const classifyWindow = (days: number): 'up' | 'down' | 'mixed' | 'none' => {
    const cutoff = nowMs - days * 86400 * 1000;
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
  };

  return {
    symbol: params.symbol,
    analystCount,
    ratingLabel,
    consensusScore,
    targetLow: params.targetLow,
    targetMean: params.targetMean,
    targetMedian: params.targetMedian,
    targetHigh: params.targetHigh,
    targetStdDev,
    distribution,
    revisions,
    lastUpdatedAt: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    revisionDirection7d: classifyWindow(7),
    revisionDirection14d: classifyWindow(14),
    revisionDirection30d: classifyWindow(30),
    recentRevisionCount30d: revisions.filter(
      (r) => new Date(r.publishedAt).getTime() >= nowMs - 30 * 86400 * 1000
    ).length,
  };
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

export const SEED_EQUITIES: SeedEquityRecord[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Semiconductors',
    marketCapB: 3120,
    basePrice: 127.85,
    previousClose: 125.10,
    avgVolume: 285_000_000,
    volatility: 0.024,
    trendBias: 0.9,
    consensus: buildConsensus({
      symbol: 'NVDA',
      targetLow: 115,
      targetMean: 162.5,
      targetMedian: 165,
      targetHigh: 210,
      distribution: { strongBuy: 34, buy: 19, hold: 4, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Goldman Sachs', analystName: 'Toshiya Hari', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 150, newTarget: 175, publishedAt: daysAgo(2) },
        { firm: 'Morgan Stanley', analystName: 'Joseph Moore', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 160, newTarget: 168, publishedAt: daysAgo(5) },
        { firm: 'Bernstein', analystName: 'Stacy Rasgon', action: 'Target Raised', rating: 'Buy', previousTarget: 155, newTarget: 170, publishedAt: daysAgo(11) },
        { firm: 'JPMorgan', analystName: 'Harlan Sur', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 155, newTarget: 155, publishedAt: daysAgo(19) },
      ],
    }),
    fundamentals: {
      symbol: 'NVDA',
      valuation: { trailingPE: 49.8, forwardPE: 31.4, pegRatio: 1.18, priceToSales: 26.4, evToEbitda: 39.2, dividendYieldPct: 0.03 },
      solvencyAndGrowth: { netDebtToEquity: -0.34, currentRatio: 4.18, operatingCashFlowB: 62.4, fcfYieldPct: 1.92, yoyRevenueGrowthPct: 93.6, qoqEpsGrowthPct: 19.4, grossMarginPct: 74.6, operatingMarginPct: 62.1 },
      catalystLog: {
        quarter: 'Q3 FY26',
        reportDate: '2026-11-19',
        epsActual: 0.89,
        epsEstimate: 0.81,
        epsSurprisePct: 9.88,
        revenueActualB: 38.2,
        revenueEstimateB: 35.9,
        revenueSurprisePct: 6.41,
        nextEarningsDate: '2027-02-24',
        highlights: 'Blackwell rack-scale shipments exceeded supply forecast; Data Center revenue up 112% YoY.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['Industry-leading 74.6% gross margin and net-cash balance sheet', 'Sustained hyperscaler AI capex visibility through 2027', 'CUDA software moat preserving pricing power'],
        riskFlags: ['Customer concentration among top-4 cloud hyperscalers', 'Elevated 26.4x price-to-sales multiple leaves low margin for execution slips'],
      },
      lastFilingDate: '2026-11-22',
      ttlHours: 24,
    },
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Software - Infrastructure',
    marketCapB: 3180,
    basePrice: 428.40,
    previousClose: 424.90,
    avgVolume: 21_400_000,
    volatility: 0.014,
    trendBias: 0.55,
    consensus: buildConsensus({
      symbol: 'MSFT',
      targetLow: 420,
      targetMean: 505.0,
      targetMedian: 500.0,
      targetHigh: 560,
      distribution: { strongBuy: 29, buy: 17, hold: 3, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Evercore ISI', analystName: 'Kirk Materne', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 495, newTarget: 520, publishedAt: daysAgo(4) },
        { firm: 'Wedbush', analystName: 'Dan Ives', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 550, newTarget: 550, publishedAt: daysAgo(9) },
        { firm: 'Jefferies', analystName: 'Brent Thill', action: 'Target Raised', rating: 'Buy', previousTarget: 500, newTarget: 515, publishedAt: daysAgo(16) },
      ],
    }),
    fundamentals: {
      symbol: 'MSFT',
      valuation: { trailingPE: 34.9, forwardPE: 29.8, pegRatio: 2.04, priceToSales: 12.6, evToEbitda: 23.4, dividendYieldPct: 0.78 },
      solvencyAndGrowth: { netDebtToEquity: -0.05, currentRatio: 1.32, operatingCashFlowB: 124.8, fcfYieldPct: 2.41, yoyRevenueGrowthPct: 16.1, qoqEpsGrowthPct: 10.2, grossMarginPct: 69.8, operatingMarginPct: 45.2 },
      catalystLog: {
        quarter: 'Q1 FY27',
        reportDate: '2026-10-29',
        epsActual: 3.38,
        epsEstimate: 3.16,
        epsSurprisePct: 6.96,
        revenueActualB: 67.4,
        revenueEstimateB: 65.8,
        revenueSurprisePct: 2.43,
        nextEarningsDate: '2027-01-28',
        highlights: 'Azure growth re-accelerated to 34% constant currency with 12 pts AI services contribution.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['Recurring enterprise cloud and M365 seat durability', '45.2% operating margin with AAA credit profile'],
        riskFlags: ['Heavy AI data center capex weighing near-term free cash flow conversion'],
      },
      lastFilingDate: '2026-10-30',
      ttlHours: 24,
    },
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Consumer Electronics',
    marketCapB: 3490,
    basePrice: 231.20,
    previousClose: 232.05,
    avgVolume: 48_200_000,
    volatility: 0.013,
    trendBias: 0.12,
    consensus: buildConsensus({
      symbol: 'AAPL',
      targetLow: 188,
      targetMean: 242.0,
      targetMedian: 245.0,
      targetHigh: 275,
      distribution: { strongBuy: 14, buy: 15, hold: 11, underperform: 2, sell: 1 },
      revisions: [
        { firm: 'BofA Securities', analystName: 'Wamsi Mohan', action: 'Reiterated', rating: 'Buy', previousTarget: 256, newTarget: 256, publishedAt: daysAgo(6) },
        { firm: 'Barclays', analystName: 'Tim Long', action: 'Target Lowered', rating: 'Underperform', previousTarget: 196, newTarget: 188, publishedAt: daysAgo(12) },
        { firm: 'Citi', analystName: 'Atif Malik', action: 'Reiterated', rating: 'Buy', previousTarget: 255, newTarget: 255, publishedAt: daysAgo(21) },
      ],
    }),
    fundamentals: {
      symbol: 'AAPL',
      valuation: { trailingPE: 33.4, forwardPE: 29.6, pegRatio: 2.45, priceToSales: 8.9, evToEbitda: 25.1, dividendYieldPct: 0.44 },
      solvencyAndGrowth: { netDebtToEquity: 0.62, currentRatio: 0.96, operatingCashFlowB: 118.2, fcfYieldPct: 3.12, yoyRevenueGrowthPct: 6.4, qoqEpsGrowthPct: 7.8, grossMarginPct: 46.5, operatingMarginPct: 31.8 },
      catalystLog: {
        quarter: 'Q4 FY26',
        reportDate: '2026-10-31',
        epsActual: 1.68,
        epsEstimate: 1.61,
        epsSurprisePct: 4.35,
        revenueActualB: 96.8,
        revenueEstimateB: 95.3,
        revenueSurprisePct: 1.57,
        nextEarningsDate: '2027-01-30',
        highlights: 'Services hit record $26.1B quarterly run rate (+13% YoY); Greater China stabilized.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['High-margin Services mix expanding gross margin above 46%', 'Massive $110B buyback authorization supporting EPS floor'],
        riskFlags: ['Trading within 4.7% of mean consensus target with modest single-digit revenue growth', 'Regulatory scrutiny on App Store fee structure'],
      },
      lastFilingDate: '2026-11-01',
      ttlHours: 24,
    },
  },
  {
    symbol: 'AMZN',
    name: 'Amazon.com, Inc.',
    exchange: 'NASDAQ',
    sector: 'Consumer Cyclical',
    industry: 'Internet Retail & Cloud',
    marketCapB: 2210,
    basePrice: 210.45,
    previousClose: 207.80,
    avgVolume: 41_500_000,
    volatility: 0.018,
    trendBias: 0.75,
    consensus: buildConsensus({
      symbol: 'AMZN',
      targetLow: 200,
      targetMean: 252.0,
      targetMedian: 250.0,
      targetHigh: 285,
      distribution: { strongBuy: 36, buy: 16, hold: 2, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'JPMorgan', analystName: 'Doug Anmuth', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 240, newTarget: 260, publishedAt: daysAgo(3) },
        { firm: 'Goldman Sachs', analystName: 'Eric Sheridan', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 235, newTarget: 255, publishedAt: daysAgo(8) },
        { firm: 'Morgan Stanley', analystName: 'Brian Nowak', action: 'Reiterated', rating: 'Buy', previousTarget: 245, newTarget: 245, publishedAt: daysAgo(15) },
      ],
    }),
    fundamentals: {
      symbol: 'AMZN',
      valuation: { trailingPE: 41.2, forwardPE: 32.1, pegRatio: 1.52, priceToSales: 3.55, evToEbitda: 17.8, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.08, currentRatio: 1.12, operatingCashFlowB: 112.7, fcfYieldPct: 2.38, yoyRevenueGrowthPct: 11.4, qoqEpsGrowthPct: 18.2, grossMarginPct: 48.9, operatingMarginPct: 11.2 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-30',
        epsActual: 1.49,
        epsEstimate: 1.24,
        epsSurprisePct: 20.16,
        revenueActualB: 161.4,
        revenueEstimateB: 158.9,
        revenueSurprisePct: 1.57,
        nextEarningsDate: '2027-02-04',
        highlights: 'AWS operating margin reached record 38.2%; North America retail regionalization boosted fulfillment efficiency.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['Dual profit engines: AWS cloud acceleration + high-margin Advertising ($55B+ run rate)', 'Structural North America retail margin expansion'],
        riskFlags: ['Elevated 2027 infrastructure capital outlay ($80B+ guided)'],
      },
      lastFilingDate: '2026-11-01',
      ttlHours: 24,
    },
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet Inc.',
    exchange: 'NASDAQ',
    sector: 'Communication Services',
    industry: 'Interactive Media & Cloud',
    marketCapB: 2140,
    basePrice: 174.60,
    previousClose: 173.15,
    avgVolume: 26_800_000,
    volatility: 0.017,
    trendBias: 0.45,
    consensus: buildConsensus({
      symbol: 'GOOGL',
      targetLow: 170,
      targetMean: 214.0,
      targetMedian: 215.0,
      targetHigh: 240,
      distribution: { strongBuy: 27, buy: 14, hold: 7, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'BofA Securities', analystName: 'Justin Post', action: 'Target Raised', rating: 'Buy', previousTarget: 206, newTarget: 218, publishedAt: daysAgo(5) },
        { firm: 'Bernstein', analystName: 'Mark Shmulik', action: 'Reiterated', rating: 'Buy', previousTarget: 210, newTarget: 210, publishedAt: daysAgo(13) },
      ],
    }),
    fundamentals: {
      symbol: 'GOOGL',
      valuation: { trailingPE: 22.8, forwardPE: 19.6, pegRatio: 1.26, priceToSales: 6.2, evToEbitda: 15.9, dividendYieldPct: 0.46 },
      solvencyAndGrowth: { netDebtToEquity: -0.27, currentRatio: 1.98, operatingCashFlowB: 109.5, fcfYieldPct: 3.18, yoyRevenueGrowthPct: 14.8, qoqEpsGrowthPct: 16.5, grossMarginPct: 58.2, operatingMarginPct: 32.4 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-28',
        epsActual: 2.18,
        epsEstimate: 1.94,
        epsSurprisePct: 12.37,
        revenueActualB: 89.7,
        revenueEstimateB: 87.2,
        revenueSurprisePct: 2.87,
        nextEarningsDate: '2027-02-02',
        highlights: 'Google Cloud surged 35% YoY with 17.4% operating margin; AI Overviews improved commercial query monetization.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['Lowest forward P/E (19.6x) among mega-cap AI hyperscalers', 'Fortress net cash balance sheet ($82B+) and rapid Cloud margin inflection'],
        riskFlags: ['Ongoing DOJ antitrust remedies overhang on distribution agreements'],
      },
      lastFilingDate: '2026-10-29',
      ttlHours: 24,
    },
  },
  {
    symbol: 'META',
    name: 'Meta Platforms, Inc.',
    exchange: 'NASDAQ',
    sector: 'Communication Services',
    industry: 'Social Media & AI',
    marketCapB: 1510,
    basePrice: 598.20,
    previousClose: 592.40,
    avgVolume: 14_200_000,
    volatility: 0.02,
    trendBias: 0.7,
    consensus: buildConsensus({
      symbol: 'META',
      targetLow: 520,
      targetMean: 678.0,
      targetMedian: 680.0,
      targetHigh: 760,
      distribution: { strongBuy: 31, buy: 15, hold: 5, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'Goldman Sachs', analystName: 'Eric Sheridan', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 650, newTarget: 690, publishedAt: daysAgo(4) },
        { firm: 'Evercore ISI', analystName: 'Mark Mahaney', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 700, newTarget: 700, publishedAt: daysAgo(10) },
      ],
    }),
    fundamentals: {
      symbol: 'META',
      valuation: { trailingPE: 27.6, forwardPE: 23.4, pegRatio: 1.38, priceToSales: 9.6, evToEbitda: 17.2, dividendYieldPct: 0.34 },
      solvencyAndGrowth: { netDebtToEquity: -0.19, currentRatio: 2.64, operatingCashFlowB: 84.1, fcfYieldPct: 3.45, yoyRevenueGrowthPct: 19.2, qoqEpsGrowthPct: 14.8, grossMarginPct: 81.4, operatingMarginPct: 42.6 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-29',
        epsActual: 6.14,
        epsEstimate: 5.58,
        epsSurprisePct: 10.04,
        revenueActualB: 41.2,
        revenueEstimateB: 40.3,
        revenueSurprisePct: 2.23,
        nextEarningsDate: '2027-01-29',
        highlights: 'AI-driven ad ranking lifted average price per ad +11% YoY; 3.31B daily active people across Family of Apps.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['81.4% gross margin with industry-best ad targeting ROI', 'Strong free cash flow funding AI compute and shareholder returns'],
        riskFlags: ['Reality Labs operating losses remain above $16B annualized'],
      },
      lastFilingDate: '2026-10-30',
      ttlHours: 24,
    },
  },
  {
    symbol: 'TSLA',
    name: 'Tesla, Inc.',
    exchange: 'NASDAQ',
    sector: 'Consumer Cyclical',
    industry: 'Auto Manufacturers & Robotics',
    marketCapB: 1080,
    basePrice: 342.75,
    previousClose: 348.20,
    avgVolume: 82_000_000,
    volatility: 0.036,
    trendBias: -0.45,
    consensus: buildConsensus({
      symbol: 'TSLA',
      targetLow: 135,
      targetMean: 268.0,
      targetMedian: 275.0,
      targetHigh: 410,
      distribution: { strongBuy: 9, buy: 8, hold: 14, underperform: 7, sell: 6 },
      revisions: [
        { firm: 'JPMorgan', analystName: 'Ryan Brinkman', action: 'Reiterated', rating: 'Sell', previousTarget: 135, newTarget: 135, publishedAt: daysAgo(3) },
        { firm: 'Wedbush', analystName: 'Dan Ives', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 375, newTarget: 410, publishedAt: daysAgo(6) },
        { firm: 'Wells Fargo', analystName: 'Colin Langan', action: 'Target Lowered', rating: 'Underperform', previousTarget: 155, newTarget: 140, publishedAt: daysAgo(14) },
      ],
    }),
    fundamentals: {
      symbol: 'TSLA',
      valuation: { trailingPE: 92.4, forwardPE: 74.5, pegRatio: 3.95, priceToSales: 11.1, evToEbitda: 61.2, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.29, currentRatio: 1.84, operatingCashFlowB: 14.9, fcfYieldPct: 0.48, yoyRevenueGrowthPct: 7.8, qoqEpsGrowthPct: -4.2, grossMarginPct: 19.4, operatingMarginPct: 9.8 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-22',
        epsActual: 0.71,
        epsEstimate: 0.64,
        epsSurprisePct: 10.94,
        revenueActualB: 25.8,
        revenueEstimateB: 25.4,
        revenueSurprisePct: 1.57,
        nextEarningsDate: '2027-01-27',
        highlights: 'Energy Storage gross margin topped 30.5%; automotive ex-credits margin stabilized at 17.1%.',
      },
      scorecard: {
        overallGrade: 'B-',
        strengths: ['Rapidly scaling Megapack energy storage division', 'Optionality in FSD autonomy and humanoid robotics'],
        riskFlags: ['Trades 21.8% above mean Wall Street consensus target', 'Wide target dispersion ($135–$410) reflects high valuation sensitivity'],
      },
      lastFilingDate: '2026-10-24',
      ttlHours: 24,
    },
  },
  {
    symbol: 'AMD',
    name: 'Advanced Micro Devices, Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Semiconductors',
    marketCapB: 224,
    basePrice: 138.40,
    previousClose: 136.95,
    avgVolume: 44_100_000,
    volatility: 0.025,
    trendBias: -0.15,
    consensus: buildConsensus({
      symbol: 'AMD',
      targetLow: 140,
      targetMean: 186.0,
      targetMedian: 185.0,
      targetHigh: 230,
      distribution: { strongBuy: 22, buy: 14, hold: 7, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Citi', analystName: 'Christopher Danely', action: 'Target Raised', rating: 'Buy', previousTarget: 175, newTarget: 190, publishedAt: daysAgo(3) },
        { firm: 'Morgan Stanley', analystName: 'Joseph Moore', action: 'Reiterated', rating: 'Hold', previousTarget: 165, newTarget: 165, publishedAt: daysAgo(12) },
      ],
    }),
    fundamentals: {
      symbol: 'AMD',
      valuation: { trailingPE: 44.2, forwardPE: 27.1, pegRatio: 1.12, priceToSales: 8.8, evToEbitda: 31.4, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.06, currentRatio: 2.41, operatingCashFlowB: 4.8, fcfYieldPct: 1.78, yoyRevenueGrowthPct: 18.4, qoqEpsGrowthPct: 24.1, grossMarginPct: 53.6, operatingMarginPct: 22.8 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-28',
        epsActual: 0.94,
        epsEstimate: 0.92,
        epsSurprisePct: 2.17,
        revenueActualB: 6.9,
        revenueEstimateB: 6.78,
        revenueSurprisePct: 1.77,
        nextEarningsDate: '2027-02-02',
        highlights: 'Data Center revenue surged 118% YoY driven by EPYC Turin server share gains and MI325X accelerators.',
      },
      scorecard: {
        overallGrade: 'B+',
        strengths: ['Substantial 34.4% implied upside to Wall Street mean target', 'Consistent server CPU market share capture against legacy incumbents'],
        riskFlags: ['Embedded and Gaming segments still normalizing from cyclical trough'],
      },
      lastFilingDate: '2026-10-30',
      ttlHours: 24,
    },
  },
  {
    symbol: 'AVGO',
    name: 'Broadcom Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Semiconductors & Infrastructure Software',
    marketCapB: 842,
    basePrice: 179.90,
    previousClose: 177.20,
    avgVolume: 28_600_000,
    volatility: 0.022,
    trendBias: 0.8,
    consensus: buildConsensus({
      symbol: 'AVGO',
      targetLow: 168,
      targetMean: 212.5,
      targetMedian: 215.0,
      targetHigh: 245,
      distribution: { strongBuy: 26, buy: 9, hold: 3, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'JPMorgan', analystName: 'Harlan Sur', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 205, newTarget: 225, publishedAt: daysAgo(2) },
        { firm: 'Bernstein', analystName: 'Stacy Rasgon', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 215, newTarget: 215, publishedAt: daysAgo(9) },
      ],
    }),
    fundamentals: {
      symbol: 'AVGO',
      valuation: { trailingPE: 46.1, forwardPE: 28.4, pegRatio: 1.44, priceToSales: 15.8, evToEbitda: 28.9, dividendYieldPct: 1.24 },
      solvencyAndGrowth: { netDebtToEquity: 0.89, currentRatio: 1.18, operatingCashFlowB: 22.1, fcfYieldPct: 2.54, yoyRevenueGrowthPct: 44.2, qoqEpsGrowthPct: 15.8, grossMarginPct: 76.4, operatingMarginPct: 58.6 },
      catalystLog: {
        quarter: 'Q3 FY26',
        reportDate: '2026-09-05',
        epsActual: 1.28,
        epsEstimate: 1.21,
        epsSurprisePct: 5.79,
        revenueActualB: 13.4,
        revenueEstimateB: 13.0,
        revenueSurprisePct: 3.08,
        nextEarningsDate: '2026-12-10',
        highlights: 'Custom AI XPU ASICs and Ethernet AI fabric grew 3x YoY; VMware Cloud Foundation ARR ahead of plan.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['Dominant custom AI silicon franchise across top cloud providers', 'VMware integration driving 76%+ consolidated gross margins'],
        riskFlags: ['Elevated post-acquisition leverage (0.89x net D/E) though rapidly deleveraging'],
      },
      lastFilingDate: '2026-09-12',
      ttlHours: 24,
    },
  },
  {
    symbol: 'LLY',
    name: 'Eli Lilly and Company',
    exchange: 'NYSE',
    sector: 'Healthcare',
    industry: 'Biopharmaceuticals',
    marketCapB: 785,
    basePrice: 824.50,
    previousClose: 816.10,
    avgVolume: 3_450_000,
    volatility: 0.019,
    trendBias: 0.35,
    consensus: buildConsensus({
      symbol: 'LLY',
      targetLow: 780,
      targetMean: 1015.0,
      targetMedian: 1020.0,
      targetHigh: 1150,
      distribution: { strongBuy: 19, buy: 7, hold: 4, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Goldman Sachs', analystName: 'Chris Shibutani', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 985, newTarget: 1040, publishedAt: daysAgo(5) },
        { firm: 'Jefferies', analystName: 'Akash Tewari', action: 'Reiterated', rating: 'Buy', previousTarget: 1025, newTarget: 1025, publishedAt: daysAgo(17) },
      ],
    }),
    fundamentals: {
      symbol: 'LLY',
      valuation: { trailingPE: 68.2, forwardPE: 36.8, pegRatio: 1.15, priceToSales: 18.2, evToEbitda: 44.1, dividendYieldPct: 0.64 },
      solvencyAndGrowth: { netDebtToEquity: 1.65, currentRatio: 1.38, operatingCashFlowB: 10.6, fcfYieldPct: 0.89, yoyRevenueGrowthPct: 36.4, qoqEpsGrowthPct: 42.1, grossMarginPct: 81.2, operatingMarginPct: 36.5 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-30',
        epsActual: 4.12,
        epsEstimate: 3.88,
        epsSurprisePct: 6.19,
        revenueActualB: 12.1,
        revenueEstimateB: 11.8,
        revenueSurprisePct: 2.54,
        nextEarningsDate: '2027-02-05',
        highlights: 'Mounjaro and Zepbound combined run rate surpassed $22B annualized with new fill-finish capacity online.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['Category-defining incretin GLP-1 pipeline with multi-year patent runway', '23.1% upside to institutional mean price target'],
        riskFlags: ['Premium forward multiple (36.8x) sensitive to manufacturing ramp timelines and pricing policy'],
      },
      lastFilingDate: '2026-11-02',
      ttlHours: 24,
    },
  },
  {
    symbol: 'UNH',
    name: 'UnitedHealth Group Incorporated',
    exchange: 'NYSE',
    sector: 'Healthcare',
    industry: 'Managed Healthcare',
    marketCapB: 506,
    basePrice: 548.90,
    previousClose: 553.40,
    avgVolume: 4_120_000,
    volatility: 0.015,
    trendBias: -0.35,
    consensus: buildConsensus({
      symbol: 'UNH',
      targetLow: 560,
      targetMean: 642.0,
      targetMedian: 645.0,
      targetHigh: 695,
      distribution: { strongBuy: 17, buy: 9, hold: 2, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Morgan Stanley', analystName: 'Erin Wright', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 645, newTarget: 645, publishedAt: daysAgo(6) },
        { firm: 'Barclays', analystName: 'Andrew Mok', action: 'Target Lowered', rating: 'Buy', previousTarget: 660, newTarget: 635, publishedAt: daysAgo(15) },
      ],
    }),
    fundamentals: {
      symbol: 'UNH',
      valuation: { trailingPE: 21.4, forwardPE: 18.2, pegRatio: 1.54, priceToSales: 1.29, evToEbitda: 14.2, dividendYieldPct: 1.54 },
      solvencyAndGrowth: { netDebtToEquity: 0.44, currentRatio: 0.89, operatingCashFlowB: 28.4, fcfYieldPct: 4.92, yoyRevenueGrowthPct: 9.1, qoqEpsGrowthPct: 6.4, grossMarginPct: 22.8, operatingMarginPct: 8.4 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-15',
        epsActual: 7.21,
        epsEstimate: 7.04,
        epsSurprisePct: 2.41,
        revenueActualB: 101.2,
        revenueEstimateB: 99.6,
        revenueSurprisePct: 1.61,
        nextEarningsDate: '2027-01-15',
        highlights: 'Optum Health value-based care enrollment rose 14%; medical loss ratio ticked up 60bps to 85.2%.',
      },
      scorecard: {
        overallGrade: 'B+',
        strengths: ['Defensive 4.9% FCF yield with 17% discount to consensus target', 'Vertically integrated Optum analytics and pharmacy ecosystem'],
        riskFlags: ['Elevated Medicare Advantage utilization pressure on medical care ratio'],
      },
      lastFilingDate: '2026-10-18',
      ttlHours: 24,
    },
  },
  {
    symbol: 'JPM',
    name: 'JPMorgan Chase & Co.',
    exchange: 'NYSE',
    sector: 'Financial Services',
    industry: 'Diversified Banks',
    marketCapB: 678,
    basePrice: 241.30,
    previousClose: 239.40,
    avgVolume: 9_800_000,
    volatility: 0.013,
    trendBias: 0.6,
    consensus: buildConsensus({
      symbol: 'JPM',
      targetLow: 215,
      targetMean: 256.0,
      targetMedian: 258.0,
      targetHigh: 285,
      distribution: { strongBuy: 12, buy: 10, hold: 7, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'BofA Securities', analystName: 'Ebrahim Poonawala', action: 'Target Raised', rating: 'Buy', previousTarget: 250, newTarget: 268, publishedAt: daysAgo(4) },
        { firm: 'Wells Fargo', analystName: 'Mike Mayo', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 270, newTarget: 270, publishedAt: daysAgo(13) },
      ],
    }),
    fundamentals: {
      symbol: 'JPM',
      valuation: { trailingPE: 13.4, forwardPE: 13.8, pegRatio: 1.85, priceToSales: 3.92, evToEbitda: null, dividendYieldPct: 2.08 },
      solvencyAndGrowth: { netDebtToEquity: 0.92, currentRatio: 1.15, operatingCashFlowB: 42.1, fcfYieldPct: 5.8, yoyRevenueGrowthPct: 7.4, qoqEpsGrowthPct: 5.1, grossMarginPct: 61.5, operatingMarginPct: 40.2 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-11',
        epsActual: 4.44,
        epsEstimate: 4.02,
        epsSurprisePct: 10.45,
        revenueActualB: 43.3,
        revenueEstimateB: 41.8,
        revenueSurprisePct: 3.59,
        nextEarningsDate: '2027-01-14',
        highlights: 'Investment banking fees surged 31% YoY; CET1 ratio strengthened to 15.3%.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['Best-in-class 19% ROTCE and fortress 15.3% CET1 capital buffer', 'Capital markets advisory rebound offsetting NII normalization'],
        riskFlags: ['Net interest income sensitivity to potential Federal Reserve rate cuts'],
      },
      lastFilingDate: '2026-10-15',
      ttlHours: 24,
    },
  },
  {
    symbol: 'V',
    name: 'Visa Inc.',
    exchange: 'NYSE',
    sector: 'Financial Services',
    industry: 'Credit Services & Payments',
    marketCapB: 612,
    basePrice: 308.60,
    previousClose: 307.10,
    avgVolume: 6_400_000,
    volatility: 0.011,
    trendBias: 0.5,
    consensus: buildConsensus({
      symbol: 'V',
      targetLow: 295,
      targetMean: 344.0,
      targetMedian: 345.0,
      targetHigh: 375,
      distribution: { strongBuy: 21, buy: 12, hold: 5, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'Evercore ISI', analystName: 'Adam Frisch', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 335, newTarget: 355, publishedAt: daysAgo(7) },
      ],
    }),
    fundamentals: {
      symbol: 'V',
      valuation: { trailingPE: 30.8, forwardPE: 26.4, pegRatio: 2.02, priceToSales: 16.9, evToEbitda: 24.5, dividendYieldPct: 0.77 },
      solvencyAndGrowth: { netDebtToEquity: 0.14, currentRatio: 1.42, operatingCashFlowB: 20.6, fcfYieldPct: 3.21, yoyRevenueGrowthPct: 11.8, qoqEpsGrowthPct: 12.6, grossMarginPct: 97.8, operatingMarginPct: 66.9 },
      catalystLog: {
        quarter: 'Q4 FY26',
        reportDate: '2026-10-29',
        epsActual: 2.74,
        epsEstimate: 2.61,
        epsSurprisePct: 4.98,
        revenueActualB: 9.7,
        revenueEstimateB: 9.5,
        revenueSurprisePct: 2.11,
        nextEarningsDate: '2027-01-29',
        highlights: 'Cross-border payment volume rose 13% constant dollars; Value-Added Services climbed 22%.',
      },
      scorecard: {
        overallGrade: 'A',
        strengths: ['66.9% operating margin toll-booth economics across global payments', 'Secular cash-to-digital and B2B payment rails tailwind'],
        riskFlags: ['US debit network antitrust litigation monitoring'],
      },
      lastFilingDate: '2026-11-01',
      ttlHours: 24,
    },
  },
  {
    symbol: 'COST',
    name: 'Costco Wholesale Corporation',
    exchange: 'NASDAQ',
    sector: 'Consumer Defensive',
    industry: 'Discount Stores',
    marketCapB: 422,
    basePrice: 952.10,
    previousClose: 956.80,
    avgVolume: 1_950_000,
    volatility: 0.012,
    trendBias: 0.25,
    consensus: buildConsensus({
      symbol: 'COST',
      targetLow: 800,
      targetMean: 912.0,
      targetMedian: 920.0,
      targetHigh: 1020,
      distribution: { strongBuy: 11, buy: 10, hold: 12, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'Jefferies', analystName: 'Corey Tarlowe', action: 'Target Raised', rating: 'Buy', previousTarget: 960, newTarget: 1005, publishedAt: daysAgo(10) },
        { firm: 'Barclays', analystName: 'Seth Sigman', action: 'Reiterated', rating: 'Hold', previousTarget: 850, newTarget: 850, publishedAt: daysAgo(22) },
      ],
    }),
    fundamentals: {
      symbol: 'COST',
      valuation: { trailingPE: 56.8, forwardPE: 50.4, pegRatio: 4.85, priceToSales: 1.64, evToEbitda: 35.8, dividendYieldPct: 0.49 },
      solvencyAndGrowth: { netDebtToEquity: -0.22, currentRatio: 1.02, operatingCashFlowB: 11.4, fcfYieldPct: 1.62, yoyRevenueGrowthPct: 7.2, qoqEpsGrowthPct: 9.4, grossMarginPct: 12.6, operatingMarginPct: 3.7 },
      catalystLog: {
        quarter: 'Q4 FY26',
        reportDate: '2026-09-26',
        epsActual: 5.31,
        epsEstimate: 5.12,
        epsSurprisePct: 3.71,
        revenueActualB: 80.2,
        revenueEstimateB: 79.8,
        revenueSurprisePct: 0.50,
        nextEarningsDate: '2026-12-12',
        highlights: 'North America membership renewal rate held at 92.9%; e-commerce comp sales grew 19%.',
      },
      scorecard: {
        overallGrade: 'B+',
        strengths: ['93% membership renewal moat with fee increase flowing directly to operating income', 'Net-cash balance sheet and steady international warehouse expansion'],
        riskFlags: ['Stretched 50.4x forward P/E trades above Wall Street mean target ($912)'],
      },
      lastFilingDate: '2026-10-08',
      ttlHours: 24,
    },
  },
  {
    symbol: 'NFLX',
    name: 'Netflix, Inc.',
    exchange: 'NASDAQ',
    sector: 'Communication Services',
    industry: 'Entertainment Streaming',
    marketCapB: 382,
    basePrice: 892.40,
    previousClose: 884.10,
    avgVolume: 3_620_000,
    volatility: 0.02,
    trendBias: 0.85,
    consensus: buildConsensus({
      symbol: 'NFLX',
      targetLow: 680,
      targetMean: 945.0,
      targetMedian: 950.0,
      targetHigh: 1080,
      distribution: { strongBuy: 19, buy: 12, hold: 11, underperform: 2, sell: 1 },
      revisions: [
        { firm: 'Goldman Sachs', analystName: 'Eric Sheridan', action: 'Upgrade', rating: 'Buy', previousTarget: 850, newTarget: 970, publishedAt: daysAgo(4) },
        { firm: 'JPMorgan', analystName: 'Doug Anmuth', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 920, newTarget: 1010, publishedAt: daysAgo(11) },
      ],
    }),
    fundamentals: {
      symbol: 'NFLX',
      valuation: { trailingPE: 45.1, forwardPE: 36.2, pegRatio: 1.62, priceToSales: 9.8, evToEbitda: 31.2, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: 0.25, currentRatio: 1.18, operatingCashFlowB: 7.9, fcfYieldPct: 1.98, yoyRevenueGrowthPct: 15.2, qoqEpsGrowthPct: 21.4, grossMarginPct: 46.2, operatingMarginPct: 28.4 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-17',
        epsActual: 5.48,
        epsEstimate: 5.14,
        epsSurprisePct: 6.61,
        revenueActualB: 9.9,
        revenueEstimateB: 9.78,
        revenueSurprisePct: 1.23,
        nextEarningsDate: '2027-01-21',
        highlights: 'Ad-tier membership surged 35% QoQ; live sports events drove record engagement.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['Operating margin expanded 600bps YoY to 28.4%', 'Global scale advantage with rising ad-tier monetization'],
        riskFlags: ['Momentum approaching upper Bollinger channel; premium 36x forward multiple'],
      },
      lastFilingDate: '2026-10-21',
      ttlHours: 24,
    },
  },
  {
    symbol: 'CRM',
    name: 'Salesforce, Inc.',
    exchange: 'NYSE',
    sector: 'Technology',
    industry: 'Software - Application',
    marketCapB: 318,
    basePrice: 332.15,
    previousClose: 329.80,
    avgVolume: 5_850_000,
    volatility: 0.019,
    trendBias: 0.5,
    consensus: buildConsensus({
      symbol: 'CRM',
      targetLow: 290,
      targetMean: 392.0,
      targetMedian: 395.0,
      targetHigh: 440,
      distribution: { strongBuy: 22, buy: 13, hold: 8, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'Wedbush', analystName: 'Dan Ives', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 375, newTarget: 425, publishedAt: daysAgo(2) },
        { firm: 'Morgan Stanley', analystName: 'Keith Weiss', action: 'Reiterated', rating: 'Strong Buy', previousTarget: 400, newTarget: 400, publishedAt: daysAgo(9) },
      ],
    }),
    fundamentals: {
      symbol: 'CRM',
      valuation: { trailingPE: 38.4, forwardPE: 28.9, pegRatio: 1.72, priceToSales: 8.4, evToEbitda: 23.6, dividendYieldPct: 0.48 },
      solvencyAndGrowth: { netDebtToEquity: -0.06, currentRatio: 1.08, operatingCashFlowB: 12.6, fcfYieldPct: 3.74, yoyRevenueGrowthPct: 9.2, qoqEpsGrowthPct: 14.1, grossMarginPct: 76.8, operatingMarginPct: 32.8 },
      catalystLog: {
        quarter: 'Q3 FY27',
        reportDate: '2026-12-01',
        epsActual: 2.52,
        epsEstimate: 2.41,
        epsSurprisePct: 4.56,
        revenueActualB: 9.52,
        revenueEstimateB: 9.38,
        revenueSurprisePct: 1.49,
        nextEarningsDate: '2027-02-26',
        highlights: 'Agentforce autonomous enterprise AI deals doubled sequentially; cRPO grew 11% constant currency.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['3.74% FCF yield with disciplined 32.8% non-GAAP operating margin', '18.0% spread upside supported by Agentforce enterprise cycle'],
        riskFlags: ['Core seat-based SaaS expansion remains single-digit in legacy clouds'],
      },
      lastFilingDate: '2026-12-02',
      ttlHours: 24,
    },
  },
  {
    symbol: 'PLTR',
    name: 'Palantir Technologies Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'AI & Data Platforms',
    marketCapB: 152,
    basePrice: 67.40,
    previousClose: 68.85,
    avgVolume: 74_000_000,
    volatility: 0.038,
    trendBias: 0.95,
    consensus: buildConsensus({
      symbol: 'PLTR',
      targetLow: 28,
      targetMean: 46.5,
      targetMedian: 48.0,
      targetHigh: 75,
      distribution: { strongBuy: 4, buy: 3, hold: 8, underperform: 4, sell: 3 },
      revisions: [
        { firm: 'Wedbush', analystName: 'Dan Ives', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 65, newTarget: 75, publishedAt: daysAgo(5) },
        { firm: 'Jefferies', analystName: 'Brent Thill', action: 'Downgrade', rating: 'Sell', previousTarget: 35, newTarget: 32, publishedAt: daysAgo(8) },
      ],
    }),
    fundamentals: {
      symbol: 'PLTR',
      valuation: { trailingPE: 285.0, forwardPE: 138.0, pegRatio: 4.6, priceToSales: 52.4, evToEbitda: 175.0, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.94, currentRatio: 5.85, operatingCashFlowB: 1.12, fcfYieldPct: 0.72, yoyRevenueGrowthPct: 30.4, qoqEpsGrowthPct: 38.2, grossMarginPct: 81.6, operatingMarginPct: 38.0 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-11-04',
        epsActual: 0.11,
        epsEstimate: 0.09,
        epsSurprisePct: 22.22,
        revenueActualB: 0.74,
        revenueEstimateB: 0.71,
        revenueSurprisePct: 4.23,
        nextEarningsDate: '2027-02-03',
        highlights: 'US Commercial revenue expanded 54% YoY on AIP bootcamp conversion; Rule of 40 reached 68%.',
      },
      scorecard: {
        overallGrade: 'B-',
        strengths: ['Rule of 40 at 68% with debt-free $4.6B cash fortress', 'Rapid US enterprise adoption of AIP platform'],
        riskFlags: ['Trades 31.0% ABOVE Wall Street mean target ($46.50)', '52.4x price-to-sales valuation prices in multi-year hypergrowth perfection'],
      },
      lastFilingDate: '2026-11-06',
      ttlHours: 24,
    },
  },
  {
    symbol: 'CRWD',
    name: 'CrowdStrike Holdings, Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Cybersecurity',
    marketCapB: 89,
    basePrice: 362.50,
    previousClose: 358.90,
    avgVolume: 3_420_000,
    volatility: 0.025,
    trendBias: 0.65,
    consensus: buildConsensus({
      symbol: 'CRWD',
      targetLow: 310,
      targetMean: 418.0,
      targetMedian: 420.0,
      targetHigh: 465,
      distribution: { strongBuy: 24, buy: 12, hold: 5, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'Evercore ISI', analystName: 'Peter Levine', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 400, newTarget: 430, publishedAt: daysAgo(3) },
        { firm: 'BofA Securities', analystName: 'Tal Liani', action: 'Reiterated', rating: 'Buy', previousTarget: 415, newTarget: 415, publishedAt: daysAgo(14) },
      ],
    }),
    fundamentals: {
      symbol: 'CRWD',
      valuation: { trailingPE: 98.4, forwardPE: 78.2, pegRatio: 2.31, priceToSales: 22.8, evToEbitda: 72.4, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.92, currentRatio: 1.88, operatingCashFlowB: 1.38, fcfYieldPct: 1.34, yoyRevenueGrowthPct: 28.6, qoqEpsGrowthPct: 17.5, grossMarginPct: 78.4, operatingMarginPct: 21.8 },
      catalystLog: {
        quarter: 'Q3 FY27',
        reportDate: '2026-11-26',
        epsActual: 0.96,
        epsEstimate: 0.88,
        epsSurprisePct: 9.09,
        revenueActualB: 1.04,
        revenueEstimateB: 1.01,
        revenueSurprisePct: 2.97,
        nextEarningsDate: '2027-03-04',
        highlights: 'Ending ARR topped $4.1B with 97.4% gross retention; Falcon Flex multi-module adoption accelerated.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['High-retention Falcon platform consolidating SIEM, Cloud, and Identity security', '15.3% consensus target headroom with broad Strong Buy sponsorship'],
        riskFlags: ['High valuation multiple requires sustained 25%+ ARR compounding'],
      },
      lastFilingDate: '2026-11-29',
      ttlHours: 24,
    },
  },
  {
    symbol: 'PANW',
    name: 'Palo Alto Networks, Inc.',
    exchange: 'NASDAQ',
    sector: 'Technology',
    industry: 'Cybersecurity',
    marketCapB: 127,
    basePrice: 389.20,
    previousClose: 385.10,
    avgVolume: 2_980_000,
    volatility: 0.021,
    trendBias: 0.4,
    consensus: buildConsensus({
      symbol: 'PANW',
      targetLow: 345,
      targetMean: 432.0,
      targetMedian: 435.0,
      targetHigh: 475,
      distribution: { strongBuy: 23, buy: 14, hold: 7, underperform: 0, sell: 0 },
      revisions: [
        { firm: 'JPMorgan', analystName: 'Brian Essex', action: 'Target Raised', rating: 'Strong Buy', previousTarget: 410, newTarget: 440, publishedAt: daysAgo(6) },
      ],
    }),
    fundamentals: {
      symbol: 'PANW',
      valuation: { trailingPE: 51.2, forwardPE: 48.6, pegRatio: 2.48, priceToSales: 14.9, evToEbitda: 41.2, dividendYieldPct: 0.0 },
      solvencyAndGrowth: { netDebtToEquity: -0.35, currentRatio: 0.94, operatingCashFlowB: 3.35, fcfYieldPct: 2.52, yoyRevenueGrowthPct: 14.2, qoqEpsGrowthPct: 13.8, grossMarginPct: 77.2, operatingMarginPct: 28.4 },
      catalystLog: {
        quarter: 'Q1 FY27',
        reportDate: '2026-11-20',
        epsActual: 1.58,
        epsEstimate: 1.49,
        epsSurprisePct: 6.04,
        revenueActualB: 2.18,
        revenueEstimateB: 2.13,
        revenueSurprisePct: 2.35,
        nextEarningsDate: '2027-02-19',
        highlights: 'Next-Gen Security ARR grew 41% YoY to $4.6B; platformization deals surpassed 1,100 enterprises.',
      },
      scorecard: {
        overallGrade: 'A-',
        strengths: ['38% adjusted free cash flow margin and rapid NGS ARR growth', 'Platformization strategy capturing multi-year enterprise consolidation budgets'],
        riskFlags: ['Hardware firewall refresh cadence creates lumpy billings comparisons'],
      },
      lastFilingDate: '2026-11-24',
      ttlHours: 24,
    },
  },
  {
    symbol: 'XOM',
    name: 'Exxon Mobil Corporation',
    exchange: 'NYSE',
    sector: 'Energy',
    industry: 'Oil & Gas Integrated',
    marketCapB: 518,
    basePrice: 117.65,
    previousClose: 118.40,
    avgVolume: 15_200_000,
    volatility: 0.014,
    trendBias: -0.2,
    consensus: buildConsensus({
      symbol: 'XOM',
      targetLow: 112,
      targetMean: 134.5,
      targetMedian: 135.0,
      targetHigh: 152,
      distribution: { strongBuy: 10, buy: 8, hold: 9, underperform: 1, sell: 0 },
      revisions: [
        { firm: 'Citi', analystName: 'Alastair Syme', action: 'Reiterated', rating: 'Buy', previousTarget: 136, newTarget: 136, publishedAt: daysAgo(9) },
        { firm: 'Goldman Sachs', analystName: 'Neil Mehta', action: 'Target Lowered', rating: 'Buy', previousTarget: 142, newTarget: 138, publishedAt: daysAgo(18) },
      ],
    }),
    fundamentals: {
      symbol: 'XOM',
      valuation: { trailingPE: 14.2, forwardPE: 13.6, pegRatio: 1.92, priceToSales: 1.51, evToEbitda: 7.4, dividendYieldPct: 3.36 },
      solvencyAndGrowth: { netDebtToEquity: 0.07, currentRatio: 1.35, operatingCashFlowB: 54.8, fcfYieldPct: 6.72, yoyRevenueGrowthPct: 2.1, qoqEpsGrowthPct: -3.4, grossMarginPct: 31.4, operatingMarginPct: 14.8 },
      catalystLog: {
        quarter: 'Q3 2026',
        reportDate: '2026-10-30',
        epsActual: 1.94,
        epsEstimate: 1.88,
        epsSurprisePct: 3.19,
        revenueActualB: 90.4,
        revenueEstimateB: 89.2,
        revenueSurprisePct: 1.35,
        nextEarningsDate: '2027-01-30',
        highlights: 'Permian and Guyana advantaged assets reached record 4.6M boe/d; $35B annual shareholder distributions.',
      },
      scorecard: {
        overallGrade: 'B+',
        strengths: ['Attractive 6.72% FCF yield, 3.36% dividend yield, and ultra-low 0.07x net D/E', 'Pioneer acquisition synergies ahead of schedule in Permian Basin'],
        riskFlags: ['Earnings and refining crack spreads remain exposed to crude oil price cyclicality'],
      },
      lastFilingDate: '2026-11-04',
      ttlHours: 24,
    },
  },
];
