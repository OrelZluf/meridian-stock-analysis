import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSpreadPct,
  classifySpreadZone,
  computeSpreadMetrics,
  computeSMA,
  computeEMA,
  computeRSI,
  computeMACD,
  computeBollingerBands,
  computePivotLevels,
  computeTechnicalSnapshot,
  computeSynthesisHash,
  buildDeterministicSynthesis,
  evaluateComplianceGuardrails,
  withDisclaimer,
  SEED_EQUITIES,
  generateHistoricalCandles,
  evaluateSingleForecast,
  computeAnalystCumulativeScore,
  computeRecencyWeight,
  computeMarketConfidence,
  classifySignalMatrix,
  computeWeightedAnalystAnalysis,
} from './index.js';

test('Spread (%) formula computes exact upside, fair value, overvalued, and edge cases', () => {
  assert.equal(calculateSpreadPct(150, 125.5), 19.52);
  assert.equal(calculateSpreadPct(100, 125), -20);
  assert.equal(calculateSpreadPct(100, 0), 0);
  assert.equal(calculateSpreadPct(100, -5), 0);

  assert.equal(classifySpreadZone(19.52), 'upside');
  assert.equal(classifySpreadZone(5), 'upside');
  assert.equal(classifySpreadZone(1.2), 'fair_value');
  assert.equal(classifySpreadZone(-4.99), 'fair_value');
  assert.equal(classifySpreadZone(-5), 'overvalued');
  assert.equal(classifySpreadZone(-12.5), 'overvalued');

  const nvda = SEED_EQUITIES[0];
  const spread = computeSpreadMetrics(nvda.basePrice, nvda.consensus);
  assert.equal(spread.meanSpreadPct, calculateSpreadPct(nvda.consensus.targetMean, nvda.basePrice));
  assert.equal(spread.highSpreadPct, calculateSpreadPct(nvda.consensus.targetHigh, nvda.basePrice));
  assert.equal(spread.lowSpreadPct, calculateSpreadPct(nvda.consensus.targetLow, nvda.basePrice));
  assert.ok(spread.positionInRangePct >= -15 && spread.positionInRangePct <= 115);
});

test('Moving averages (SMA/EMA) and Wilder RSI(14) follow mathematical invariants', () => {
  const flat = Array.from({ length: 30 }, () => 100);
  const sma10 = computeSMA(flat, 10);
  assert.equal(sma10[8], null);
  assert.equal(sma10[9], 100);
  assert.equal(sma10[29], 100);

  const ema9 = computeEMA(flat, 9);
  assert.equal(ema9[7], null);
  assert.equal(ema9[8], 100);
  assert.equal(ema9[29], 100);

  const rising = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
  const rsiRising = computeRSI(rising, 14);
  assert.equal(rsiRising[13], null);
  assert.equal(rsiRising[39], 100);

  const falling = Array.from({ length: 40 }, (_, i) => 200 - i * 2);
  const rsiFalling = computeRSI(falling, 14);
  assert.equal(rsiFalling[39], 0);
});

test('MACD(12,26,9), Bollinger Bands(20,2), and 30d Classical/Fibonacci Pivots compute cleanly', () => {
  const nvda = SEED_EQUITIES[0];
  const bars = generateHistoricalCandles(nvda, '1D', 120);
  const closes = bars.map((b) => b.close);

  const macd = computeMACD(closes, 12, 26, 9);
  assert.equal(macd.line.length, 120);
  assert.ok(typeof macd.line[119] === 'number');
  assert.ok(typeof macd.signal[119] === 'number');
  assert.ok(typeof macd.histogram[119] === 'number');

  const bb = computeBollingerBands(closes, 20, 2);
  assert.ok((bb.upper[119] ?? 0) >= (bb.middle[119] ?? 0));
  assert.ok((bb.middle[119] ?? 0) >= (bb.lower[119] ?? 0));

  const pivots = computePivotLevels(bars, 30);
  assert.ok(pivots.r2 >= pivots.r1 && pivots.r1 >= pivots.pivot);
  assert.ok(pivots.pivot >= pivots.s1 && pivots.s1 >= pivots.s2);
  assert.ok(pivots.nearestResistance >= pivots.nearestSupport);

  const { snapshot, series } = computeTechnicalSnapshot(bars, '1D', 1.85);
  assert.equal(series.length, 120);
  assert.ok(snapshot.rsi14 >= 0 && snapshot.rsi14 <= 100);
  assert.equal(snapshot.rvol, 1.85);
  assert.equal(snapshot.volumeAnomaly, 'High Institutional Activity');
});

