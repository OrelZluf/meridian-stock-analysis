import { computeBollingerBands, computeRSI, computeSMA } from './indicators.js';
import type { OHLCVBar } from './types.js';

export type VectorType = 'LONG' | 'SHORT';
export type ScannerHorizon = 'daily' | 'weekly' | 'monthly';
export type ScannerAction = 'BUY' | 'HOLD' | 'SELL';
export type VolatilityWindowMode = '1W' | '2W' | '1M';
export type ConfirmationMode = 'ADVISORY' | 'STRICT';
export type TargetSourceMode = 'weighted' | 'consensus';

export type InstitutionalFlowStatus =
  | 'CONFIRMED_ACCUMULATION'
  | 'NEUTRAL'
  | 'CONFIRMED_DISTRIBUTION';

export type MarketBreadthRegime = 'RISK_ON' | 'NEUTRAL' | 'RISK_OFF';

export interface ScannerNewsHeadline {
  title: string;
  publisher: string;
  publishedAt: string;
  link?: string;
  sentiment: number; // -1 to +1
  isMaterial: boolean;
  materialTag?: string;
}

export interface ScannerUserConfig {
  configId: string;
  universeType: 'SP500_NDX100' | 'SP500' | 'NDX100' | 'RUSSELL1000';
  targetSource: TargetSourceMode;
  minMarketCapB: number;
  minAvgVolume: number;
  minAnalysts: number;
  minTargetGapPct: number;
  useMa200Gate: boolean;
  useMa150Gate: boolean;
  useBollingerGate: boolean;
  maxAtr14Pct: number;
  maxAtrRatio: number;
  rsiOverbought: number;
  rsiOversold: number;
  volatilityWindowMode: VolatilityWindowMode;
  newsLookbackDays: number;
  weightTarget: number; // default 0.40
  weightRsi: number; // default 0.30
  weightVolatility: number; // default 0.20
  weightNews: number; // default 0.10
  buyThreshold: number; // default 70
  sellThreshold: number; // default 39
  alertsEnabled: boolean;
  useInstFlowFilter: boolean;
  useBreadthFilter: boolean;
  confirmationMode: ConfirmationMode;
  minBlockSizeShares: number;
  minBlockValueUsd: number;
  sectorCapPct: number;
  updatedAt: string;
}

export const DEFAULT_SCANNER_CONFIG: ScannerUserConfig = {
  configId: 'default',
  universeType: 'SP500_NDX100',
  targetSource: 'weighted',
  minMarketCapB: 2,
  minAvgVolume: 500_000,
  minAnalysts: 3,
  minTargetGapPct: 15,
  useMa200Gate: true,
  useMa150Gate: false,
  useBollingerGate: true,
  maxAtr14Pct: 7.5,
  maxAtrRatio: 2.0,
  rsiOverbought: 72,
  rsiOversold: 30,
  volatilityWindowMode: '2W',
  newsLookbackDays: 14,
  weightTarget: 0.4,
  weightRsi: 0.3,
  weightVolatility: 0.2,
  weightNews: 0.1,
  buyThreshold: 70,
  sellThreshold: 39,
  alertsEnabled: true,
  useInstFlowFilter: true,
  useBreadthFilter: true,
  confirmationMode: 'STRICT',
  minBlockSizeShares: 10_000,
  minBlockValueUsd: 200_000,
  sectorCapPct: 30,
  updatedAt: new Date(0).toISOString(),
};

export interface InstitutionalFlowDay {
  tradeDate: string;
  blockTradesCount: number;
  buyBlockVolume: number;
  sellBlockVolume: number;
  darkPoolVolumePct: number;
  netBlockFlowUsd: number;
  closePrice: number;
  cmf20: number;
}

export interface InstitutionalFlowSummary {
  ticker: string;
  tradeDate: string;
  blockTradesCount5d: number;
  buyBlockVolume5d: number;
  sellBlockVolume5d: number;
  netBlockFlowUsd5d: number;
  netBlockFlowRatio5d: number;
  netBlockFlowRatio20d: number;
  institutionalVolumeSharePct: number;
  darkPoolVolumePct: number;
  cmf20: number;
  flowStatus: InstitutionalFlowStatus;
  dailySeries: InstitutionalFlowDay[];
}

export interface MarketBreadthPoint {
  date: string;
  advancing: number;
  declining: number;
  adRatio: number;
  adLineCumulative: number;
  indexProxyLevel: number;
}

export interface SectorBreadthItem {
  sector: string;
  total: number;
  advancing: number;
  declining: number;
  adRatio: number;
  pctAboveMa50: number;
  pctAboveMa200: number;
  regime: MarketBreadthRegime;
}

export interface MarketBreadthSnapshot {
  snapshotDate: string;
  indexSymbol: 'SP500' | 'NDX100' | 'COMBINED';
  advancingCount: number;
  decliningCount: number;
  unchangedCount: number;
  adRatio: number;
  adLineCumulative: number;
  upVolumeRatio: number;
  pctAboveMa50: number;
  pctAboveMa200: number;
  newHighs52w: number;
  newLows52w: number;
  breadthRegime: MarketBreadthRegime;
  divergenceFlag: boolean;
  history: MarketBreadthPoint[];
  sectorBreadth: SectorBreadthItem[];
}

export interface GateCheckResult {
  passedAll: boolean;
  ma200Passed: boolean;
  ma150Passed: boolean;
  bollingerWarning: boolean;
  bollingerPositive: boolean;
  rvolDistributionWarning: boolean;
  rvolConfirmation: boolean;
  liquidityPassed: boolean;
  earningsImminent: boolean;
  flags: string[];
}

export interface ScannerEquityInput {
  ticker: string;
  name: string;
  sector: string;
  closePrice: number;
  changePct: number;
  marketCapB: number;
  avgVolume: number;
  analystCount: number;
  consensusTarget: number;
  weightedTarget?: number | null;
  marketConfidenceScore?: number | null;
  recentDowngrades14d?: number;
  recentUpgrades14d?: number;
  daysToEarnings?: number | null;
  isInWatchlist?: boolean;
  bars1D: OHLCVBar[];
  newsHeadlines?: ScannerNewsHeadline[];
  prevRecommendation?: ScannerAction | null;
}

