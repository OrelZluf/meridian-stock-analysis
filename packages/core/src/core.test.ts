import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSpreadPct,
  classifySpreadZone,
  computeSpreadMetrics,
  computeTechnicalSnapshot,
  computeSynthesisHash,
  buildDeterministicSynthesis,
  evaluateComplianceGuardrails,
  withDisclaimer,
  SEED_EQUITIES,
  generateHistoricalCandles,
} from './index.js';

test('Spread (%) formula computes exact upside and overvalued spreads', () => {
  assert.equal(calculateSpreadPct(150, 125.5), 19.52);
  assert.equal(calculateSpreadPct(100, 125), -20);
  assert.equal(classifySpreadZone(19.52), 'upside');
  assert.equal(classifySpreadZone(1.2), 'fair_value');
  assert.equal(classifySpreadZone(-12.5), 'overvalued');
});

test('Technical indicator engine computes RSI, MACD, MAs, Bollinger Bands, and Pivots', () => {
  const nvda = SEED_EQUITIES[0];
  const bars = generateHistoricalCandles(nvda, '1D', 120);
  const { snapshot, series } = computeTechnicalSnapshot(bars, '1D', 1.35);

  assert.equal(series.length, 120);
  assert.ok(snapshot.rsi14 >= 0 && snapshot.rsi14 <= 100);
  assert.ok(snapshot.bollingerBands.upper >= snapshot.bollingerBands.middle);
  assert.ok(snapshot.bollingerBands.middle >= snapshot.bollingerBands.lower);
  assert.ok(snapshot.pivots.nearestResistance >= snapshot.pivots.nearestSupport);
  assert.equal(snapshot.rvol, 1.35);
});

test('AI synthesis generates deterministic SHA-256 fingerprint and enforces compliance guardrails', () => {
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

  const synthesis = buildDeterministicSynthesis(input);
  assert.equal(synthesis.guardrailsPassed, true);
  assert.equal(synthesis.hash, hash1);

  const badCheck = evaluateComplianceGuardrails('You should buy now for guaranteed profit!');
  assert.equal(badCheck.passed, false);
  assert.ok(badCheck.violations.length >= 2);

  const wrapped = withDisclaimer({ symbol: 'NVDA' });
  assert.ok(wrapped._disclaimer.includes('Informational purposes only'));
});
