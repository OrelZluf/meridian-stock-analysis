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
  DEFAULT_SCANNER_CONFIG,
  normalizeScannerWeights,
  computeATRSeries,
  computeRollingStdDevPct,
  computeInstitutionalFlow,
  scoreNewsHeadlines,
  computeMarketBreadth,
  evaluateStockForVector,
  calculateDynamicStop,
  computePearsonCorrelation,
  analyzePortfolioRisk,
  SP500_NDX100_UNIVERSE,
  getUniverseByType,
  runScannerBacktest,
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

function makeSyntheticBars(
  count: number,
  startPrice: number,
  dailyDriftPct: number,
  dailyRangePct = 1.6,
  closeBias = 0.65
) {
  const bars = [];
  let price = startPrice;
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const open = Number(price.toFixed(2));
    const move = 1 + dailyDriftPct / 100 + Math.sin(i * 1.15) * 0.011;
    const close = Number(Math.max(1, open * move).toFixed(2));
    const halfRange = Math.max(open, close) * (dailyRangePct / 200);
    const low = Number(Math.max(0.5, Math.min(open, close) - halfRange * closeBias).toFixed(2));
    const high = Number((Math.max(open, close) + halfRange * (1 - closeBias)).toFixed(2));
    bars.push({
      timestamp: new Date(now - (count - i) * 86_400_000).toISOString(),
      open,
      high,
      low,
      close,
      volume: 2_500_000 + (i % 5) * 200_000,
    });
    price = close;
  }
  return bars;
}

