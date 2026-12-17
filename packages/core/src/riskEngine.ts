import type { OHLCVBar } from './types.js';
import type { VectorType } from './dailyScanner.js';

export type StopMode = 'ATR' | 'FIXED_PCT' | 'PROFIT_TIERS';

export interface StopCalculationInput {
  vectorType: VectorType;
  entryPrice: number;
  currentPrice: number;
  extremePriceSinceEntry?: number; // Peak in Long / Trough in Short
  currentActiveStop?: number | null;
  atr14: number;
  analystTarget?: number | null;
  stopMode?: StopMode;
  atrMultiplier?: number; // Default 2.0 (1.5 tight, 2.0 balanced, 2.5-3.0 volatile)
  fixedTrailPct?: number; // Default 8.0%
  minUpgradeDeltaPct?: number; // Default 1.5% anti-spam threshold
}

export interface StopCalculationResult {
  vectorType: VectorType;
  stopMode: StopMode;
  entryPrice: number;
  currentPrice: number;
  extremePriceSinceEntry: number;
  atr14: number;
  effectiveMultiplier: number;
  initialStopLoss: number;
  recommendedStopLoss: number;
  activeStopLoss: number;
  distanceToCurrentPct: number;
  unrealizedProfitPct: number;
  lockedProfitPct: number;
  riskRewardRatio: number | null;
  riskRewardStatus: 'FAVORABLE' | 'NEUTRAL' | 'WARNING' | 'UNAVAILABLE';
  shouldUpgradeStop: boolean;
  stopBreached: boolean;
  nearStopWarning: boolean;
  upgradeDeltaPct: number;
  activeTierLabel: string;
}

export interface PortfolioExposurePosition {
  id: string;
  symbol: string;
  sector: string;
  vectorType: VectorType;
  marketValue: number;
  bars1D?: OHLCVBar[];
}

export interface SectorExposureEntry {
  sector: string;
  grossValue: number;
  netValue: number;
  grossWeightPct: number;
  netWeightPct: number;
  positionsCount: number;
  symbols: string[];
  exceedsCap: boolean;
}

export interface CorrelationPairWarning {
  symbolA: string;
  symbolB: string;
  sectorA: string;
  sectorB: string;
  correlation60d: number;
  isHighRisk: boolean; // r > 0.80
}

