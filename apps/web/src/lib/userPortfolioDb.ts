import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Pool } from 'pg';
import {
  isManagerEmail,
  type AppUser,
  type AuthProvider,
  type PortfolioPosition,
} from './auth';
import type { StorageInfo } from './watchlistDb';

export interface UserWatchlistRecord {
  watchlistId: string;
  userId: string;
  name: string;
  symbols: string[];
  updatedAt: string;
}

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
        getBuiltinModule?: (
          id: string
        ) => { DatabaseSync?: new (p: string) => MinimalSqliteDb } | undefined;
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

export interface UpsertUserInput {
  email: string;
  name: string;
  avatarUrl?: string | null;
  provider: AuthProvider;
}

export interface UserPortfolioRepository {
  getStorageInfo(): StorageInfo;
  upsertUser(input: UpsertUserInput): Promise<AppUser>;
  getUserById(id: string): Promise<AppUser | null>;
  getUserByEmail(email: string): Promise<AppUser | null>;
  listAllUsers(): Promise<AppUser[]>;
  listPositions(userId: string): Promise<PortfolioPosition[]>;
  listAllPositions(): Promise<PortfolioPosition[]>;
  createOrMergePosition(
    userId: string,
    input: { symbol: string; shares: number; avgCost: number; notes?: string }
  ): Promise<PortfolioPosition>;
  updatePosition(
    id: string,
    userId: string,
    patch: { shares?: number; avgCost?: number; notes?: string }
  ): Promise<PortfolioPosition | null>;
  deletePosition(id: string, userId: string): Promise<boolean>;
  upsertUserWatchlistRecord(
    userId: string,
    watchlistId: string,
    name: string,
    symbols: string[]
  ): Promise<void>;
  deleteUserWatchlistRecord(watchlistId: string): Promise<void>;
  listAllUserWatchlistRecords(): Promise<UserWatchlistRecord[]>;
}

function cleanSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

function stableUserId(email: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
  return `usr-${hash}`;
}

/**
 * PostgreSQL Repository for Users, Portfolio Positions & User-Watchlist Ownership
 */
class PostgresUserPortfolioRepository implements UserPortfolioRepository {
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
        CREATE TABLE IF NOT EXISTS meridian_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          avatar_url TEXT,
          provider TEXT NOT NULL DEFAULT 'google',
          role TEXT NOT NULL DEFAULT 'user',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS meridian_positions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          symbol TEXT NOT NULL,
          shares DOUBLE PRECISION NOT NULL,
          avg_cost DOUBLE PRECISION NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_meridian_positions_user ON meridian_positions(user_id);

        DELETE FROM meridian_positions a
        USING meridian_positions b
        WHERE a.user_id = b.user_id
          AND a.symbol = b.symbol
          AND a.id <> b.id
          AND (
            a.updated_at < b.updated_at
            OR (a.updated_at = b.updated_at AND a.id < b.id)
          );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_meridian_positions_user_symbol
          ON meridian_positions(user_id, symbol);

