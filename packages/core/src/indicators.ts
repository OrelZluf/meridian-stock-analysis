import type {
  IndicatorSeriesPoint,
  OHLCVBar,
  PivotLevels,
  RsiPosture,
  TechnicalSnapshot,
  Timeframe,
  TrendOrientation,
} from './types.js';

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function computeSMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let windowSum = 0;
  for (let i = 0; i < values.length; i++) {
    windowSum += values[i];
    if (i >= period) {
      windowSum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = round2(windowSum / period);
    }
  }
  return result;
}

export function computeEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;

  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let prevEma = sum / period;
  result[period - 1] = round2(prevEma);

  for (let i = period; i < values.length; i++) {
    prevEma = values[i] * k + prevEma * (1 - k);
    result[i] = round2(prevEma);
  }
  return result;
}

/**
 * Wilder's 14-period Relative Strength Index (RSI)
 */
export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] =
    avgLoss === 0 ? 100 : round2(100 - 100 / (1 + avgGain / avgLoss));

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] =
      avgLoss === 0 ? 100 : round2(100 - 100 / (1 + avgGain / avgLoss));
  }
  return result;
}

/**
 * MACD (12, 26, 9)
 */
export function computeMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): {
  line: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const emaFast = computeEMA(closes, fastPeriod);
  const emaSlow = computeEMA(closes, slowPeriod);
  const line: (number | null)[] = closes.map((_, i) => {
    const f = emaFast[i];
    const s = emaSlow[i];
    return f !== null && s !== null ? round2(f - s) : null;
  });

  const validMacdValues: number[] = [];
  const validIndices: number[] = [];
  line.forEach((v, idx) => {
    if (v !== null) {
      validMacdValues.push(v);
      validIndices.push(idx);
    }
  });

  const rawSignal = computeEMA(validMacdValues, signalPeriod);
  const signal: (number | null)[] = new Array(closes.length).fill(null);
  const histogram: (number | null)[] = new Array(closes.length).fill(null);

  rawSignal.forEach((sigVal, i) => {
    const origIdx = validIndices[i];
    if (sigVal !== null) {
      signal[origIdx] = sigVal;
      const lineVal = line[origIdx];
      if (lineVal !== null) {
        histogram[origIdx] = round2(lineVal - sigVal);
      }
    }
  });

  return { line, signal, histogram };
}

/**
 * Bollinger Bands (20-period SMA, 2 standard deviations)
 */
export function computeBollingerBands(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const middle = computeSMA(closes, period);
  const upper: (number | null)[] = new Array(closes.length).fill(null);
  const lower: (number | null)[] = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i++) {
    const mid = middle[i];
    if (mid === null) continue;
    let varianceSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - mid;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / period);
    upper[i] = round2(mid + stdDevMultiplier * stdDev);
    lower[i] = round2(mid - stdDevMultiplier * stdDev);
  }

  return { upper, middle, lower };
}

/**
 * Rolling 30-bar Classical & Fibonacci Pivot Support/Resistance clustering
 */
export function computePivotLevels(bars: OHLCVBar[], lookback = 30): PivotLevels {
  const slice = bars.slice(-Math.min(lookback, bars.length));
  const high = Math.max(...slice.map((b) => b.high));
  const low = Math.min(...slice.map((b) => b.low));
  const close = slice[slice.length - 1]?.close ?? (high + low) / 2;

  const pivot = (high + low + close) / 3;
  const range = high - low;

  const r1 = 2 * pivot - low;
  const s1 = 2 * pivot - high;
  const r2 = pivot + range;
  const s2 = pivot - range;
  const r3 = high + 2 * (pivot - low);
  const s3 = low - 2 * (high - pivot);

  const fibR1 = pivot + 0.382 * range;
  const fibR2 = pivot + 0.618 * range;
  const fibS1 = pivot - 0.382 * range;
  const fibS2 = pivot - 0.618 * range;

  const candidatesSupport = [s1, s2, fibS1, fibS2, low].filter((lvl) => lvl < close);
  const candidatesResistance = [r1, r2, fibR1, fibR2, high].filter((lvl) => lvl > close);

  const nearestSupport =
    candidatesSupport.length > 0 ? Math.max(...candidatesSupport) : s1;
  const nearestResistance =
    candidatesResistance.length > 0 ? Math.min(...candidatesResistance) : r1;

  return {
    pivot: round2(pivot),
    r1: round2(r1),
    r2: round2(r2),
    r3: round2(r3),
    s1: round2(s1),
    s2: round2(s2),
    s3: round2(s3),
    fibR1: round2(fibR1),
    fibR2: round2(fibR2),
    fibS1: round2(fibS1),
    fibS2: round2(fibS2),
    nearestSupport: round2(nearestSupport),
    nearestResistance: round2(nearestResistance),
  };
}

