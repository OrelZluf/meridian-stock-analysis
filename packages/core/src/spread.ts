import type { AnalystConsensus, SpreadMetrics, SpreadZone } from './types.js';

/**
 * Exact Spread (%) formula from Operational & Technical Specifications:
 * Spread (%) = ((Target Price - Current Price) / Current Price) * 100
 */
export function calculateSpreadPct(targetPrice: number, currentPrice: number): number {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return 0;
  }
  return Number((((targetPrice - currentPrice) / currentPrice) * 100).toFixed(2));
}

export function classifySpreadZone(meanSpreadPct: number): SpreadZone {
  if (meanSpreadPct >= 5) {
    return 'upside';
  }
  if (meanSpreadPct <= -5) {
    return 'overvalued';
  }
  return 'fair_value';
}

export function computeSpreadMetrics(
  currentPrice: number,
  consensus: AnalystConsensus
): SpreadMetrics {
  const meanSpreadPct = calculateSpreadPct(consensus.targetMean, currentPrice);
  const medianSpreadPct = calculateSpreadPct(consensus.targetMedian, currentPrice);
  const lowSpreadPct = calculateSpreadPct(consensus.targetLow, currentPrice);
  const highSpreadPct = calculateSpreadPct(consensus.targetHigh, currentPrice);
  const meanDollarDelta = Number((consensus.targetMean - currentPrice).toFixed(2));
  const zone = classifySpreadZone(meanSpreadPct);

  const rangeSpan = consensus.targetHigh - consensus.targetLow;
  const rawPos =
    rangeSpan > 0 ? ((currentPrice - consensus.targetLow) / rangeSpan) * 100 : 50;
  const positionInRangePct = Number(Math.max(-15, Math.min(115, rawPos)).toFixed(1));

  return {
    currentPrice: Number(currentPrice.toFixed(2)),
    meanSpreadPct,
    medianSpreadPct,
    lowSpreadPct,
    highSpreadPct,
    meanDollarDelta,
    zone,
    positionInRangePct,
  };
}
