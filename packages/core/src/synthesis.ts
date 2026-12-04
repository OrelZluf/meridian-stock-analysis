import crypto from 'node:crypto';
import type {
  AISynthesisOutput,
  AnalystConsensus,
  FundamentalMetrics,
  SpreadMetrics,
  TechnicalSnapshot,
} from './types.js';
import { evaluateComplianceGuardrails } from './compliance.js';

export interface SynthesisInput {
  symbol: string;
  name: string;
  currentPrice: number;
  consensus: AnalystConsensus;
  spread: SpreadMetrics;
  technical: TechnicalSnapshot;
  fundamentals: FundamentalMetrics;
}

export interface SynthesisProviderConfig {
  provider: 'deterministic' | 'openai' | 'gemini';
  openAiApiKey?: string;
  openAiModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  timeoutMs?: number;
}

/**
 * Exact SHA-256 fingerprint from Technical Architecture Specification:
 * Hash = SHA-256(Symbol || ConsensusMean || RSI || MACD_Signal || LastEarningsReportDate)
 */
export function computeSynthesisHash(input: SynthesisInput): string {
  const payload = [
    input.symbol,
    input.consensus.targetMean.toFixed(2),
    input.technical.rsi14.toFixed(1),
    input.technical.macd.signal.toFixed(3),
    input.fundamentals.catalystLog.reportDate,
  ].join('|');

  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Deterministic rule-based synthesis template matching the Operational & Technical Specifications.
 * Used both as the zero-latency default engine and as the automatic fallback if an upstream LLM
 * exceeds 3,000 ms latency or fails compliance guardrail validation.
 */
export function buildDeterministicSynthesis(
  input: SynthesisInput,
  fallbackUsed = false
): AISynthesisOutput {
  const startedAt = performance.now();
  const { symbol, currentPrice, consensus, spread, technical, fundamentals } = input;
  const hash = computeSynthesisHash(input);

  const absSpread = Math.abs(spread.meanSpreadPct).toFixed(1);
  const directionText =
    spread.meanSpreadPct >= 0
      ? `${absSpread}% below its mean consensus target of $${consensus.targetMean.toFixed(2)}`
      : `${absSpread}% above its mean consensus target of $${consensus.targetMean.toFixed(2)}`;

  const structureDesc =
    technical.trend === 'Bullish'
      ? `maintaining an upward structure above its 50-day moving average ($${technical.movingAverages.sma50.toFixed(2)})`
      : technical.trend === 'Bearish'
        ? `trading in a downward alignment below its 50-day moving average ($${technical.movingAverages.sma50.toFixed(2)})`
        : `consolidating near its intermediate moving average cluster (SMA 50 at $${technical.movingAverages.sma50.toFixed(2)})`;

  const rsiDesc =
    technical.rsiPosture === 'Overbought'
      ? `RSI(14) at ${technical.rsi14.toFixed(1)} signals stretched overbought momentum`
      : technical.rsiPosture === 'Oversold'
        ? `RSI(14) at ${technical.rsi14.toFixed(1)} reflects deeply oversold conditions`
        : `RSI(14) at ${technical.rsi14.toFixed(1)} indicates balanced momentum without entering extreme territory`;

  const technicalSummary = `${symbol} is ${structureDesc}, while ${rsiDesc}. Nearest structural support sits at $${technical.pivots.nearestSupport.toFixed(2)} with overhead pivot resistance near $${technical.pivots.nearestResistance.toFixed(2)} (RVOL ${technical.rvol.toFixed(2)}x).`;

  const fwdPeText = fundamentals.valuation.forwardPE
    ? `${fundamentals.valuation.forwardPE.toFixed(1)}x forward earnings`
    : `${fundamentals.valuation.priceToSales.toFixed(1)}x sales`;

  const epsSurprise = fundamentals.catalystLog.epsSurprisePct;
  const surprisePhrase =
    epsSurprise >= 0
      ? `a +${epsSurprise.toFixed(1)}% EPS beat`
      : `a ${epsSurprise.toFixed(1)}% EPS miss`;

  const fundamentalSummary = `Shares trade at ${fwdPeText} alongside ${fundamentals.solvencyAndGrowth.yoyRevenueGrowthPct >= 0 ? '+' : ''}${fundamentals.solvencyAndGrowth.yoyRevenueGrowthPct.toFixed(1)}% YoY revenue growth and a ${fundamentals.solvencyAndGrowth.fcfYieldPct.toFixed(1)}% free cash flow yield. Following ${surprisePhrase} in ${fundamentals.catalystLog.quarter}, ${consensus.analystCount} covering analysts maintain a ${consensus.ratingLabel} consensus across a $${consensus.targetLow.toFixed(0)}–$${consensus.targetHigh.toFixed(0)} range.`;

  const combinedTakeaway = `${symbol} ($${currentPrice.toFixed(2)}) is currently trading ${directionText} with ${technical.macd.state.toLowerCase()} and RSI at ${technical.rsi14.toFixed(1)}.`;

  const valuationTension =
    spread.zone === 'upside'
      ? `Discounted ${absSpread}% vs. Wall Street Mean ($${consensus.targetMean.toFixed(2)})`
      : spread.zone === 'overvalued'
        ? `Premium of ${absSpread}% over Wall Street Mean ($${consensus.targetMean.toFixed(2)})`
        : `Aligned within ${absSpread}% of Fair Value Mean ($${consensus.targetMean.toFixed(2)})`;

  const momentumContext = `${technical.trend} (${technical.emaStacking}) · RSI ${technical.rsi14.toFixed(1)} (${technical.rsiPosture})`;

  const guardrails = evaluateComplianceGuardrails(
    `${technicalSummary} ${fundamentalSummary} ${combinedTakeaway}`
  );

  return {
    symbol,
    technicalSummary,
    fundamentalSummary,
    combinedTakeaway,
    valuationTension,
    momentumContext,
    hash,
    provider: 'deterministic',
    fallbackUsed,
    guardrailsPassed: guardrails.passed,
    latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Orchestrates optional LLM synthesis (temperature=0.1, top_p=0.9, strict JSON schema,
 * 3,000ms SLA circuit breaker, and hard-coded compliance guardrails) with automatic
 * fallback to deterministic synthesis.
 */
export async function generateAISynthesis(
  input: SynthesisInput,
  config: SynthesisProviderConfig = { provider: 'deterministic' }
): Promise<AISynthesisOutput> {
  const timeoutMs = config.timeoutMs ?? 3000;
  const hash = computeSynthesisHash(input);

  if (config.provider === 'openai' && config.openAiApiKey) {
    const startedAt = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const prompt = [
        'You are a factual financial data summarizer. Do NOT give investment advice, recommendations, or speculative guarantees.',
        'Never use phrases like "buy now", "sell short", "guaranteed", or "you should buy/sell".',
        'Return strict JSON with keys: technicalSummary (2 sentences), fundamentalSummary (2 sentences), combinedTakeaway (1-2 sentences).',
        `Data: ${JSON.stringify({
          symbol: input.symbol,
          price: input.currentPrice,
          targetMean: input.consensus.targetMean,
          targetLow: input.consensus.targetLow,
          targetHigh: input.consensus.targetHigh,
          spreadPct: input.spread.meanSpreadPct,
          analystCount: input.consensus.analystCount,
          consensusRating: input.consensus.ratingLabel,
          trend: input.technical.trend,
          rsi14: input.technical.rsi14,
          macdState: input.technical.macd.state,
          support: input.technical.pivots.nearestSupport,
          resistance: input.technical.pivots.nearestResistance,
          forwardPE: input.fundamentals.valuation.forwardPE,
          yoyRevGrowth: input.fundamentals.solvencyAndGrowth.yoyRevenueGrowthPct,
          lastEarnings: input.fundamentals.catalystLog,
        })}`,
      ].join('\n');

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: config.openAiModel ?? 'gpt-4o-mini',
          temperature: 0.1,
          top_p: 0.9,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      clearTimeout(timer);

      if (!res.ok) {
        return buildDeterministicSynthesis(input, true);
      }

      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) return buildDeterministicSynthesis(input, true);

      const parsed = JSON.parse(raw) as {
        technicalSummary?: string;
        fundamentalSummary?: string;
        combinedTakeaway?: string;
      };
      const combined = `${parsed.technicalSummary ?? ''} ${parsed.fundamentalSummary ?? ''} ${parsed.combinedTakeaway ?? ''}`;
      const guardrails = evaluateComplianceGuardrails(combined);

      if (
        !guardrails.passed ||
        !parsed.technicalSummary ||
        !parsed.fundamentalSummary ||
        !parsed.combinedTakeaway
      ) {
        return buildDeterministicSynthesis(input, true);
      }

      const det = buildDeterministicSynthesis(input, false);
      return {
        ...det,
        technicalSummary: parsed.technicalSummary,
        fundamentalSummary: parsed.fundamentalSummary,
        combinedTakeaway: parsed.combinedTakeaway,
        hash,
        provider: 'openai',
        fallbackUsed: false,
        guardrailsPassed: true,
        latencyMs: Math.round(performance.now() - startedAt),
      };
    } catch {
      clearTimeout(timer);
      return buildDeterministicSynthesis(input, true);
    }
  }

  if (config.provider === 'gemini' && config.geminiApiKey) {
    const startedAt = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const model = config.geminiModel ?? 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generationConfig: {
            temperature: 0.1,
            topP: 0.9,
            responseMimeType: 'application/json',
          },
          contents: [
            {
              parts: [
                {
                  text: `Summarize strictly factually with zero investment advice or prescriptive words. Return JSON with technicalSummary, fundamentalSummary, combinedTakeaway for ${input.symbol} at $${input.currentPrice} vs mean target $${input.consensus.targetMean} (spread ${input.spread.meanSpreadPct}%), trend ${input.technical.trend}, RSI ${input.technical.rsi14}, forward P/E ${input.fundamentals.valuation.forwardPE}.`,
                },
              ],
            },
          ],
        }),
      });
      clearTimeout(timer);
      if (!res.ok) return buildDeterministicSynthesis(input, true);
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return buildDeterministicSynthesis(input, true);
      const parsed = JSON.parse(text) as {
        technicalSummary?: string;
        fundamentalSummary?: string;
        combinedTakeaway?: string;
      };
      const combined = `${parsed.technicalSummary ?? ''} ${parsed.fundamentalSummary ?? ''} ${parsed.combinedTakeaway ?? ''}`;
      const guardrails = evaluateComplianceGuardrails(combined);
      if (
        !guardrails.passed ||
        !parsed.technicalSummary ||
        !parsed.fundamentalSummary ||
        !parsed.combinedTakeaway
      ) {
        return buildDeterministicSynthesis(input, true);
      }
      const det = buildDeterministicSynthesis(input, false);
      return {
        ...det,
        technicalSummary: parsed.technicalSummary,
        fundamentalSummary: parsed.fundamentalSummary,
        combinedTakeaway: parsed.combinedTakeaway,
        hash,
        provider: 'gemini',
        fallbackUsed: false,
        guardrailsPassed: true,
        latencyMs: Math.round(performance.now() - startedAt),
      };
    } catch {
      clearTimeout(timer);
      return buildDeterministicSynthesis(input, true);
    }
  }

  return buildDeterministicSynthesis(input, false);
}
