import { EventEmitter } from 'node:events';
import {
  buildDeterministicSynthesis,
  computeSpreadMetrics,
  computeSynthesisHash,
  computeTechnicalSnapshot,
  generateAISynthesis,
  generateHistoricalCandles,
  SEED_EQUITIES,
  withDisclaimer,
  type AISynthesisOutput,
  type AlertEvent,
  type AnalystConsensus,
  type AnalystRevision,
  type DataMode,
  type EquityDetail,
  type EquitySummary,
  type FundamentalMetrics,
  type IndicatorSeriesPoint,
  type OHLCVBar,
  type ScreenerFilters,
  type SystemTelemetry,
  type TechnicalSnapshot,
  type TickEvent,
  type Timeframe,
} from '@meridian/core';
import { detectUsMarketSession, type AppConfig } from '../config.js';
import { MeridianCache } from '../storage/cache.js';
import { MeridianDatabase } from '../storage/db.js';
import { IngestionCircuitBreaker } from '../ingestion/circuitBreaker.js';
import {
  FinnhubMarketProvider,
  PolygonMarketProvider,
  SimulatedMarketProvider,
  type IncomingQuoteTick,
  type MarketDataProvider,
} from '../ingestion/provider.js';

interface InternalEquityState {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  sector: string;
  industry: string;
  marketCapB: number;
  previousClose: number;
  avgVolume: number;
  tick: TickEvent;
  consensus: AnalystConsensus;
  fundamentals: FundamentalMetrics;
  candles: Record<Timeframe, OHLCVBar[]>;
  technicals: Record<Timeframe, TechnicalSnapshot>;
  series: Record<Timeframe, IndicatorSeriesPoint[]>;
  aiSynthesis: AISynthesisOutput;
  lastSynthesisPrice: number;
}

export class MarketEngine extends EventEmitter {
  private equities = new Map<string, InternalEquityState>();
  private provider: MarketDataProvider;
  private circuitBreaker = new IngestionCircuitBreaker();
  private startedAtMs = Date.now();
  private ticksProcessed = 0;
  private alertsEvaluated = 0;
  private alertCooldowns = new Map<string, number>();

  constructor(
    private config: AppConfig,
    public readonly db: MeridianDatabase,
    public readonly cache: MeridianCache
  ) {
    super();

    if (config.marketDataProvider === 'finnhub' && config.finnhubApiKey) {
      this.provider = new FinnhubMarketProvider(config.finnhubApiKey);
    } else if (config.marketDataProvider === 'polygon' && config.polygonApiKey) {
      this.provider = new PolygonMarketProvider(config.polygonApiKey);
    } else {
      this.provider = new SimulatedMarketProvider();
    }

    this.bootstrapUniverse();
  }

