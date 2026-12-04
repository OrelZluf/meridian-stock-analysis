import crypto from 'node:crypto';
import {
  buildDeterministicSynthesis,
  computeSpreadMetrics,
  computeSynthesisHash,
  computeTechnicalSnapshot,
  generateAISynthesis,
  generateHistoricalCandles,
  SEC_COMPLIANCE_DISCLAIMER,
  SEED_EQUITIES,
  withDisclaimer,
  type AISynthesisOutput,
  type AlertEvent,
  type AlertRule,
  type AlertRuleType,
  type AnalystConsensus,
  type DataMode,
  type EquityDetail,
  type EquitySummary,
  type FundamentalMetrics,
  type IndicatorSeriesPoint,
  type MarketSession,
  type OHLCVBar,
  type ScreenerFilters,
  type SpreadMetrics,
  type SynthesisAuditRecord,
  type SystemTelemetry,
  type TechnicalSnapshot,
  type TickEvent,
  type Timeframe,
  type TrendOrientation,
  type Watchlist,
} from '@meridian/core';

interface InternalEquity {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  sector: string;
  industry: string;
  marketCapB: number;
  basePrice: number;
  previousClose: number;
  avgVolume: number;
  tick: TickEvent;
  consensus: AnalystConsensus;
  fundamentals: FundamentalMetrics;
  candles: Record<Timeframe, OHLCVBar[]>;
  technicals: Record<Timeframe, TechnicalSnapshot>;
  series: Record<Timeframe, IndicatorSeriesPoint[]>;
  aiSynthesis: AISynthesisOutput;
}

export interface StreamTickPayload {
  symbol: string;
  tick: TickEvent;
  spread: SpreadMetrics;
  rsi14: number;
  trend: TrendOrientation;
}

function detectUsMarketSession(date = new Date()): MarketSession {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '10');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  if (weekday === 'Sat' || weekday === 'Sun') return 'CLOSED';
  const mins = hour * 60 + minute;
  if (mins >= 4 * 60 && mins < 9 * 60 + 30) return 'PRE_MARKET';
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return 'REGULAR';
  if (mins >= 16 * 60 && mins < 20 * 60) return 'AFTER_HOURS';
  return 'CLOSED';
}

export class ServerlessMarketEngine {
  private equities = new Map<string, InternalEquity>();
  private watchlists: Watchlist[] = [];
  private alertRules: AlertRule[] = [];
  private alertEvents: AlertEvent[] = [];
  private audits: SynthesisAuditRecord[] = [];
  private alertCooldowns = new Map<string, number>();

  private dataMode: DataMode = 'live_ws';
  private startedAtMs = Date.now();
  private ticksProcessed = 0;
  private alertsEvaluated = 0;
  private activeStreams = 0;

  constructor() {
    this.bootstrap();
  }