export function buildIndicatorSeries(bars: OHLCVBar[]): IndicatorSeriesPoint[] {
  const closes = bars.map((b) => b.close);
  const sma20 = computeSMA(closes, 20);
  const sma50 = computeSMA(closes, 50);
  const sma200 = computeSMA(closes, Math.min(200, Math.max(60, bars.length - 1)));
  const ema9 = computeEMA(closes, 9);
  const ema21 = computeEMA(closes, 21);
  const bb = computeBollingerBands(closes, 20, 2);
  const rsi = computeRSI(closes, 14);
  const macd = computeMACD(closes, 12, 26, 9);

  return bars.map((bar, i) => ({
    timestamp: bar.timestamp,
    sma20: sma20[i],
    sma50: sma50[i],
    sma200: sma200[i],
    ema9: ema9[i],
    ema21: ema21[i],
    bbUpper: bb.upper[i],
    bbMiddle: bb.middle[i],
    bbLower: bb.lower[i],
    rsi14: rsi[i],
    macdLine: macd.line[i],
    macdSignal: macd.signal[i],
    macdHistogram: macd.histogram[i],
  }));
}

export function computeTechnicalSnapshot(
  bars: OHLCVBar[],
  timeframe: Timeframe,
  liveRvol?: number
): { snapshot: TechnicalSnapshot; series: IndicatorSeriesPoint[] } {
  const series = buildIndicatorSeries(bars);
  const last = series[series.length - 1];
  const lastClose = bars[bars.length - 1]?.close ?? 0;

  const ema9 = last?.ema9 ?? lastClose;
  const ema21 = last?.ema21 ?? lastClose;
  const sma20 = last?.sma20 ?? lastClose;
  const sma50 = last?.sma50 ?? lastClose;
  const sma200 = last?.sma200 ?? lastClose;

  let trend: TrendOrientation = 'Consolidating';
  let emaStacking = 'Mixed MA Alignment';
  if (ema9 > ema21 && ema21 > sma50 && lastClose >= sma50) {
    trend = 'Bullish';
    emaStacking = 'EMA 9 > EMA 21 > SMA 50';
  } else if (ema9 < ema21 && ema21 < sma50 && lastClose <= sma50) {
    trend = 'Bearish';
    emaStacking = 'EMA 9 < EMA 21 < SMA 50';
  } else if (ema9 > ema21) {
    emaStacking = 'EMA 9 > EMA 21 (Testing SMA 50)';
  } else {
    emaStacking = 'EMA 9 < EMA 21 (Consolidating)';
  }

  const rsi14 = last?.rsi14 ?? 50;
  const rsiPosture: RsiPosture =
    rsi14 >= 70 ? 'Overbought' : rsi14 <= 30 ? 'Oversold' : 'Neutral';

  const macdLine = last?.macdLine ?? 0;
  const macdSignal = last?.macdSignal ?? 0;
  const macdHistogram = last?.macdHistogram ?? 0;
  const macdState =
    macdHistogram > 0.05
      ? 'Bullish Momentum'
      : macdHistogram < -0.05
        ? 'Bearish Momentum'
        : 'Neutral / Crossing';

  const bbUpper = last?.bbUpper ?? round2(lastClose * 1.04);
  const bbMiddle = last?.bbMiddle ?? lastClose;
  const bbLower = last?.bbLower ?? round2(lastClose * 0.96);
  const bandwidthPct =
    bbMiddle > 0 ? round2(((bbUpper - bbLower) / bbMiddle) * 100) : 0;
  const bbSpan = bbUpper - bbLower;
  const percentB = bbSpan > 0 ? round2((lastClose - bbLower) / bbSpan) : 0.5;

  const recentVolumes = bars.slice(-21, -1).map((b) => b.volume);
  const avgVol =
    recentVolumes.length > 0
      ? recentVolumes.reduce((a, b) => a + b, 0) / recentVolumes.length
      : bars[bars.length - 1]?.volume ?? 1;
  const barRvol =
    avgVol > 0 ? round2((bars[bars.length - 1]?.volume ?? avgVol) / avgVol) : 1;
  const rvol = liveRvol ?? barRvol;

  const volumeAnomaly =
    rvol >= 1.8
      ? 'High Institutional Activity'
      : rvol >= 1.25
        ? 'Elevated'
        : rvol >= 0.75
          ? 'Normal'
          : 'Light';

  const pivots = computePivotLevels(bars, 30);

  return {
    series,
    snapshot: {
      timeframe,
      trend,
      emaStacking,
      rsi14,
      rsiPosture,
      macd: {
        line: macdLine,
        signal: macdSignal,
        histogram: macdHistogram,
        state: macdState,
      },
      movingAverages: {
        ema9,
        ema21,
        sma20,
        sma50,
        sma200,
      },
      bollingerBands: {
        upper: bbUpper,
        middle: bbMiddle,
        lower: bbLower,
        bandwidthPct,
        percentB,
      },
      pivots,
      rvol,
      volumeAnomaly,
      computedAt: new Date().toISOString(),
    },
  };
}