  private bootstrapUniverse(): void {
    const session = detectUsMarketSession();
    const now = new Date().toISOString();

    for (const seed of SEED_EQUITIES) {
      const candles15m = generateHistoricalCandles(seed, '15m', 96);
      const candles1h = generateHistoricalCandles(seed, '1h', 110);
      const candles1D = generateHistoricalCandles(seed, '1D', 120);

      const initialVol = Math.round(seed.avgVolume * (0.72 + Math.random() * 0.55));
      const rvol = Number((initialVol / seed.avgVolume).toFixed(2));
      const change = Number((seed.basePrice - seed.previousClose).toFixed(2));
      const changePct = Number(((change / seed.previousClose) * 100).toFixed(2));

      const tick: TickEvent = {
        timestamp: now,
        symbol: seed.symbol,
        bid: Number((seed.basePrice - 0.02).toFixed(2)),
        ask: Number((seed.basePrice + 0.02).toFixed(2)),
        lastPrice: seed.basePrice,
        previousClose: seed.previousClose,
        change,
        changePct,
        volume: initialVol,
        avgVolume: seed.avgVolume,
        rvol,
        tradeConditions: ['REGULAR'],
        session,
        dataMode: this.circuitBreaker.getMode(),
        delaySeconds: this.circuitBreaker.getDelaySeconds(),
        latencyMs: this.circuitBreaker.getLatencyMs(),
      };

      const tech15m = computeTechnicalSnapshot(candles15m, '15m', rvol);
      const tech1h = computeTechnicalSnapshot(candles1h, '1h', rvol);
      const tech1D = computeTechnicalSnapshot(candles1D, '1D', rvol);

      const spread = computeSpreadMetrics(seed.basePrice, seed.consensus);
      const synthesis = buildDeterministicSynthesis({
        symbol: seed.symbol,
        name: seed.name,
        currentPrice: seed.basePrice,
        consensus: seed.consensus,
        spread,
        technical: tech1D.snapshot,
        fundamentals: seed.fundamentals,
      });

      const state: InternalEquityState = {
        symbol: seed.symbol,
        name: seed.name,
        exchange: seed.exchange,
        sector: seed.sector,
        industry: seed.industry,
        marketCapB: seed.marketCapB,
        previousClose: seed.previousClose,
        avgVolume: seed.avgVolume,
        tick,
        consensus: seed.consensus,
        fundamentals: seed.fundamentals,
        candles: { '15m': candles15m, '1h': candles1h, '1D': candles1D },
        technicals: {
          '15m': tech15m.snapshot,
          '1h': tech1h.snapshot,
          '1D': tech1D.snapshot,
        },
        series: {
          '15m': tech15m.series,
          '1h': tech1h.series,
          '1D': tech1D.series,
        },
        aiSynthesis: synthesis,
        lastSynthesisPrice: seed.basePrice,
      };

      this.equities.set(seed.symbol, state);

      // Populate Redis-compatible cache namespaces matching Tech Spec TTLs
      this.cache.set(`quote:${seed.symbol}`, tick, null);
      this.cache.set(`consensus:${seed.symbol}`, seed.consensus, 15 * 60);
      this.cache.set(`fundamentals:${seed.symbol}`, seed.fundamentals, 24 * 3600);
      this.cache.set(`synthesis:${seed.symbol}`, synthesis, 3600);

      // Persist initial compliance audit trail for top symbols so Audit UI is populated
      if (['NVDA', 'MSFT', 'AAPL', 'AMZN', 'TSLA', 'AMD', 'PLTR'].includes(seed.symbol)) {
        this.db.recordSynthesisAudit({
          symbol: seed.symbol,
          inputHash: synthesis.hash,
          provider: synthesis.provider,
          promptParameters: { temperature: 0.1, top_p: 0.9, mode: 'json_schema' },
          inputIndicators: {
            price: seed.basePrice,
            targetMean: seed.consensus.targetMean,
            spreadPct: spread.meanSpreadPct,
            rsi14: tech1D.snapshot.rsi14,
            macdSignal: tech1D.snapshot.macd.signal,
            lastEarnings: seed.fundamentals.catalystLog.reportDate,
          },
          outputPayload: synthesis,
          guardrailsPassed: synthesis.guardrailsPassed,
          fallbackUsed: synthesis.fallbackUsed,
          latencyMs: synthesis.latencyMs,
        });
      }
    }
  }

  start(): void {
    const symbols = Array.from(this.equities.keys());
    const initialPrices: Record<string, number> = {};
    for (const [sym, st] of this.equities.entries()) {
      initialPrices[sym] = st.tick.lastPrice;
    }

    this.provider.start(
      symbols,
      initialPrices,
      (incoming) => this.handleIncomingTick(incoming),
      (revision) => this.handleAnalystRevision(revision)
    );
  }

  stop(): void {
    this.provider.stop();
  }

  setDataMode(mode: DataMode): SystemTelemetry {
    this.circuitBreaker.setModeOverride(mode);
    if (mode === 'rest_fallback') {
      this.provider.setCadenceMs(1000);
    } else if (mode === 'delayed') {
      this.provider.setCadenceMs(2500);
    } else {
      this.provider.setCadenceMs(750);
    }

    // Update cached tick flags immediately
    const delaySeconds = this.circuitBreaker.getDelaySeconds();
    const latencyMs = this.circuitBreaker.getLatencyMs();
    for (const st of this.equities.values()) {
      st.tick = { ...st.tick, dataMode: mode, delaySeconds, latencyMs };
      this.cache.set(`quote:${st.symbol}`, st.tick, null);
    }

    const telemetry = this.getTelemetry(0);
    this.emit('system_status', telemetry);
    return telemetry;
  }