  private bootstrap(): void {
    const session = detectUsMarketSession();
    const now = new Date().toISOString();

    for (const seed of SEED_EQUITIES) {
      const candles15m = generateHistoricalCandles(seed, '15m', 96);
      const candles1h = generateHistoricalCandles(seed, '1h', 110);
      const candles1D = generateHistoricalCandles(seed, '1D', 120);

      const initialVol = Math.round(seed.avgVolume * 0.92);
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
        dataMode: this.dataMode,
        delaySeconds: 0,
        latencyMs: 38,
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

      this.equities.set(seed.symbol, {
        symbol: seed.symbol,
        name: seed.name,
        exchange: seed.exchange,
        sector: seed.sector,
        industry: seed.industry,
        marketCapB: seed.marketCapB,
        basePrice: seed.basePrice,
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
      });

      if (['NVDA', 'MSFT', 'AAPL', 'AMZN', 'TSLA', 'AMD', 'PLTR'].includes(seed.symbol)) {
        this.audits.push({
          id: `aud-${seed.symbol.toLowerCase()}-init`,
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
          createdAt: now,
        });
      }
    }

    this.watchlists = [
      {
        id: 'wl-core-ai',
        name: 'Core AI & Cloud',
        category: 'Core Holdings',
        symbols: ['NVDA', 'MSFT', 'AMZN', 'GOOGL', 'AVGO', 'META'],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'wl-value-spread',
        name: 'Deep Target Discounts',
        category: 'Swing Setups',
        symbols: ['AMD', 'LLY', 'CRM', 'UNH', 'CRWD', 'XOM'],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'wl-overextended',
        name: 'Overbought / Stretch Watch',
        category: 'Sector Focus',
        symbols: ['TSLA', 'PLTR', 'COST', 'NFLX', 'AAPL'],
        createdAt: now,
        updatedAt: now,
      },
    ];

    this.alertRules = [
      {
        id: 'rule-nvda-spread',
        symbol: 'NVDA',
        ruleType: 'spread_above_pct',
        threshold: 25,
        channels: ['websocket', 'push'],
        enabled: true,
        createdAt: now,
        lastTriggeredAt: null,
      },
      {
        id: 'rule-amd-prox',
        symbol: 'AMD',
        ruleType: 'spread_above_pct',
        threshold: 30,
        channels: ['websocket', 'email'],
        enabled: true,
        createdAt: now,
        lastTriggeredAt: null,
      },
      {
        id: 'rule-tsla-rsi',
        symbol: 'TSLA',
        ruleType: 'rsi_above',
        threshold: 65,
        channels: ['websocket', 'webhook'],
        enabled: true,
        createdAt: now,
        lastTriggeredAt: null,
      },
      {
        id: 'rule-msft-rev',
        symbol: 'MSFT',
        ruleType: 'analyst_revision',
        threshold: 0,
        channels: ['websocket', 'push', 'email'],
        enabled: true,
        createdAt: now,
        lastTriggeredAt: null,
      },
    ];
  }

  incrementStreams(delta: number): void {
    this.activeStreams = Math.max(0, this.activeStreams + delta);
  }

  getDelaySeconds(): number {
    return this.dataMode === 'delayed' ? 900 : 0;
  }

  getLatencyMs(): number {
    if (this.dataMode === 'delayed') return 1840;
    if (this.dataMode === 'rest_fallback') return 640 + Math.round(Math.random() * 200);
    return 28 + Math.round(Math.random() * 28);
  }

  setDataMode(mode: DataMode): SystemTelemetry {
    this.dataMode = mode;
    const delaySeconds = this.getDelaySeconds();
    const latencyMs = this.getLatencyMs();
    for (const eq of this.equities.values()) {
      eq.tick = { ...eq.tick, dataMode: mode, delaySeconds, latencyMs };
    }
    return this.getTelemetry();
  }

  advanceTickBatch(batchSize = 6): { ticks: StreamTickPayload[]; alerts: AlertEvent[] } {
    const symbols = Array.from(this.equities.keys());
    const session = detectUsMarketSession();
    const delaySeconds = this.getDelaySeconds();
    const latencyMs = this.getLatencyMs();
    const nowIso =
      this.dataMode === 'delayed'
        ? new Date(Date.now() - 900 * 1000).toISOString()
        : new Date().toISOString();

    const emittedTicks: StreamTickPayload[] = [];
    const emittedAlerts: AlertEvent[] = [];

    for (let i = 0; i < batchSize; i++) {
      const sym = symbols[Math.floor(Math.random() * symbols.length)];
      const st = this.equities.get(sym);
      if (!st) continue;

      this.ticksProcessed++;
      const prev = st.tick.lastPrice;
      const reversion = ((st.basePrice - prev) / st.basePrice) * 0.03;
      const shock = (Math.random() - 0.5) * 0.004;
      const nextPrice = Number(Math.max(1, prev * (1 + reversion + shock)).toFixed(2));
      const halfSpread = Math.max(0.01, Number((nextPrice * 0.00015).toFixed(2)));
      const volDelta = Math.round(1400 + Math.random() * 44_000);
      const volume = st.tick.volume + volDelta;
      const rvol = Number((volume / Math.max(1, st.avgVolume)).toFixed(2));
      const change = Number((nextPrice - st.previousClose).toFixed(2));
      const changePct = Number(((change / st.previousClose) * 100).toFixed(2));

      st.tick = {
        timestamp: nowIso,
        symbol: st.symbol,
        bid: Number((nextPrice - halfSpread).toFixed(2)),
        ask: Number((nextPrice + halfSpread).toFixed(2)),
        lastPrice: nextPrice,
        previousClose: st.previousClose,
        change,
        changePct,
        volume,
        avgVolume: st.avgVolume,
        rvol,
        tradeConditions: ['REGULAR'],
        session,
        dataMode: this.dataMode,
        delaySeconds,
        latencyMs,
      };

      for (const tf of ['15m', '1h', '1D'] as Timeframe[]) {
        const latest = st.candles[tf][st.candles[tf].length - 1];
        if (latest) {
          latest.close = nextPrice;
          latest.high = Math.max(latest.high, nextPrice);
          latest.low = Math.min(latest.low, nextPrice);
          latest.volume += volDelta;
        }
      }

      const spread = computeSpreadMetrics(nextPrice, st.consensus);
      const fired = this.evaluateAlertsForSymbol(st, spread.meanSpreadPct);
      emittedAlerts.push(...fired);

      emittedTicks.push({
        symbol: st.symbol,
        tick: st.tick,
        spread,
        rsi14: st.technicals['1D'].rsi14,
        trend: st.technicals['1D'].trend,
      });
    }

    return { ticks: emittedTicks, alerts: emittedAlerts };
  }

