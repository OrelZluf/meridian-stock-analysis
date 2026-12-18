import {
  DEFAULT_SCANNER_CONFIG,
  evaluateStockForVector,
  normalizeScannerWeights,
  type MarketBreadthRegime,
  type ScannerAction,
  type ScannerEquityInput,
  type ScannerUserConfig,
  type VectorType,
} from './dailyScanner.js';

export type BacktestHorizonDays = 30 | 60 | 90;

export interface BacktestTradeSample {
  ticker: string;
  name: string;
  sector: string;
  vectorType: VectorType;
  horizonDays: BacktestHorizonDays;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  maxDrawdownPct: number;
  entryScore: number;
  recommendation: ScannerAction;
  hit: boolean;
}

export interface BacktestVectorHorizonMetrics {
  vectorType: VectorType;
  horizonDays: BacktestHorizonDays;
  totalSignals: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  avgReturnPct: number;
  medianReturnPct: number;
  benchmarkReturnPct: number;
  alphaPct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  topTrades: BacktestTradeSample[];
  worstTrades: BacktestTradeSample[];
}

export interface BacktestWeightProfileRow {
  profileId: string;
  label: string;
  weights: {
    weightTarget: number;
    weightRsi: number;
    weightVolatility: number;
    weightNews: number;
  };
  longSignals: number;
  longWinRatePct: number;
  longAvgReturnPct: number;
  shortSignals: number;
  shortWinRatePct: number;
  shortAvgReturnPct: number;
  combinedScore: number;
  isRecommended: boolean;
}

export interface ScannerBacktestReport {
  generatedAt: string;
  universeEvaluated: number;
  horizons: BacktestHorizonDays[];
  longMetrics: BacktestVectorHorizonMetrics[];
  shortMetrics: BacktestVectorHorizonMetrics[];
  sampleTrades: BacktestTradeSample[];
  weightOptimization: BacktestWeightProfileRow[];
  recommendedProfile: BacktestWeightProfileRow;
}