test('AI synthesis generates deterministic SHA-256 fingerprint, changes on input delta, and enforces compliance guardrails', () => {
  const nvda = SEED_EQUITIES[0];
  const bars = generateHistoricalCandles(nvda, '1D', 120);
  const { snapshot } = computeTechnicalSnapshot(bars, '1D');
  const spread = computeSpreadMetrics(nvda.basePrice, nvda.consensus);

  const input = {
    symbol: nvda.symbol,
    name: nvda.name,
    currentPrice: nvda.basePrice,
    consensus: nvda.consensus,
    spread,
    technical: snapshot,
    fundamentals: nvda.fundamentals,
  };

  const hash1 = computeSynthesisHash(input);
  const hash2 = computeSynthesisHash(input);
  assert.equal(hash1.length, 64);
  assert.equal(hash1, hash2);

  const modifiedHash = computeSynthesisHash({
    ...input,
    consensus: { ...nvda.consensus, targetMean: nvda.consensus.targetMean + 10 },
  });
  assert.notEqual(hash1, modifiedHash);

  const synthesis = buildDeterministicSynthesis(input);
  assert.equal(synthesis.guardrailsPassed, true);
  assert.equal(synthesis.hash, hash1);
  assert.ok(synthesis.technicalSummary.includes('NVDA'));
  assert.ok(synthesis.fundamentalSummary.length > 40);

  const badCheck = evaluateComplianceGuardrails(
    'You should buy now for guaranteed profit and sell short everything else!'
  );
  assert.equal(badCheck.passed, false);
  assert.ok(badCheck.violations.length >= 3);

  const cleanCheck = evaluateComplianceGuardrails(synthesis.combinedTakeaway);
  assert.equal(cleanCheck.passed, true);

  const wrapped = withDisclaimer({ symbol: 'NVDA' });
  assert.ok(wrapped._disclaimer.includes('Informational purposes only'));
});

test('Seed universe has 20 unique equities with valid multi-timeframe OHLCV generation', () => {
  assert.equal(SEED_EQUITIES.length, 20);
  const symbols = new Set(SEED_EQUITIES.map((e) => e.symbol));
  assert.equal(symbols.size, 20);

  for (const tf of ['15m', '1h', '1D'] as const) {
    const bars = generateHistoricalCandles(SEED_EQUITIES[0], tf, 80);
    assert.equal(bars.length, 80);
    for (const b of bars) {
      assert.ok(b.high >= Math.max(b.open, b.close));
      assert.ok(b.low <= Math.min(b.open, b.close));
      assert.ok(b.volume >= 0);
    }
  }
});

test('Weighted analyst accuracy: 12m forecast score (30/50/20 + Hit Bonus) and Bayesian Shrinkage + Time Decay', () => {
  // Exact hit beating S&P 500 by +20% -> direction=1, magnitude=1, alpha=1 => 1.0
  const perfect = evaluateSingleForecast({
    targetPrice: 130,
    basePriceAtPublish: 100,
    actualPrice12m: 130,
    sp500Return12mPct: 10,
  });
  assert.equal(perfect.directionScore, 1);
  assert.equal(perfect.magnitudeScore, 1);
  assert.equal(perfect.alphaScore, 1);
  assert.equal(perfect.finalForecastScore, 1);
  assert.equal(perfect.biasPct, 0);

  // Missed at 12m end, but touched target mid-year (Hit Bonus floors magnitudeScore to 0.7)
  const hitBonus = evaluateSingleForecast({
    targetPrice: 150,
    basePriceAtPublish: 100,
    actualPrice12m: 105,
    sp500Return12mPct: 5,
    maxMinHitFlag: true,
  });
  assert.equal(hitBonus.magnitudeScore, 0.7);
  assert.ok(hitBonus.biasPct > 40);

  // Bayesian shrinkage prevents n=2 lucky analyst from beating n=25 veteran
  const rookie = computeAnalystCumulativeScore(
    [
      { finalForecastScore: 0.95, yearsAgo: 0.2, biasPct: 5 },
      { finalForecastScore: 0.95, yearsAgo: 0.4, biasPct: 5 },
    ],
    0.5,
    10
  );
  const veteran = computeAnalystCumulativeScore(
    Array.from({ length: 25 }, (_, i) => ({
      finalForecastScore: 0.82,
      yearsAgo: (i % 4) * 0.5,
      biasPct: 3,
    })),
    0.5,
    10
  );
  assert.ok(veteran.adjustedScore > rookie.adjustedScore);
  assert.equal(computeRecencyWeight(15, 180), 1.0);
  assert.equal(computeRecencyWeight(180, 180), 0.4);
});