  private evaluateAlertsForSymbol(st: InternalEquity, meanSpreadPct: number): AlertEvent[] {
    const fired: AlertEvent[] = [];
    const nowMs = Date.now();
    const price = st.tick.lastPrice;
    const rsi = st.technicals['1D'].rsi14;

    for (const rule of this.alertRules) {
      if (!rule.enabled || rule.symbol !== st.symbol || rule.ruleType === 'analyst_revision') {
        continue;
      }
      this.alertsEvaluated++;
      const last = this.alertCooldowns.get(rule.id) ?? 0;
      if (nowMs - last < 90_000) continue;

      let hit = false;
      let message = '';
      if (rule.ruleType === 'spread_above_pct' && meanSpreadPct >= rule.threshold) {
        hit = true;
        message = `${st.symbol} upside spread reached +${meanSpreadPct.toFixed(1)}% (threshold ≥ ${rule.threshold}%) vs $${st.consensus.targetMean.toFixed(2)} mean target.`;
      } else if (
        rule.ruleType === 'target_proximity_pct' &&
        Math.abs(meanSpreadPct) <= rule.threshold
      ) {
        hit = true;
        message = `${st.symbol} ($${price.toFixed(2)}) crossed within ${Math.abs(meanSpreadPct).toFixed(1)}% of mean target $${st.consensus.targetMean.toFixed(2)}.`;
      } else if (rule.ruleType === 'price_above' && price >= rule.threshold) {
        hit = true;
        message = `${st.symbol} broke above $${rule.threshold.toFixed(2)} (last $${price.toFixed(2)}).`;
      } else if (rule.ruleType === 'price_below' && price <= rule.threshold) {
        hit = true;
        message = `${st.symbol} dropped below $${rule.threshold.toFixed(2)} (last $${price.toFixed(2)}).`;
      } else if (rule.ruleType === 'rsi_above' && rsi >= rule.threshold) {
        hit = true;
        message = `${st.symbol} RSI(14) reached ${rsi.toFixed(1)} (≥ ${rule.threshold}).`;
      } else if (rule.ruleType === 'rsi_below' && rsi <= rule.threshold) {
        hit = true;
        message = `${st.symbol} RSI(14) dipped to ${rsi.toFixed(1)} (≤ ${rule.threshold}).`;
      }

      if (hit) {
        this.alertCooldowns.set(rule.id, nowMs);
        const nowIso = new Date(nowMs).toISOString();
        rule.lastTriggeredAt = nowIso;
        const evt: AlertEvent = {
          id: `evt-${crypto.randomUUID().slice(0, 8)}`,
          ruleId: rule.id,
          symbol: st.symbol,
          ruleType: rule.ruleType,
          message,
          currentPrice: price,
          targetMean: st.consensus.targetMean,
          spreadPct: meanSpreadPct,
          channels: rule.channels,
          triggeredAt: nowIso,
          read: false,
        };
        this.alertEvents.unshift(evt);
        this.alertEvents = this.alertEvents.slice(0, 50);
        fired.push(evt);
      }
    }
    return fired;
  }