export interface DailyScanResult {
  ticker: string;
  name: string;
  sector: string;
  vectorType: VectorType;
  horizon: ScannerHorizon;
  isInWatchlist: boolean;
  passedGates: boolean;
  closePrice: number;
  changePct: number;
  marketCapB: number;
  avgVolume: number;
  ma50: number;
  ma150: number;
  ma200: number;
  aboveMa200: boolean;
  aboveMa150: boolean;
  bbUpper: number;
  bbMiddle: number;
  bbLower: number;
  bbPositionPct: number;
  rvol: number;
  targetPrice: number;
  targetSource: TargetSourceMode;
  targetGapPct: number;
  gapDelta7d: number;
  rsi14: number;
  stochK: number;
  stochD: number;
  atr14: number;
  atr14Pct: number;
  atrRatio7_30: number;
  stddev10dPct: number;
  stddev21dPct: number;
  extremeSigmaDay: boolean;
  newsCount14d: number;
  newsSentimentAvg: number;
  newsTopHeadline: string | null;
  newsHeadlines: ScannerNewsHeadline[];
  daysToEarnings: number | null;
  targetScore: number;
  rsiScore: number;
  volatilityScore: number;
  newsScore: number;
  finalScore: number;
  rawRecommendation: ScannerAction;
  recommendation: ScannerAction;
  reasonTag: string;
  prevRecommendation: ScannerAction | null;
  statusChanged: boolean;
  gateCheck: GateCheckResult;
  instFlowStatus: InstitutionalFlowStatus;
  instFlowSummary: InstitutionalFlowSummary;
  breadthRegimeAtScan: MarketBreadthRegime;
  confirmationBadge: string | null;
  guardrailsTriggered: string[];
  chart30d: Array<{
    date: string;
    close: number;
    bbUpper: number | null;
    bbMiddle: number | null;
    bbLower: number | null;
    rsi14: number | null;
    volume: number;
  }>;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Normalizes 4 scanner weights so they always sum to exactly 1.00.
 */
export function normalizeScannerWeights(config: Pick<ScannerUserConfig, 'weightTarget' | 'weightRsi' | 'weightVolatility' | 'weightNews'>): {
  weightTarget: number;
  weightRsi: number;
  weightVolatility: number;
  weightNews: number;
} {
  const rawT = Math.max(0, config.weightTarget);
  const rawR = Math.max(0, config.weightRsi);
  const rawV = Math.max(0, config.weightVolatility);
  const rawN = Math.max(0, config.weightNews);
  const sum = rawT + rawR + rawV + rawN;
  if (sum <= 0) {
    return { weightTarget: 0.4, weightRsi: 0.3, weightVolatility: 0.2, weightNews: 0.1 };
  }
  const wT = round2(rawT / sum);
  const wR = round2(rawR / sum);
  const wV = round2(rawV / sum);
  const wN = round2(Math.max(0, 1 - wT - wR - wV));
  return { weightTarget: wT, weightRsi: wR, weightVolatility: wV, weightNews: wN };
}

/**
 * Computes True Range & Wilder's Average True Range (ATR) for any period.
 */
export function computeATRSeries(bars: OHLCVBar[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(bars.length).fill(null);
  if (bars.length < period + 1) return result;

  const trs: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    const highLow = bars[i].high - bars[i].low;
    const highPrevClose = Math.abs(bars[i].high - bars[i - 1].close);
    const lowPrevClose = Math.abs(bars[i].low - bars[i - 1].close);
    trs.push(Math.max(highLow, highPrevClose, lowPrevClose));
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) {
    sum += trs[i];
  }
  let atr = sum / period;
  result[period] = round2(atr);

  for (let i = period + 1; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = round2(atr);
  }
  return result;
}

/**
 * Computes Rolling Daily Return Standard Deviation (%) over N trading days
 * and checks whether any recent session exceeded 3 standard deviations.
 */
export function computeRollingStdDevPct(
  closes: number[],
  windowDays: number
): { stdDevPct: number; extremeSigmaDay: boolean } {
  if (closes.length < windowDays + 1) {
    return { stdDevPct: 1.5, extremeSigmaDay: false };
  }
  const returns: number[] = [];
  const start = Math.max(1, closes.length - windowDays);
  for (let i = start; i < closes.length; i++) {
    const prev = closes[i - 1];
    if (prev > 0) {
      returns.push(((closes[i] - prev) / prev) * 100);
    }
  }
  if (returns.length < 3) {
    return { stdDevPct: 1.5, extremeSigmaDay: false };
  }
  const mean = returns.reduce((acc, r) => acc + r, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / returns.length;
  const stdDev = Math.sqrt(variance);
  const recentReturns = returns.slice(-5);
  const extremeSigmaDay =
    stdDev > 0.25 && recentReturns.some((r) => Math.abs(r - mean) > 3 * stdDev);
  return { stdDevPct: round2(stdDev), extremeSigmaDay };
}

/**
 * Computes Stochastic Oscillator (14, 3, 3) for complementary RSI context.
 */
export function computeStochastic(
  bars: OHLCVBar[],
  kPeriod = 14,
  dPeriod = 3
): { k: number; d: number } {
  if (bars.length < kPeriod + dPeriod) {
    return { k: 50, d: 50 };
  }
  const rawKs: number[] = [];
  for (let i = kPeriod - 1; i < bars.length; i++) {
    let lowest = Infinity;
    let highest = -Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (bars[j].low < lowest) lowest = bars[j].low;
      if (bars[j].high > highest) highest = bars[j].high;
    }
    const range = highest - lowest;
    rawKs.push(range > 0 ? ((bars[i].close - lowest) / range) * 100 : 50);
  }
  const smoothKs = computeSMA(rawKs, 3).filter((v): v is number => v !== null);
  const k = smoothKs[smoothKs.length - 1] ?? rawKs[rawKs.length - 1] ?? 50;
  const dSlice = smoothKs.slice(-dPeriod);
  const d =
    dSlice.length > 0
      ? round2(dSlice.reduce((a, b) => a + b, 0) / dSlice.length)
      : round2(k);
  return { k: round2(clamp(k, 0, 100)), d: round2(clamp(d, 0, 100)) };
}

/**
 * Computes Chaikin Money Flow (CMF-20) and 20-day Institutional Block Trade Flow
 * directly from Adjusted OHLCV volume distribution & close-location value (CLV).
 */
export function computeInstitutionalFlow(
  ticker: string,
  bars: OHLCVBar[],
  minBlockSizeShares = 10_000,
  minBlockValueUsd = 200_000
): InstitutionalFlowSummary {
  const safeBars = bars.length > 0 ? bars : [];
  const lastBar = safeBars[safeBars.length - 1];
  const tradeDate = lastBar ? lastBar.timestamp.slice(0, 10) : new Date().toISOString().slice(0, 10);

  if (safeBars.length < 5) {
    return {
      ticker,
      tradeDate,
      blockTradesCount5d: 0,
      buyBlockVolume5d: 0,
      sellBlockVolume5d: 0,
      netBlockFlowUsd5d: 0,
      netBlockFlowRatio5d: 0,
      netBlockFlowRatio20d: 0,
      institutionalVolumeSharePct: 0,
      darkPoolVolumePct: 0,
      cmf20: 0,
      flowStatus: 'NEUTRAL',
      dailySeries: [],
    };
  }

  // Rolling CMF-20 helper
  const calcCmfAt = (endIdx: number): number => {
    const startIdx = Math.max(0, endIdx - 19);
    let mfvSum = 0;
    let volSum = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      const b = safeBars[i];
      const hl = b.high - b.low;
      const clv = hl > 0 ? ((b.close - b.low) - (b.high - b.close)) / hl : 0;
      mfvSum += clv * b.volume;
      volSum += b.volume;
    }
    return volSum > 0 ? Number((mfvSum / volSum).toFixed(3)) : 0;
  };

