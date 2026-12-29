import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Pool } from 'pg';
import type { AlertRule, AlertRuleType, Watchlist } from '@meridian/core';

interface MinimalSqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface MinimalSqliteDb {
  exec(sql: string): void;
  prepare(sql: string): MinimalSqliteStatement;
}

function openNodeSqlite(dbPath: string): MinimalSqliteDb | null {
  try {
    const getBuiltin = (
      process as unknown as {
        getBuiltinModule?: (id: string) => { DatabaseSync?: new (p: string) => MinimalSqliteDb } | undefined;
      }
    ).getBuiltinModule;
    const builtinMod = getBuiltin?.('node:sqlite');
    if (builtinMod?.DatabaseSync) {
      return new builtinMod.DatabaseSync(dbPath);
    }
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as { DatabaseSync?: new (p: string) => MinimalSqliteDb };
    if (mod?.DatabaseSync) {
      return new mod.DatabaseSync(dbPath);
    }
    return null;
  } catch {
    return null;
  }
}

export type StorageBackend = 'postgresql' | 'sqlite_local' | 'sqlite_ephemeral';

export interface StorageInfo {
  backend: StorageBackend;
  persistent: boolean;
  label: string;
}

const DEFAULT_WATCHLISTS: Omit<Watchlist, 'createdAt' | 'updatedAt'>[] = [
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

const DEFAULT_ALERT_RULES: Omit<AlertRule, 'createdAt' | 'lastTriggeredAt'>[] = [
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

function normalizeSymbols(symbols: string[]): string[] {
  return Array.from(
    new Set(
      symbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z0-9.-]{1,10}$/.test(s))
    )
  );
}

export interface WatchlistRepository {
  getStorageInfo(): StorageInfo;
  listWatchlists(): Promise<Watchlist[]>;
  createWatchlist(
    name: string,
    category: Watchlist['category'],
    symbols: string[]
  ): Promise<Watchlist>;
  updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Promise<Watchlist | null>;
  deleteWatchlist(id: string): Promise<boolean>;
  listAlertRules(): Promise<AlertRule[]>;
  createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): Promise<AlertRule>;
  toggleAlertRule(id: string, enabled: boolean): Promise<AlertRule | null>;
  deleteAlertRule(id: string): Promise<boolean>;
  markRuleTriggered(id: string, timestamp: string): Promise<void>;
}

/**
 * PostgreSQL Repository (Vercel Postgres / Neon / Supabase / TimescaleDB)
 * Automatically activated when DATABASE_URL or POSTGRES_URL is set.
 */