test('Daily Scanner: Dual-Vector Gates (MA200, Liquidity) & 40/30/20/10 weighted scoring', () => {
  const norm = normalizeScannerWeights({
    weightTarget: 50,
    weightRsi: 30,
    weightVolatility: 10,
    weightNews: 10,
  });
  assert.equal(Number((norm.weightTarget + norm.weightRsi + norm.weightVolatility + norm.weightNews).toFixed(2)), 1);

  // Uptrend stock pulling back slightly to healthy RSI (35-55) above MA200
  const bullBars = makeSyntheticBars(220, 100, 0.12, 1.8, 0.8);
  // Add a mild 3-day cool-off then 2-day support bounce so RSI is in 40-55 sweet spot with accumulation
  for (let i = bullBars.length - 5; i < bullBars.length; i++) {
    const prev = bullBars[i - 1].close;
    const isBounce = i >= bullBars.length - 2;
    bullBars[i].open = prev;
    bullBars[i].close = Number((prev * (isBounce ? 1.004 : 0.994)).toFixed(2));
    bullBars[i].high = Number((Math.max(prev, bullBars[i].close) * 1.003).toFixed(2));
    bullBars[i].low = Number((Math.min(prev, bullBars[i].close) * 0.994).toFixed(2));
  }
  const bullLast = bullBars[bullBars.length - 1].close;

  const longRes = evaluateStockForVector(
    {
      ticker: 'BULL',
      name: 'Bull Corp',
      sector: 'Technology',
      closePrice: bullLast,
      changePct: 0.6,
      marketCapB: 120,
      avgVolume: 4_000_000,
      analystCount: 24,
      consensusTarget: Number((bullLast * 1.38).toFixed(2)),
      weightedTarget: Number((bullLast * 1.42).toFixed(2)),
      marketConfidenceScore: 82,
      bars1D: bullBars,
      newsHeadlines: [
        {
          title: 'Bull Corp beats earnings estimates and raises guidance on strong demand',
          publisher: 'Reuters',
          publishedAt: new Date().toISOString(),
          sentiment: 0.9,
          isMaterial: true,
        },
      ],
    },
    'LONG',
    DEFAULT_SCANNER_CONFIG,
    'RISK_ON'
  );

  assert.equal(longRes.aboveMa200, true);
  assert.equal(longRes.gateCheck.passedAll, true);
  assert.ok(longRes.finalScore >= 70, `Expected high long score, got ${longRes.finalScore}`);
  assert.equal(longRes.recommendation, 'BUY');

  // Downtrend stock below MA200 with negative target gap -> passes SHORT gate, fails LONG gate
  const bearBars = makeSyntheticBars(220, 200, -0.15, 2.0, 0.2);
  // Add a 6-day dead-cat bounce inside downtrend so RSI rebounds toward 55-70 while still well below MA200
  for (let i = bearBars.length - 6; i < bearBars.length; i++) {
    const prev = bearBars[i - 1].close;
    bearBars[i].open = prev;
    bearBars[i].close = Number((prev * 1.012).toFixed(2));
    bearBars[i].high = Number((prev * 1.015).toFixed(2));
    bearBars[i].low = Number((prev * 0.996).toFixed(2));
  }
  const bearLast = bearBars[bearBars.length - 1].close;

  const longBlocked = evaluateStockForVector(
    {
      ticker: 'BEAR',
      name: 'Bear Corp',
      sector: 'Retail',
      closePrice: bearLast,
      changePct: -1.4,
      marketCapB: 25,
      avgVolume: 3_000_000,
      analystCount: 15,
      consensusTarget: Number((bearLast * 0.85).toFixed(2)),
      recentDowngrades14d: 2,
      bars1D: bearBars,
    },
    'LONG',
    DEFAULT_SCANNER_CONFIG,
    'RISK_OFF'
  );
  assert.equal(longBlocked.gateCheck.ma200Passed, false);
  assert.notEqual(longBlocked.recommendation, 'BUY');

  const shortRes = evaluateStockForVector(
    {
      ticker: 'BEAR',
      name: 'Bear Corp',
      sector: 'Retail',
      closePrice: bearLast,
      changePct: -1.4,
      marketCapB: 25,
      avgVolume: 3_000_000,
      analystCount: 15,
      consensusTarget: Number((bearLast * 0.85).toFixed(2)),
      recentDowngrades14d: 2,
      bars1D: bearBars,
      newsHeadlines: [
        {
          title: 'Bear Corp cuts guidance and warns of weak demand amid investigation',
          publisher: 'Bloomberg',
          publishedAt: new Date().toISOString(),
          sentiment: -0.9,
          isMaterial: true,
        },
      ],
    },
    'SHORT',
    DEFAULT_SCANNER_CONFIG,
    'RISK_OFF'
  );
  assert.equal(shortRes.gateCheck.ma200Passed, true);
  assert.ok(shortRes.finalScore >= 70, `Expected high short score, got ${shortRes.finalScore}`);
  assert.equal(shortRes.recommendation, 'SELL');
});

