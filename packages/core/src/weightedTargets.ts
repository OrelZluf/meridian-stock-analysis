import type { AnalystConsensus } from './types.js';

type RatingLabel = AnalystConsensus['ratingLabel'];

export type ForecastActionType = 'Upgrade' | 'Downgrade' | 'Maintain' | 'Init';
export type ForecastStatus = 'Active' | 'Evaluated' | 'Superseded';
export type AggregationMode = 'mean' | 'median';

export type SignalMatrixScenario =
  | 'strong_quality_consensus'
  | 'contrarian_bullish'
  | 'optimism_trap'
  | 'consensus_weakness'
  | 'balanced_neutral';

export interface AnalystProfileRecord {
  analystId: string;
  fullName: string;
  currentFirm: string;
  rawAccuracyScore: number; // 0..1
  adjustedScore: number; // 0..1 (Bayesian shrunk)
  evaluatedCount: number; // n
  avgBiasPct: number; // e.g. +14.2 means targets averaged 14.2% higher than actual
  sectorScores: Record<string, number>;
  updatedAt: string;
}

export interface PriceTargetRecord {
  targetId: string;
  symbol: string;
  analystId: string;
  publishedAt: string;
  priceTarget: number;
  basePriceAtPublish: number;
  normalizedRating: 1 | 2 | 3 | 4 | 5; // 5=Strong Buy, 4=Buy, 3=Hold, 2=Sell, 1=Strong Sell
  actionType: ForecastActionType;
  status: ForecastStatus;
}

export interface AnalystEvaluationRecord {
  evalId: string;
  targetId: string;
  actualPrice12m: number;
  maxMinHitFlag: boolean;
  directionScore: number; // 0 or 1
  magnitudeScore: number; // 0..1
  alphaScore: number; // 0..1
  finalForecastScore: number; // 0..1
  evaluatedAt: string;
}

export interface StockConsensusSnapshotRecord {
  snapshotId: string;
  symbol: string;
  snapshotDate: string;
  simpleAvgTarget: number;
  weightedTarget: number;
  weightedMedianTarget: number;
  marketConfidenceScore: number;
  activeAnalystsCount: number;
  buyCount: number;
  holdCount: number;
  sellCount: number;
}

export interface ForecastEvalInput {
  targetPrice: number;
  basePriceAtPublish: number;
  actualPrice12m: number;
  sp500Return12mPct: number;
  maxMinHitFlag?: boolean;
}

export interface ForecastEvalResult {
  directionScore: number;
  magnitudeScore: number;
  alphaScore: number;
  finalForecastScore: number;
  biasPct: number;
}

export interface WeightedTargetParams {
  windowDays?: number; // 90 | 180 | 365 (default 180)
  alpha?: number; // 0..3 (default 2.0)
  minForecasts?: number; // default 0
  aggregation?: AggregationMode; // 'mean' | 'median'
  winsorizeOutliers?: boolean; // default true (±2.5σ)
  earningsStalenessPenalty?: boolean; // default true (×0.6 for pre-earnings)
  priorMean?: number; // default 0.50
  bayesianM?: number; // default 10
}

export interface ActiveAnalystForecastInput {
  targetId: string;
  analystId: string;
  fullName: string;
  currentFirm: string;
  publishedAt: string;
  priceTarget: number;
  basePriceAtPublish: number;
  normalizedRating: 1 | 2 | 3 | 4 | 5;
  actionType: ForecastActionType;
  rawAccuracyScore: number;
  adjustedScore: number;
  evaluatedCount: number;
  avgBiasPct: number;
  sectorAccuracyPct?: number;
}

export interface WeightedAnalystRow extends ActiveAnalystForecastInput {
  ageDays: number;
  recencyWeight: number;
  isPreEarnings: boolean;
  wasWinsorized: boolean;
  effectiveTarget: number;
  rawWeight: number;
  weightPct: number;
  ratingLabel: RatingLabel;
}