  const lookbackStart = Math.max(0, safeBars.length - 20);
  const avgVol20 =
    safeBars
      .slice(lookbackStart)
      .reduce((acc, b) => acc + b.volume, 0) / Math.max(1, safeBars.length - lookbackStart);

  const dailySeries: InstitutionalFlowDay[] = [];
  for (let i = lookbackStart; i < safeBars.length; i++) {
    const b = safeBars[i];
    const prevClose = i > 0 ? safeBars[i - 1].close : b.open;
    const hl = Math.max(0.01, b.high - b.low);
    const clv = clamp(((b.close - b.low) - (b.high - b.close)) / hl, -1, 1);
    const rvolDay = avgVol20 > 0 ? b.volume / avgVol20 : 1;

    // Institutional participation scales with volume surge & dollar liquidity
    const instShare = clamp(0.18 + Math.max(0, rvolDay - 0.85) * 0.14, 0.12, 0.52);
    const blockPoolVol = Math.round(b.volume * instShare);
    const buyBias = clamp(0.5 + clv * 0.36 + (b.close >= prevClose ? 0.06 : -0.06), 0.1, 0.9);
    const buyBlockVolume = Math.round(blockPoolVol * buyBias);
    const sellBlockVolume = Math.max(0, blockPoolVol - buyBlockVolume);
    const effectiveBlockShares = Math.max(
      minBlockSizeShares,
      Math.round(minBlockValueUsd / Math.max(1, b.close))
    );
    const blockTradesCount = Math.max(1, Math.round(blockPoolVol / Math.max(1, effectiveBlockShares * 4)));
    const darkPoolVolumePct = round2(clamp(26 + (1 - Math.abs(clv)) * 14 + (rvolDay > 1.3 ? 4 : 0), 18, 48));
    const netBlockFlowUsd = Math.round((buyBlockVolume - sellBlockVolume) * b.close);

    dailySeries.push({
      tradeDate: b.timestamp.slice(0, 10),
      blockTradesCount,
      buyBlockVolume,
      sellBlockVolume,
      darkPoolVolumePct,
      netBlockFlowUsd,
      closePrice: b.close,
      cmf20: calcCmfAt(i),
    });
  }

  const last5 = dailySeries.slice(-5);
  const buy5 = last5.reduce((s, d) => s + d.buyBlockVolume, 0);
  const sell5 = last5.reduce((s, d) => s + d.sellBlockVolume, 0);
  const total5 = buy5 + sell5;
  const netRatio5d = total5 > 0 ? Number(((buy5 - sell5) / total5).toFixed(3)) : 0;

  const buy20 = dailySeries.reduce((s, d) => s + d.buyBlockVolume, 0);
  const sell20 = dailySeries.reduce((s, d) => s + d.sellBlockVolume, 0);
  const total20 = buy20 + sell20;
  const netRatio20d = total20 > 0 ? Number(((buy20 - sell20) / total20).toFixed(3)) : 0;

  const netUsd5d = last5.reduce((s, d) => s + d.netBlockFlowUsd, 0);
  const blockCount5d = last5.reduce((s, d) => s + d.blockTradesCount, 0);
  const totalVol20 = safeBars.slice(lookbackStart).reduce((s, b) => s + b.volume, 0);
  const instSharePct = totalVol20 > 0 ? round2((total20 / totalVol20) * 100) : 22;
  const avgDarkPoolPct = round2(
    dailySeries.reduce((s, d) => s + d.darkPoolVolumePct, 0) / Math.max(1, dailySeries.length)
  );
  const cmf20 = dailySeries[dailySeries.length - 1]?.cmf20 ?? 0;

  // Section 10.2 classification rules
  let flowStatus: InstitutionalFlowStatus = 'NEUTRAL';
  if ((netRatio5d > 0.08 && cmf20 >= 0.03) || (cmf20 > 0.08 && netRatio20d > 0.04)) {
    flowStatus = 'CONFIRMED_ACCUMULATION';
  } else if ((netRatio5d < -0.08 && cmf20 <= -0.03) || (cmf20 < -0.08 && netRatio20d < -0.04)) {
    flowStatus = 'CONFIRMED_DISTRIBUTION';
  }

  return {
    ticker,
    tradeDate,
    blockTradesCount5d: blockCount5d,
    buyBlockVolume5d: buy5,
    sellBlockVolume5d: sell5,
    netBlockFlowUsd5d: netUsd5d,
    netBlockFlowRatio5d: netRatio5d,
    netBlockFlowRatio20d: netRatio20d,
    institutionalVolumeSharePct: instSharePct,
    darkPoolVolumePct: avgDarkPoolPct,
    cmf20,
    flowStatus,
    dailySeries,
  };
}

const POSITIVE_NEWS_TERMS = [
  'beat',
  'beats',
  'surge',
  'surges',
  'upgrade',
  'upgrades',
  'raises guidance',
  'record revenue',
  'buyback',
  'acquisition',
  'buyout',
  'partnership',
  'breakthrough',
  'outperform',
  'strong demand',
  'approval',
  'rally',
  'expands',
  'accelerates',
];

const NEGATIVE_NEWS_TERMS = [
  'miss',
  'misses',
  'downgrade',
  'downgrades',
  'cuts guidance',
  'guidance cut',
  'profit warning',
  'warning',
  'lawsuit',
  'antitrust',
  'sec probe',
  'investigation',
  'recall',
  'layoffs',
  'plunge',
  'slump',
  'decline',
  'weakness',
  'fine',
  'breach',
];

const MATERIAL_NEGATIVE_TERMS = [
  'profit warning',
  'cuts guidance',
  'guidance cut',
  'sec probe',
  'antitrust',
  'investigation',
  'fraud',
  'recall',
];

const MATERIAL_POSITIVE_TERMS = [
  'buyout',
  'takeover',
  'acquisition offer',
  'raises guidance',
  'fda approval',
];

/**
 * Scores raw news headlines with deduplication & 48h time-decay weighting (Section 3.4).
 */