test('Daily Scanner: Guardrails veto overbought longs, imminent earnings & Strict Institutional Distribution', () => {
  // Sharp rally pushing RSI > 72 -> Overbought brake must cap BUY to HOLD
  const hotBars = makeSyntheticBars(220, 100, 0.45, 1.5, 0.85);
  const hotLast = hotBars[hotBars.length - 1].close;
  const overboughtRes = evaluateStockForVector(
    {
      ticker: 'HOT',
      name: 'Hot Tech',
      sector: 'Technology',
      closePrice: hotLast,
      changePct: 2.1,
      marketCapB: 80,
      avgVolume: 5_000_000,
      analystCount: 20,
      consensusTarget: Number((hotLast * 1.45).toFixed(2)),
      bars1D: hotBars,
    },
    'LONG',
    DEFAULT_SCANNER_CONFIG,
    'RISK_ON'
  );
  assert.ok(overboughtRes.guardrailsTriggered.includes('OVERBOUGHT_BRAKE'));
  assert.equal(overboughtRes.recommendation, 'HOLD');

  // Imminent earnings (3 days away) must block new BUY
  const calmBars = makeSyntheticBars(220, 100, 0.08, 1.4, 0.75);
  const calmLast = calmBars[calmBars.length - 1].close;
  const earnRes = evaluateStockForVector(
    {
      ticker: 'EARN',
      name: 'Earn Corp',
      sector: 'Healthcare',
      closePrice: calmLast,
      changePct: 0.4,
      marketCapB: 40,
      avgVolume: 2_000_000,
      analystCount: 16,
      consensusTarget: Number((calmLast * 1.4).toFixed(2)),
      daysToEarnings: 3,
      bars1D: calmBars,
    },
    'LONG',
    DEFAULT_SCANNER_CONFIG,
    'RISK_ON'
  );
  assert.ok(earnRes.guardrailsTriggered.includes('EARNINGS_IMMINENT_BRAKE'));
  assert.notEqual(earnRes.recommendation, 'BUY');

  // Strict vs Advisory mode on Institutional Distribution
  const distFlow = {
    ...computeInstitutionalFlow('DIST', calmBars),
    flowStatus: 'CONFIRMED_DISTRIBUTION' as const,
  };
  const strictDist = evaluateStockForVector(
    {
      ticker: 'DIST',
      name: 'Dist Corp',
      sector: 'Technology',
      closePrice: calmLast,
      changePct: 0.2,
      marketCapB: 50,
      avgVolume: 3_000_000,
      analystCount: 18,
      consensusTarget: Number((calmLast * 1.45).toFixed(2)),
      bars1D: calmBars,
    },
    'LONG',
    { ...DEFAULT_SCANNER_CONFIG, confirmationMode: 'STRICT', rsiOverbought: 85 },
    'RISK_ON',
    'daily',
    distFlow
  );
  assert.equal(strictDist.confirmationBadge, 'INST_DISTRIBUTION_WARNING');
  assert.equal(strictDist.recommendation, 'HOLD');
});

test('News Sentiment NLP deduplicates headlines and inverts score cleanly for Short vector', () => {
  const now = new Date().toISOString();
  const raw = [
    { title: 'Acme Corp cuts guidance and warns of weak quarterly revenue', publisher: 'A', publishedAt: now },
    { title: 'Acme Corp cuts guidance and warns of weak quarterly revenue!', publisher: 'B', publishedAt: now },
  ];
  const longNews = scoreNewsHeadlines(raw, 'LONG', 14);
  const shortNews = scoreNewsHeadlines(raw, 'SHORT', 14);

  assert.equal(longNews.newsCount14d, 1); // deduplicated
  assert.ok(longNews.newsScore <= 25);
  assert.ok(shortNews.newsScore >= 75);
  assert.equal(longNews.adverseMaterialEvent, true);
  assert.equal(shortNews.adverseMaterialEvent, false);
});

test('Market Breadth computes A/D ratio, % above MA50/MA200, sector breadth & RISK_ON / RISK_OFF regimes', () => {
  const upBars = makeSyntheticBars(220, 100, 0.15, 1.5, 0.8);
  const inputs = Array.from({ length: 10 }, (_, idx) => ({
    ticker: `UP${idx}`,
    name: `Up ${idx}`,
    sector: idx < 5 ? 'Technology' : 'Financials',
    closePrice: upBars[upBars.length - 1].close,
    changePct: 1.2,
    marketCapB: 50,
    avgVolume: 3_000_000,
    analystCount: 12,
    consensusTarget: 160,
    bars1D: upBars,
  }));
  const breadth = computeMarketBreadth(inputs, 'SP500');
  assert.equal(breadth.advancingCount, 10);
  assert.equal(breadth.decliningCount, 0);
  assert.equal(breadth.pctAboveMa50, 100);
  assert.equal(breadth.pctAboveMa200, 100);
  assert.equal(breadth.breadthRegime, 'RISK_ON');
  assert.equal(breadth.sectorBreadth.length, 2);
});

