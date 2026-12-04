import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  AISynthesisOutput,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  SynthesisAuditRecord,
  Watchlist,
} from '@meridian/core';

export class MeridianDatabase {
  private db: DatabaseSync;

  constructor(sqlitePath: string) {
    const dir = path.dirname(sqlitePath);
    fs.mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(sqlitePath);
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS watchlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS alert_rules (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        rule_type TEXT NOT NULL,
        threshold REAL NOT NULL,
        channels_json TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        last_triggered_at TEXT
      );

      CREATE TABLE IF NOT EXISTS alert_events (
        id TEXT PRIMARY KEY,
        rule_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        rule_type TEXT NOT NULL,
        message TEXT NOT NULL,
        current_price REAL NOT NULL,
        target_mean REAL NOT NULL,
        spread_pct REAL NOT NULL,
        channels_json TEXT NOT NULL,
        triggered_at TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS ai_synthesis_audit (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        input_hash TEXT NOT NULL,
        provider TEXT NOT NULL,
        prompt_parameters_json TEXT NOT NULL,
        input_indicators_json TEXT NOT NULL,
        output_payload_json TEXT NOT NULL,
        guardrails_passed INTEGER NOT NULL,
        fallback_used INTEGER NOT NULL,
        latency_ms INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_symbol_created
        ON ai_synthesis_audit (symbol, created_at DESC);
    `);
  }

  private seedDefaults(): void {
    const wlCount = (
      this.db.prepare('SELECT COUNT(*) as count FROM watchlists').get() as {
        count: number;
      }
    ).count;

    if (wlCount === 0) {
      const now = new Date().toISOString();
      const defaults: Omit<Watchlist, 'createdAt' | 'updatedAt'>[] = [
        {
          id: 'wl-core-ai',
          name: 'Core AI & Cloud',
          category: 'Core Holdings',
          symbols: ['NVDA', 'MSFT', 'AMZN', 'GOOGL', 'AVGO', 'META'],
        },
        {
          id: 'wl-value-spread',
          name: 'Deep Target Discounts',
          category: 'Swing Setups',
          symbols: ['AMD', 'LLY', 'CRM', 'UNH', 'CRWD', 'XOM'],
        },
        {
          id: 'wl-overextended',
          name: 'Overbought / Stretch Watch',
          category: 'Sector Focus',
          symbols: ['TSLA', 'PLTR', 'COST', 'NFLX', 'AAPL'],
        },
      ];

      const insert = this.db.prepare(
        'INSERT INTO watchlists (id, name, category, symbols_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const wl of defaults) {
        insert.run(wl.id, wl.name, wl.category, JSON.stringify(wl.symbols), now, now);
      }
    }

    const ruleCount = (
      this.db.prepare('SELECT COUNT(*) as count FROM alert_rules').get() as {
        count: number;
      }
    ).count;

    if (ruleCount === 0) {
      const now = new Date().toISOString();
      const defaultRules: Omit<AlertRule, 'createdAt' | 'lastTriggeredAt'>[] = [
        {
          id: 'rule-nvda-spread',
          symbol: 'NVDA',
          ruleType: 'spread_above_pct',
          threshold: 25,
          channels: ['websocket', 'push'],
          enabled: true,
        },
        {
          id: 'rule-amd-prox',
          symbol: 'AMD',
          ruleType: 'spread_above_pct',
          threshold: 30,
          channels: ['websocket', 'email'],
          enabled: true,
        },
        {
          id: 'rule-tsla-rsi',
          symbol: 'TSLA',
          ruleType: 'rsi_above',
          threshold: 65,
          channels: ['websocket', 'webhook'],
          enabled: true,
        },
        {
          id: 'rule-msft-rev',
          symbol: 'MSFT',
          ruleType: 'analyst_revision',
          threshold: 0,
          channels: ['websocket', 'push', 'email'],
          enabled: true,
        },
      ];

      const insertRule = this.db.prepare(
        'INSERT INTO alert_rules (id, symbol, rule_type, threshold, channels_json, enabled, created_at, last_triggered_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)'
      );
      for (const r of defaultRules) {
        insertRule.run(
          r.id,
          r.symbol,
          r.ruleType,
          r.threshold,
          JSON.stringify(r.channels),
          r.enabled ? 1 : 0,
          now
        );
      }
    }
  }

  // --- Watchlists ---

  listWatchlists(): Watchlist[] {
    const rows = this.db
      .prepare('SELECT * FROM watchlists ORDER BY created_at ASC')
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: String(r.category) as Watchlist['category'],
      symbols: JSON.parse(String(r.symbols_json)) as string[],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  createWatchlist(
    name: string,
    category: Watchlist['category'],
    symbols: string[]
  ): Watchlist {
    const id = `wl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const normalized = Array.from(
      new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
    );
    this.db
      .prepare(
        'INSERT INTO watchlists (id, name, category, symbols_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, name.trim(), category, JSON.stringify(normalized), now, now);

    return { id, name: name.trim(), category, symbols: normalized, createdAt: now, updatedAt: now };
  }

  updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Watchlist | null {
    const existing = this.listWatchlists().find((w) => w.id === id);
    if (!existing) return null;

    const next: Watchlist = {
      ...existing,
      name: patch.name?.trim() || existing.name,
      category: patch.category || existing.category,
      symbols: patch.symbols
        ? Array.from(new Set(patch.symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)))
        : existing.symbols,
      updatedAt: new Date().toISOString(),
    };

    this.db
      .prepare(
        'UPDATE watchlists SET name = ?, category = ?, symbols_json = ?, updated_at = ? WHERE id = ?'
      )
      .run(next.name, next.category, JSON.stringify(next.symbols), next.updatedAt, id);

    return next;
  }

  deleteWatchlist(id: string): boolean {
    const res = this.db.prepare('DELETE FROM watchlists WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // --- Alert Rules & Events ---

  listAlertRules(): AlertRule[] {
    const rows = this.db
      .prepare('SELECT * FROM alert_rules ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      symbol: String(r.symbol),
      ruleType: String(r.rule_type) as AlertRuleType,
      threshold: Number(r.threshold),
      channels: JSON.parse(String(r.channels_json)) as AlertRule['channels'],
      enabled: Number(r.enabled) === 1,
      createdAt: String(r.created_at),
      lastTriggeredAt: r.last_triggered_at ? String(r.last_triggered_at) : null,
    }));
  }

  createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): AlertRule {
    const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const symbol = input.symbol.trim().toUpperCase();
    const channels = input.channels.length > 0 ? input.channels : (['websocket'] as AlertRule['channels']);

    this.db
      .prepare(
        'INSERT INTO alert_rules (id, symbol, rule_type, threshold, channels_json, enabled, created_at, last_triggered_at) VALUES (?, ?, ?, ?, ?, 1, ?, NULL)'
      )
      .run(id, symbol, input.ruleType, input.threshold, JSON.stringify(channels), now);

    return {
      id,
      symbol,
      ruleType: input.ruleType,
      threshold: input.threshold,
      channels,
      enabled: true,
      createdAt: now,
      lastTriggeredAt: null,
    };
  }

  toggleAlertRule(id: string, enabled: boolean): AlertRule | null {
    this.db
      .prepare('UPDATE alert_rules SET enabled = ? WHERE id = ?')
      .run(enabled ? 1 : 0, id);
    return this.listAlertRules().find((r) => r.id === id) ?? null;
  }

  deleteAlertRule(id: string): boolean {
    const res = this.db.prepare('DELETE FROM alert_rules WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  markRuleTriggered(id: string, timestamp: string): void {
    this.db
      .prepare('UPDATE alert_rules SET last_triggered_at = ? WHERE id = ?')
      .run(timestamp, id);
  }

  recordAlertEvent(event: Omit<AlertEvent, 'id' | 'read'>): AlertEvent {
    const id = `evt-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO alert_events
        (id, rule_id, symbol, rule_type, message, current_price, target_mean, spread_pct, channels_json, triggered_at, read)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        id,
        event.ruleId,
        event.symbol,
        event.ruleType,
        event.message,
        event.currentPrice,
        event.targetMean,
        event.spreadPct,
        JSON.stringify(event.channels),
        event.triggeredAt
      );

    return { ...event, id, read: false };
  }

  listAlertEvents(limit = 50): AlertEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM alert_events ORDER BY triggered_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      ruleId: String(r.rule_id),
      symbol: String(r.symbol),
      ruleType: String(r.rule_type) as AlertRuleType,
      message: String(r.message),
      currentPrice: Number(r.current_price),
      targetMean: Number(r.target_mean),
      spreadPct: Number(r.spread_pct),
      channels: JSON.parse(String(r.channels_json)) as string[],
      triggeredAt: String(r.triggered_at),
      read: Number(r.read) === 1,
    }));
  }

  markAllAlertsRead(): void {
    this.db.prepare('UPDATE alert_events SET read = 1 WHERE read = 0').run();
  }

  // --- Immutable AI Synthesis Audit Trail ---

  recordSynthesisAudit(params: {
    symbol: string;
    inputHash: string;
    provider: string;
    promptParameters: Record<string, unknown>;
    inputIndicators: Record<string, unknown>;
    outputPayload: AISynthesisOutput;
    guardrailsPassed: boolean;
    fallbackUsed: boolean;
    latencyMs: number;
  }): SynthesisAuditRecord {
    const id = `aud-${crypto.randomUUID().slice(0, 10)}`;
    const createdAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO ai_synthesis_audit
        (id, symbol, input_hash, provider, prompt_parameters_json, input_indicators_json, output_payload_json, guardrails_passed, fallback_used, latency_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.symbol,
        params.inputHash,
        params.provider,
        JSON.stringify(params.promptParameters),
        JSON.stringify(params.inputIndicators),
        JSON.stringify(params.outputPayload),
        params.guardrailsPassed ? 1 : 0,
        params.fallbackUsed ? 1 : 0,
        params.latencyMs,
        createdAt
      );

    return {
      id,
      symbol: params.symbol,
      inputHash: params.inputHash,
      provider: params.provider,
      promptParameters: params.promptParameters,
      inputIndicators: params.inputIndicators,
      outputPayload: params.outputPayload,
      guardrailsPassed: params.guardrailsPassed,
      fallbackUsed: params.fallbackUsed,
      latencyMs: params.latencyMs,
      createdAt,
    };
  }

  listSynthesisAudits(symbol?: string, limit = 40): SynthesisAuditRecord[] {
    const rows = (
      symbol
        ? this.db
            .prepare(
              'SELECT * FROM ai_synthesis_audit WHERE symbol = ? ORDER BY created_at DESC LIMIT ?'
            )
            .all(symbol.toUpperCase(), limit)
        : this.db
            .prepare('SELECT * FROM ai_synthesis_audit ORDER BY created_at DESC LIMIT ?')
            .all(limit)
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      symbol: String(r.symbol),
      inputHash: String(r.input_hash),
      provider: String(r.provider),
      promptParameters: JSON.parse(String(r.prompt_parameters_json)) as Record<string, unknown>,
      inputIndicators: JSON.parse(String(r.input_indicators_json)) as Record<string, unknown>,
      outputPayload: JSON.parse(String(r.output_payload_json)) as AISynthesisOutput,
      guardrailsPassed: Number(r.guardrails_passed) === 1,
      fallbackUsed: Number(r.fallback_used) === 1,
      latencyMs: Number(r.latency_ms),
      createdAt: String(r.created_at),
    }));
  }
}