class PostgresWatchlistRepository implements WatchlistRepository {
  private pool: Pool;
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(connectionString: string) {
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1') ||
      connectionString.includes('/cloudsql/') ||
      connectionString.includes('sslmode=disable');
    this.pool = new Pool({
      connectionString,
      max: 5,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }

  getStorageInfo(): StorageInfo {
    return {
      backend: 'postgresql',
      persistent: true,
      label: 'PostgreSQL DB',
    };
  }

  private async ensureInit(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    this.initPromise = (async () => {
      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS meridian_watchlists (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Custom',
          symbols JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS meridian_alert_rules (
          id TEXT PRIMARY KEY,
          symbol TEXT NOT NULL,
          rule_type TEXT NOT NULL,
          threshold DOUBLE PRECISION NOT NULL DEFAULT 0,
          channels JSONB NOT NULL DEFAULT '["websocket"]'::jsonb,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_triggered_at TIMESTAMPTZ
        );
      `);

      const wlRes = await this.pool.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM meridian_watchlists'
      );
      if (Number(wlRes.rows[0]?.count ?? 0) === 0) {
        for (const wl of DEFAULT_WATCHLISTS) {
          await this.pool.query(
            `INSERT INTO meridian_watchlists (id, name, category, symbols)
             VALUES ($1, $2, $3, $4::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [wl.id, wl.name, wl.category, JSON.stringify(wl.symbols)]
          );
        }
      }

      const ruleRes = await this.pool.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM meridian_alert_rules'
      );
      if (Number(ruleRes.rows[0]?.count ?? 0) === 0) {
        for (const r of DEFAULT_ALERT_RULES) {
          await this.pool.query(
            `INSERT INTO meridian_alert_rules (id, symbol, rule_type, threshold, channels, enabled)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6)
             ON CONFLICT (id) DO NOTHING`,
            [r.id, r.symbol, r.ruleType, r.threshold, JSON.stringify(r.channels), r.enabled]
          );
        }
      }

      this.initialized = true;
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private mapWatchlist(row: Record<string, unknown>): Watchlist {
    const syms = Array.isArray(row.symbols)
      ? (row.symbols as string[])
      : JSON.parse(String(row.symbols ?? '[]'));
    return {
      id: String(row.id),
      name: String(row.name),
      category: String(row.category) as Watchlist['category'],
      symbols: syms,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      updatedAt:
        row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  }

  private mapRule(row: Record<string, unknown>): AlertRule {
    const channels = Array.isArray(row.channels)
      ? (row.channels as AlertRule['channels'])
      : (JSON.parse(String(row.channels ?? '["websocket"]')) as AlertRule['channels']);
    return {
      id: String(row.id),
      symbol: String(row.symbol),
      ruleType: String(row.rule_type) as AlertRuleType,
      threshold: Number(row.threshold),
      channels,
      enabled: Boolean(row.enabled),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      lastTriggeredAt: row.last_triggered_at
        ? row.last_triggered_at instanceof Date
          ? row.last_triggered_at.toISOString()
          : String(row.last_triggered_at)
        : null,
    };
  }

  async listWatchlists(): Promise<Watchlist[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_watchlists ORDER BY created_at ASC'
    );
    return res.rows.map((r) => this.mapWatchlist(r as Record<string, unknown>));
  }

  async createWatchlist(
    name: string,
    category: Watchlist['category'],
    symbols: string[]
  ): Promise<Watchlist> {
    await this.ensureInit();
    const id = `wl-${crypto.randomUUID().slice(0, 8)}`;
    const normalized = normalizeSymbols(symbols);
    const res = await this.pool.query(
      `INSERT INTO meridian_watchlists (id, name, category, symbols)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING *`,
      [id, name.trim(), category, JSON.stringify(normalized)]
    );
    return this.mapWatchlist(res.rows[0] as Record<string, unknown>);
  }

  async updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Promise<Watchlist | null> {
    await this.ensureInit();
    const existingRes = await this.pool.query(
      'SELECT * FROM meridian_watchlists WHERE id = $1',
      [id]
    );
    if (existingRes.rows.length === 0) return null;
    const prev = this.mapWatchlist(existingRes.rows[0] as Record<string, unknown>);
    const nextName = patch.name?.trim() || prev.name;
    const nextCat = patch.category || prev.category;
    const nextSymbols = patch.symbols ? normalizeSymbols(patch.symbols) : prev.symbols;

    const res = await this.pool.query(
      `UPDATE meridian_watchlists
       SET name = $1, category = $2, symbols = $3::jsonb, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [nextName, nextCat, JSON.stringify(nextSymbols), id]
    );
    return this.mapWatchlist(res.rows[0] as Record<string, unknown>);
  }

  async deleteWatchlist(id: string): Promise<boolean> {
    await this.ensureInit();
    const res = await this.pool.query('DELETE FROM meridian_watchlists WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async listAlertRules(): Promise<AlertRule[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_alert_rules ORDER BY created_at DESC'
    );
    return res.rows.map((r) => this.mapRule(r as Record<string, unknown>));
  }

  async createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): Promise<AlertRule> {
    await this.ensureInit();
    const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
    const symbol = input.symbol.trim().toUpperCase();
    const channels = input.channels.length ? input.channels : (['websocket'] as AlertRule['channels']);
    const res = await this.pool.query(
      `INSERT INTO meridian_alert_rules (id, symbol, rule_type, threshold, channels, enabled)
       VALUES ($1, $2, $3, $4, $5::jsonb, TRUE)
       RETURNING *`,
      [id, symbol, input.ruleType, Number(input.threshold ?? 0), JSON.stringify(channels)]
    );
    return this.mapRule(res.rows[0] as Record<string, unknown>);
  }

  async toggleAlertRule(id: string, enabled: boolean): Promise<AlertRule | null> {
    await this.ensureInit();
    const res = await this.pool.query(
      'UPDATE meridian_alert_rules SET enabled = $1 WHERE id = $2 RETURNING *',
      [enabled, id]
    );
    if (res.rows.length === 0) return null;
    return this.mapRule(res.rows[0] as Record<string, unknown>);
  }

  async deleteAlertRule(id: string): Promise<boolean> {
    await this.ensureInit();
    const res = await this.pool.query('DELETE FROM meridian_alert_rules WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async markRuleTriggered(id: string, timestamp: string): Promise<void> {
    await this.ensureInit();
    await this.pool.query(
      'UPDATE meridian_alert_rules SET last_triggered_at = $1 WHERE id = $2',
      [timestamp, id]
    );
  }
}

/**
 * Local SQLite Repository (node:sqlite)
 * Persists permanently to ./data/meridian-web.sqlite on local/VM servers,
 * or /tmp/meridian-watchlists.sqlite on serverless environments when DATABASE_URL is not yet configured.
 */
class SqliteWatchlistRepository implements WatchlistRepository {
  private db: MinimalSqliteDb;
  private isEphemeral: boolean;

  constructor(db: MinimalSqliteDb, isEphemeral: boolean) {
    this.db = db;
    this.isEphemeral = isEphemeral;
    this.initSchema();
  }

  getStorageInfo(): StorageInfo {
    if (this.isEphemeral) {
      return {
        backend: 'sqlite_ephemeral',
        persistent: false,
        label: 'SQLite (/tmp — attach Postgres on Vercel for cloud sync)',
      };
    }
    return {
      backend: 'sqlite_local',
      persistent: true,
      label: 'SQLite DB',
    };
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meridian_watchlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS meridian_alert_rules (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        rule_type TEXT NOT NULL,
        threshold REAL NOT NULL,
        channels_json TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        last_triggered_at TEXT
      );
    `);

    const wlCount = (
      this.db.prepare('SELECT COUNT(*) as count FROM meridian_watchlists').get() as {
        count: number;
      }
    ).count;

    if (wlCount === 0) {
      const now = new Date().toISOString();
      const stmt = this.db.prepare(
        'INSERT INTO meridian_watchlists (id, name, category, symbols_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const wl of DEFAULT_WATCHLISTS) {
        stmt.run(wl.id, wl.name, wl.category, JSON.stringify(wl.symbols), now, now);
      }
    }

    const ruleCount = (
      this.db.prepare('SELECT COUNT(*) as count FROM meridian_alert_rules').get() as {
        count: number;
      }
    ).count;

    if (ruleCount === 0) {
      const now = new Date().toISOString();
      const stmt = this.db.prepare(
        'INSERT INTO meridian_alert_rules (id, symbol, rule_type, threshold, channels_json, enabled, created_at, last_triggered_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)'
      );
      for (const r of DEFAULT_ALERT_RULES) {
        stmt.run(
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

  async listWatchlists(): Promise<Watchlist[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_watchlists ORDER BY created_at ASC')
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

  async createWatchlist(
    name: string,
    category: Watchlist['category'],
    symbols: string[]
  ): Promise<Watchlist> {
    const id = `wl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const normalized = normalizeSymbols(symbols);
    this.db
      .prepare(
        'INSERT INTO meridian_watchlists (id, name, category, symbols_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, name.trim(), category, JSON.stringify(normalized), now, now);
    return {
      id,
      name: name.trim(),
      category,
      symbols: normalized,
      createdAt: now,
      updatedAt: now,
    };
  }

  async updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Promise<Watchlist | null> {
    const existing = (await this.listWatchlists()).find((w) => w.id === id);
    if (!existing) return null;
    const next: Watchlist = {
      ...existing,
      name: patch.name?.trim() || existing.name,
      category: patch.category || existing.category,
      symbols: patch.symbols ? normalizeSymbols(patch.symbols) : existing.symbols,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        'UPDATE meridian_watchlists SET name = ?, category = ?, symbols_json = ?, updated_at = ? WHERE id = ?'
      )
      .run(next.name, next.category, JSON.stringify(next.symbols), next.updatedAt, id);
    return next;
  }

  async deleteWatchlist(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM meridian_watchlists WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  async listAlertRules(): Promise<AlertRule[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_alert_rules ORDER BY created_at DESC')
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

  async createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): Promise<AlertRule> {
    const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const symbol = input.symbol.trim().toUpperCase();
    const channels = input.channels.length ? input.channels : (['websocket'] as AlertRule['channels']);
    this.db
      .prepare(
        'INSERT INTO meridian_alert_rules (id, symbol, rule_type, threshold, channels_json, enabled, created_at, last_triggered_at) VALUES (?, ?, ?, ?, ?, 1, ?, NULL)'
      )
      .run(id, symbol, input.ruleType, Number(input.threshold ?? 0), JSON.stringify(channels), now);
    return {
      id,
      symbol,
      ruleType: input.ruleType,
      threshold: Number(input.threshold ?? 0),
      channels,
      enabled: true,
      createdAt: now,
      lastTriggeredAt: null,
    };
  }

  async toggleAlertRule(id: string, enabled: boolean): Promise<AlertRule | null> {
    this.db
      .prepare('UPDATE meridian_alert_rules SET enabled = ? WHERE id = ?')
      .run(enabled ? 1 : 0, id);
    return (await this.listAlertRules()).find((r) => r.id === id) ?? null;
  }

  async deleteAlertRule(id: string): Promise<boolean> {
    const res = this.db.prepare('DELETE FROM meridian_alert_rules WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  async markRuleTriggered(id: string, timestamp: string): Promise<void> {
    this.db
      .prepare('UPDATE meridian_alert_rules SET last_triggered_at = ? WHERE id = ?')
      .run(timestamp, id);
  }
}

/**
 * Fallback file-backed JSON repository if running on a Node version without node:sqlite.
 */
class JsonFileWatchlistRepository implements WatchlistRepository {
  private filePath: string;
  private isEphemeral: boolean;

  constructor(filePath: string, isEphemeral: boolean) {
    this.filePath = filePath;
    this.isEphemeral = isEphemeral;
    this.ensureSeed();
  }

  getStorageInfo(): StorageInfo {
    return {
      backend: this.isEphemeral ? 'sqlite_ephemeral' : 'sqlite_local',
      persistent: !this.isEphemeral,
      label: this.isEphemeral
        ? 'Local /tmp Store (attach Postgres on Vercel for cloud sync)'
        : 'Local Persistent Store',
    };
  }

  private readState(): { watchlists: Watchlist[]; alertRules: AlertRule[] } {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw) as { watchlists: Watchlist[]; alertRules: AlertRule[] };
    } catch {
      const now = new Date().toISOString();
      return {
        watchlists: DEFAULT_WATCHLISTS.map((w) => ({ ...w, createdAt: now, updatedAt: now })),
        alertRules: DEFAULT_ALERT_RULES.map((r) => ({ ...r, createdAt: now, lastTriggeredAt: null })),
      };
    }
  }

  private writeState(state: { watchlists: Watchlist[]; alertRules: AlertRule[] }): void {
    fs.writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf8');
  }

  private ensureSeed(): void {
    if (!fs.existsSync(this.filePath)) {
      this.writeState(this.readState());
    }
  }

  async listWatchlists(): Promise<Watchlist[]> {
    return this.readState().watchlists;
  }

  async createWatchlist(
    name: string,
    category: Watchlist['category'],
    symbols: string[]
  ): Promise<Watchlist> {
    const state = this.readState();
    const now = new Date().toISOString();
    const wl: Watchlist = {
      id: `wl-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      category,
      symbols: normalizeSymbols(symbols),
      createdAt: now,
      updatedAt: now,
    };
    state.watchlists.push(wl);
    this.writeState(state);
    return wl;
  }

  async updateWatchlist(
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ): Promise<Watchlist | null> {
    const state = this.readState();
    const idx = state.watchlists.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    const prev = state.watchlists[idx];
    const next: Watchlist = {
      ...prev,
      name: patch.name?.trim() || prev.name,
      category: patch.category || prev.category,
      symbols: patch.symbols ? normalizeSymbols(patch.symbols) : prev.symbols,
      updatedAt: new Date().toISOString(),
    };
    state.watchlists[idx] = next;
    this.writeState(state);
    return next;
  }

  async deleteWatchlist(id: string): Promise<boolean> {
    const state = this.readState();
    const prevLen = state.watchlists.length;
    state.watchlists = state.watchlists.filter((w) => w.id !== id);
    if (state.watchlists.length < prevLen) {
      this.writeState(state);
      return true;
    }
    return false;
  }

  async listAlertRules(): Promise<AlertRule[]> {
    return this.readState().alertRules;
  }

  async createAlertRule(input: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }): Promise<AlertRule> {
    const state = this.readState();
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
    state.alertRules.unshift(rule);
    this.writeState(state);
    return rule;
  }

  async toggleAlertRule(id: string, enabled: boolean): Promise<AlertRule | null> {
    const state = this.readState();
    const rule = state.alertRules.find((r) => r.id === id);
    if (!rule) return null;
    rule.enabled = enabled;
    this.writeState(state);
    return rule;
  }

  async deleteAlertRule(id: string): Promise<boolean> {
    const state = this.readState();
    const prevLen = state.alertRules.length;
    state.alertRules = state.alertRules.filter((r) => r.id !== id);
    if (state.alertRules.length < prevLen) {
      this.writeState(state);
      return true;
    }
    return false;
  }

  async markRuleTriggered(id: string, timestamp: string): Promise<void> {
    const state = this.readState();
    const rule = state.alertRules.find((r) => r.id === id);
    if (rule) {
      rule.lastTriggeredAt = timestamp;
      this.writeState(state);
    }
  }
}

const globalForDb = globalThis as unknown as {
  __meridianWatchlistRepo?: WatchlistRepository;
};

function resolveLocalDataDir(): string {
  if (process.env.VERCEL) return '/tmp';
  const base = process.cwd();
  return path.join(/*turbopackIgnore: true*/ base, '..', '..', 'data');
}

export function getWatchlistRepository(): WatchlistRepository {
  if (!globalForDb.__meridianWatchlistRepo) {
    const pgUrl =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL;
    if (pgUrl && pgUrl.startsWith('postgres')) {
      globalForDb.__meridianWatchlistRepo = new PostgresWatchlistRepository(pgUrl);
    } else {
      const isVercel = Boolean(process.env.VERCEL);
      const dataDir = resolveLocalDataDir();
      fs.mkdirSync(dataDir, { recursive: true });
      const sqlitePath = path.join(dataDir, 'meridian-watchlists.sqlite');
      const db = openNodeSqlite(sqlitePath);
      if (db) {
        globalForDb.__meridianWatchlistRepo = new SqliteWatchlistRepository(db, isVercel);
      } else {
        const jsonPath = path.join(dataDir, 'meridian-watchlists.json');
        globalForDb.__meridianWatchlistRepo = new JsonFileWatchlistRepository(jsonPath, isVercel);
      }
    }
  }
  return globalForDb.__meridianWatchlistRepo;
}