        CREATE TABLE IF NOT EXISTS meridian_user_watchlists (
          watchlist_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          symbols JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      this.initialized = true;
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private mapUser(row: Record<string, unknown>): AppUser {
    const email = String(row.email).toLowerCase();
    return {
      id: String(row.id),
      email,
      name: String(row.name || email.split('@')[0]),
      avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
      provider: (String(row.provider) === 'demo' ? 'demo' : 'google') as AuthProvider,
      role: isManagerEmail(email) ? 'manager' : 'user',
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      lastLoginAt:
        row.last_login_at instanceof Date
          ? row.last_login_at.toISOString()
          : String(row.last_login_at),
    };
  }

  private mapPosition(row: Record<string, unknown>): PortfolioPosition {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      symbol: String(row.symbol),
      shares: Number(row.shares),
      avgCost: Number(row.avg_cost),
      notes: String(row.notes ?? ''),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      updatedAt:
        row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  }

  async upsertUser(input: UpsertUserInput): Promise<AppUser> {
    await this.ensureInit();
    const email = input.email.trim().toLowerCase();
    const id = stableUserId(email);
    const role = isManagerEmail(email) ? 'manager' : 'user';
    const name = input.name.trim() || email.split('@')[0];
    const res = await this.pool.query(
      `INSERT INTO meridian_users (id, email, name, avatar_url, provider, role, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         avatar_url = COALESCE(EXCLUDED.avatar_url, meridian_users.avatar_url),
         provider = EXCLUDED.provider,
         role = EXCLUDED.role,
         last_login_at = NOW()
       RETURNING *`,
      [id, email, name, input.avatarUrl ?? null, input.provider, role]
    );
    return this.mapUser(res.rows[0] as Record<string, unknown>);
  }

  async getUserById(id: string): Promise<AppUser | null> {
    await this.ensureInit();
    const res = await this.pool.query('SELECT * FROM meridian_users WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapUser(res.rows[0] as Record<string, unknown>);
  }

  async getUserByEmail(email: string): Promise<AppUser | null> {
    await this.ensureInit();
    const res = await this.pool.query('SELECT * FROM meridian_users WHERE email = $1', [
      email.trim().toLowerCase(),
    ]);
    if (res.rows.length === 0) return null;
    return this.mapUser(res.rows[0] as Record<string, unknown>);
  }

  async listAllUsers(): Promise<AppUser[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_users ORDER BY last_login_at DESC'
    );
    return res.rows.map((r) => this.mapUser(r as Record<string, unknown>));
  }

  async listPositions(userId: string): Promise<PortfolioPosition[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_positions WHERE user_id = $1 ORDER BY updated_at DESC',
      [userId]
    );
    return res.rows.map((r) => this.mapPosition(r as Record<string, unknown>));
  }