export interface MarketConfidenceBreakdown {
  score: number; // 0..100
  directionalScore: number; // 0..100 (45% weight)
  agreementScore: number; // 0..100 (30% weight)
  coverageScore: number; // 0..100 (25% weight)
  coefficientOfVariation: number; // CV = StdDev / Mean
  buyCount: number;
  holdCount: number;
  sellCount: number;
  activeAnalystsCount: number;
}

export interface WeightedAnalysisResult {
  symbol: string;
  currentPrice: number;
  lastEarningsDate: string | null;
  params: Required<WeightedTargetParams>;
  simpleAvgTarget: number;
  weightedMeanTarget: number;
  weightedMedianTarget: number;
  activeWeightedTarget: number; // equals weightedMeanTarget or weightedMedianTarget per params.aggregation
  targetLow: number;
  targetHigh: number;
  upsideWeightedPct: number;
  upsideSimplePct: number;
  qualitySpreadDollar: number;
  qualitySpreadPct: number;
  marketConfidence: MarketConfidenceBreakdown;
  signalScenario: SignalMatrixScenario;
  lowCoverageWarning: boolean;
  analysts: WeightedAnalystRow[];
  totalForecastsInWindow: number;
  filteredOutCount: number;
  computedAt: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function normalizedRatingToLabel(rating: 1 | 2 | 3 | 4 | 5): RatingLabel {
  switch (rating) {
    case 5:
      return 'Strong Buy';
    case 4:
      return 'Buy';
    case 3:
      return 'Hold';
    case 2:
      return 'Underperform';
    default:
      return 'Sell';
  }
}

export function normalizedRatingToDirectionalScore(rating: 1 | 2 | 3 | 4 | 5): number {
  switch (rating) {
    case 5:
      return 100;
    case 4:
      return 75;
    case 3:
      return 50;
    case 2:
      return 25;
    default:
      return 0;
  }
}

/**
 * Step A: Evaluate a single 12-month analyst forecast (Section 4.A of spec).
 * Forecast_Score = (0.30 * Direction) + (0.50 * Magnitude) + (0.20 * Alpha)
 */
export function evaluateSingleForecast(input: ForecastEvalInput): ForecastEvalResult {
  const { targetPrice, basePriceAtPublish, actualPrice12m, sp500Return12mPct, maxMinHitFlag } =
    input;

  const predictedUp = targetPrice >= basePriceAtPublish;
  const actualUp = actualPrice12m >= basePriceAtPublish;
  const directionScore = predictedUp === actualUp ? 1 : 0;

  const relativeError =
    targetPrice > 0 ? Math.abs(actualPrice12m - targetPrice) / targetPrice : 1;
  let magnitudeScore = Math.max(0, 1 - relativeError);
  if (maxMinHitFlag) {
    magnitudeScore = Math.max(0.7, magnitudeScore);
  }

  const stockReturnPct =
    basePriceAtPublish > 0
      ? ((actualPrice12m - basePriceAtPublish) / basePriceAtPublish) * 100
      : 0;
  const excessReturnPct = stockReturnPct - sp500Return12mPct;
  const signedExcess = predictedUp ? excessReturnPct : -excessReturnPct;
  // Normalize ±20% excess return smoothly into [0, 1]
  const alphaScore = Math.max(0, Math.min(1, 0.5 + signedExcess / 40));

  const finalForecastScore =
    0.3 * directionScore + 0.5 * magnitudeScore + 0.2 * alphaScore;

  const biasPct =
    actualPrice12m > 0 ? ((targetPrice - actualPrice12m) / actualPrice12m) * 100 : 0;

  return {
    directionScore: r4(directionScore),
    magnitudeScore: r4(magnitudeScore),
    alphaScore: r4(alphaScore),
    finalForecastScore: r4(finalForecastScore),
    biasPct: r2(biasPct),
  };
}

/**
 * Step B: Historical time decay + Bayesian shrinkage for an analyst's track record (Section 4.B).
 * Decay_Weight = exp(-0.25 * Years_Ago)
 * Adjusted_Score = (n * Raw_Score + m * Prior_Mean) / (n + m)
 */
export function computeAnalystCumulativeScore(
  evaluations: Array<{ finalForecastScore: number; yearsAgo: number; biasPct?: number }>,
  priorMean = 0.5,
  m = 10
): { rawScore: number; adjustedScore: number; evaluatedCount: number; avgBiasPct: number } {
  const n = evaluations.length;
  if (n === 0) {
    return {
      rawScore: r4(priorMean),
      adjustedScore: r4(priorMean),
      evaluatedCount: 0,
      avgBiasPct: 0,
    };
  }

  let weightedSum = 0;
  let totalDecay = 0;
  let biasSum = 0;
  let biasCount = 0;

  for (const ev of evaluations) {
    const decay = Math.exp(-0.25 * Math.max(0, ev.yearsAgo));
    weightedSum += ev.finalForecastScore * decay;
    totalDecay += decay;
    if (typeof ev.biasPct === 'number' && Number.isFinite(ev.biasPct)) {
      biasSum += ev.biasPct;
      biasCount++;
    }
  }

  const rawScore = totalDecay > 0 ? weightedSum / totalDecay : priorMean;
  const adjustedScore = (n * rawScore + m * priorMean) / (n + m);
  const avgBiasPct = biasCount > 0 ? biasSum / biasCount : 0;

  return {
    rawScore: r4(rawScore),
    adjustedScore: r4(adjustedScore),
    evaluatedCount: n,
    avgBiasPct: r2(avgBiasPct),
  };
}

/**
 * Recency weight (Section 4.C):
 * 1.0 if published within 30 days, decaying linearly down to 0.4 at windowDays.
 */
export function computeRecencyWeight(ageDays: number, windowDays = 180): number {
  if (ageDays <= 30) return 1.0;
  const span = Math.max(1, windowDays - 30);
  const ratio = Math.min(1, (ageDays - 30) / span);
  return r4(Math.max(0.4, 1.0 - 0.6 * ratio));
}

function computeWeightedMedian(items: Array<{ value: number; weight: number }>): number {
  if (items.length === 0) return 0;
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const totalWeight = sorted.reduce((acc, it) => acc + it.weight, 0);
  if (totalWeight <= 0) {
    return sorted[Math.floor(sorted.length / 2)].value;
  }
  let cumulative = 0;
  for (const it of sorted) {
    cumulative += it.weight;
    if (cumulative >= totalWeight * 0.5) {
      return it.value;
    }
  }
  return sorted[sorted.length - 1].value;
}

/**
 * Section 5: Generic Market Confidence Index (0–100)
 * Market_Confidence = 0.45 * Directional + 0.30 * Agreement + 0.25 * Coverage
 */
export function computeMarketConfidence(
  forecasts: Array<{ priceTarget: number; normalizedRating: 1 | 2 | 3 | 4 | 5 }>,
  overrideDistribution?: {
    strongBuy: number;
    buy: number;
    hold: number;
    underperform: number;
    sell: number;
  }
): MarketConfidenceBreakdown {
  const n = forecasts.length;
  if (n === 0 && !overrideDistribution) {
    return {
      score: 0,
      directionalScore: 50,
      agreementScore: 0,
      coverageScore: 0,
      coefficientOfVariation: 0,
      buyCount: 0,
      holdCount: 0,
      sellCount: 0,
      activeAnalystsCount: 0,
    };
  }

  let directionalScore = 50;
  let buyCount = 0;
  let holdCount = 0;
  let sellCount = 0;
  let coverageCount = n;

  if (overrideDistribution) {
    const d = overrideDistribution;
    const totalDist = d.strongBuy + d.buy + d.hold + d.underperform + d.sell;
    if (totalDist > 0) {
      directionalScore =
        (d.strongBuy * 100 + d.buy * 75 + d.hold * 50 + d.underperform * 25 + d.sell * 0) /
        totalDist;
      buyCount = d.strongBuy + d.buy;
      holdCount = d.hold;
      sellCount = d.underperform + d.sell;
      coverageCount = Math.max(n, totalDist);
    }
  } else {
    const sumDir = forecasts.reduce(
      (acc, f) => acc + normalizedRatingToDirectionalScore(f.normalizedRating),
      0
    );
    directionalScore = sumDir / n;
    for (const f of forecasts) {
      if (f.normalizedRating >= 4) buyCount++;
      else if (f.normalizedRating === 3) holdCount++;
      else sellCount++;
    }
  }

  const targets = forecasts.map((f) => f.priceTarget).filter((t) => t > 0);
  const meanTarget =
    targets.length > 0 ? targets.reduce((a, b) => a + b, 0) / targets.length : 0;
  const variance =
    targets.length > 1
      ? targets.reduce((acc, t) => acc + (t - meanTarget) ** 2, 0) / targets.length
      : 0;
  const stdDev = Math.sqrt(variance);
  const cv = meanTarget > 0 ? stdDev / meanTarget : 0;
  const agreementScore = Math.max(0, Math.min(100, 100 * (1 - cv / 0.5)));
  const coverageScore = Math.min(100, (coverageCount / 25) * 100);

  const score = 0.45 * directionalScore + 0.3 * agreementScore + 0.25 * coverageScore;

  return {
    score: r2(score),
    directionalScore: r2(directionalScore),
    agreementScore: r2(agreementScore),
    coverageScore: r2(coverageScore),
    coefficientOfVariation: r4(cv),
    buyCount,
    holdCount,
    sellCount,
    activeAnalystsCount: coverageCount,
  };
}

/**
 * Section 5: Combined Signal Matrix Classification
 */
export function classifySignalMatrix(input: {
  weightedUpsidePct: number;
  qualitySpreadPct: number;
  marketConfidenceScore: number;
}): SignalMatrixScenario {
  const { weightedUpsidePct, qualitySpreadPct, marketConfidenceScore } = input;

  // Optimism Trap (Warning): Market is very bullish/confident (70+) but top analysts are significantly lower
  if (marketConfidenceScore >= 70 && qualitySpreadPct <= -2.5) {
    return 'optimism_trap';
  }
  // Strong Quality Consensus: High upside, weighted target >= simple avg, high confidence (70+)
  if (weightedUpsidePct >= 8 && qualitySpreadPct >= -0.5 && marketConfidenceScore >= 70) {
    return 'strong_quality_consensus';
  }
  // Contrarian Positive Signal: High upside, top analysts notably above simple avg, market hesitant (<55)
  if (weightedUpsidePct >= 8 && qualitySpreadPct >= 2.0 && marketConfidenceScore < 55) {
    return 'contrarian_bullish';
  }
  // Consensus Weakness: Downside or minimal upside AND low market confidence (<40)
  if (weightedUpsidePct <= 3 && marketConfidenceScore < 40) {
    return 'consensus_weakness';
  }
  return 'balanced_neutral';
}

/**
 * Full Weighted Price Target & Market Confidence Engine (Sections 4, 5, 6, 7).
 */
export function computeWeightedAnalystAnalysis(input: {
  symbol: string;
  currentPrice: number;
  forecasts: ActiveAnalystForecastInput[];
  lastEarningsDate?: string | null;
  referenceNowIso?: string;
  params?: WeightedTargetParams;
  overrideDistribution?: {
    strongBuy: number;
    buy: number;
    hold: number;
    underperform: number;
    sell: number;
  };
}): WeightedAnalysisResult {
  const nowMs = input.referenceNowIso
    ? new Date(input.referenceNowIso).getTime()
    : Date.now();
  const earningsMs = input.lastEarningsDate
    ? new Date(input.lastEarningsDate).getTime()
    : null;

  const params: Required<WeightedTargetParams> = {
    windowDays: input.params?.windowDays ?? 180,
    alpha: Math.max(0, Math.min(3, input.params?.alpha ?? 2.0)),
    minForecasts: Math.max(0, input.params?.minForecasts ?? 0),
    aggregation: input.params?.aggregation ?? 'mean',
    winsorizeOutliers: input.params?.winsorizeOutliers ?? true,
    earningsStalenessPenalty: input.params?.earningsStalenessPenalty ?? true,
    priorMean: input.params?.priorMean ?? 0.5,
    bayesianM: input.params?.bayesianM ?? 10,
  };

  // 1. Filter to active time window and deduplicate to latest forecast per analyst_id
  const latestByAnalyst = new Map<string, { f: ActiveAnalystForecastInput; ageDays: number }>();
  for (const f of input.forecasts) {
    const pubMs = new Date(f.publishedAt).getTime();
    const ageDays = Math.max(0, (nowMs - pubMs) / (1000 * 60 * 60 * 24));
    if (ageDays > params.windowDays) continue;

    const existing = latestByAnalyst.get(f.analystId);
    if (!existing || ageDays < existing.ageDays) {
      latestByAnalyst.set(f.analystId, { f, ageDays });
    }
  }

  const allInWindow = Array.from(latestByAnalyst.values());
  const totalForecastsInWindow = allInWindow.length;

  // 2. Apply minForecasts filter
  const eligible = allInWindow.filter(
    (item) => item.f.evaluatedCount >= params.minForecasts
  );
  const filteredOutCount = totalForecastsInWindow - eligible.length;

  if (eligible.length === 0) {
    const fallbackConfidence = computeMarketConfidence([], input.overrideDistribution);
    return {
      symbol: input.symbol,
      currentPrice: input.currentPrice,
      lastEarningsDate: input.lastEarningsDate ?? null,
      params,
      simpleAvgTarget: input.currentPrice,
      weightedMeanTarget: input.currentPrice,
      weightedMedianTarget: input.currentPrice,
      activeWeightedTarget: input.currentPrice,
      targetLow: input.currentPrice,
      targetHigh: input.currentPrice,
      upsideWeightedPct: 0,
      upsideSimplePct: 0,
      qualitySpreadDollar: 0,
      qualitySpreadPct: 0,
      marketConfidence: fallbackConfidence,
      signalScenario: 'balanced_neutral',
      lowCoverageWarning: true,
      analysts: [],
      totalForecastsInWindow,
      filteredOutCount,
      computedAt: new Date(nowMs).toISOString(),
    };
  }

  // 3. Simple average & Winsorizing bounds (±2.5σ)
  const rawTargets = eligible.map((e) => e.f.priceTarget);
  const simpleAvgTarget =
    rawTargets.reduce((a, b) => a + b, 0) / rawTargets.length;
  const variance =
    rawTargets.length > 1
      ? rawTargets.reduce((acc, t) => acc + (t - simpleAvgTarget) ** 2, 0) / rawTargets.length
      : 0;
  const stdDev = Math.sqrt(variance);
  const lowerClamp = stdDev > 0 ? simpleAvgTarget - 2.5 * stdDev : -Infinity;
  const upperClamp = stdDev > 0 ? simpleAvgTarget + 2.5 * stdDev : Infinity;

  // 4. Compute per-analyst weights
  let totalWeight = 0;
  const tempRows = eligible.map(({ f, ageDays }) => {
    const recencyWeight = computeRecencyWeight(ageDays, params.windowDays);
    const pubMs = new Date(f.publishedAt).getTime();
    const isPreEarnings = Boolean(earningsMs && Number.isFinite(earningsMs) && pubMs < earningsMs);
    const earningsFactor = isPreEarnings && params.earningsStalenessPenalty ? 0.6 : 1.0;

    // Recompute Bayesian adjusted score using current priorMean & bayesianM if rawScore present
    const effAdjusted =
      f.evaluatedCount > 0
        ? (f.evaluatedCount * f.rawAccuracyScore + params.bayesianM * params.priorMean) /
          (f.evaluatedCount + params.bayesianM)
        : f.adjustedScore;

    const qualityPower = params.alpha === 0 ? 1.0 : Math.pow(Math.max(0.05, effAdjusted), params.alpha);
    const rawWeight = qualityPower * recencyWeight * earningsFactor;
    totalWeight += rawWeight;

    let effectiveTarget = f.priceTarget;
    let wasWinsorized = false;
    if (params.winsorizeOutliers && stdDev > 0) {
      if (f.priceTarget < lowerClamp) {
        effectiveTarget = lowerClamp;
        wasWinsorized = true;
      } else if (f.priceTarget > upperClamp) {
        effectiveTarget = upperClamp;
        wasWinsorized = true;
      }
    }

    return {
      ...f,
      adjustedScore: r4(effAdjusted),
      ageDays: Math.round(ageDays),
      recencyWeight,
      isPreEarnings,
      wasWinsorized,
      effectiveTarget: r2(effectiveTarget),
      rawWeight,
      weightPct: 0,
      ratingLabel: normalizedRatingToLabel(f.normalizedRating),
    };
  });

  let weightedSum = 0;
  const analysts: WeightedAnalystRow[] = tempRows
    .map((row) => {
      const weightPct = totalWeight > 0 ? (row.rawWeight / totalWeight) * 100 : 100 / tempRows.length;
      weightedSum += row.effectiveTarget * row.rawWeight;
      return {
        ...row,
        rawWeight: r4(row.rawWeight),
        weightPct: r2(weightPct),
      };
    })
    .sort((a, b) => b.weightPct - a.weightPct);

  const weightedMeanTarget =
    totalWeight > 0 ? weightedSum / totalWeight : simpleAvgTarget;
  const weightedMedianTarget = computeWeightedMedian(
    analysts.map((a) => ({ value: a.effectiveTarget, weight: a.rawWeight }))
  );
  const activeWeightedTarget =
    params.aggregation === 'median' ? weightedMedianTarget : weightedMeanTarget;

  const targetLow = Math.min(...rawTargets);
  const targetHigh = Math.max(...rawTargets);

  const upsideWeightedPct =
    input.currentPrice > 0
      ? ((activeWeightedTarget - input.currentPrice) / input.currentPrice) * 100
      : 0;
  const upsideSimplePct =
    input.currentPrice > 0
      ? ((simpleAvgTarget - input.currentPrice) / input.currentPrice) * 100
      : 0;
  const qualitySpreadDollar = activeWeightedTarget - simpleAvgTarget;
  const qualitySpreadPct =
    simpleAvgTarget > 0 ? (qualitySpreadDollar / simpleAvgTarget) * 100 : 0;

  const marketConfidence = computeMarketConfidence(
    analysts.map((a) => ({
      priceTarget: a.priceTarget,
      normalizedRating: a.normalizedRating,
    })),
    input.overrideDistribution
  );

  const signalScenario = classifySignalMatrix({
    weightedUpsidePct: upsideWeightedPct,
    qualitySpreadPct,
    marketConfidenceScore: marketConfidence.score,
  });

  return {
    symbol: input.symbol,
    currentPrice: r2(input.currentPrice),
    lastEarningsDate: input.lastEarningsDate ?? null,
    params,
    simpleAvgTarget: r2(simpleAvgTarget),
    weightedMeanTarget: r2(weightedMeanTarget),
    weightedMedianTarget: r2(weightedMedianTarget),
    activeWeightedTarget: r2(activeWeightedTarget),
    targetLow: r2(targetLow),
    targetHigh: r2(targetHigh),
    upsideWeightedPct: r2(upsideWeightedPct),
    upsideSimplePct: r2(upsideSimplePct),
    qualitySpreadDollar: r2(qualitySpreadDollar),
    qualitySpreadPct: r2(qualitySpreadPct),
    marketConfidence,
    signalScenario,
    lowCoverageWarning: analysts.length < 3,
    analysts,
    totalForecastsInWindow,
    filteredOutCount,
    computedAt: new Date(nowMs).toISOString(),
  };
}