test('Dynamic Trailing Stop-Loss enforces Ratchet Rule across ATR, Fixed% & Profit Tiers (Long & Short)', () => {
  // Long ATR Chandelier: Entry $100, ATR $4, K=2 -> Initial Stop $92. Peak rises to $130 -> Stop = $122
  const longAtr = calculateDynamicStop({
    vectorType: 'LONG',
    entryPrice: 100,
    currentPrice: 128,
    extremePriceSinceEntry: 130,
    currentActiveStop: 92,
    atr14: 4,
    analystTarget: 140,
    stopMode: 'ATR',
    atrMultiplier: 2,
  });
  assert.equal(longAtr.initialStopLoss, 92);
  assert.equal(longAtr.recommendedStopLoss, 122);
  assert.equal(longAtr.shouldUpgradeStop, true);
  assert.equal(longAtr.lockedProfitPct, 22);
  assert.equal(longAtr.riskRewardRatio, 5);
  assert.equal(longAtr.riskRewardStatus, 'FAVORABLE');

  // Ratchet Rule check: even if price pulls back & currentActiveStop is already $125, Long stop NEVER moves down!
  const ratchetCheck = calculateDynamicStop({
    vectorType: 'LONG',
    entryPrice: 100,
    currentPrice: 126,
    extremePriceSinceEntry: 130,
    currentActiveStop: 125,
    atr14: 4,
    stopMode: 'ATR',
    atrMultiplier: 2,
  });
  assert.equal(ratchetCheck.recommendedStopLoss, 125);

  // Profit Tiers: +12% -> Auto-Breakeven; +38% -> 1.2x ATR tight lock
  const tier1 = calculateDynamicStop({
    vectorType: 'LONG',
    entryPrice: 100,
    currentPrice: 112,
    extremePriceSinceEntry: 112,
    currentActiveStop: 92,
    atr14: 7,
    stopMode: 'PROFIT_TIERS',
  });
  assert.equal(tier1.recommendedStopLoss, 100); // Breakeven floor

  const tier3 = calculateDynamicStop({
    vectorType: 'LONG',
    entryPrice: 100,
    currentPrice: 138,
    extremePriceSinceEntry: 138,
    currentActiveStop: 100,
    atr14: 5,
    stopMode: 'PROFIT_TIERS',
  });
  assert.equal(tier3.recommendedStopLoss, 132); // 138 - 1.2*5 = 132

  // Short Fixed % Trailing: Entry $100, Trough $80, 8% trail -> Stop = $86.40 (locks +13.6% profit)
  const shortFixed = calculateDynamicStop({
    vectorType: 'SHORT',
    entryPrice: 100,
    currentPrice: 82,
    extremePriceSinceEntry: 80,
    currentActiveStop: 108,
    atr14: 4,
    stopMode: 'FIXED_PCT',
    fixedTrailPct: 8,
  });
  assert.equal(shortFixed.recommendedStopLoss, 86.4);
  assert.equal(shortFixed.lockedProfitPct, 13.6);
  assert.equal(shortFixed.shouldUpgradeStop, true);
});

test('Portfolio Risk Engine detects Sector Concentration (>30% cap) and 60-day Pairwise Correlation (>0.80)', () => {
  const sharedBars = makeSyntheticBars(80, 100, 0.1, 1.8, 0.6);
  const correlatedBars = sharedBars.map((b, i) => ({
    ...b,
    close: Number((b.close * 1.5 + (i % 2 === 0 ? 0.05 : -0.05)).toFixed(2)),
  }));
  const atrSeries = computeATRSeries(sharedBars, 14);
  assert.ok((atrSeries[atrSeries.length - 1] ?? 0) > 0);
  const sd = computeRollingStdDevPct(sharedBars.map((b) => b.close), 21);
  assert.ok(sd.stdDevPct >= 0);

  const r = computePearsonCorrelation(
    sharedBars.map((b) => b.close),
    correlatedBars.map((b) => b.close),
    60
  );
  assert.ok(r > 0.95, `Expected high correlation > 0.95, got ${r}`);

  const analysis = analyzePortfolioRisk(
    [
      { id: 'p1', symbol: 'NVDA', sector: 'Technology', vectorType: 'LONG', marketValue: 6000, bars1D: sharedBars },
      { id: 'p2', symbol: 'AMD', sector: 'Technology', vectorType: 'LONG', marketValue: 2000, bars1D: correlatedBars },
      { id: 'p3', symbol: 'JPM', sector: 'Financials', vectorType: 'LONG', marketValue: 2000 },
    ],
    30
  );

  assert.equal(analysis.concentrationWarnings.length, 1);
  assert.equal(analysis.concentrationWarnings[0].sector, 'Technology');
  assert.equal(analysis.concentrationWarnings[0].grossWeightPct, 80);
  assert.equal(analysis.correlationWarnings.length, 1);
  assert.equal(analysis.correlationWarnings[0].isHighRisk, true);
});