  async listAllPositions(): Promise<PortfolioPosition[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_positions ORDER BY updated_at DESC'
    );
    return res.rows.map((r) => this.mapPosition(r as Record<string, unknown>));
  }

  async createOrMergePosition(
    userId: string,
    input: { symbol: string; shares: number; avgCost: number; notes?: string }
  ): Promise<PortfolioPosition> {
    await this.ensureInit();
    const symbol = cleanSymbol(input.symbol);
    const existingRes = await this.pool.query(
      'SELECT * FROM meridian_positions WHERE user_id = $1 AND symbol = $2',
      [userId, symbol]
    );
    if (existingRes.rows.length > 0) {
      const prev = this.mapPosition(existingRes.rows[0] as Record<string, unknown>);
      const totalShares = Number((prev.shares + input.shares).toFixed(4));
      const weightedAvg =
        totalShares > 0
          ? Number(
              ((prev.shares * prev.avgCost + input.shares * input.avgCost) / totalShares).toFixed(4)
            )
          : input.avgCost;
      const notes = input.notes !== undefined && input.notes.trim() ? input.notes.trim() : prev.notes;
      const res = await this.pool.query(
        `UPDATE meridian_positions
         SET shares = $1, avg_cost = $2, notes = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [totalShares, weightedAvg, notes, prev.id]
      );
      return this.mapPosition(res.rows[0] as Record<string, unknown>);
    }

    const id = `pos-${crypto.randomUUID().slice(0, 8)}`;
    const res = await this.pool.query(
      `INSERT INTO meridian_positions (id, user_id, symbol, shares, avg_cost, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, symbol) DO UPDATE SET
         shares = ROUND((meridian_positions.shares + EXCLUDED.shares)::numeric, 4)::double precision,
         avg_cost = CASE
           WHEN (meridian_positions.shares + EXCLUDED.shares) > 0 THEN
             ROUND(((meridian_positions.shares * meridian_positions.avg_cost + EXCLUDED.shares * EXCLUDED.avg_cost) / (meridian_positions.shares + EXCLUDED.shares))::numeric, 4)::double precision
           ELSE EXCLUDED.avg_cost
         END,
         notes = CASE WHEN EXCLUDED.notes <> '' THEN EXCLUDED.notes ELSE meridian_positions.notes END,
         updated_at = NOW()
       RETURNING *`,
      [id, userId, symbol, Number(input.shares), Number(input.avgCost), (input.notes ?? '').trim()]
    );
    return this.mapPosition(res.rows[0] as Record<string, unknown>);
  }

  async updatePosition(
    id: string,
    userId: string,
    patch: { shares?: number; avgCost?: number; notes?: string }
  ): Promise<PortfolioPosition | null> {
    await this.ensureInit();
    const existingRes = await this.pool.query(
      'SELECT * FROM meridian_positions WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    if (existingRes.rows.length === 0) return null;
    const prev = this.mapPosition(existingRes.rows[0] as Record<string, unknown>);
    const nextShares = typeof patch.shares === 'number' && patch.shares > 0 ? patch.shares : prev.shares;
    const nextAvg = typeof patch.avgCost === 'number' && patch.avgCost > 0 ? patch.avgCost : prev.avgCost;
    const nextNotes = patch.notes !== undefined ? patch.notes.trim() : prev.notes;
    const res = await this.pool.query(
      `UPDATE meridian_positions
       SET shares = $1, avg_cost = $2, notes = $3, updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING *`,
      [nextShares, nextAvg, nextNotes, id, userId]
    );
    return this.mapPosition(res.rows[0] as Record<string, unknown>);
  }

  async deletePosition(id: string, userId: string): Promise<boolean> {
    await this.ensureInit();
    const res = await this.pool.query(
      'DELETE FROM meridian_positions WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async upsertUserWatchlistRecord(
    userId: string,
    watchlistId: string,
    name: string,
    symbols: string[]
  ): Promise<void> {
    await this.ensureInit();
    await this.pool.query(
      `INSERT INTO meridian_user_watchlists (watchlist_id, user_id, name, symbols, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, NOW())
       ON CONFLICT (watchlist_id) DO UPDATE SET
         name = EXCLUDED.name,
         symbols = EXCLUDED.symbols,
         updated_at = NOW()`,
      [watchlistId, userId, name, JSON.stringify(symbols)]
    );
  }

  async deleteUserWatchlistRecord(watchlistId: string): Promise<void> {
    await this.ensureInit();
    await this.pool.query('DELETE FROM meridian_user_watchlists WHERE watchlist_id = $1', [
      watchlistId,
    ]);
  }

  async listAllUserWatchlistRecords(): Promise<UserWatchlistRecord[]> {
    await this.ensureInit();
    const res = await this.pool.query(
      'SELECT * FROM meridian_user_watchlists ORDER BY updated_at DESC'
    );
    return res.rows.map((r) => {
      const row = r as Record<string, unknown>;
      const syms = Array.isArray(row.symbols)
        ? (row.symbols as string[])
        : JSON.parse(String(row.symbols ?? '[]'));
      return {
        watchlistId: String(row.watchlist_id),
        userId: String(row.user_id),
        name: String(row.name),
        symbols: syms,
        updatedAt:
          row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      };
    });
  }
}

/**
 * SQLite Repository (node:sqlite) for Users, Portfolio Positions & User-Watchlist Ownership
 */
class SqliteUserPortfolioRepository implements UserPortfolioRepository {
  private db: MinimalSqliteDb;
  private isEphemeral: boolean;

  constructor(db: MinimalSqliteDb, isEphemeral: boolean) {
    this.db = db;
    this.isEphemeral = isEphemeral;
    this.initSchema();
  }

  getStorageInfo(): StorageInfo {
    return this.isEphemeral
      ? {
          backend: 'sqlite_ephemeral',
          persistent: false,
          label: 'Browser Cookie + /tmp (connect Postgres for Cloud DB)',
        }
      : {
          backend: 'sqlite_local',
          persistent: true,
          label: 'SQLite DB',
        };
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meridian_users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        avatar_url TEXT,
        provider TEXT NOT NULL DEFAULT 'google',
        role TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL,
        last_login_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS meridian_positions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        shares REAL NOT NULL,
        avg_cost REAL NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_meridian_positions_user ON meridian_positions(user_id);

      CREATE TABLE IF NOT EXISTS meridian_user_watchlists (
        watchlist_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private mapUser(row: Record<string, unknown>): AppUser {
    const email = String(row.email).toLowerCase();
    return {
      id: String(row.id),
      email,
      name: String(row.name || email.split('@')[0]),
      avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
      provider: (String(row.provider) === 'demo' ? 'demo' : 'google') as AuthProvider,
      role: isManagerEmail(email) ? 'manager' : 'user',
      createdAt: String(row.created_at),
      lastLoginAt: String(row.last_login_at),
    };
  }

  private mapPosition(row: Record<string, unknown>): PortfolioPosition {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      symbol: String(row.symbol),
      shares: Number(row.shares),
      avgCost: Number(row.avg_cost),
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async upsertUser(input: UpsertUserInput): Promise<AppUser> {
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();
    const role = isManagerEmail(email) ? 'manager' : 'user';
    const name = input.name.trim() || email.split('@')[0];
    const existing = await this.getUserByEmail(email);

    if (existing) {
      this.db
        .prepare(
          'UPDATE meridian_users SET name = ?, avatar_url = COALESCE(?, avatar_url), provider = ?, role = ?, last_login_at = ? WHERE email = ?'
        )
        .run(name, input.avatarUrl ?? null, input.provider, role, now, email);
      return {
        ...existing,
        name,
        avatarUrl: input.avatarUrl ?? existing.avatarUrl,
        provider: input.provider,
        role,
        lastLoginAt: now,
      };
    }

    const id = stableUserId(email);
    this.db
      .prepare(
        'INSERT INTO meridian_users (id, email, name, avatar_url, provider, role, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, email, name, input.avatarUrl ?? null, input.provider, role, now, now);
    return {
      id,
      email,
      name,
      avatarUrl: input.avatarUrl ?? null,
      provider: input.provider,
      role,
      createdAt: now,
      lastLoginAt: now,
    };
  }

  async getUserById(id: string): Promise<AppUser | null> {
    const row = this.db.prepare('SELECT * FROM meridian_users WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapUser(row) : null;
  }

  async getUserByEmail(email: string): Promise<AppUser | null> {
    const row = this.db
      .prepare('SELECT * FROM meridian_users WHERE email = ?')
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async listAllUsers(): Promise<AppUser[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_users ORDER BY last_login_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapUser(r));
  }

  async listPositions(userId: string): Promise<PortfolioPosition[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_positions WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => this.mapPosition(r));
  }

  async listAllPositions(): Promise<PortfolioPosition[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_positions ORDER BY updated_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapPosition(r));
  }

  async createOrMergePosition(
    userId: string,
    input: { symbol: string; shares: number; avgCost: number; notes?: string }
  ): Promise<PortfolioPosition> {
    const symbol = cleanSymbol(input.symbol);
    const now = new Date().toISOString();
    const existingRow = this.db
      .prepare('SELECT * FROM meridian_positions WHERE user_id = ? AND symbol = ?')
      .get(userId, symbol) as Record<string, unknown> | undefined;

    if (existingRow) {
      const prev = this.mapPosition(existingRow);
      const totalShares = Number((prev.shares + input.shares).toFixed(4));
      const weightedAvg =
        totalShares > 0
          ? Number(
              ((prev.shares * prev.avgCost + input.shares * input.avgCost) / totalShares).toFixed(4)
            )
          : input.avgCost;
      const notes = input.notes !== undefined && input.notes.trim() ? input.notes.trim() : prev.notes;
      this.db
        .prepare(
          'UPDATE meridian_positions SET shares = ?, avg_cost = ?, notes = ?, updated_at = ? WHERE id = ?'
        )
        .run(totalShares, weightedAvg, notes, now, prev.id);
      return {
        ...prev,
        shares: totalShares,
        avgCost: weightedAvg,
        notes,
        updatedAt: now,
      };
    }

    const id = `pos-${crypto.randomUUID().slice(0, 8)}`;
    const notes = (input.notes ?? '').trim();
    this.db
      .prepare(
        'INSERT INTO meridian_positions (id, user_id, symbol, shares, avg_cost, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, userId, symbol, Number(input.shares), Number(input.avgCost), notes, now, now);
    return {
      id,
      userId,
      symbol,
      shares: Number(input.shares),
      avgCost: Number(input.avgCost),
      notes,
      createdAt: now,
      updatedAt: now,
    };
  }

  async updatePosition(
    id: string,
    userId: string,
    patch: { shares?: number; avgCost?: number; notes?: string }
  ): Promise<PortfolioPosition | null> {
    const row = this.db
      .prepare('SELECT * FROM meridian_positions WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const prev = this.mapPosition(row);
    const nextShares = typeof patch.shares === 'number' && patch.shares > 0 ? patch.shares : prev.shares;
    const nextAvg = typeof patch.avgCost === 'number' && patch.avgCost > 0 ? patch.avgCost : prev.avgCost;
    const nextNotes = patch.notes !== undefined ? patch.notes.trim() : prev.notes;
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE meridian_positions SET shares = ?, avg_cost = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?'
      )
      .run(nextShares, nextAvg, nextNotes, now, id, userId);
    return {
      ...prev,
      shares: nextShares,
      avgCost: nextAvg,
      notes: nextNotes,
      updatedAt: now,
    };
  }

  async deletePosition(id: string, userId: string): Promise<boolean> {
    const res = this.db
      .prepare('DELETE FROM meridian_positions WHERE id = ? AND user_id = ?')
      .run(id, userId);
    return Number(res.changes) > 0;
  }

  async upsertUserWatchlistRecord(
    userId: string,
    watchlistId: string,
    name: string,
    symbols: string[]
  ): Promise<void> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO meridian_user_watchlists (watchlist_id, user_id, name, symbols_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (watchlist_id) DO UPDATE SET
           name = excluded.name,
           symbols_json = excluded.symbols_json,
           updated_at = excluded.updated_at`
      )
      .run(watchlistId, userId, name, JSON.stringify(symbols), now);
  }

  async deleteUserWatchlistRecord(watchlistId: string): Promise<void> {
    this.db.prepare('DELETE FROM meridian_user_watchlists WHERE watchlist_id = ?').run(watchlistId);
  }

  async listAllUserWatchlistRecords(): Promise<UserWatchlistRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM meridian_user_watchlists ORDER BY updated_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      watchlistId: String(r.watchlist_id),
      userId: String(r.user_id),
      name: String(r.name),
      symbols: JSON.parse(String(r.symbols_json ?? '[]')) as string[],
      updatedAt: String(r.updated_at),
    }));
  }
}