  private handleIncomingTick(incoming: IncomingQuoteTick): void {
    const state = this.equities.get(incoming.symbol);
    if (!state) return;

    this.ticksProcessed++;
    const session = detectUsMarketSession();
    const dataMode = this.circuitBreaker.getMode();
    const delaySeconds = this.circuitBreaker.getDelaySeconds();
    const latencyMs = this.circuitBreaker.getLatencyMs();

    const volume = state.tick.volume + incoming.volumeDelta;
    const rvol = Number((volume / Math.max(1, state.avgVolume)).toFixed(2));
    const change = Number((incoming.price - state.previousClose).toFixed(2));
    const changePct = Number(((change / state.previousClose) * 100).toFixed(2));

    const timestamp =
      dataMode === 'delayed'
        ? new Date(Date.now() - 900 * 1000).toISOString()
        : incoming.timestamp;

    const tick: TickEvent = {
      timestamp,
      symbol: state.symbol,
      bid: incoming.bid,
      ask: incoming.ask,
      lastPrice: incoming.price,
      previousClose: state.previousClose,
      change,
      changePct,
      volume,
      avgVolume: state.avgVolume,
      rvol,
      tradeConditions: incoming.tradeConditions,
      session,
      dataMode,
      delaySeconds,
      latencyMs,
    };

    state.tick = tick;

    // Update latest OHLCV candle across timeframes
    for (const tf of ['15m', '1h', '1D'] as Timeframe[]) {
      const bars = state.candles[tf];
      const latest = bars[bars.length - 1];
      if (latest) {
        latest.close = incoming.price;
        latest.high = Math.max(latest.high, incoming.price);
        latest.low = Math.min(latest.low, incoming.price);
        latest.volume += incoming.volumeDelta;
      }
    }

    // Recompute 1D technical snapshot & spread metrics
    const tech1D = computeTechnicalSnapshot(state.candles['1D'], '1D', rvol);
    state.technicals['1D'] = tech1D.snapshot;
    state.series['1D'] = tech1D.series;

    const spread = computeSpreadMetrics(incoming.price, state.consensus);

    // Cache update + Pub/Sub fan-out
    this.cache.set(`quote:${state.symbol}`, tick, null);
    this.cache.publish(`pubsub:ticks:${state.symbol}`, {
      symbol: state.symbol,
      tick,
      spread,
      rsi14: tech1D.snapshot.rsi14,
      trend: tech1D.snapshot.trend,
    });

    // Trigger synthesis refresh if price diverged > 2.5% from last synthesis
    const driftPct =
      Math.abs(incoming.price - state.lastSynthesisPrice) /
      Math.max(1, state.lastSynthesisPrice);
    if (driftPct >= 0.025) {
      state.lastSynthesisPrice = incoming.price;
      void this.refreshSynthesis(state.symbol);
    }

    // Evaluate alerts on tick
    this.evaluateTickAlerts(state, spread.meanSpreadPct);

    this.emit('tick', {
      symbol: state.symbol,
      tick,
      spread,
      rsi14: tech1D.snapshot.rsi14,
      trend: tech1D.snapshot.trend,
    });
  }