  private toSummary(st: InternalEquity): EquitySummary {
    return {
      symbol: st.symbol,
      name: st.name,
      exchange: st.exchange,
      sector: st.sector,
      industry: st.industry,
      marketCapB: st.marketCapB,
      tick: st.tick,
      consensus: st.consensus,
      spread: computeSpreadMetrics(st.tick.lastPrice, st.consensus),
      fundamentals: st.fundamentals,
      technical1D: st.technicals['1D'],
      aiSynthesis: st.aiSynthesis,
    };
  }

  listEquities(): EquitySummary[] {
    return Array.from(this.equities.values()).map((st) => this.toSummary(st));
  }

  getEquityDetail(symbol: string): EquityDetail | null {
    const st = this.equities.get(symbol.toUpperCase());
    if (!st) return null;
    return withDisclaimer({
      ...this.toSummary(st),
      technicals: st.technicals,
      candles: st.candles,
      series: st.series,
    });
  }

  async refreshSynthesis(symbol: string): Promise<AISynthesisOutput | null> {
    const st = this.equities.get(symbol.toUpperCase());
    if (!st) return null;

    const spread = computeSpreadMetrics(st.tick.lastPrice, st.consensus);
    const aiRaw = (process.env.AI_SYNTHESIS_PROVIDER ?? 'deterministic').toLowerCase();
    const provider = aiRaw === 'openai' || aiRaw === 'gemini' ? aiRaw : 'deterministic';

    const input = {
      symbol: st.symbol,
      name: st.name,
      currentPrice: st.tick.lastPrice,
      consensus: st.consensus,
      spread,
      technical: st.technicals['1D'],
      fundamentals: st.fundamentals,
    };

    const output = await generateAISynthesis(input, {
      provider,
      openAiApiKey: process.env.OPENAI_API_KEY,
      openAiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      geminiApiKey: process.env.GEMINI_API_KEY,
      geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
      timeoutMs: 3000,
    });

    st.aiSynthesis = output;
    this.audits.unshift({
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      symbol: st.symbol,
      inputHash: computeSynthesisHash(input),
      provider: output.provider,
      promptParameters: { temperature: 0.1, top_p: 0.9, timeoutMs: 3000 },
      inputIndicators: {
        price: st.tick.lastPrice,
        targetMean: st.consensus.targetMean,
        spreadPct: spread.meanSpreadPct,
        rsi14: st.technicals['1D'].rsi14,
        macdSignal: st.technicals['1D'].macd.signal,
        lastEarnings: st.fundamentals.catalystLog.reportDate,
      },
      outputPayload: output,
      guardrailsPassed: output.guardrailsPassed,
      fallbackUsed: output.fallbackUsed,
      latencyMs: output.latencyMs,
      createdAt: new Date().toISOString(),
    });
    this.audits = this.audits.slice(0, 60);
    return output;
  }