interface JsonStoreState {
  users: AppUser[];
  positions: PortfolioPosition[];
  userWatchlists: UserWatchlistRecord[];
}

class JsonUserPortfolioRepository implements UserPortfolioRepository {
  private filePath: string;
  private isEphemeral: boolean;

  constructor(filePath: string, isEphemeral: boolean) {
    this.filePath = filePath;
    this.isEphemeral = isEphemeral;
  }

  getStorageInfo(): StorageInfo {
    return {
      backend: this.isEphemeral ? 'sqlite_ephemeral' : 'sqlite_local',
      persistent: !this.isEphemeral,
      label: this.isEphemeral
        ? 'Browser Cookie + /tmp (connect Postgres for Cloud DB)'
        : 'Local Persistent Store',
    };
  }

  private read(): JsonStoreState {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as JsonStoreState;
    } catch {
      return { users: [], positions: [], userWatchlists: [] };
    }
  }

  private write(state: JsonStoreState): void {
    fs.writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf8');
  }

  async upsertUser(input: UpsertUserInput): Promise<AppUser> {
    const state = this.read();
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();
    const role = isManagerEmail(email) ? 'manager' : 'user';
    const name = input.name.trim() || email.split('@')[0];
    const idx = state.users.findIndex((u) => u.email === email);
    if (idx !== -1) {
      const updated: AppUser = {
        ...state.users[idx],
        name,
        avatarUrl: input.avatarUrl ?? state.users[idx].avatarUrl,
        provider: input.provider,
        role,
        lastLoginAt: now,
      };
      state.users[idx] = updated;
      this.write(state);
      return updated;
    }
    const created: AppUser = {
      id: stableUserId(email),
      email,
      name,
      avatarUrl: input.avatarUrl ?? null,
      provider: input.provider,
      role,
      createdAt: now,
      lastLoginAt: now,
    };
    state.users.unshift(created);
    this.write(state);
    return created;
  }

  async getUserById(id: string): Promise<AppUser | null> {
    return this.read().users.find((u) => u.id === id) ?? null;
  }

  async getUserByEmail(email: string): Promise<AppUser | null> {
    const lower = email.trim().toLowerCase();
    return this.read().users.find((u) => u.email === lower) ?? null;
  }

  async listAllUsers(): Promise<AppUser[]> {
    return this.read().users;
  }

  async listPositions(userId: string): Promise<PortfolioPosition[]> {
    return this.read().positions.filter((p) => p.userId === userId);
  }

  async listAllPositions(): Promise<PortfolioPosition[]> {
    return this.read().positions;
  }

  async createOrMergePosition(
    userId: string,
    input: { symbol: string; shares: number; avgCost: number; notes?: string }
  ): Promise<PortfolioPosition> {
    const state = this.read();
    const symbol = cleanSymbol(input.symbol);
    const now = new Date().toISOString();
    const idx = state.positions.findIndex((p) => p.userId === userId && p.symbol === symbol);
    if (idx !== -1) {
      const prev = state.positions[idx];
      const totalShares = Number((prev.shares + input.shares).toFixed(4));
      const weightedAvg =
        totalShares > 0
          ? Number(
              ((prev.shares * prev.avgCost + input.shares * input.avgCost) / totalShares).toFixed(4)
            )
          : input.avgCost;
      const next: PortfolioPosition = {
        ...prev,
        shares: totalShares,
        avgCost: weightedAvg,
        notes: input.notes?.trim() || prev.notes,
        updatedAt: now,
      };
      state.positions[idx] = next;
      this.write(state);
      return next;
    }
    const created: PortfolioPosition = {
      id: `pos-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      symbol,
      shares: Number(input.shares),
      avgCost: Number(input.avgCost),
      notes: (input.notes ?? '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    state.positions.unshift(created);
    this.write(state);
    return created;
  }

  async updatePosition(
    id: string,
    userId: string,
    patch: { shares?: number; avgCost?: number; notes?: string }
  ): Promise<PortfolioPosition | null> {
    const state = this.read();
    const idx = state.positions.findIndex((p) => p.id === id && p.userId === userId);
    if (idx === -1) return null;
    const prev = state.positions[idx];
    const next: PortfolioPosition = {
      ...prev,
      shares: typeof patch.shares === 'number' && patch.shares > 0 ? patch.shares : prev.shares,
      avgCost: typeof patch.avgCost === 'number' && patch.avgCost > 0 ? patch.avgCost : prev.avgCost,
      notes: patch.notes !== undefined ? patch.notes.trim() : prev.notes,
      updatedAt: new Date().toISOString(),
    };
    state.positions[idx] = next;
    this.write(state);
    return next;
  }

  async deletePosition(id: string, userId: string): Promise<boolean> {
    const state = this.read();
    const prevLen = state.positions.length;
    state.positions = state.positions.filter((p) => !(p.id === id && p.userId === userId));
    if (state.positions.length < prevLen) {
      this.write(state);
      return true;
    }
    return false;
  }

  async upsertUserWatchlistRecord(
    userId: string,
    watchlistId: string,
    name: string,
    symbols: string[]
  ): Promise<void> {
    const state = this.read();
    const now = new Date().toISOString();
    const idx = state.userWatchlists.findIndex((w) => w.watchlistId === watchlistId);
    const rec: UserWatchlistRecord = { watchlistId, userId, name, symbols, updatedAt: now };
    if (idx !== -1) state.userWatchlists[idx] = rec;
    else state.userWatchlists.unshift(rec);
    this.write(state);
  }

  async deleteUserWatchlistRecord(watchlistId: string): Promise<void> {
    const state = this.read();
    state.userWatchlists = state.userWatchlists.filter((w) => w.watchlistId !== watchlistId);
    this.write(state);
  }

  async listAllUserWatchlistRecords(): Promise<UserWatchlistRecord[]> {
    return this.read().userWatchlists;
  }
}

const globalForUserDb = globalThis as unknown as {
  __meridianUserPortfolioRepo?: UserPortfolioRepository;
};

function resolveDataDir(): string {
  if (process.env.VERCEL) return '/tmp';
  const base = process.cwd();
  return path.join(/*turbopackIgnore: true*/ base, '..', '..', 'data');
}

export function getUserPortfolioRepository(): UserPortfolioRepository {
  if (!globalForUserDb.__meridianUserPortfolioRepo) {
    const pgUrl =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL;
    if (pgUrl && pgUrl.startsWith('postgres')) {
      globalForUserDb.__meridianUserPortfolioRepo = new PostgresUserPortfolioRepository(pgUrl);
    } else {
      const isVercel = Boolean(process.env.VERCEL);
      const dataDir = resolveDataDir();
      fs.mkdirSync(dataDir, { recursive: true });
      const sqlitePath = path.join(dataDir, 'meridian-watchlists.sqlite');
      const db = openNodeSqlite(sqlitePath);
      if (db) {
        globalForUserDb.__meridianUserPortfolioRepo = new SqliteUserPortfolioRepository(db, isVercel);
      } else {
        const jsonPath = path.join(dataDir, 'meridian-users-portfolio.json');
        globalForUserDb.__meridianUserPortfolioRepo = new JsonUserPortfolioRepository(
          jsonPath,
          isVercel
        );
      }
    }
  }
  return globalForUserDb.__meridianUserPortfolioRepo;
}