  private handleAnalystRevision(revision: AnalystRevision): void {
    const state = this.equities.get(revision.symbol);
    if (!state) return;

    const updatedRevisions = [revision, ...state.consensus.revisions].slice(0, 12);
    // Gently shift targetMean toward the new institutional target
    const newMean = Number(
      (
        (state.consensus.targetMean * (state.consensus.analystCount - 1) +
          revision.newTarget) /
        state.consensus.analystCount
      ).toFixed(2)
    );

    state.consensus = {
      ...state.consensus,
      targetMean: newMean,
      targetHigh: Math.max(state.consensus.targetHigh, revision.newTarget),
      targetLow: Math.min(state.consensus.targetLow, revision.newTarget),
      revisions: updatedRevisions,
      lastUpdatedAt: revision.publishedAt,
      recentRevisionCount30d: state.consensus.recentRevisionCount30d + 1,
      revisionDirection7d:
        revision.action === 'Target Raised' || revision.action === 'Upgrade'
          ? 'up'
          : 'down',
    };

    this.cache.set(`consensus:${state.symbol}`, state.consensus, 15 * 60);
    void this.refreshSynthesis(state.symbol);

    // Evaluate analyst_revision alert rules
    const rules = this.db
      .listAlertRules()
      .filter((r) => r.enabled && r.symbol === state.symbol && r.ruleType === 'analyst_revision');
    const spread = computeSpreadMetrics(state.tick.lastPrice, state.consensus);

    for (const rule of rules) {
      const event = this.db.recordAlertEvent({
        ruleId: rule.id,
        symbol: state.symbol,
        ruleType: rule.ruleType,
        message: `${revision.firm} ${revision.action} on ${state.symbol}: new target $${revision.newTarget} (${revision.rating})`,
        currentPrice: state.tick.lastPrice,
        targetMean: state.consensus.targetMean,
        spreadPct: spread.meanSpreadPct,
        channels: rule.channels,
        triggeredAt: revision.publishedAt,
      });
      this.db.markRuleTriggered(rule.id, revision.publishedAt);
      this.emit('alert', event);
    }

    this.emit('revision', {
      symbol: state.symbol,
      revision,
      consensus: state.consensus,
      spread,
    });
  }

  private evaluateTickAlerts(state: InternalEquityState, meanSpreadPct: number): void {
    const rules = this.db
      .listAlertRules()
      .filter((r) => r.enabled && r.symbol === state.symbol && r.ruleType !== 'analyst_revision');
    if (rules.length === 0) return;

    const nowMs = Date.now();
    const price = state.tick.lastPrice;
    const rsi = state.technicals['1D'].rsi14;

    for (const rule of rules) {
      this.alertsEvaluated++;
      const lastFired = this.alertCooldowns.get(rule.id) ?? 0;
      // 90-second cooldown per rule to prevent spam during volatile ticks
      if (nowMs - lastFired < 90_000) continue;

      let triggered = false;
      let message = '';

      switch (rule.ruleType) {
        case 'spread_above_pct':
          if (meanSpreadPct >= rule.threshold) {
            triggered = true;
            message = `${state.symbol} upside spread reached +${meanSpreadPct.toFixed(1)}% (threshold ≥ ${rule.threshold}%) vs $${state.consensus.targetMean.toFixed(2)} mean target.`;
          }
          break;
        case 'target_proximity_pct':
          if (Math.abs(meanSpreadPct) <= rule.threshold) {
            triggered = true;
            message = `${state.symbol} ($${price.toFixed(2)}) crossed within ${Math.abs(meanSpreadPct).toFixed(1)}% of mean target $${state.consensus.targetMean.toFixed(2)}.`;
          }
          break;
        case 'price_above':
          if (price >= rule.threshold) {
            triggered = true;
            message = `${state.symbol} broke above $${rule.threshold.toFixed(2)} (last $${price.toFixed(2)}).`;
          }
          break;
        case 'price_below':
          if (price <= rule.threshold) {
            triggered = true;
            message = `${state.symbol} dropped below $${rule.threshold.toFixed(2)} (last $${price.toFixed(2)}).`;
          }
          break;
        case 'rsi_above':
          if (rsi >= rule.threshold) {
            triggered = true;
            message = `${state.symbol} RSI(14) reached ${rsi.toFixed(1)} (≥ ${rule.threshold} momentum alert).`;
          }
          break;
        case 'rsi_below':
          if (rsi <= rule.threshold) {
            triggered = true;
            message = `${state.symbol} RSI(14) dipped to ${rsi.toFixed(1)} (≤ ${rule.threshold} oversold alert).`;
          }
          break;
      }

      if (triggered) {
        this.alertCooldowns.set(rule.id, nowMs);
        const nowIso = new Date(nowMs).toISOString();
        this.db.markRuleTriggered(rule.id, nowIso);
        const event: AlertEvent = this.db.recordAlertEvent({
          ruleId: rule.id,
          symbol: state.symbol,
          ruleType: rule.ruleType,
          message,
          currentPrice: price,
          targetMean: state.consensus.targetMean,
          spreadPct: meanSpreadPct,
          channels: rule.channels,
          triggeredAt: nowIso,
        });
        this.emit('alert', event);
      }
    }
  }