export interface PortfolioRiskAnalysis {
  sectorCapPct: number;
  totalGrossExposure: number;
  totalNetExposure: number;
  sectors: SectorExposureEntry[];
  concentrationWarnings: SectorExposureEntry[];
  correlationWarnings: CorrelationPairWarning[];
  topCorrelations: CorrelationPairWarning[];
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Section 8.2 & 8.3:
 * Computes Initial Stop-Loss, Risk/Reward vs Analyst Target (reference only — NO fixed Take-Profit),
 * and Dynamic Trailing Stop-Loss enforcing the strict Ratchet Rule across all 3 Stop Modes.
 */
export function calculateDynamicStop(input: StopCalculationInput): StopCalculationResult {
  const vectorType = input.vectorType;
  const stopMode: StopMode = input.stopMode ?? 'ATR';
  const entry = Math.max(0.01, input.entryPrice);
  const current = Math.max(0.01, input.currentPrice);
  const atr = Math.max(0.01, input.atr14);
  const baseK = Math.max(0.5, input.atrMultiplier ?? 2.0);
  const fixedPct = Math.max(1, Math.min(40, input.fixedTrailPct ?? 8.0));
  const minUpgradePct = input.minUpgradeDeltaPct ?? 1.5;

  const extreme =
    vectorType === 'LONG'
      ? Math.max(entry, current, input.extremePriceSinceEntry ?? current)
      : Math.min(entry, current, input.extremePriceSinceEntry ?? current);

  // Initial Stop-Loss (Section 8.2)
  const initialStopLoss =
    vectorType === 'LONG'
      ? round2(Math.max(0.01, entry - baseK * atr))
      : round2(entry + baseK * atr);

  const activeStopLoss =
    typeof input.currentActiveStop === 'number' && input.currentActiveStop > 0
      ? round2(input.currentActiveStop)
      : initialStopLoss;

  // Unrealized profit %
  const unrealizedProfitPct =
    vectorType === 'LONG'
      ? round2(((current - entry) / entry) * 100)
      : round2(((entry - current) / entry) * 100);

  const peakProfitPct =
    vectorType === 'LONG'
      ? ((extreme - entry) / entry) * 100
      : ((entry - extreme) / entry) * 100;

  // Dynamic Trailing Stop calculation (Section 8.3)
  let rawTrailing = initialStopLoss;
  let effectiveMultiplier = baseK;
  let activeTierLabel = 'ATR Chandelier';

  if (stopMode === 'FIXED_PCT') {
    activeTierLabel = `Fixed ${fixedPct.toFixed(1)}% Trail`;
    rawTrailing =
      vectorType === 'LONG'
        ? extreme * (1 - fixedPct / 100)
        : extreme * (1 + fixedPct / 100);
  } else if (stopMode === 'PROFIT_TIERS') {
    if (peakProfitPct >= 35) {
      effectiveMultiplier = 1.2;
      activeTierLabel = 'Tier 3 (+35% -> 1.2x ATR Lock)';
      rawTrailing =
        vectorType === 'LONG'
          ? Math.max(entry, extreme - 1.2 * atr)
          : Math.min(entry, extreme + 1.2 * atr);
    } else if (peakProfitPct >= 20) {
      effectiveMultiplier = 1.5;
      activeTierLabel = 'Tier 2 (+20% -> 1.5x ATR Lock)';
      rawTrailing =
        vectorType === 'LONG'
          ? Math.max(entry, extreme - 1.5 * atr)
          : Math.min(entry, extreme + 1.5 * atr);
    } else if (peakProfitPct >= 10) {
      effectiveMultiplier = baseK;
      activeTierLabel = 'Tier 1 (+10% -> Breakeven Lock)';
      rawTrailing =
        vectorType === 'LONG'
          ? Math.max(entry, extreme - baseK * atr)
          : Math.min(entry, extreme + baseK * atr);
    } else {
      effectiveMultiplier = baseK;
      activeTierLabel = `Base Tier (${baseK.toFixed(1)}x ATR)`;
      rawTrailing =
        vectorType === 'LONG' ? extreme - baseK * atr : extreme + baseK * atr;
    }
  } else {
    // Mode 1: ATR Trailing (Chandelier Exit — default)
    activeTierLabel = `ATR Trailing (${baseK.toFixed(1)}x)`;
    rawTrailing =
      vectorType === 'LONG' ? extreme - baseK * atr : extreme + baseK * atr;
  }

  // Strict Ratchet Rule:
  // Long: stop can ONLY move UP or stay equal.
  // Short: stop can ONLY move DOWN or stay equal.
  const recommendedStopLoss =
    vectorType === 'LONG'
      ? round2(Math.max(activeStopLoss, Math.max(0.01, rawTrailing)))
      : round2(Math.min(activeStopLoss, Math.max(0.01, rawTrailing)));

  const lockedProfitPct =
    vectorType === 'LONG'
      ? round2(((recommendedStopLoss - entry) / entry) * 100)
      : round2(((entry - recommendedStopLoss) / entry) * 100);

  const distanceToCurrentPct =
    vectorType === 'LONG'
      ? round2(((current - activeStopLoss) / current) * 100)
      : round2(((activeStopLoss - current) / current) * 100);

  const stopBreached =
    vectorType === 'LONG' ? current <= activeStopLoss : current >= activeStopLoss;
  const nearStopWarning = !stopBreached && distanceToCurrentPct <= 1.5;

  // Material upgrade check (Section 9.4): >= 1.5% improvement OR >= 0.5x ATR
  const upgradeAbs =
    vectorType === 'LONG'
      ? recommendedStopLoss - activeStopLoss
      : activeStopLoss - recommendedStopLoss;
  const upgradeDeltaPct = activeStopLoss > 0 ? round2((upgradeAbs / activeStopLoss) * 100) : 0;
  const shouldUpgradeStop =
    upgradeAbs > 0 && (upgradeDeltaPct >= minUpgradePct || upgradeAbs >= 0.5 * atr);

  // Risk/Reward Ratio against Analyst Target (reference only — NOT a Take-Profit order)
  let riskRewardRatio: number | null = null;
  let riskRewardStatus: StopCalculationResult['riskRewardStatus'] = 'UNAVAILABLE';
  if (typeof input.analystTarget === 'number' && input.analystTarget > 0) {
    const risk = Math.abs(entry - initialStopLoss);
    const reward =
      vectorType === 'LONG'
        ? input.analystTarget - entry
        : entry - input.analystTarget;
    if (risk > 0 && reward > 0) {
      riskRewardRatio = round2(reward / risk);
      riskRewardStatus =
        riskRewardRatio >= 2.0
          ? 'FAVORABLE'
          : riskRewardRatio >= 1.5
            ? 'NEUTRAL'
            : 'WARNING';
    } else {
      riskRewardRatio = 0;
      riskRewardStatus = 'WARNING';
    }
  }

  return {
    vectorType,
    stopMode,
    entryPrice: round2(entry),
    currentPrice: round2(current),
    extremePriceSinceEntry: round2(extreme),
    atr14: round2(atr),
    effectiveMultiplier,
    initialStopLoss,
    recommendedStopLoss,
    activeStopLoss,
    distanceToCurrentPct,
    unrealizedProfitPct,
    lockedProfitPct,
    riskRewardRatio,
    riskRewardStatus,
    shouldUpgradeStop,
    stopBreached,
    nearStopWarning,
    upgradeDeltaPct,
    activeTierLabel,
  };
}

/**
 * Computes exact Pearson correlation between two daily return arrays over up to 60 trading days.
 */
export function computePearsonCorrelation(seriesA: number[], seriesB: number[], maxDays = 60): number {
  const len = Math.min(seriesA.length, seriesB.length);
  if (len < 10) return 0;

  const sliceA = seriesA.slice(seriesA.length - len);
  const sliceB = seriesB.slice(seriesB.length - len);

  const retA: number[] = [];
  const retB: number[] = [];
  const start = Math.max(1, len - maxDays);
  for (let i = start; i < len; i++) {
    if (sliceA[i - 1] > 0 && sliceB[i - 1] > 0) {
      retA.push((sliceA[i] - sliceA[i - 1]) / sliceA[i - 1]);
      retB.push((sliceB[i] - sliceB[i - 1]) / sliceB[i - 1]);
    }
  }
  const n = retA.length;
  if (n < 8) return 0;

  const meanA = retA.reduce((a, b) => a + b, 0) / n;
  const meanB = retB.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = retA[i] - meanA;
    const db = retB[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  const denom = Math.sqrt(varA * varB);
  if (denom <= 0) return 0;
  return Number(Math.max(-1, Math.min(1, cov / denom)).toFixed(2));
}

/**
 * Section 8.5:
 * Computes GICS Sector Exposure (Gross & Net), Concentration Warnings (>30% cap),
 * and 60-day Pairwise Correlation Warnings (r > 0.80).
 */
export function analyzePortfolioRisk(
  positions: PortfolioExposurePosition[],
  sectorCapPct = 30
): PortfolioRiskAnalysis {
  const totalGrossExposure = round2(
    positions.reduce((sum, p) => sum + Math.abs(p.marketValue), 0)
  );
  const totalNetExposure = round2(
    positions.reduce(
      (sum, p) => sum + (p.vectorType === 'SHORT' ? -Math.abs(p.marketValue) : Math.abs(p.marketValue)),
      0
    )
  );

  const bucket = new Map<
    string,
    { gross: number; net: number; count: number; symbols: Set<string> }
  >();

  for (const p of positions) {
    const sec = p.sector || 'Other';
    const cur = bucket.get(sec) ?? { gross: 0, net: 0, count: 0, symbols: new Set<string>() };
    const absVal = Math.abs(p.marketValue);
    cur.gross += absVal;
    cur.net += p.vectorType === 'SHORT' ? -absVal : absVal;
    cur.count += 1;
    cur.symbols.add(p.symbol);
    bucket.set(sec, cur);
  }

  const sectors: SectorExposureEntry[] = Array.from(bucket.entries())
    .map(([sector, b]) => {
      const grossWeightPct =
        totalGrossExposure > 0 ? round2((b.gross / totalGrossExposure) * 100) : 0;
      const netWeightPct =
        totalGrossExposure > 0 ? round2((b.net / totalGrossExposure) * 100) : 0;
      return {
        sector,
        grossValue: round2(b.gross),
        netValue: round2(b.net),
        grossWeightPct,
        netWeightPct,
        positionsCount: b.count,
        symbols: Array.from(b.symbols),
        exceedsCap: grossWeightPct > sectorCapPct,
      };
    })
    .sort((a, b) => b.grossWeightPct - a.grossWeightPct);

  const concentrationWarnings = sectors.filter((s) => s.exceedsCap);

  // Pairwise 60-day correlation matrix across unique symbols with OHLCV data
  const uniquePos: PortfolioExposurePosition[] = [];
  const seenSym = new Set<string>();
  for (const p of positions) {
    if (!seenSym.has(p.symbol) && p.bars1D && p.bars1D.length >= 15) {
      seenSym.add(p.symbol);
      uniquePos.push(p);
    }
  }

  const allPairs: CorrelationPairWarning[] = [];
  for (let i = 0; i < uniquePos.length; i++) {
    for (let j = i + 1; j < uniquePos.length; j++) {
      const a = uniquePos[i];
      const b = uniquePos[j];
      const r = computePearsonCorrelation(
        a.bars1D!.map((bar) => bar.close),
        b.bars1D!.map((bar) => bar.close),
        60
      );
      allPairs.push({
        symbolA: a.symbol,
        symbolB: b.symbol,
        sectorA: a.sector,
        sectorB: b.sector,
        correlation60d: r,
        isHighRisk: r > 0.8,
      });
    }
  }

  allPairs.sort((a, b) => b.correlation60d - a.correlation60d);

  return {
    sectorCapPct,
    totalGrossExposure,
    totalNetExposure,
    sectors,
    concentrationWarnings,
    correlationWarnings: allPairs.filter((p) => p.isHighRisk),
    topCorrelations: allPairs.slice(0, 6),
  };
}