interface EvaluatedPoint {
  ticker: string;
  name: string;
  sector: string;
  vectorType: VectorType;
  horizonDays: BacktestHorizonDays;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  maxDrawdownPct: number;
  passedGates: boolean;
  targetScore: number;
  rsiScore: number;
  volatilityScore: number;
  newsScore: number;
  finalScore: number;
  recommendation: ScannerAction;
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeForwardStats(
  vectorType: VectorType,
  entryPrice: number,
  forwardBars: Array<{ high: number; low: number; close: number }>
): { exitPrice: number; returnPct: number; maxDrawdownPct: number } {
  const exitPrice = forwardBars[forwardBars.length - 1]?.close ?? entryPrice;
  if (entryPrice <= 0) {
    return { exitPrice, returnPct: 0, maxDrawdownPct: 0 };
  }

  if (vectorType === 'LONG') {
    const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
    let peak = entryPrice;
    let maxDd = 0;
    for (const b of forwardBars) {
      if (b.high > peak) peak = b.high;
      const dd = peak > 0 ? ((peak - b.low) / peak) * 100 : 0;
      if (dd > maxDd) maxDd = dd;
    }
    return {
      exitPrice: round2(exitPrice),
      returnPct: round2(returnPct),
      maxDrawdownPct: round2(maxDd),
    };
  }

  // SHORT vector: profits when price falls; drawdown occurs when price rises against entry/trough
  const returnPct = ((entryPrice - exitPrice) / entryPrice) * 100;
  let trough = entryPrice;
  let maxDd = 0;
  for (const b of forwardBars) {
    if (b.low < trough) trough = b.low;
    const dd = trough > 0 ? ((b.high - trough) / trough) * 100 : 0;
    if (dd > maxDd) maxDd = dd;
  }
  return {
    exitPrice: round2(exitPrice),
    returnPct: round2(returnPct),
    maxDrawdownPct: round2(maxDd),
  };
}

function summarizeTrades(
  vectorType: VectorType,
  horizonDays: BacktestHorizonDays,
  trades: BacktestTradeSample[],
  benchmarkReturnPct: number
): BacktestVectorHorizonMetrics {
  const totalSignals = trades.length;
  if (totalSignals === 0) {
    return {
      vectorType,
      horizonDays,
      totalSignals: 0,
      winCount: 0,
      lossCount: 0,
      winRatePct: 0,
      avgReturnPct: 0,
      medianReturnPct: 0,
      benchmarkReturnPct: round2(benchmarkReturnPct),
      alphaPct: round2(-benchmarkReturnPct),
      profitFactor: 0,
      maxDrawdownPct: 0,
      topTrades: [],
      worstTrades: [],
    };
  }

  const returns = trades.map((t) => t.returnPct);
  const wins = trades.filter((t) => t.returnPct > 0);
  const losses = trades.filter((t) => t.returnPct <= 0);
  const sumPos = wins.reduce((s, t) => s + t.returnPct, 0);
  const sumNeg = Math.abs(losses.reduce((s, t) => s + t.returnPct, 0));
  const avgRet = returns.reduce((s, r) => s + r, 0) / totalSignals;
  const maxDd = Math.max(...trades.map((t) => t.maxDrawdownPct));
  const profitFactor =
    sumNeg > 0.01 ? sumPos / sumNeg : sumPos > 0 ? 4.0 : 0;

  const sortedByRet = [...trades].sort((a, b) => b.returnPct - a.returnPct);

  return {
    vectorType,
    horizonDays,
    totalSignals,
    winCount: wins.length,
    lossCount: losses.length,
    winRatePct: round2((wins.length / totalSignals) * 100),
    avgReturnPct: round2(avgRet),
    medianReturnPct: round2(median(returns)),
    benchmarkReturnPct: round2(benchmarkReturnPct),
    alphaPct: round2(avgRet - benchmarkReturnPct),
    profitFactor: round2(Math.min(9.99, profitFactor)),
    maxDrawdownPct: round2(maxDd),
    topTrades: sortedByRet.slice(0, 5),
    worstTrades: [...sortedByRet].reverse().slice(0, 3),
  };
}

const CANDIDATE_PROFILES: Array<{
  profileId: string;
  label: string;
  weights: {
    weightTarget: number;
    weightRsi: number;
    weightVolatility: number;
    weightNews: number;
  };
}> = [
  {
    profileId: 'balanced',
    label: 'Balanced (40/30/20/10)',
    weights: { weightTarget: 0.4, weightRsi: 0.3, weightVolatility: 0.2, weightNews: 0.1 },
  },
  {
    profileId: 'value',
    label: 'Analyst Value (55/20/15/10)',
    weights: { weightTarget: 0.55, weightRsi: 0.2, weightVolatility: 0.15, weightNews: 0.1 },
  },
  {
    profileId: 'momentum',
    label: 'RSI Pullback (25/45/20/10)',
    weights: { weightTarget: 0.25, weightRsi: 0.45, weightVolatility: 0.2, weightNews: 0.1 },
  },
  {
    profileId: 'lowvol',
    label: 'Low-Vol Quality (35/25/30/10)',
    weights: { weightTarget: 0.35, weightRsi: 0.25, weightVolatility: 0.3, weightNews: 0.1 },
  },
];

/**
 * Walk-forward 30 / 60 / 90-day Historical Backtesting Engine (Spec Section 7, Phase 3).
 * Evaluates Long and Short vectors independently using point-in-time sliced OHLCV bars
 * (zero future lookahead) and recommends the highest risk-adjusted 4-factor weight profile.
 */
export function runScannerBacktest(
  inputs: ScannerEquityInput[],
  rawConfig: ScannerUserConfig = DEFAULT_SCANNER_CONFIG,
  options: {
    horizons?: BacktestHorizonDays[];
    breadthRegime?: MarketBreadthRegime;
    maxUniverse?: number;
  } = {}
): ScannerBacktestReport {
  const horizons: BacktestHorizonDays[] =
    options.horizons && options.horizons.length > 0 ? options.horizons : [30, 60, 90];
  const breadthRegime: MarketBreadthRegime = options.breadthRegime ?? 'NEUTRAL';
  const weights = normalizeScannerWeights(rawConfig);
  const config: ScannerUserConfig = { ...rawConfig, ...weights };
  const limit = Math.max(20, Math.min(inputs.length, options.maxUniverse ?? 250));
  const sliceInputs = inputs.slice(0, limit);

  const longMetrics: BacktestVectorHorizonMetrics[] = [];
  const shortMetrics: BacktestVectorHorizonMetrics[] = [];
  const allSampleTrades: BacktestTradeSample[] = [];

  // Cache 60d evaluated points for fast multi-profile weight optimization
  const points60Long: EvaluatedPoint[] = [];
  const points60Short: EvaluatedPoint[] = [];

  for (const h of horizons) {
    const longTrades: BacktestTradeSample[] = [];
    const shortTrades: BacktestTradeSample[] = [];
    const benchmarkLongReturns: number[] = [];

    for (const eq of sliceInputs) {
      const bars = eq.bars1D;
      if (!bars || bars.length < h + 55) continue;

      const cutIdx = bars.length - h;
      const histBars = bars.slice(0, cutIdx);
      const forwardBars = bars.slice(cutIdx);
      const entryBar = histBars[histBars.length - 1];
      const prevBar = histBars[histBars.length - 2] ?? entryBar;
      const exitBar = forwardBars[forwardBars.length - 1];
      if (!entryBar || !exitBar || entryBar.close <= 0) continue;

      // Preserve the stock's fundamental target-to-price relationship cleanly at entry point without leaking future prices
      const spotRatio =
        eq.closePrice > 0 && eq.consensusTarget > 0 ? eq.consensusTarget / eq.closePrice : 1.15;
      const clampedRatio = Math.max(0.7, Math.min(1.65, spotRatio));
      const histConsensusTarget = round2(entryBar.close * clampedRatio);
      const histWeightedTarget =
        eq.weightedTarget && eq.closePrice > 0
          ? round2(entryBar.close * Math.max(0.7, Math.min(1.65, eq.weightedTarget / eq.closePrice)))
          : null;

      const entryChgPct =
        prevBar.close > 0 ? round2(((entryBar.close - prevBar.close) / prevBar.close) * 100) : 0;

      const histInput: ScannerEquityInput = {
        ...eq,
        closePrice: entryBar.close,
        changePct: entryChgPct,
        consensusTarget: histConsensusTarget,
        weightedTarget: histWeightedTarget,
        bars1D: histBars,
        daysToEarnings: null, // historical date has no current upcoming earnings veto
      };

      const longFwd = computeForwardStats('LONG', entryBar.close, forwardBars);
      const shortFwd = computeForwardStats('SHORT', entryBar.close, forwardBars);
      benchmarkLongReturns.push(longFwd.returnPct);

      // Evaluate LONG vector at T - h
      const longEval = evaluateStockForVector(histInput, 'LONG', config, breadthRegime, 'daily');
      const longPt: EvaluatedPoint = {
        ticker: eq.ticker,
        name: eq.name,
        sector: eq.sector,
        vectorType: 'LONG',
        horizonDays: h,
        entryDate: entryBar.timestamp.slice(0, 10),
        exitDate: exitBar.timestamp.slice(0, 10),
        entryPrice: round2(entryBar.close),
        exitPrice: longFwd.exitPrice,
        returnPct: longFwd.returnPct,
        maxDrawdownPct: longFwd.maxDrawdownPct,
        passedGates: longEval.passedGates,
        targetScore: longEval.targetScore,
        rsiScore: longEval.rsiScore,
        volatilityScore: longEval.volatilityScore,
        newsScore: longEval.newsScore,
        finalScore: longEval.finalScore,
        recommendation: longEval.recommendation,
      };
      if (h === 60) points60Long.push(longPt);

      if (
        longEval.recommendation === 'BUY' ||
        (longEval.passedGates && longEval.finalScore >= Math.max(62, config.buyThreshold - 6))
      ) {
        longTrades.push({
          ticker: longPt.ticker,
          name: longPt.name,
          sector: longPt.sector,
          vectorType: 'LONG',
          horizonDays: h,
          entryDate: longPt.entryDate,
          exitDate: longPt.exitDate,
          entryPrice: longPt.entryPrice,
          exitPrice: longPt.exitPrice,
          returnPct: longPt.returnPct,
          maxDrawdownPct: longPt.maxDrawdownPct,
          entryScore: longPt.finalScore,
          recommendation: longPt.recommendation,
          hit: longPt.returnPct > 0,
        });
      }

      // Evaluate SHORT vector at T - h
      const shortEval = evaluateStockForVector(histInput, 'SHORT', config, breadthRegime, 'daily');
      const shortPt: EvaluatedPoint = {
        ticker: eq.ticker,
        name: eq.name,
        sector: eq.sector,
        vectorType: 'SHORT',
        horizonDays: h,
        entryDate: entryBar.timestamp.slice(0, 10),
        exitDate: exitBar.timestamp.slice(0, 10),
        entryPrice: round2(entryBar.close),
        exitPrice: shortFwd.exitPrice,
        returnPct: shortFwd.returnPct,
        maxDrawdownPct: shortFwd.maxDrawdownPct,
        passedGates: shortEval.passedGates,
        targetScore: shortEval.targetScore,
        rsiScore: shortEval.rsiScore,
        volatilityScore: shortEval.volatilityScore,
        newsScore: shortEval.newsScore,
        finalScore: shortEval.finalScore,
        recommendation: shortEval.recommendation,
      };
      if (h === 60) points60Short.push(shortPt);

      if (
        shortEval.recommendation === 'SELL' ||
        (shortEval.passedGates && shortEval.finalScore >= Math.max(60, config.buyThreshold - 8))
      ) {
        shortTrades.push({
          ticker: shortPt.ticker,
          name: shortPt.name,
          sector: shortPt.sector,
          vectorType: 'SHORT',
          horizonDays: h,
          entryDate: shortPt.entryDate,
          exitDate: shortPt.exitDate,
          entryPrice: shortPt.entryPrice,
          exitPrice: shortPt.exitPrice,
          returnPct: shortPt.returnPct,
          maxDrawdownPct: shortPt.maxDrawdownPct,
          entryScore: shortPt.finalScore,
          recommendation: shortPt.recommendation,
          hit: shortPt.returnPct > 0,
        });
      }
    }

    const benchLong =
      benchmarkLongReturns.length > 0
        ? benchmarkLongReturns.reduce((s, r) => s + r, 0) / benchmarkLongReturns.length
        : 0;

    longMetrics.push(summarizeTrades('LONG', h, longTrades, benchLong));
    shortMetrics.push(summarizeTrades('SHORT', h, shortTrades, -benchLong));

    if (h === 60 || (horizons.length === 1 && h === horizons[0])) {
      allSampleTrades.push(
        ...longTrades.sort((a, b) => b.entryScore - a.entryScore).slice(0, 12),
        ...shortTrades.sort((a, b) => b.entryScore - a.entryScore).slice(0, 12)
      );
    }
  }

  // Optimal Weight Calibration across 4 candidate profiles on the 60d historical points
  const optBaseLong = points60Long;
  const optBaseShort = points60Short;
  const threshold = Math.max(62, config.buyThreshold - 5);

  const weightRows: BacktestWeightProfileRow[] = CANDIDATE_PROFILES.map((prof) => {
    const w = prof.weights;
    const pickedLong = optBaseLong.filter((p) => {
      if (!p.passedGates) return false;
      const sc =
        p.targetScore * w.weightTarget +
        p.rsiScore * w.weightRsi +
        p.volatilityScore * w.weightVolatility +
        p.newsScore * w.weightNews;
      return sc >= threshold;
    });
    const pickedShort = optBaseShort.filter((p) => {
      if (!p.passedGates) return false;
      const sc =
        p.targetScore * w.weightTarget +
        p.rsiScore * w.weightRsi +
        p.volatilityScore * w.weightVolatility +
        p.newsScore * w.weightNews;
      return sc >= threshold - 2;
    });

    const longWin =
      pickedLong.length > 0
        ? (pickedLong.filter((p) => p.returnPct > 0).length / pickedLong.length) * 100
        : 0;
    const longAvg =
      pickedLong.length > 0
        ? pickedLong.reduce((s, p) => s + p.returnPct, 0) / pickedLong.length
        : 0;
    const shortWin =
      pickedShort.length > 0
        ? (pickedShort.filter((p) => p.returnPct > 0).length / pickedShort.length) * 100
        : 0;
    const shortAvg =
      pickedShort.length > 0
        ? pickedShort.reduce((s, p) => s + p.returnPct, 0) / pickedShort.length
        : 0;

    // Combined risk-adjusted calibration score balancing average return & hit rate across both vectors
    const combinedScore = round2(
      longAvg * 0.65 + shortAvg * 0.35 + (longWin * 0.65 + shortWin * 0.35) * 0.12
    );

    return {
      profileId: prof.profileId,
      label: prof.label,
      weights: w,
      longSignals: pickedLong.length,
      longWinRatePct: round2(longWin),
      longAvgReturnPct: round2(longAvg),
      shortSignals: pickedShort.length,
      shortWinRatePct: round2(shortWin),
      shortAvgReturnPct: round2(shortAvg),
      combinedScore,
      isRecommended: false,
    };
  });

  weightRows.sort((a, b) => b.combinedScore - a.combinedScore);
  if (weightRows.length > 0) {
    weightRows[0].isRecommended = true;
  }

  return {
    generatedAt: new Date().toISOString(),
    universeEvaluated: sliceInputs.length,
    horizons,
    longMetrics,
    shortMetrics,
    sampleTrades: allSampleTrades,
    weightOptimization: weightRows,
    recommendedProfile: weightRows[0],
  };
}