  runScreener(filters: ScreenerFilters) {
    const start = performance.now();
    let list = this.listEquities();

    if (filters.query && filters.query.trim()) {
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
    if (filters.consensusRatings?.length) {
      list = list.filter((e) => filters.consensusRatings!.includes(e.consensus.ratingLabel));
    }
    if (filters.sectors?.length) {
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
      const key =
        filters.revisionWindow === '7d'
          ? 'revisionDirection7d'
          : filters.revisionWindow === '14d'
            ? 'revisionDirection14d'
            : 'revisionDirection30d';
      list = list.filter((e) => e.consensus[key] === filters.revisionDirection);
    }
    if (filters.trend && filters.trend !== 'any') {
      list = list.filter((e) => e.technical1D.trend === filters.trend);
    }

    const sortBy = filters.sortBy ?? 'meanSpreadPct';
    const mult = (filters.sortDir ?? 'desc') === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const val = (e: EquitySummary) => {
        switch (sortBy) {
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
      return (val(a) - val(b)) * mult;
    });

    return {
      results: list,
      totalMatches: list.length,
      executionTimeMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  // Watchlists CRUD
  listWatchlists(): Watchlist[] {
    return this.watchlists;
  }

  createWatchlist(name: string, category: Watchlist['category'], symbols: string[]): Watchlist {
    const now = new Date().toISOString();
    const wl: Watchlist = {
      id: `wl-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      category,
      symbols: Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))),
      createdAt: now,
      updatedAt: now,
    };
    this.watchlists.push(wl);
    return wl;
  }

  updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Watchlist | null {
    const idx = this.watchlists.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    const prev = this.watchlists[idx];
    const next: Watchlist = {
      ...prev,
      name: patch.name?.trim() || prev.name,
      category: patch.category || prev.category,
      symbols: patch.symbols
        ? Array.from(new Set(patch.symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)))
        : prev.symbols,
      updatedAt: new Date().toISOString(),
    };
    this.watchlists[idx] = next;
    return next;
  }

  deleteWatchlist(id: string): boolean {
    const prevLen = this.watchlists.length;
    this.watchlists = this.watchlists.filter((w) => w.id !== id);
    return this.watchlists.length < prevLen;
  }

  // Alerts CRUD
  listAlertRules(): AlertRule[] {
    return this.alertRules;
  }

  listAlertEvents(): AlertEvent[] {
    return this.alertEvents;
  }

  createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): AlertRule {
    const rule: AlertRule = {
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      symbol: input.symbol.trim().toUpperCase(),
      ruleType: input.ruleType,
      threshold: Number(input.threshold ?? 0),
      channels: input.channels.length ? input.channels : ['websocket'],
      enabled: true,
      createdAt: new Date().toISOString(),
      lastTriggeredAt: null,
    };
    this.alertRules.unshift(rule);
    return rule;
  }

  toggleAlertRule(id: string, enabled: boolean): AlertRule | null {
    const rule = this.alertRules.find((r) => r.id === id);
    if (!rule) return null;
    rule.enabled = enabled;
    return rule;
  }

  deleteAlertRule(id: string): boolean {
    const prevLen = this.alertRules.length;
    this.alertRules = this.alertRules.filter((r) => r.id !== id);
    return this.alertRules.length < prevLen;
  }

  markAllAlertsRead(): void {
    for (const evt of this.alertEvents) {
      evt.read = true;
    }
  }

  listSynthesisAudits(symbol?: string): SynthesisAuditRecord[] {
    if (!symbol) return this.audits;
    const sym = symbol.toUpperCase();
    return this.audits.filter((a) => a.symbol === sym);
  }

  getTelemetry(): SystemTelemetry {
    const state =
      this.dataMode === 'delayed'
        ? 'OPEN'
        : this.dataMode === 'rest_fallback'
          ? 'HALF_OPEN'
          : 'CLOSED';
    return {
      provider: 'Meridian Serverless Edge Feed (NYSE/NASDAQ)',
      dataMode: this.dataMode,
      delaySeconds: this.getDelaySeconds(),
      marketSession: detectUsMarketSession(),
      circuitBreakerState: state,
      simulatedLatencyMs: this.getLatencyMs(),
      activeWsClients: Math.max(1, this.activeStreams),
      ticksProcessed: this.ticksProcessed,
      alertsEvaluated: this.alertsEvaluated,
      cacheStats: {
        quotesCached: this.equities.size,
        consensusCached: this.equities.size,
        fundamentalsCached: this.equities.size,
        synthesisCached: this.equities.size,
        hitRatePct: 99.4,
      },
      uptimeSeconds: Math.round((Date.now() - this.startedAtMs) / 1000),
      timestamp: new Date().toISOString(),
    };
  }
}

const globalForMeridian = globalThis as unknown as {
  __meridianServerEngine?: ServerlessMarketEngine;
};

export function getServerEngine(): ServerlessMarketEngine {
  if (!globalForMeridian.__meridianServerEngine) {
    globalForMeridian.__meridianServerEngine = new ServerlessMarketEngine();
  }
  return globalForMeridian.__meridianServerEngine;
}

export function jsonWithCompliance(body: Record<string, unknown>, status = 200): Response {
  return Response.json(
    {
      ...body,
      _disclaimer: SEC_COMPLIANCE_DISCLAIMER,
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Platform': 'Meridian-Vercel-Edge',
      },
    }
  );
}