  async refreshSynthesis(symbol: string, force = false): Promise<AISynthesisOutput | null> {
    const state = this.equities.get(symbol.toUpperCase());
    if (!state) return null;

    const spread = computeSpreadMetrics(state.tick.lastPrice, state.consensus);
    const input = {
      symbol: state.symbol,
      name: state.name,
      currentPrice: state.tick.lastPrice,
      consensus: state.consensus,
      spread,
      technical: state.technicals['1D'],
      fundamentals: state.fundamentals,
    };

    const nextHash = computeSynthesisHash(input);
    if (!force && state.aiSynthesis.hash === nextHash) {
      return state.aiSynthesis;
    }

    const output = await generateAISynthesis(input, this.config.synthesis);
    state.aiSynthesis = output;
    state.lastSynthesisPrice = state.tick.lastPrice;
    this.cache.set(`synthesis:${state.symbol}`, output, 3600);

    this.db.recordSynthesisAudit({
      symbol: state.symbol,
      inputHash: output.hash,
      provider: output.provider,
      promptParameters: {
        temperature: 0.1,
        top_p: 0.9,
        timeoutMs: this.config.synthesis.timeoutMs ?? 3000,
      },
      inputIndicators: {
        price: state.tick.lastPrice,
        targetMean: state.consensus.targetMean,
        spreadPct: spread.meanSpreadPct,
        rsi14: state.technicals['1D'].rsi14,
        macdSignal: state.technicals['1D'].macd.signal,
        lastEarnings: state.fundamentals.catalystLog.reportDate,
      },
      outputPayload: output,
      guardrailsPassed: output.guardrailsPassed,
      fallbackUsed: output.fallbackUsed,
      latencyMs: output.latencyMs,
    });

    return output;
  }

  listEquities(): EquitySummary[] {
    return Array.from(this.equities.values()).map((st) => this.toSummary(st));
  }

  getEquityDetail(symbol: string): EquityDetail | null {
    const st = this.equities.get(symbol.toUpperCase());
    if (!st) return null;

    // Ensure 15m and 1h technicals are fresh when detailed view is opened
    const tech15m = computeTechnicalSnapshot(st.candles['15m'], '15m', st.tick.rvol);
    const tech1h = computeTechnicalSnapshot(st.candles['1h'], '1h', st.tick.rvol);
    st.technicals['15m'] = tech15m.snapshot;
    st.series['15m'] = tech15m.series;
    st.technicals['1h'] = tech1h.snapshot;
    st.series['1h'] = tech1h.series;

    // Exercise cache read paths for telemetry
    this.cache.get(`quote:${st.symbol}`);
    this.cache.get(`consensus:${st.symbol}`);
    this.cache.get(`fundamentals:${st.symbol}`);
    this.cache.get(`synthesis:${st.symbol}`);

    return withDisclaimer({
      ...this.toSummary(st),
      technicals: st.technicals,
      candles: st.candles,
      series: st.series,
    });
  }

  runScreener(filters: ScreenerFilters): {
    results: EquitySummary[];
    totalMatches: number;
    executionTimeMs: number;
  } {
    const start = performance.now();
    let list = this.listEquities();

    if (filters.query && filters.query.trim().length > 0) {
      const q = filters.query.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.symbol.toLowerCase().includes(q) ||
          e.name.toLowerCase().includes(q) ||
          e.sector.toLowerCase().includes(q) ||
          e.industry.toLowerCase().includes(q)
      );
    }