test('547-Stock S&P 500 + Nasdaq 100 Universe Registry covers >=500 unique tickers, 11 GICS sectors, and >=100 NDX100', () => {
  assert.ok(
    SP500_NDX100_UNIVERSE.length >= 500,
    `Expected >= 500 tickers, got ${SP500_NDX100_UNIVERSE.length}`
  );
  const uniqueSymbols = new Set(SP500_NDX100_UNIVERSE.map((c) => c.symbol));
  assert.equal(uniqueSymbols.size, SP500_NDX100_UNIVERSE.length);

  const sectors = new Set(SP500_NDX100_UNIVERSE.map((c) => c.sector));
  assert.equal(sectors.size, 11, `Expected all 11 GICS sectors, got ${sectors.size}`);

  const ndx = getUniverseByType('NDX100');
  assert.ok(ndx.length >= 100 && ndx.length < 150, `Expected 100-149 NDX100 tickers, got ${ndx.length}`);
  assert.ok(uniqueSymbols.has('NVDA') && uniqueSymbols.has('COST') && uniqueSymbols.has('JPM'));
});

test('Backtesting Engine (30/60/90d) evaluates Long & Short vectors independently and ranks optimal weight profiles', () => {
  const upBars = makeSyntheticBars(220, 100, 0.14, 1.5, 0.75);
  const downBars = makeSyntheticBars(220, 180, -0.14, 1.8, 0.25);

  const syntheticInputs = [
    ...Array.from({ length: 12 }, (_, idx) => ({
      ticker: `LONG${idx}`,
      name: `Long Leader ${idx}`,
      sector: 'Technology',
      closePrice: upBars[upBars.length - 1].close,
      changePct: 0.5,
      marketCapB: 80,
      avgVolume: 4_000_000,
      analystCount: 20,
      consensusTarget: Number((upBars[upBars.length - 1].close * 1.4).toFixed(2)),
      bars1D: upBars,
    })),
    ...Array.from({ length: 10 }, (_, idx) => ({
      ticker: `SHRT${idx}`,
      name: `Short Laggard ${idx}`,
      sector: 'Consumer Discretionary',
      closePrice: downBars[downBars.length - 1].close,
      changePct: -0.6,
      marketCapB: 25,
      avgVolume: 3_000_000,
      analystCount: 14,
      consensusTarget: Number((downBars[downBars.length - 1].close * 0.85).toFixed(2)),
      bars1D: downBars,
    })),
  ];

  const report = runScannerBacktest(syntheticInputs, DEFAULT_SCANNER_CONFIG);
  assert.deepEqual(report.horizons, [30, 60, 90]);
  assert.equal(report.longMetrics.length, 3);
  assert.equal(report.shortMetrics.length, 3);
  assert.ok(report.longMetrics[1].totalSignals > 0);
  assert.ok(report.longMetrics[1].avgReturnPct > 0);
  assert.ok(report.shortMetrics[1].totalSignals > 0);
  assert.ok(report.shortMetrics[1].avgReturnPct > 0);
  assert.equal(report.weightOptimization.length, 4);
  assert.equal(report.recommendedProfile.isRecommended, true);
});