export function scoreNewsHeadlines(
  rawHeadlines: Array<{
    title: string;
    publisher?: string;
    publishedAt?: string;
    link?: string;
  }>,
  vector: VectorType,
  lookbackDays = 14,
  nowMs = Date.now()
): {
  headlines: ScannerNewsHeadline[];
  newsCount14d: number;
  sentimentAvg: number;
  newsScore: number;
  topHeadline: string | null;
  adverseMaterialEvent: boolean;
} {
  if (!rawHeadlines || rawHeadlines.length === 0) {
    return {
      headlines: [],
      newsCount14d: 0,
      sentimentAvg: 0,
      newsScore: 50,
      topHeadline: null,
      adverseMaterialEvent: false,
    };
  }

  // Deduplicate by normalized headline stem
  const seen = new Set<string>();
  const cutoffMs = nowMs - lookbackDays * 86_400_000;
  const scored: Array<ScannerNewsHeadline & { weight: number }> = [];

  for (const h of rawHeadlines) {
    const cleanTitle = (h.title || '').trim();
    if (!cleanTitle) continue;
    const dedupKey = cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .slice(0, 7)
      .join(' ');
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const pubMs = h.publishedAt ? Date.parse(h.publishedAt) : nowMs;
    const effectiveMs = Number.isFinite(pubMs) ? pubMs : nowMs;
    if (effectiveMs < cutoffMs) continue;

    const lower = cleanTitle.toLowerCase();
    let posHits = 0;
    let negHits = 0;
    for (const term of POSITIVE_NEWS_TERMS) {
      if (lower.includes(term)) posHits++;
    }
    for (const term of NEGATIVE_NEWS_TERMS) {
      if (lower.includes(term)) negHits++;
    }

    const materialNeg = MATERIAL_NEGATIVE_TERMS.find((t) => lower.includes(t));
    const materialPos = MATERIAL_POSITIVE_TERMS.find((t) => lower.includes(t));
    const isMaterial = Boolean(materialNeg || materialPos);
    const materialTag = materialNeg ?? materialPos;

    let sentiment = 0;
    if (posHits > 0 || negHits > 0) {
      sentiment = clamp((posHits - negHits) / Math.max(1, posHits + negHits), -1, 1);
    }
    if (materialNeg) sentiment = Math.min(sentiment, -0.8);
    if (materialPos) sentiment = Math.max(sentiment, 0.8);

    const ageHours = Math.max(0, (nowMs - effectiveMs) / 3_600_000);
    // 48h recency boost + exponential decay over lookback window
    const timeWeight = ageHours <= 48 ? 1.5 : Math.exp(-ageHours / (lookbackDays * 16));
    const totalWeight = timeWeight * (isMaterial ? 1.8 : 1.0);

    scored.push({
      title: cleanTitle,
      publisher: h.publisher || 'Market Wire',
      publishedAt: new Date(effectiveMs).toISOString(),
      link: h.link,
      sentiment: round2(sentiment),
      isMaterial,
      materialTag,
      weight: totalWeight,
    });
  }

  if (scored.length === 0) {
    return {
      headlines: [],
      newsCount14d: 0,
      sentimentAvg: 0,
      newsScore: 50,
      topHeadline: null,
      adverseMaterialEvent: false,
    };
  }

  const wSum = scored.reduce((a, b) => a + b.weight, 0);
  const sentimentAvg = round2(
    scored.reduce((a, b) => a + b.sentiment * b.weight, 0) / Math.max(0.001, wSum)
  );

  // Long: +1 -> 95, 0 -> 50, -1 -> 5. Short: inverted (-1 -> 95, +1 -> 5).
  const directionalSentiment = vector === 'LONG' ? sentimentAvg : -sentimentAvg;
  const newsScore = round2(clamp(50 + directionalSentiment * 45, 0, 100));

  const adverseMaterialEvent =
    vector === 'LONG'
      ? scored.some((h) => h.isMaterial && h.sentiment <= -0.65)
      : scored.some((h) => h.isMaterial && h.sentiment >= 0.65);

  const sortedByImpact = [...scored].sort(
    (a, b) =>
      Number(b.isMaterial) - Number(a.isMaterial) ||
      Math.abs(b.sentiment) - Math.abs(a.sentiment) ||
      Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  return {
    headlines: sortedByImpact.slice(0, 6).map(({ weight: _w, ...rest }) => rest),
    newsCount14d: scored.length,
    sentimentAvg,
    newsScore,
    topHeadline: sortedByImpact[0]?.title ?? null,
    adverseMaterialEvent,
  };
}

/**
 * Self-computes Market Breadth (A/D Ratio, A/D Line, Divergence, % > MA50 & MA200,
 * Up/Down Volume Ratio, 52w Highs/Lows, and GICS Sector Breadth) across the scanned universe.
 */
export function computeMarketBreadth(
  equities: ScannerEquityInput[],
  indexSymbol: 'SP500' | 'NDX100' | 'COMBINED' = 'COMBINED'
): MarketBreadthSnapshot {
  const today = new Date().toISOString().slice(0, 10);
  if (equities.length === 0) {
    return {
      snapshotDate: today,
      indexSymbol,
      advancingCount: 0,
      decliningCount: 0,
      unchangedCount: 0,
      adRatio: 1,
      adLineCumulative: 0,
      upVolumeRatio: 1,
      pctAboveMa50: 50,
      pctAboveMa200: 50,
      newHighs52w: 0,
      newLows52w: 0,
      breadthRegime: 'NEUTRAL',
      divergenceFlag: false,
      history: [],
      sectorBreadth: [],
    };
  }

  let advancingCount = 0;
  let decliningCount = 0;
  let unchangedCount = 0;
  let upVolume = 0;
  let downVolume = 0;
  let aboveMa50Count = 0;
  let aboveMa200Count = 0;
  let newHighs52w = 0;
  let newLows52w = 0;

  const sectorBuckets = new Map<
    string,
    { total: number; adv: number; dec: number; above50: number; above200: number }
  >();

  for (const eq of equities) {
    const bars = eq.bars1D;
    const closes = bars.map((b) => b.close);
    const lastClose = eq.closePrice || closes[closes.length - 1] || 0;
    const prevClose = closes.length >= 2 ? closes[closes.length - 2] : lastClose;
    const dayVol = bars[bars.length - 1]?.volume ?? eq.avgVolume;

    const deltaPct =
      Number.isFinite(eq.changePct) && eq.changePct !== 0
        ? eq.changePct
        : prevClose > 0
          ? ((lastClose - prevClose) / prevClose) * 100
          : 0;

    const isAdv = deltaPct > 0.05;
    const isDec = deltaPct < -0.05;
    if (isAdv) {
      advancingCount++;
      upVolume += dayVol;
    } else if (isDec) {
      decliningCount++;
      downVolume += dayVol;
    } else {
      unchangedCount++;
    }

    const ma50Val =
      computeSMA(closes, Math.min(50, Math.max(5, closes.length)))[closes.length - 1] ?? lastClose;
    const ma200Val =
      computeSMA(closes, Math.min(200, Math.max(10, closes.length)))[closes.length - 1] ??
      lastClose;

    const isAbove50 = lastClose >= ma50Val;
    const isAbove200 = lastClose >= ma200Val;
    if (isAbove50) aboveMa50Count++;
    if (isAbove200) aboveMa200Count++;

    const high52 = Math.max(...bars.map((b) => b.high), lastClose);
    const low52 = Math.min(...bars.map((b) => b.low), lastClose);
    if (high52 > 0 && lastClose >= high52 * 0.985) newHighs52w++;
    if (low52 > 0 && lastClose <= low52 * 1.015) newLows52w++;

    const sec = eq.sector || 'Other';
    const b = sectorBuckets.get(sec) ?? { total: 0, adv: 0, dec: 0, above50: 0, above200: 0 };
    b.total++;
    if (isAdv) b.adv++;
    if (isDec) b.dec++;
    if (isAbove50) b.above50++;
    if (isAbove200) b.above200++;
    sectorBuckets.set(sec, b);
  }

  const total = equities.length;
  const adRatio = round2(advancingCount / Math.max(1, decliningCount));
  const upVolumeRatio = round2(upVolume / Math.max(1, downVolume));
  const pctAboveMa50 = round2((aboveMa50Count / total) * 100);
  const pctAboveMa200 = round2((aboveMa200Count / total) * 100);

  // Build 30-day cumulative A/D line & index proxy to detect Bearish Breadth Divergence
  const maxDays = Math.min(
    30,
    ...equities.map((e) => Math.max(0, e.bars1D.length - 1))
  );
  const history: MarketBreadthPoint[] = [];
  let cumulativeAd = 0;
  let indexProxy = 100;

  for (let offset = maxDays; offset >= 1; offset--) {
    let dayAdv = 0;
    let dayDec = 0;
    let avgRet = 0;
    let dateStr = today;

    for (const eq of equities) {
      const idx = eq.bars1D.length - offset;
      if (idx > 0 && idx < eq.bars1D.length) {
        const cur = eq.bars1D[idx];
        const prev = eq.bars1D[idx - 1];
        dateStr = cur.timestamp.slice(0, 10);
        const ret = prev.close > 0 ? (cur.close - prev.close) / prev.close : 0;
        avgRet += ret;
        if (ret > 0.0005) dayAdv++;
        else if (ret < -0.0005) dayDec++;
      }
    }
    avgRet = avgRet / Math.max(1, total);
    indexProxy = round2(indexProxy * (1 + avgRet));
    cumulativeAd += dayAdv - dayDec;
    history.push({
      date: dateStr,
      advancing: dayAdv,
      declining: dayDec,
      adRatio: round2(dayAdv / Math.max(1, dayDec)),
      adLineCumulative: cumulativeAd,
      indexProxyLevel: indexProxy,
    });
  }

  // Bearish Breadth Divergence: index proxy near 10-day high while A/D line declined vs 10 days ago
  let divergenceFlag = false;
  if (history.length >= 12) {
    const latest = history[history.length - 1];
    const tenAgo = history[history.length - 11];
    const maxRecentIndex = Math.max(...history.slice(-10).map((p) => p.indexProxyLevel));
    if (
      latest.indexProxyLevel >= maxRecentIndex * 0.995 &&
      latest.indexProxyLevel > tenAgo.indexProxyLevel * 1.005 &&
      latest.adLineCumulative < tenAgo.adLineCumulative - Math.max(2, total * 0.1)
    ) {
      divergenceFlag = true;
    }
  }

  // Regime classification (Section 10.3)
  let breadthRegime: MarketBreadthRegime = 'NEUTRAL';
  if (divergenceFlag || (adRatio < 0.8 && pctAboveMa50 < 40) || pctAboveMa50 < 35) {
    breadthRegime = 'RISK_OFF';
  } else if (adRatio >= 1.25 && pctAboveMa50 >= 58 && pctAboveMa200 >= 55 && upVolumeRatio >= 1.1) {
    breadthRegime = 'RISK_ON';
  }

  const sectorBreadth: SectorBreadthItem[] = Array.from(sectorBuckets.entries())
    .map(([sector, b]) => {
      const sAdRatio = round2(b.adv / Math.max(1, b.dec));
      const sPct50 = round2((b.above50 / Math.max(1, b.total)) * 100);
      const sPct200 = round2((b.above200 / Math.max(1, b.total)) * 100);
      const regime: MarketBreadthRegime =
        sPct50 < 40 || sAdRatio < 0.75
          ? 'RISK_OFF'
          : sPct50 >= 60 && sAdRatio >= 1.2
            ? 'RISK_ON'
            : 'NEUTRAL';
      return {
        sector,
        total: b.total,
        advancing: b.adv,
        declining: b.dec,
        adRatio: sAdRatio,
        pctAboveMa50: sPct50,
        pctAboveMa200: sPct200,
        regime,
      };
    })
    .sort((a, b) => b.pctAboveMa50 - a.pctAboveMa50);

  return {
    snapshotDate: today,
    indexSymbol,
    advancingCount,
    decliningCount,
    unchangedCount,
    adRatio,
    adLineCumulative: cumulativeAd,
    upVolumeRatio,
    pctAboveMa50,
    pctAboveMa200,
    newHighs52w,
    newLows52w,
    breadthRegime,
    divergenceFlag,
    history,
    sectorBreadth,
  };
}

/**
 * Evaluates a single equity on a chosen Vector (LONG or SHORT) using:
 * 1) Dual-Vector Threshold Gates (MA 200, MA 150, Bollinger 20/2, RVOL, Liquidity)
 * 2) 4-Parameter Weighted Model (40% Target, 30% RSI, 20% Volatility, 10% News)
 * 3) Guardrails (Overbought brake, Extreme Volatility, Earnings <= 5d, Material News Veto)
 * 4) Institutional Flow + Market Breadth Confirmation Matrix (Advisory or Strict)
 */
export function evaluateStockForVector(
  input: ScannerEquityInput,
  vector: VectorType,
  config: ScannerUserConfig,
  breadthRegime: MarketBreadthRegime,
  horizon: ScannerHorizon = 'daily',
  precomputedInstFlow?: InstitutionalFlowSummary
): DailyScanResult {
  const weights = normalizeScannerWeights(config);
  const bars = input.bars1D;
  const closes = bars.map((b) => b.close);
  const closePrice = input.closePrice > 0 ? input.closePrice : closes[closes.length - 1] ?? 0;

  // Moving averages (gracefully adapt if an ad-hoc ticker has fewer than 200 bars)
  const ma50Series = computeSMA(closes, Math.min(50, Math.max(5, closes.length)));
  const ma150Series = computeSMA(closes, Math.min(150, Math.max(10, closes.length)));
  const ma200Series = computeSMA(closes, Math.min(200, Math.max(15, closes.length)));

  const ma50 = ma50Series[ma50Series.length - 1] ?? closePrice;
  const ma150 = ma150Series[ma150Series.length - 1] ?? ma50;
  const ma200 = ma200Series[ma200Series.length - 1] ?? ma150;
  const aboveMa200 = closePrice >= ma200;
  const aboveMa150 = closePrice >= ma150;

  // Bollinger Bands (20, 2)
  const bb = computeBollingerBands(closes, 20, 2);
  const bbUpper = bb.upper[bb.upper.length - 1] ?? round2(closePrice * 1.06);
  const bbMiddle = bb.middle[bb.middle.length - 1] ?? closePrice;
  const bbLower = bb.lower[bb.lower.length - 1] ?? round2(closePrice * 0.94);
  const bbRange = Math.max(0.01, bbUpper - bbLower);
  const bbPositionPct = round2(((closePrice - bbLower) / bbRange) * 100);

  // RSI-14 + Stochastic(14,3,3)
  const rsiSeries = computeRSI(closes, 14);
  const rsi14 = rsiSeries[rsiSeries.length - 1] ?? 50;
  const stoch = computeStochastic(bars, 14, 3);

  // ATR(7), ATR(14), ATR(30), ATR_14%, ATR_Ratio = ATR_7 / ATR_30
  const atr7Series = computeATRSeries(bars, 7);
  const atr14Series = computeATRSeries(bars, 14);
  const atr30Series = computeATRSeries(bars, 30);
  const atr14 = atr14Series[atr14Series.length - 1] ?? round2(closePrice * 0.022);
  const atr7 = atr7Series[atr7Series.length - 1] ?? atr14;
  const atr30 = atr30Series[atr30Series.length - 1] ?? atr14;
  const atr14Pct = closePrice > 0 ? round2((atr14 / closePrice) * 100) : 2.5;
  const atrRatio7_30 = atr30 > 0 ? round2(atr7 / atr30) : 1.0;

  // Rolling StdDev (10d & 21d) + 3-sigma check
  const sd10 = computeRollingStdDevPct(closes, 10);
  const sd21 = computeRollingStdDevPct(closes, 21);
  const extremeSigmaDay = sd10.extremeSigmaDay || sd21.extremeSigmaDay;

  // RVOL
  const recentVol = bars[bars.length - 1]?.volume ?? input.avgVolume;
  const avgVol20 =
    bars.length >= 20
      ? bars.slice(-20).reduce((s, b) => s + b.volume, 0) / 20
      : Math.max(1, input.avgVolume);
  const rvol = avgVol20 > 0 ? round2(recentVol / avgVol20) : 1.0;
  const isDownDay = input.changePct < -0.5;
  const isUpDay = input.changePct > 0.5;

  // Analyst Target source (Weighted vs Simple Consensus)
  const useWeighted =
    config.targetSource === 'weighted' &&
    typeof input.weightedTarget === 'number' &&
    input.weightedTarget > 0;
  const targetPrice = round2(useWeighted ? input.weightedTarget! : input.consensusTarget);
  const targetSource: TargetSourceMode = useWeighted ? 'weighted' : 'consensus';
  const targetGapPct =
    closePrice > 0 ? round2(((targetPrice - closePrice) / closePrice) * 100) : 0;

  // 7-day gap delta (comparing gap today vs 5 trading days ago)
  const close7dAgo = closes.length >= 6 ? closes[closes.length - 6] : closePrice;
  const gap7dAgo =
    close7dAgo > 0 ? ((targetPrice - close7dAgo) / close7dAgo) * 100 : targetGapPct;
  const gapDelta7d = round2(targetGapPct - gap7dAgo);

  // Horizon adjustment (weekly/monthly slightly dampens short-term RSI noise)
  const horizonMultiplier = horizon === 'monthly' ? 0.92 : horizon === 'weekly' ? 0.96 : 1.0;

  // === SECTION 2: THRESHOLD GATES ===
  const gateFlags: string[] = [];
  const ma200Passed = !config.useMa200Gate || (vector === 'LONG' ? aboveMa200 : !aboveMa200);
  if (!ma200Passed) {
    gateFlags.push(vector === 'LONG' ? 'BELOW_MA200' : 'ABOVE_MA200');
  }
  const ma150Passed = !config.useMa150Gate || (vector === 'LONG' ? aboveMa150 : !aboveMa150);
  if (!ma150Passed) {
    gateFlags.push(vector === 'LONG' ? 'BELOW_MA150' : 'ABOVE_MA150');
  }

  const bollingerWarning =
    config.useBollingerGate &&
    (vector === 'LONG' ? closePrice > bbUpper : closePrice < bbLower);
  const bollingerPositive =
    vector === 'LONG'
      ? aboveMa200 && bbPositionPct >= 10 && bbPositionPct <= 60
      : !aboveMa200 && bbPositionPct >= 45 && bbPositionPct <= 95;

  if (bollingerWarning) {
    gateFlags.push(vector === 'LONG' ? 'BB_UPPER_STRETCH' : 'BB_LOWER_SQUEEZE_RISK');
  }

  const rvolDistributionWarning = vector === 'LONG' && rvol > 2.0 && isDownDay;
  const rvolConfirmation =
    (vector === 'LONG' && rvol >= 1.2 && isUpDay) ||
    (vector === 'SHORT' && rvol >= 1.4 && isDownDay);

  if (rvolDistributionWarning) gateFlags.push('RVOL_DISTRIBUTION_SPIKE');
  if (rvolConfirmation) gateFlags.push('RVOL_CONFIRMED');

  const liquidityPassed =
    input.marketCapB >= config.minMarketCapB && input.avgVolume >= config.minAvgVolume;
  if (!liquidityPassed) gateFlags.push('LOW_LIQUIDITY');

  const daysToEarnings =
    typeof input.daysToEarnings === 'number' && Number.isFinite(input.daysToEarnings)
      ? Math.round(input.daysToEarnings)
      : null;
  const earningsImminent = daysToEarnings !== null && daysToEarnings >= 0 && daysToEarnings <= 5;
  if (earningsImminent) gateFlags.push('EARNINGS_WITHIN_5D');

  const passedAllGates = ma200Passed && ma150Passed && liquidityPassed;

  // === SECTION 3: 4 WEIGHTED SUB-SCORES (0-100) ===

  // 1) Analyst Target Score (40%)
  let targetScore = 50;
  const confidenceFactor =
    typeof input.marketConfidenceScore === 'number'
      ? clamp((input.marketConfidenceScore - 50) / 50, -0.15, 0.15)
      : 0;

  if (vector === 'LONG') {
    if (targetGapPct > 150) {
      // Stale target suspicion
      targetScore = 42;
      gateFlags.push('STALE_TARGET_SUSPECT');
    } else if (targetGapPct >= 25 && targetGapPct <= 80) {
      // Prime upside sweet spot: 80–100
      targetScore = 80 + ((targetGapPct - 25) / 55) * 18;
    } else if (targetGapPct > 80) {
      // High upside (80–150%): slightly tapered for caution
      targetScore = 95 - ((targetGapPct - 80) / 70) * 20;
    } else if (targetGapPct >= 10) {
      targetScore = 60 + ((targetGapPct - 10) / 15) * 20;
    } else if (targetGapPct >= 0) {
      targetScore = 40 + (targetGapPct / 10) * 20;
    } else {
      targetScore = clamp(38 + targetGapPct * 1.5, 5, 38);
    }
    if (gapDelta7d > 2 && targetGapPct > 10) targetScore += 4;
    targetScore += confidenceFactor * 25;
  } else {
    // SHORT vector: negative gap (price above target) or recent downgrades -> 80-100
    const downgrades = input.recentDowngrades14d ?? 0;
    if (targetGapPct <= -15) {
      targetScore = 92 + clamp((-targetGapPct - 15) * 0.4, 0, 8);
    } else if (targetGapPct <= 0) {
      targetScore = 76 + (-targetGapPct / 15) * 16;
    } else if (targetGapPct <= 10) {
      targetScore = 52 + ((10 - targetGapPct) / 10) * 20;
    } else {
      targetScore = clamp(48 - (targetGapPct - 10) * 1.1, 8, 48);
    }
    if (downgrades >= 2) targetScore += 14;
    else if (downgrades === 1) targetScore += 7;
    if (gapDelta7d < -2) targetScore += 4;
  }
  targetScore = round2(clamp(targetScore, 0, 100));

  // 2) RSI Score (30%)
  let rsiScore = 50;
  if (vector === 'LONG') {
    if (rsi14 >= 30 && rsi14 <= 50) {
      // Ideal cool-off entry zone: 85–100
      const distFrom40 = Math.abs(rsi14 - 40);
      rsiScore = 100 - distFrom40 * 1.3;
    } else if (rsi14 > 50 && rsi14 <= 65) {
      // Healthy momentum: 65–80
      rsiScore = 80 - ((rsi14 - 50) / 15) * 15;
    } else if (rsi14 > 65 && rsi14 <= 70) {
      rsiScore = 55 - ((rsi14 - 65) / 5) * 15;
    } else if (rsi14 > 70) {
      // Overbought brake: 15–35
      rsiScore = clamp(35 - (rsi14 - 70) * 1.5, 15, 35);
    } else {
      // Oversold < 30 (knife-catch caution unless above MA200)
      rsiScore = aboveMa200 ? 78 : 42;
    }
  } else {
    // SHORT vector: 65–75+ in downtrend -> 80–100; <30 -> 15–35 (rebound risk)
    if (rsi14 >= 65) {
      rsiScore = clamp(82 + (rsi14 - 65) * 1.4, 80, 100);
    } else if (rsi14 >= 50) {
      rsiScore = 62 + ((rsi14 - 50) / 15) * 18;
    } else if (rsi14 >= 35) {
      rsiScore = 44 + ((rsi14 - 35) / 15) * 18;
    } else if (rsi14 >= 30) {
      rsiScore = 35 + ((rsi14 - 30) / 5) * 9;
    } else {
      rsiScore = clamp(15 + (rsi14 / 30) * 20, 15, 35);
    }
  }
  rsiScore = round2(clamp(rsiScore * horizonMultiplier + (1 - horizonMultiplier) * 55, 0, 100));

  // 3) Short-Term Volatility Score (20%)
  let volatilityScore = 70;
  if (atr14Pct < 3.5) {
    volatilityScore = 84 + ((3.5 - atr14Pct) / 3.5) * 16;
  } else if (atr14Pct <= 5.5) {
    volatilityScore = 58 + ((5.5 - atr14Pct) / 2.0) * 24;
  } else if (atr14Pct <= 6.5) {
    volatilityScore = 36 + ((6.5 - atr14Pct) / 1.0) * 20;
  } else {
    volatilityScore = clamp(30 - (atr14Pct - 6.5) * 6, 5, 30);
  }
  // Adjust for ATR_Ratio expansion & rolling StdDev window mode
  if (atrRatio7_30 <= 1.05) volatilityScore += 5;
  else if (atrRatio7_30 > 1.6) volatilityScore -= (atrRatio7_30 - 1.6) * 35;

  const activeStdDev =
    config.volatilityWindowMode === '1M'
      ? sd21.stdDevPct
      : config.volatilityWindowMode === '1W'
        ? sd10.stdDevPct * 1.05
        : sd10.stdDevPct;
  if (activeStdDev > 4.0) volatilityScore -= (activeStdDev - 4.0) * 8;
  if (extremeSigmaDay) {
    volatilityScore -= 18;
    gateFlags.push('EXTREME_3SIGMA_MOVE');
  }
  volatilityScore = round2(clamp(volatilityScore, 0, 100));

  // 4) News & Sentiment Score (10%)
  const newsEval = scoreNewsHeadlines(
    input.newsHeadlines ?? [],
    vector,
    config.newsLookbackDays
  );
  const newsScore = newsEval.newsScore;

  // === FINAL WEIGHTED SCORE ===
  const finalScore = round2(
    clamp(
      weights.weightTarget * targetScore +
        weights.weightRsi * rsiScore +
        weights.weightVolatility * volatilityScore +
        weights.weightNews * newsScore,
      0,
      100
    )
  );

  // === INSTITUTIONAL FLOW & CONFIRMATION LAYER (Section 10) ===
  const instFlowSummary =
    precomputedInstFlow ??
    computeInstitutionalFlow(
      input.ticker,
      bars,
      config.minBlockSizeShares,
      config.minBlockValueUsd
    );
  const instFlowStatus = instFlowSummary.flowStatus;

  // === SECTION 4: ACTION ENGINE & GUARDRAILS ===
  const guardrailsTriggered: string[] = [];
  let effectiveBuyThreshold = config.buyThreshold;
  let confirmationBadge: string | null = null;

  // Breadth tightening in Strict mode (Section 10.4)
  if (
    vector === 'LONG' &&
    config.useBreadthFilter &&
    config.confirmationMode === 'STRICT' &&
    breadthRegime === 'RISK_OFF' &&
    instFlowStatus !== 'CONFIRMED_ACCUMULATION'
  ) {
    effectiveBuyThreshold = Math.max(config.buyThreshold, 80);
    guardrailsTriggered.push('BREADTH_RISK_OFF_TIGHTENED');
  }

  let rawRecommendation: ScannerAction;
  if (vector === 'LONG') {
    if (finalScore >= effectiveBuyThreshold) rawRecommendation = 'BUY';
    else if (finalScore > config.sellThreshold) rawRecommendation = 'HOLD';
    else rawRecommendation = 'SELL';
  } else {
    // SHORT vector: 70-100 = SELL (Short Recommended), 40-69 = HOLD (Short Watch), 0-39 = BUY (No Short / Close)
    if (finalScore >= config.buyThreshold) rawRecommendation = 'SELL';
    else if (finalScore > config.sellThreshold) rawRecommendation = 'HOLD';
    else rawRecommendation = 'BUY';
  }

  let recommendation: ScannerAction = rawRecommendation;
  let reasonTag =
    vector === 'LONG'
      ? recommendation === 'BUY'
        ? 'STRONG_LONG_SETUP'
        : recommendation === 'HOLD'
          ? 'MIXED_WAIT_PULLBACK'
          : 'WEAK_MOMENTUM_EXIT'
      : recommendation === 'SELL'
        ? 'CONFIRMED_SHORT_SETUP'
        : recommendation === 'HOLD'
          ? 'SHORT_WATCH_MID_BB'
          : 'NO_SHORT_REBOUND_RISK';

  // Gate enforcement for entry recommendations
  if (vector === 'LONG' && recommendation === 'BUY' && !ma200Passed) {
    recommendation = input.isInWatchlist ? 'SELL' : 'HOLD';
    guardrailsTriggered.push('MA200_GATE_BLOCK');
    reasonTag = 'BELOW_MA200_FALLING_KNIFE';
  } else if (vector === 'SHORT' && recommendation === 'SELL' && !ma200Passed) {
    recommendation = 'HOLD';
    guardrailsTriggered.push('MA200_SHORT_GATE_BLOCK');
    reasonTag = 'ABOVE_MA200_NO_SHORT';
  }

  // Guardrail 1: Overbought brake (Long) / Oversold squeeze brake (Short)
  if (vector === 'LONG' && (rsi14 >= config.rsiOverbought || bollingerWarning)) {
    guardrailsTriggered.push('OVERBOUGHT_BRAKE');
    if (recommendation === 'BUY') {
      recommendation = 'HOLD';
      reasonTag = 'OVERBOUGHT_CORRECTION_RISK';
    }
  } else if (vector === 'SHORT' && (rsi14 <= config.rsiOversold || bollingerWarning)) {
    guardrailsTriggered.push('OVERSOLD_SQUEEZE_BRAKE');
    if (recommendation === 'SELL') {
      recommendation = 'BUY'; // Close / No Short
      reasonTag = 'OVERSOLD_REBOUND_RISK';
    }
  }

  // Guardrail 2: Extreme volatility (Both vectors)
  if (atrRatio7_30 > config.maxAtrRatio || atr14Pct > config.maxAtr14Pct) {
    guardrailsTriggered.push('EXTREME_VOLATILITY_BRAKE');
    if ((vector === 'LONG' && recommendation === 'BUY') || (vector === 'SHORT' && recommendation === 'SELL')) {
      recommendation = 'HOLD';
      reasonTag = 'EXTREME_VOLATILITY_WAIT';
    }
  }

  // Guardrail 3: Earnings within 5 trading days / Adverse material news
  if (earningsImminent) {
    guardrailsTriggered.push('EARNINGS_IMMINENT_BRAKE');
    if ((vector === 'LONG' && recommendation === 'BUY') || (vector === 'SHORT' && recommendation === 'SELL')) {
      recommendation = 'HOLD';
      reasonTag = 'EARNINGS_WITHIN_5D';
    }
  }
  if (newsEval.adverseMaterialEvent) {
    guardrailsTriggered.push('ADVERSE_NEWS_VETO');
    if ((vector === 'LONG' && recommendation === 'BUY') || (vector === 'SHORT' && recommendation === 'SELL')) {
      recommendation = 'HOLD';
      reasonTag = 'ADVERSE_NEWS_VETO';
    }
  }

  // Guardrail 4: Institutional Flow + Market Breadth Confirmation Matrix (Section 10.4)
  if (config.useInstFlowFilter) {
    if (vector === 'LONG') {
      if (recommendation === 'BUY' && instFlowStatus === 'CONFIRMED_ACCUMULATION' && breadthRegime === 'RISK_ON') {
        confirmationBadge = 'CONFIRMED_BUY_INST_BREADTH';
        reasonTag = 'CONFIRMED_BUY_INST_BREADTH';
      } else if (instFlowStatus === 'CONFIRMED_DISTRIBUTION') {
        confirmationBadge = 'INST_DISTRIBUTION_WARNING';
        if (config.confirmationMode === 'STRICT' && recommendation === 'BUY') {
          recommendation = 'HOLD';
          guardrailsTriggered.push('INST_DISTRIBUTION_STRICT_DOWNGRADE');
          reasonTag = 'INST_DISTRIBUTION_WARNING';
        }
      }
    } else {
      if (recommendation === 'SELL' && instFlowStatus === 'CONFIRMED_DISTRIBUTION' && breadthRegime === 'RISK_OFF') {
        confirmationBadge = 'CONFIRMED_SHORT_INST_BREADTH';
        reasonTag = 'CONFIRMED_SHORT_INST_BREADTH';
      } else if (instFlowStatus === 'CONFIRMED_ACCUMULATION') {
        confirmationBadge = 'INST_ACCUMULATION_SQUEEZE_RISK';
        if (config.confirmationMode === 'STRICT' && recommendation === 'SELL') {
          recommendation = 'HOLD';
          guardrailsTriggered.push('INST_ACCUMULATION_STRICT_DOWNGRADE');
          reasonTag = 'INST_ACCUMULATION_SQUEEZE_RISK';
        }
      }
    }
  }

  // 30-day technical mini-chart series for Explainability Drawer
  const chartStart = Math.max(0, bars.length - 30);
  const chart30d = bars.slice(chartStart).map((b, relIdx) => {
    const absIdx = chartStart + relIdx;
    return {
      date: b.timestamp.slice(0, 10),
      close: b.close,
      bbUpper: bb.upper[absIdx] ?? null,
      bbMiddle: bb.middle[absIdx] ?? null,
      bbLower: bb.lower[absIdx] ?? null,
      rsi14: rsiSeries[absIdx] ?? null,
      volume: b.volume,
    };
  });

  const prevRecommendation = input.prevRecommendation ?? null;
  const statusChanged =
    prevRecommendation !== null && prevRecommendation !== recommendation;

  return {
    ticker: input.ticker,
    name: input.name,
    sector: input.sector,
    vectorType: vector,
    horizon,
    isInWatchlist: Boolean(input.isInWatchlist),
    passedGates: passedAllGates,
    closePrice: round2(closePrice),
    changePct: round2(input.changePct),
    marketCapB: round2(input.marketCapB),
    avgVolume: Math.round(input.avgVolume),
    ma50: round2(ma50),
    ma150: round2(ma150),
    ma200: round2(ma200),
    aboveMa200,
    aboveMa150,
    bbUpper: round2(bbUpper),
    bbMiddle: round2(bbMiddle),
    bbLower: round2(bbLower),
    bbPositionPct,
    rvol,
    targetPrice,
    targetSource,
    targetGapPct,
    gapDelta7d,
    rsi14: round2(rsi14),
    stochK: stoch.k,
    stochD: stoch.d,
    atr14: round2(atr14),
    atr14Pct,
    atrRatio7_30,
    stddev10dPct: sd10.stdDevPct,
    stddev21dPct: sd21.stdDevPct,
    extremeSigmaDay,
    newsCount14d: newsEval.newsCount14d,
    newsSentimentAvg: newsEval.sentimentAvg,
    newsTopHeadline: newsEval.topHeadline,
    newsHeadlines: newsEval.headlines,
    daysToEarnings,
    targetScore,
    rsiScore,
    volatilityScore,
    newsScore,
    finalScore,
    rawRecommendation,
    recommendation,
    reasonTag,
    prevRecommendation,
    statusChanged,
    gateCheck: {
      passedAll: passedAllGates,
      ma200Passed,
      ma150Passed,
      bollingerWarning,
      bollingerPositive,
      rvolDistributionWarning,
      rvolConfirmation,
      liquidityPassed,
      earningsImminent,
      flags: gateFlags,
    },
    instFlowStatus,
    instFlowSummary,
    breadthRegimeAtScan: breadthRegime,
    confirmationBadge,
    guardrailsTriggered,
    chart30d,
  };
}