test('Weighted price target, Quality Spread, Market Confidence (45/30/25), and Signal Matrix', () => {
  const nowIso = '2026-12-07T12:00:00Z';
  const result = computeWeightedAnalystAnalysis({
    symbol: 'NVDA',
    currentPrice: 140,
    lastEarningsDate: '2026-11-18',
    referenceNowIso: nowIso,
    params: { windowDays: 180, alpha: 2.0, minForecasts: 0, aggregation: 'mean' },
    forecasts: [
      // Top accurate analyst: recent, post-earnings, bullish target $210
      {
        targetId: 't1',
        analystId: 'an-top',
        fullName: 'Top Analyst',
        currentFirm: 'Goldman Sachs',
        publishedAt: '2026-12-01T12:00:00Z',
        priceTarget: 210,
        basePriceAtPublish: 140,
        normalizedRating: 5,
        actionType: 'Maintain',
        rawAccuracyScore: 0.88,
        adjustedScore: 0.82,
        evaluatedCount: 24,
        avgBiasPct: 2.1,
      },
      // Older duplicate from same analyst should be deduplicated
      {
        targetId: 't1-old',
        analystId: 'an-top',
        fullName: 'Top Analyst',
        currentFirm: 'Goldman Sachs',
        publishedAt: '2026-09-01T12:00:00Z',
        priceTarget: 160,
        basePriceAtPublish: 120,
        normalizedRating: 4,
        actionType: 'Maintain',
        rawAccuracyScore: 0.88,
        adjustedScore: 0.82,
        evaluatedCount: 24,
        avgBiasPct: 2.1,
      },
      // Weak pre-earnings analyst with lower target $150
      {
        targetId: 't2',
        analystId: 'an-weak',
        fullName: 'Weak Analyst',
        currentFirm: 'Small Desk',
        publishedAt: '2026-10-10T12:00:00Z',
        priceTarget: 150,
        basePriceAtPublish: 135,
        normalizedRating: 3,
        actionType: 'Maintain',
        rawAccuracyScore: 0.35,
        adjustedScore: 0.41,
        evaluatedCount: 15,
        avgBiasPct: 18.5,
      },
      // Mid analyst
      {
        targetId: 't3',
        analystId: 'an-mid',
        fullName: 'Mid Analyst',
        currentFirm: 'Morgan Stanley',
        publishedAt: '2026-11-25T12:00:00Z',
        priceTarget: 180,
        basePriceAtPublish: 140,
        normalizedRating: 4,
        actionType: 'Upgrade',
        rawAccuracyScore: 0.65,
        adjustedScore: 0.61,
        evaluatedCount: 18,
        avgBiasPct: 6.0,
      },
    ],
  });

  // Deduplication kept 3 unique analysts
  assert.equal(result.analysts.length, 3);
  assert.equal(result.lowCoverageWarning, false);
  // Simple avg = (210 + 150 + 180) / 3 = 180; weighted must skew higher toward accurate recent $210
  assert.equal(result.simpleAvgTarget, 180);
  assert.ok(result.weightedMeanTarget > result.simpleAvgTarget);
  assert.ok(result.qualitySpreadPct > 0);
  // Pre-earnings flag applied to t2 (published Oct 10 < Nov 18)
  const weakRow = result.analysts.find((a) => a.analystId === 'an-weak');
  assert.equal(weakRow?.isPreEarnings, true);

  // Market Confidence & Signal Matrix edge scenarios
  const conf = computeMarketConfidence(
    Array.from({ length: 25 }, () => ({ priceTarget: 200, normalizedRating: 5 as const }))
  );
  assert.equal(conf.score, 100);
  assert.equal(
    classifySignalMatrix({ weightedUpsidePct: 20, qualitySpreadPct: 4, marketConfidenceScore: 80 }),
    'strong_quality_consensus'
  );
  assert.equal(
    classifySignalMatrix({ weightedUpsidePct: 15, qualitySpreadPct: 5, marketConfidenceScore: 48 }),
    'contrarian_bullish'
  );
  assert.equal(
    classifySignalMatrix({ weightedUpsidePct: 5, qualitySpreadPct: -6, marketConfidenceScore: 78 }),
    'optimism_trap'
  );
  assert.equal(
    classifySignalMatrix({ weightedUpsidePct: -4, qualitySpreadPct: -2, marketConfidenceScore: 32 }),
    'consensus_weakness'
  );
});