    if (typeof filters.minSpreadPct === 'number') {
      list = list.filter((e) => e.spread.meanSpreadPct >= filters.minSpreadPct!);
    }
    if (typeof filters.maxSpreadPct === 'number') {
      list = list.filter((e) => e.spread.meanSpreadPct <= filters.maxSpreadPct!);
    }
    if (typeof filters.minAnalysts === 'number') {
      list = list.filter((e) => e.consensus.analystCount >= filters.minAnalysts!);
    }
    if (filters.consensusRatings && filters.consensusRatings.length > 0) {
      list = list.filter((e) =>
        filters.consensusRatings!.includes(e.consensus.ratingLabel)
      );
    }
    if (filters.sectors && filters.sectors.length > 0) {
      list = list.filter((e) => filters.sectors!.includes(e.sector));
    }
    if (typeof filters.minMarketCapB === 'number') {
      list = list.filter((e) => e.marketCapB >= filters.minMarketCapB!);
    }
    if (typeof filters.maxMarketCapB === 'number') {
      list = list.filter((e) => e.marketCapB <= filters.maxMarketCapB!);
    }
    if (typeof filters.maxForwardPE === 'number') {
      list = list.filter(
        (e) =>
          e.fundamentals.valuation.forwardPE !== null &&
          e.fundamentals.valuation.forwardPE <= filters.maxForwardPE!
      );
    }
    if (typeof filters.minDividendYieldPct === 'number') {
      list = list.filter(
        (e) => e.fundamentals.valuation.dividendYieldPct >= filters.minDividendYieldPct!
      );
    }
    if (filters.revisionWindow && filters.revisionDirection && filters.revisionDirection !== 'any') {
      const dirField =
        filters.revisionWindow === '7d'
          ? 'revisionDirection7d'
          : filters.revisionWindow === '14d'
            ? 'revisionDirection14d'
            : 'revisionDirection30d';
      list = list.filter((e) => e.consensus[dirField] === filters.revisionDirection);
    }
    if (filters.trend && filters.trend !== 'any') {
      list = list.filter((e) => e.technical1D.trend === filters.trend);
    }

    const sortBy = filters.sortBy ?? 'meanSpreadPct';
    const sortDir = filters.sortDir ?? 'desc';
    const mult = sortDir === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      const getVal = (e: EquitySummary): number => {
        switch (sortBy) {
          case 'meanSpreadPct':
            return e.spread.meanSpreadPct;
          case 'marketCapB':
            return e.marketCapB;
          case 'changePct':
            return e.tick.changePct;
          case 'analystCount':
            return e.consensus.analystCount;
          case 'forwardPE':
            return e.fundamentals.valuation.forwardPE ?? 999;
          case 'rsi14':
            return e.technical1D.rsi14;
          case 'rvol':
            return e.tick.rvol;
          default:
            return e.spread.meanSpreadPct;
        }
      };
      return (getVal(a) - getVal(b)) * mult;
    });

    return {
      results: list,
      totalMatches: list.length,
      executionTimeMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  getTelemetry(activeWsClients: number): SystemTelemetry {
    return {
      provider: this.provider.name,
      dataMode: this.circuitBreaker.getMode(),
      delaySeconds: this.circuitBreaker.getDelaySeconds(),
      marketSession: detectUsMarketSession(),
      circuitBreakerState: this.circuitBreaker.getState(),
      simulatedLatencyMs: this.circuitBreaker.getLatencyMs(),
      activeWsClients,
      ticksProcessed: this.ticksProcessed,
      alertsEvaluated: this.alertsEvaluated,
      cacheStats: this.cache.getStats(),
      uptimeSeconds: Math.round((Date.now() - this.startedAtMs) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  private toSummary(st: InternalEquityState): EquitySummary {
    const spread = computeSpreadMetrics(st.tick.lastPrice, st.consensus);
    return {
      symbol: st.symbol,
      name: st.name,
      exchange: st.exchange,
      sector: st.sector,
      industry: st.industry,
      marketCapB: st.marketCapB,
      tick: st.tick,
      consensus: st.consensus,
      spread,
      fundamentals: st.fundamentals,
      technical1D: st.technicals['1D'],
      aiSynthesis: st.aiSynthesis,
    };
  }
}
