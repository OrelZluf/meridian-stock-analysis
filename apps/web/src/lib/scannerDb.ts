import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Pool } from 'pg';
import {
  analyzePortfolioRisk,
  calculateDynamicStop,
  computeATRSeries,
  computeInstitutionalFlow,
  computeMarketBreadth,
  DEFAULT_SCANNER_CONFIG,
  evaluateStockForVector,
  normalizeScannerWeights,
  type DailyScanResult,
  type InstitutionalFlowSummary,
  type MarketBreadthSnapshot,
  type OHLCVBar,
  type PortfolioRiskAnalysis,
  type ScannerAction,
  type ScannerEquityInput,
  type ScannerHorizon,
  type ScannerNewsHeadline,
  type ScannerUserConfig,
  type StopCalculationResult,
  type StopMode,
  type VectorType,
} from '@meridian/core';
import { getServerEngine } from './serverEngine';
import { getWeightedAnalysisForEquity } from './analystConfidenceDb';
import { fetchDailyAdjustedCandles, fetchLiveTickerNews } from './liveMarketData';
import type { PortfolioPosition } from './auth';
import type { StorageInfo } from './watchlistDb';

// === Types ===

export interface ScannerRunMeta {
  runId: string;
  runDate: string;
  universeName: string;
  totalScanned: number;
  longBuyCount: number;
  shortSellCount: number;
  statusChangedCount: number;
  guardrailAlertCount: number;
  status: 'COMPLETED' | 'RUNNING' | 'FAILED';
  durationMs: number;
  createdAt: string;
}

export interface PositionRiskProfile {
  positionId: string;
  userId: string;
  symbol: string;
  vectorType: VectorType;
  extremePriceSinceEntry: number;
  activeStopLoss: number | null;
  recommendedStopLoss: number | null;
  stopMode: StopMode;
  atrMultiplier: number;
  fixedTrailPct: number;
  lockedProfitPct: number;
  updatedAt: string;
}

export interface UserEntitlement {
  userId: string;
  subscriptionTier: 'FREE' | 'PREMIUM';
  monitoringEnabled: boolean;
  pollingIntervalMinutes: number;
  maxMonitoredPositions: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  minStopUpgradePct: number;
  enabledTriggers: string[];
  subscriptionExpiresAt: string | null;
  updatedAt: string;
}

export interface UserDeviceToken {
  tokenId: string;
  userId: string;
  platform: 'WEB_PUSH' | 'IOS_APNS' | 'ANDROID_FCM';
  deviceToken: string;
  isActive: boolean;
  lastSeenAt: string;
}

export type MonitorTriggerType =
  | 'STATUS_CHANGE_SELL'
  | 'CLOSE_SHORT'
  | 'STOP_BREACH'
  | 'STOP_UPGRADE'
  | 'RISK_GUARDRAIL'
  | 'INSTITUTIONAL_FLOW_ALERT';

export interface NotificationLogItem {
  notificationId: string;
  userId: string;
  positionId: string | null;
  ticker: string;
  triggerType: MonitorTriggerType;
  severity: 'CRITICAL' | 'HIGH' | 'INFO';
  title: string;
  body: string;
  deepLink: string;
  payload: Record<string, unknown>;
  deliveryStatus: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED';
  cooldownUntil: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface MonitorStateRecord {
  positionId: string;
  lastSampledAt: string;
  lastFinalScore: number;
  lastRecommendation: ScannerAction;
  lastGateFlags: string[];
  lastRecommendedStop: number | null;
  stateHash: string;
}

export interface ScannerTickerHistoryItem {
  runDate: string;
  vectorType: VectorType;
  closePrice: number;
  finalScore: number;
  targetScore: number;
  rsiScore: number;
  volatilityScore: number;
  newsScore: number;
  rsi14: number;
  atr14Pct: number;
  recommendation: ScannerAction;
  reasonTag: string;
  instFlowStatus: string;
}

// === Minimal SQLite loader ===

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

function defaultEntitlement(userId: string): UserEntitlement {
  return {
    userId,
    subscriptionTier: 'FREE',
    monitoringEnabled: false,
    pollingIntervalMinutes: 10,
    maxMonitoredPositions: 5,
    quietHoursStart: null,
    quietHoursEnd: null,
    minStopUpgradePct: 1.5,
    enabledTriggers: [
      'STATUS_CHANGE_SELL',
      'CLOSE_SHORT',
      'STOP_BREACH',
      'STOP_UPGRADE',
      'RISK_GUARDRAIL',
      'INSTITUTIONAL_FLOW_ALERT',
    ],
    subscriptionExpiresAt: null,
    updatedAt: new Date().toISOString(),
  };
}

// === Unified Dual-Backend Store (PostgreSQL / SQLite / Memory) ===

class ScannerStore {
  private pgPool: Pool | null = null;
  private sqlite: MinimalSqliteDb | null = null;
  private storageInfo: StorageInfo = {
    backend: 'sqlite_ephemeral',
    persistent: false,
    label: 'In-Memory Cache',
  };
  private initDone = false;
  private initPromise: Promise<void> | null = null;

  // In-memory mirrors for zero-latency reads & serverless fallback
  private configs = new Map<string, ScannerUserConfig>();
  private runs: ScannerRunMeta[] = [];
  private latestResultsByKey = new Map<string, DailyScanResult[]>();
  private historyByTicker = new Map<string, ScannerTickerHistoryItem[]>();
  private latestBreadth: MarketBreadthSnapshot | null = null;
  private flowCache = new Map<string, InstitutionalFlowSummary>();
  private positionProfiles = new Map<string, PositionRiskProfile>();
  private entitlements = new Map<string, UserEntitlement>();
  private deviceTokens = new Map<string, UserDeviceToken[]>();
  private monitorStates = new Map<string, MonitorStateRecord>();
  private notifications = new Map<string, NotificationLogItem[]>();

  constructor() {
    const pgUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
    if (pgUrl) {
      const isLocal = pgUrl.includes('localhost') || pgUrl.includes('127.0.0.1');
      this.pgPool = new Pool({
        connectionString: pgUrl,
        max: 5,
        ssl: isLocal ? undefined : { rejectUnauthorized: false },
      });
      this.storageInfo = {
        backend: 'postgresql',
        persistent: true,
        label: 'PostgreSQL DB',
      };
      return;
    }

    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const dir = isServerless
      ? '/tmp/meridian-data'
      : path.join(/*turbopackIgnore: true*/ process.cwd(), 'data');
    try {
      fs.mkdirSync(dir, { recursive: true });
      const dbPath = path.join(dir, 'meridian_scanner.db');
      const db = openNodeSqlite(dbPath);
      if (db) {
        this.sqlite = db;
        this.storageInfo = {
          backend: isServerless ? 'sqlite_ephemeral' : 'sqlite_local',
          persistent: !isServerless,
          label: isServerless ? 'SQLite (/tmp)' : 'SQLite DB',
        };
      }
    } catch {
      this.sqlite = null;
    }
  }

  getStorageInfo(): StorageInfo {
    return this.storageInfo;
  }

  async ensureInit(): Promise<void> {
    if (this.initDone) return;
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    this.initPromise = (async () => {
      const ddlStatements = [
        `CREATE TABLE IF NOT EXISTS scanner_runs (
          run_id TEXT PRIMARY KEY,
          run_date TEXT NOT NULL,
          universe_name TEXT NOT NULL,
          total_scanned INTEGER NOT NULL,
          long_buy_count INTEGER NOT NULL,
          short_sell_count INTEGER NOT NULL,
          config_snapshot_json TEXT NOT NULL,
          status TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          created_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS daily_scan_results (
          id TEXT PRIMARY KEY,
          run_id TEXT NOT NULL,
          run_date TEXT NOT NULL,
          ticker TEXT NOT NULL,
          vector_type TEXT NOT NULL,
          is_in_watchlist INTEGER NOT NULL,
          close_price REAL NOT NULL,
          final_score REAL NOT NULL,
          target_score REAL NOT NULL,
          rsi_score REAL NOT NULL,
          volatility_score REAL NOT NULL,
          news_score REAL NOT NULL,
          rsi_14 REAL NOT NULL,
          atr_14_pct REAL NOT NULL,
          recommendation TEXT NOT NULL,
          reason_tag TEXT NOT NULL,
          inst_flow_status TEXT NOT NULL,
          breadth_regime_at_scan TEXT NOT NULL,
          confirmation_badge TEXT,
          payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS scanner_user_config (
          config_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS market_breadth_snapshots (
          snapshot_date TEXT PRIMARY KEY,
          index_symbol TEXT NOT NULL,
          breadth_regime TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS institutional_flow_daily (
          id TEXT PRIMARY KEY,
          ticker TEXT NOT NULL,
          trade_date TEXT NOT NULL,
          flow_status TEXT NOT NULL,
          cmf_20 REAL NOT NULL,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS position_risk_profiles (
          position_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          symbol TEXT NOT NULL,
          vector_type TEXT NOT NULL,
          extreme_price_since_entry REAL NOT NULL,
          active_stop_loss REAL,
          recommended_stop_loss REAL,
          stop_mode TEXT NOT NULL,
          atr_multiplier REAL NOT NULL,
          fixed_trail_pct REAL NOT NULL,
          locked_profit_pct REAL NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS user_entitlements (
          user_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS user_device_tokens (
          token_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          device_token TEXT NOT NULL,
          is_active INTEGER NOT NULL,
          last_seen_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS portfolio_monitor_state (
          position_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS notification_logs (
          notification_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          position_id TEXT,
          ticker TEXT NOT NULL,
          trigger_type TEXT NOT NULL,
          severity TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          deep_link TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          delivery_status TEXT NOT NULL,
          cooldown_until TEXT,
          read_at TEXT,
          created_at TEXT NOT NULL
        )`,
      ];

      if (this.pgPool) {
        for (const sql of ddlStatements) {
          await this.pgPool.query(sql);
        }
      } else if (this.sqlite) {
        for (const sql of ddlStatements) {
          this.sqlite.exec(sql);
        }
      }
      this.initDone = true;
    })();

    await this.initPromise;
  }

  // --- Scanner User Config ---
  async getConfig(userId: string): Promise<ScannerUserConfig> {
    await this.ensureInit();
    const key = userId || 'default';
    const mem = this.configs.get(key);
    if (mem) return mem;

    let rawJson: string | null = null;
    if (this.pgPool) {
      const res = await this.pgPool.query(
        'SELECT payload_json FROM scanner_user_config WHERE config_id = $1',
        [key]
      );
      rawJson = (res.rows[0]?.payload_json as string | undefined) ?? null;
    } else if (this.sqlite) {
      const row = this.sqlite
        .prepare('SELECT payload_json FROM scanner_user_config WHERE config_id = ?')
        .get(key) as { payload_json?: string } | undefined;
      rawJson = row?.payload_json ?? null;
    }

    if (rawJson) {
      try {
        const parsed = { ...DEFAULT_SCANNER_CONFIG, ...JSON.parse(rawJson), configId: key };
        this.configs.set(key, parsed);
        return parsed;
      } catch {
        // fallback to default
      }
    }

    const fresh = { ...DEFAULT_SCANNER_CONFIG, configId: key, updatedAt: new Date().toISOString() };
    this.configs.set(key, fresh);
    return fresh;
  }

  async saveConfig(userId: string, patch: Partial<ScannerUserConfig>): Promise<ScannerUserConfig> {
    await this.ensureInit();
    const key = userId || 'default';
    const current = await this.getConfig(key);
    const merged: ScannerUserConfig = {
      ...current,
      ...patch,
      configId: key,
      updatedAt: new Date().toISOString(),
    };
    const norm = normalizeScannerWeights(merged);
    merged.weightTarget = norm.weightTarget;
    merged.weightRsi = norm.weightRsi;
    merged.weightVolatility = norm.weightVolatility;
    merged.weightNews = norm.weightNews;

    this.configs.set(key, merged);
    const json = JSON.stringify(merged);

    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO scanner_user_config (config_id, payload_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (config_id) DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = EXCLUDED.updated_at`,
        [key, json, merged.updatedAt]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare(
          `INSERT INTO scanner_user_config (config_id, payload_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(config_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
        )
        .run(key, json, merged.updatedAt);
    }
    return merged;
  }

  // --- Scanner Run & Results Persistence ---
  async persistRun(
    meta: ScannerRunMeta,
    config: ScannerUserConfig,
    results: DailyScanResult[],
    breadth: MarketBreadthSnapshot
  ): Promise<void> {
    await this.ensureInit();
    this.runs = [meta, ...this.runs.filter((r) => r.runId !== meta.runId)].slice(0, 30);
    this.latestBreadth = breadth;

    for (const r of results) {
      this.flowCache.set(r.ticker, r.instFlowSummary);
      const histItem: ScannerTickerHistoryItem = {
        runDate: meta.runDate,
        vectorType: r.vectorType,
        closePrice: r.closePrice,
        finalScore: r.finalScore,
        targetScore: r.targetScore,
        rsiScore: r.rsiScore,
        volatilityScore: r.volatilityScore,
        newsScore: r.newsScore,
        rsi14: r.rsi14,
        atr14Pct: r.atr14Pct,
        recommendation: r.recommendation,
        reasonTag: r.reasonTag,
        instFlowStatus: r.instFlowStatus,
      };
      const prevHist = this.historyByTicker.get(r.ticker) ?? [];
      this.historyByTicker.set(
        r.ticker,
        [histItem, ...prevHist.filter((h) => !(h.runDate === meta.runDate && h.vectorType === r.vectorType))].slice(0, 60)
      );
    }

    try {
      const now = new Date().toISOString();
      if (this.pgPool) {
        await this.pgPool.query(
          `INSERT INTO scanner_runs (run_id, run_date, universe_name, total_scanned, long_buy_count, short_sell_count, config_snapshot_json, status, duration_ms, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (run_id) DO NOTHING`,
          [
            meta.runId,
            meta.runDate,
            meta.universeName,
            meta.totalScanned,
            meta.longBuyCount,
            meta.shortSellCount,
            JSON.stringify(config),
            meta.status,
            meta.durationMs,
            meta.createdAt,
          ]
        );
        await this.pgPool.query(
          `INSERT INTO market_breadth_snapshots (snapshot_date, index_symbol, breadth_regime, payload_json, created_at)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (snapshot_date) DO UPDATE SET breadth_regime = EXCLUDED.breadth_regime, payload_json = EXCLUDED.payload_json`,
          [breadth.snapshotDate, breadth.indexSymbol, breadth.breadthRegime, JSON.stringify(breadth), now]
        );
      } else if (this.sqlite) {
        this.sqlite
          .prepare(
            `INSERT OR REPLACE INTO scanner_runs (run_id, run_date, universe_name, total_scanned, long_buy_count, short_sell_count, config_snapshot_json, status, duration_ms, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?)`
          )
          .run(
            meta.runId,
            meta.runDate,
            meta.universeName,
            meta.totalScanned,
            meta.longBuyCount,
            meta.shortSellCount,
            JSON.stringify(config),
            meta.status,
            meta.durationMs,
            meta.createdAt
          );
        this.sqlite
          .prepare(
            `INSERT OR REPLACE INTO market_breadth_snapshots (snapshot_date, index_symbol, breadth_regime, payload_json, created_at)
             VALUES (?,?,?,?,?)`
          )
          .run(
            breadth.snapshotDate,
            breadth.indexSymbol,
            breadth.breadthRegime,
            JSON.stringify(breadth),
            now
          );
        const stmtRes = this.sqlite.prepare(
          `INSERT OR REPLACE INTO daily_scan_results
           (id, run_id, run_date, ticker, vector_type, is_in_watchlist, close_price, final_score, target_score, rsi_score, volatility_score, news_score, rsi_14, atr_14_pct, recommendation, reason_tag, inst_flow_status, breadth_regime_at_scan, confirmation_badge, payload_json, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        );
        const stmtFlow = this.sqlite.prepare(
          `INSERT OR REPLACE INTO institutional_flow_daily (id, ticker, trade_date, flow_status, cmf_20, payload_json, updated_at)
           VALUES (?,?,?,?,?,?,?)`
        );
        for (const r of results) {
          const rowId = `${meta.runDate}-${r.ticker}-${r.vectorType}`;
          stmtRes.run(
            rowId,
            meta.runId,
            meta.runDate,
            r.ticker,
            r.vectorType,
            r.isInWatchlist ? 1 : 0,
            r.closePrice,
            r.finalScore,
            r.targetScore,
            r.rsiScore,
            r.volatilityScore,
            r.newsScore,
            r.rsi14,
            r.atr14Pct,
            r.recommendation,
            r.reasonTag,
            r.instFlowStatus,
            r.breadthRegimeAtScan,
            r.confirmationBadge,
            JSON.stringify({
              ticker: r.ticker,
              vectorType: r.vectorType,
              finalScore: r.finalScore,
              recommendation: r.recommendation,
            }),
            now
          );
          stmtFlow.run(
            `${r.ticker}-${r.instFlowSummary.tradeDate}`,
            r.ticker,
            r.instFlowSummary.tradeDate,
            r.instFlowStatus,
            r.instFlowSummary.cmf20,
            JSON.stringify(r.instFlowSummary),
            now
          );
        }
      }
    } catch (err) {
      console.error('[Meridian ScannerDB] Persist run warning:', err);
    }
  }

  getCachedLatestRun(): ScannerRunMeta | null {
    return this.runs[0] ?? null;
  }

  getCachedBreadth(): MarketBreadthSnapshot | null {
    return this.latestBreadth;
  }

  getCachedFlow(ticker: string): InstitutionalFlowSummary | null {
    return this.flowCache.get(ticker.toUpperCase()) ?? null;
  }

  async getTickerHistory(ticker: string): Promise<ScannerTickerHistoryItem[]> {
    await this.ensureInit();
    const sym = ticker.trim().toUpperCase();
    const mem = this.historyByTicker.get(sym);
    if (mem && mem.length > 0) return mem;

    if (this.sqlite) {
      const rows = this.sqlite
        .prepare(
          `SELECT run_date, vector_type, close_price, final_score, target_score, rsi_score, volatility_score, news_score, rsi_14, atr_14_pct, recommendation, reason_tag, inst_flow_status
           FROM daily_scan_results WHERE ticker = ? ORDER BY run_date DESC LIMIT 30`
        )
        .all(sym) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        runDate: String(r.run_date),
        vectorType: String(r.vector_type) as VectorType,
        closePrice: Number(r.close_price),
        finalScore: Number(r.final_score),
        targetScore: Number(r.target_score),
        rsiScore: Number(r.rsi_score),
        volatilityScore: Number(r.volatility_score),
        newsScore: Number(r.news_score),
        rsi14: Number(r.rsi_14),
        atr14Pct: Number(r.atr_14_pct),
        recommendation: String(r.recommendation) as ScannerAction,
        reasonTag: String(r.reason_tag),
        instFlowStatus: String(r.inst_flow_status),
      }));
    }
    return [];
  }

  // --- Position Risk Profiles ---
  async getPositionProfile(positionId: string): Promise<PositionRiskProfile | null> {
    await this.ensureInit();
    const mem = this.positionProfiles.get(positionId);
    if (mem) return mem;

    if (this.pgPool) {
      const res = await this.pgPool.query(
        'SELECT * FROM position_risk_profiles WHERE position_id = $1',
        [positionId]
      );
      const row = res.rows[0] as Record<string, unknown> | undefined;
      if (row) {
        const mapped = this.mapProfileRow(row);
        this.positionProfiles.set(positionId, mapped);
        return mapped;
      }
    } else if (this.sqlite) {
      const row = this.sqlite
        .prepare('SELECT * FROM position_risk_profiles WHERE position_id = ?')
        .get(positionId) as Record<string, unknown> | undefined;
      if (row) {
        const mapped = this.mapProfileRow(row);
        this.positionProfiles.set(positionId, mapped);
        return mapped;
      }
    }
    return null;
  }

  private mapProfileRow(row: Record<string, unknown>): PositionRiskProfile {
    return {
      positionId: String(row.position_id),
      userId: String(row.user_id),
      symbol: String(row.symbol),
      vectorType: (String(row.vector_type) === 'SHORT' ? 'SHORT' : 'LONG') as VectorType,
      extremePriceSinceEntry: Number(row.extreme_price_since_entry),
      activeStopLoss:
        row.active_stop_loss === null || row.active_stop_loss === undefined
          ? null
          : Number(row.active_stop_loss),
      recommendedStopLoss:
        row.recommended_stop_loss === null || row.recommended_stop_loss === undefined
          ? null
          : Number(row.recommended_stop_loss),
      stopMode: (['ATR', 'FIXED_PCT', 'PROFIT_TIERS'].includes(String(row.stop_mode))
        ? String(row.stop_mode)
        : 'ATR') as StopMode,
      atrMultiplier: Number(row.atr_multiplier) || 2.0,
      fixedTrailPct: Number(row.fixed_trail_pct) || 8.0,
      lockedProfitPct: Number(row.locked_profit_pct) || 0,
      updatedAt: String(row.updated_at),
    };
  }

  async upsertPositionProfile(profile: PositionRiskProfile): Promise<PositionRiskProfile> {
    await this.ensureInit();
    const updated = { ...profile, updatedAt: new Date().toISOString() };
    this.positionProfiles.set(updated.positionId, updated);

    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO position_risk_profiles
         (position_id, user_id, symbol, vector_type, extreme_price_since_entry, active_stop_loss, recommended_stop_loss, stop_mode, atr_multiplier, fixed_trail_pct, locked_profit_pct, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (position_id) DO UPDATE SET
           vector_type = EXCLUDED.vector_type,
           extreme_price_since_entry = EXCLUDED.extreme_price_since_entry,
           active_stop_loss = EXCLUDED.active_stop_loss,
           recommended_stop_loss = EXCLUDED.recommended_stop_loss,
           stop_mode = EXCLUDED.stop_mode,
           atr_multiplier = EXCLUDED.atr_multiplier,
           fixed_trail_pct = EXCLUDED.fixed_trail_pct,
           locked_profit_pct = EXCLUDED.locked_profit_pct,
           updated_at = EXCLUDED.updated_at`,
        [
          updated.positionId,
          updated.userId,
          updated.symbol,
          updated.vectorType,
          updated.extremePriceSinceEntry,
          updated.activeStopLoss,
          updated.recommendedStopLoss,
          updated.stopMode,
          updated.atrMultiplier,
          updated.fixedTrailPct,
          updated.lockedProfitPct,
          updated.updatedAt,
        ]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare(
          `INSERT OR REPLACE INTO position_risk_profiles
           (position_id, user_id, symbol, vector_type, extreme_price_since_entry, active_stop_loss, recommended_stop_loss, stop_mode, atr_multiplier, fixed_trail_pct, locked_profit_pct, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          updated.positionId,
          updated.userId,
          updated.symbol,
          updated.vectorType,
          updated.extremePriceSinceEntry,
          updated.activeStopLoss,
          updated.recommendedStopLoss,
          updated.stopMode,
          updated.atrMultiplier,
          updated.fixedTrailPct,
          updated.lockedProfitPct,
          updated.updatedAt
        );
    }
    return updated;
  }

  async deletePositionProfile(positionId: string): Promise<void> {
    await this.ensureInit();
    this.positionProfiles.delete(positionId);
    if (this.pgPool) {
      await this.pgPool.query('DELETE FROM position_risk_profiles WHERE position_id = $1', [positionId]);
    } else if (this.sqlite) {
      this.sqlite.prepare('DELETE FROM position_risk_profiles WHERE position_id = ?').run(positionId);
    }
  }

  // --- User Entitlements (Premium Tier & Preferences) ---
  async getEntitlement(userId: string): Promise<UserEntitlement> {
    await this.ensureInit();
    const key = userId || 'guest';
    const mem = this.entitlements.get(key);
    if (mem) return mem;

    let rawJson: string | null = null;
    if (this.pgPool) {
      const res = await this.pgPool.query('SELECT payload_json FROM user_entitlements WHERE user_id = $1', [key]);
      rawJson = (res.rows[0]?.payload_json as string | undefined) ?? null;
    } else if (this.sqlite) {
      const row = this.sqlite
        .prepare('SELECT payload_json FROM user_entitlements WHERE user_id = ?')
        .get(key) as { payload_json?: string } | undefined;
      rawJson = row?.payload_json ?? null;
    }

    if (rawJson) {
      try {
        const parsed = { ...defaultEntitlement(key), ...JSON.parse(rawJson), userId: key };
        this.entitlements.set(key, parsed);
        return parsed;
      } catch {
        // fallback
      }
    }
    const def = defaultEntitlement(key);
    this.entitlements.set(key, def);
    return def;
  }

  async saveEntitlement(userId: string, patch: Partial<UserEntitlement>): Promise<UserEntitlement> {
    await this.ensureInit();
    const key = userId || 'guest';
    const cur = await this.getEntitlement(key);
    const tier = patch.subscriptionTier ?? cur.subscriptionTier;
    const next: UserEntitlement = {
      ...cur,
      ...patch,
      userId: key,
      subscriptionTier: tier,
      maxMonitoredPositions: tier === 'PREMIUM' ? 50 : 5,
      monitoringEnabled:
        tier === 'PREMIUM' ? (patch.monitoringEnabled ?? cur.monitoringEnabled) : false,
      updatedAt: new Date().toISOString(),
    };
    this.entitlements.set(key, next);
    const json = JSON.stringify(next);

    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO user_entitlements (user_id, payload_json, updated_at) VALUES ($1,$2,$3)
         ON CONFLICT (user_id) DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = EXCLUDED.updated_at`,
        [key, json, next.updatedAt]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare(
          `INSERT OR REPLACE INTO user_entitlements (user_id, payload_json, updated_at) VALUES (?,?,?)`
        )
        .run(key, json, next.updatedAt);
    }
    return next;
  }

  // --- Device Tokens ---
  async registerDeviceToken(
    userId: string,
    platform: UserDeviceToken['platform'],
    deviceToken: string
  ): Promise<UserDeviceToken> {
    await this.ensureInit();
    const key = userId || 'guest';
    const item: UserDeviceToken = {
      tokenId: `dev-${crypto.randomBytes(5).toString('hex')}`,
      userId: key,
      platform,
      deviceToken,
      isActive: true,
      lastSeenAt: new Date().toISOString(),
    };
    const list = this.deviceTokens.get(key) ?? [];
    this.deviceTokens.set(key, [item, ...list.filter((d) => d.deviceToken !== deviceToken)].slice(0, 10));

    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO user_device_tokens (token_id, user_id, platform, device_token, is_active, last_seen_at)
         VALUES ($1,$2,$3,$4,1,$5)`,
        [item.tokenId, key, platform, deviceToken, item.lastSeenAt]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare(
          `INSERT OR REPLACE INTO user_device_tokens (token_id, user_id, platform, device_token, is_active, last_seen_at)
           VALUES (?,?,?,?,1,?)`
        )
        .run(item.tokenId, key, platform, deviceToken, item.lastSeenAt);
    }
    return item;
  }

  async removeDeviceToken(userId: string, tokenIdOrDevice: string): Promise<void> {
    await this.ensureInit();
    const key = userId || 'guest';
    const list = this.deviceTokens.get(key) ?? [];
    this.deviceTokens.set(
      key,
      list.filter((d) => d.tokenId !== tokenIdOrDevice && d.deviceToken !== tokenIdOrDevice)
    );
    if (this.pgPool) {
      await this.pgPool.query(
        'DELETE FROM user_device_tokens WHERE user_id = $1 AND (token_id = $2 OR device_token = $2)',
        [key, tokenIdOrDevice]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare('DELETE FROM user_device_tokens WHERE user_id = ? AND (token_id = ? OR device_token = ?)')
        .run(key, tokenIdOrDevice, tokenIdOrDevice);
    }
  }

  // --- Monitor State & Notification Logs ---
  async getMonitorState(positionId: string): Promise<MonitorStateRecord | null> {
    await this.ensureInit();
    const mem = this.monitorStates.get(positionId);
    if (mem) return mem;
    if (this.sqlite) {
      const row = this.sqlite
        .prepare('SELECT payload_json FROM portfolio_monitor_state WHERE position_id = ?')
        .get(positionId) as { payload_json?: string } | undefined;
      if (row?.payload_json) {
        const parsed = JSON.parse(row.payload_json) as MonitorStateRecord;
        this.monitorStates.set(positionId, parsed);
        return parsed;
      }
    }
    return null;
  }

  async saveMonitorState(state: MonitorStateRecord): Promise<void> {
    await this.ensureInit();
    this.monitorStates.set(state.positionId, state);
    const json = JSON.stringify(state);
    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO portfolio_monitor_state (position_id, payload_json, updated_at) VALUES ($1,$2,$3)
         ON CONFLICT (position_id) DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = EXCLUDED.updated_at`,
        [state.positionId, json, state.lastSampledAt]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare('INSERT OR REPLACE INTO portfolio_monitor_state (position_id, payload_json, updated_at) VALUES (?,?,?)')
        .run(state.positionId, json, state.lastSampledAt);
    }
  }

  async listNotifications(userId: string): Promise<NotificationLogItem[]> {
    await this.ensureInit();
    const key = userId || 'guest';
    const mem = this.notifications.get(key);
    if (mem) return mem;

    const loaded: NotificationLogItem[] = [];
    if (this.pgPool) {
      const res = await this.pgPool.query(
        'SELECT * FROM notification_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40',
        [key]
      );
      for (const row of res.rows) loaded.push(this.mapNotificationRow(row as Record<string, unknown>));
    } else if (this.sqlite) {
      const rows = this.sqlite
        .prepare('SELECT * FROM notification_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
        .all(key) as Array<Record<string, unknown>>;
      for (const row of rows) loaded.push(this.mapNotificationRow(row));
    }
    this.notifications.set(key, loaded);
    return loaded;
  }

  private mapNotificationRow(row: Record<string, unknown>): NotificationLogItem {
    return {
      notificationId: String(row.notification_id),
      userId: String(row.user_id),
      positionId: row.position_id ? String(row.position_id) : null,
      ticker: String(row.ticker),
      triggerType: String(row.trigger_type) as MonitorTriggerType,
      severity: String(row.severity) as NotificationLogItem['severity'],
      title: String(row.title),
      body: String(row.body),
      deepLink: String(row.deep_link),
      payload: (() => {
        try {
          return JSON.parse(String(row.payload_json || '{}'));
        } catch {
          return {};
        }
      })(),
      deliveryStatus: String(row.delivery_status) as NotificationLogItem['deliveryStatus'],
      cooldownUntil: row.cooldown_until ? String(row.cooldown_until) : null,
      readAt: row.read_at ? String(row.read_at) : null,
      createdAt: String(row.created_at),
    };
  }

  async addNotification(item: NotificationLogItem): Promise<NotificationLogItem | null> {
    await this.ensureInit();
    const list = await this.listNotifications(item.userId);
    const nowMs = Date.now();

    // Anti-spam cooldown check (Section 9.4) — STOP_BREACH bypasses cooldown
    if (item.triggerType !== 'STOP_BREACH') {
      const activeCooldown = list.find(
        (existing) =>
          existing.ticker === item.ticker &&
          existing.triggerType === item.triggerType &&
          existing.cooldownUntil &&
          Date.parse(existing.cooldownUntil) > nowMs
      );
      if (activeCooldown) return null;
    }

    const updated = [item, ...list].slice(0, 50);
    this.notifications.set(item.userId, updated);

    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO notification_logs (notification_id, user_id, position_id, ticker, trigger_type, severity, title, body, deep_link, payload_json, delivery_status, cooldown_until, read_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          item.notificationId,
          item.userId,
          item.positionId,
          item.ticker,
          item.triggerType,
          item.severity,
          item.title,
          item.body,
          item.deepLink,
          JSON.stringify(item.payload),
          item.deliveryStatus,
          item.cooldownUntil,
          item.readAt,
          item.createdAt,
        ]
      );
    } else if (this.sqlite) {
      this.sqlite
        .prepare(
          `INSERT OR REPLACE INTO notification_logs (notification_id, user_id, position_id, ticker, trigger_type, severity, title, body, deep_link, payload_json, delivery_status, cooldown_until, read_at, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          item.notificationId,
          item.userId,
          item.positionId,
          item.ticker,
          item.triggerType,
          item.severity,
          item.title,
          item.body,
          item.deepLink,
          JSON.stringify(item.payload),
          item.deliveryStatus,
          item.cooldownUntil,
          item.readAt,
          item.createdAt
        );
    }
    return item;
  }

  async markNotificationsRead(userId: string, notificationId?: string): Promise<void> {
    await this.ensureInit();
    const key = userId || 'guest';
    const now = new Date().toISOString();
    const list = await this.listNotifications(key);
    const next = list.map((n) =>
      !notificationId || n.notificationId === notificationId ? { ...n, readAt: n.readAt ?? now } : n
    );
    this.notifications.set(key, next);

    if (this.pgPool) {
      if (notificationId) {
        await this.pgPool.query(
          'UPDATE notification_logs SET read_at = $1 WHERE user_id = $2 AND notification_id = $3',
          [now, key, notificationId]
        );
      } else {
        await this.pgPool.query(
          'UPDATE notification_logs SET read_at = $1 WHERE user_id = $2 AND read_at IS NULL',
          [now, key]
        );
      }
    } else if (this.sqlite) {
      if (notificationId) {
        this.sqlite
          .prepare('UPDATE notification_logs SET read_at = ? WHERE user_id = ? AND notification_id = ?')
          .run(now, key, notificationId);
      } else {
        this.sqlite
          .prepare('UPDATE notification_logs SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
          .run(now, key);
      }
    }
  }
}

const g = globalThis as unknown as { __meridianScannerStore?: ScannerStore };
export function getScannerStore(): ScannerStore {
  if (!g.__meridianScannerStore) {
    g.__meridianScannerStore = new ScannerStore();
  }
  return g.__meridianScannerStore;
}

// === Live Universe Input Hydration (cached 5m for sub-30ms What-If simulation) ===

interface CachedUniverseBundle {
  fetchedAt: number;
  inputs: ScannerEquityInput[];
  breadth: MarketBreadthSnapshot;
}

const gCache = globalThis as unknown as {
  __meridianScannerUniverse?: CachedUniverseBundle;
  __meridianPrevRecs?: Map<string, ScannerAction>;
};

const UNIVERSE_TTL_MS = 5 * 60_000;

function parseDaysToEarnings(dateStr: string | undefined): number | null {
  if (!dateStr || dateStr === 'TBD') return null;
  const parsed = Date.parse(dateStr);
  if (!Number.isFinite(parsed)) return null;
  const diffDays = Math.ceil((parsed - Date.now()) / 86_400_000);
  return diffDays >= -2 && diffDays <= 180 ? Math.max(0, diffDays) : null;
}

async function buildScannerUniverseInputs(
  watchlistSymbols: Set<string>,
  forceRefresh = false
): Promise<CachedUniverseBundle> {
  const cached = gCache.__meridianScannerUniverse;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < UNIVERSE_TTL_MS) {
    // Update watchlist flags dynamically without re-fetching Yahoo
    const updatedInputs = cached.inputs.map((inp) => ({
      ...inp,
      isInWatchlist: watchlistSymbols.has(inp.ticker),
    }));
    return { ...cached, inputs: updatedInputs };
  }

  const engine = getServerEngine();
  const summaries = await engine.listEquitiesAsync(forceRefresh);

  // Include any extra watchlist symbols not in the default 20
  const knownSyms = new Set<string>(summaries.map((s) => s.symbol));
  const missingWatchlistSyms: string[] = [];
  for (const ws of watchlistSymbols) {
    const clean = ws.toUpperCase();
    if (!knownSyms.has(clean)) missingWatchlistSyms.push(clean);
  }
  if (missingWatchlistSyms.length > 0) {
    await engine.hydrateMissingSymbols(missingWatchlistSyms.slice(0, 8));
  }

  const symbolList = Array.from(new Set([...knownSyms, ...missingWatchlistSyms])).slice(0, 28);
  const prevRecs = gCache.__meridianPrevRecs ?? new Map<string, ScannerAction>();
  gCache.__meridianPrevRecs = prevRecs;

  const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      p.catch(() => fallback),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);

  const built = await Promise.all(
    symbolList.map(async (sym): Promise<ScannerEquityInput | null> => {
      try {
        const detail =
          engine.getEquityDetailCached(sym) ?? (await withTimeout(engine.getEquityDetailAsync(sym), 2500, null));
        if (!detail) return null;

        let bars1D: OHLCVBar[] = detail.candles['1D'] ?? [];
        const [liveBars, weightedBundle, rawNews] = await Promise.all([
          bars1D.length < 180
            ? withTimeout(fetchDailyAdjustedCandles(sym), 2500, [] as OHLCVBar[])
            : Promise.resolve([] as OHLCVBar[]),
          withTimeout(
            getWeightedAnalysisForEquity(detail, { windowDays: 180, alpha: 2.0 }),
            1500,
            null
          ),
          withTimeout(fetchLiveTickerNews(sym, 6), 2000, []),
        ]);
        if (liveBars.length > bars1D.length) bars1D = liveBars;

        const nowMs = Date.now();
        const fourteenDaysAgo = nowMs - 14 * 86_400_000;
        let recentDowngrades14d = 0;
        let recentUpgrades14d = 0;
        for (const rev of detail.consensus.revisions ?? []) {
          const t = Date.parse(rev.publishedAt);
          if (Number.isFinite(t) && t >= fourteenDaysAgo) {
            if (rev.action === 'Downgrade' || rev.action === 'Target Lowered') recentDowngrades14d++;
            if (rev.action === 'Upgrade' || rev.action === 'Target Raised') recentUpgrades14d++;
          }
        }

        const avgVol =
          bars1D.length >= 20
            ? Math.round(bars1D.slice(-20).reduce((s, b) => s + b.volume, 0) / 20)
            : Math.max(detail.tick.volume, 1_500_000);

        const newsHeadlines: ScannerNewsHeadline[] = rawNews.map((n) => ({
          title: n.title,
          publisher: n.publisher,
          publishedAt: n.publishedAt,
          link: n.link,
          sentiment: 0,
          isMaterial: false,
        }));

        return {
          ticker: detail.symbol,
          name: detail.name,
          sector: detail.sector,
          closePrice: detail.tick.lastPrice,
          changePct: detail.tick.changePct,
          marketCapB: detail.marketCapB,
          avgVolume: avgVol,
          analystCount: detail.consensus.analystCount,
          consensusTarget: detail.consensus.targetMean,
          weightedTarget: weightedBundle?.analysis.weightedMeanTarget ?? null,
          marketConfidenceScore: weightedBundle?.analysis.marketConfidence.score ?? null,
          recentDowngrades14d,
          recentUpgrades14d,
          daysToEarnings: parseDaysToEarnings(detail.fundamentals?.catalystLog?.nextEarningsDate),
          isInWatchlist: watchlistSymbols.has(detail.symbol),
          bars1D,
          newsHeadlines,
        };
      } catch {
        return null;
      }
    })
  );

  const inputs = built.filter((x): x is ScannerEquityInput => x !== null);
  const breadth = computeMarketBreadth(inputs, 'COMBINED');

  const bundle: CachedUniverseBundle = {
    fetchedAt: Date.now(),
    inputs,
    breadth,
  };
  gCache.__meridianScannerUniverse = bundle;
  return bundle;
}

export interface FullScanResponse {
  run: ScannerRunMeta;
  config: ScannerUserConfig;
  breadth: MarketBreadthSnapshot;
  longResults: DailyScanResult[];
  shortResults: DailyScanResult[];
  watchlistResults: DailyScanResult[];
  storage: StorageInfo;
}

/**
 * Runs or returns the latest Daily Dual-Vector Scan across Long, Short & Watchlist vectors.
 */
export async function executeDailyScanner(
  userId: string,
  options?: {
    overrideConfig?: Partial<ScannerUserConfig>;
    horizon?: ScannerHorizon;
    forceRefresh?: boolean;
    persist?: boolean;
  }
): Promise<FullScanResponse> {
  const t0 = Date.now();
  const store = getScannerStore();
  const baseConfig = await store.getConfig(userId);
  const effectiveConfig: ScannerUserConfig = options?.overrideConfig
    ? { ...baseConfig, ...options.overrideConfig }
    : baseConfig;
  const norm = normalizeScannerWeights(effectiveConfig);
  effectiveConfig.weightTarget = norm.weightTarget;
  effectiveConfig.weightRsi = norm.weightRsi;
  effectiveConfig.weightVolatility = norm.weightVolatility;
  effectiveConfig.weightNews = norm.weightNews;

  const horizon: ScannerHorizon = options?.horizon ?? 'daily';

  const engine = getServerEngine();
  const watchlists = await engine.listWatchlists();
  const watchlistSymbols = new Set<string>();
  for (const wl of watchlists) {
    for (const s of wl.symbols) watchlistSymbols.add(s.toUpperCase());
  }

  const universe = await buildScannerUniverseInputs(watchlistSymbols, Boolean(options?.forceRefresh));
  const prevRecs = gCache.__meridianPrevRecs ?? new Map<string, ScannerAction>();
  gCache.__meridianPrevRecs = prevRecs;

  const longResults: DailyScanResult[] = [];
  const shortResults: DailyScanResult[] = [];

  for (const inp of universe.inputs) {
    const instFlow = computeInstitutionalFlow(
      inp.ticker,
      inp.bars1D,
      effectiveConfig.minBlockSizeShares,
      effectiveConfig.minBlockValueUsd
    );

    const longPrev = prevRecs.get(`${inp.ticker}:LONG`) ?? null;
    const shortPrev = prevRecs.get(`${inp.ticker}:SHORT`) ?? null;

    const longEval = evaluateStockForVector(
      { ...inp, prevRecommendation: longPrev },
      'LONG',
      effectiveConfig,
      universe.breadth.breadthRegime,
      horizon,
      instFlow
    );
    const shortEval = evaluateStockForVector(
      { ...inp, prevRecommendation: shortPrev },
      'SHORT',
      effectiveConfig,
      universe.breadth.breadthRegime,
      horizon,
      instFlow
    );

    longResults.push(longEval);
    shortResults.push(shortEval);

    if (options?.persist !== false) {
      prevRecs.set(`${inp.ticker}:LONG`, longEval.recommendation);
      prevRecs.set(`${inp.ticker}:SHORT`, shortEval.recommendation);
    }
  }

  // Sort: Passed-gates + highest Final Score first
  const sortFn = (a: DailyScanResult, b: DailyScanResult) =>
    Number(b.passedGates) - Number(a.passedGates) || b.finalScore - a.finalScore;
  longResults.sort(sortFn);
  shortResults.sort(sortFn);

  const watchlistResults = longResults
    .filter((r) => r.isInWatchlist)
    .sort((a, b) => b.finalScore - a.finalScore);

  const longBuyCount = longResults.filter((r) => r.recommendation === 'BUY').length;
  const shortSellCount = shortResults.filter((r) => r.recommendation === 'SELL').length;
  const statusChangedCount = [...longResults, ...shortResults].filter((r) => r.statusChanged).length;
  const guardrailAlertCount = longResults.filter((r) => r.guardrailsTriggered.length > 0).length;

  const meta: ScannerRunMeta = {
    runId: `run-${Date.now().toString(36)}`,
    runDate: new Date().toISOString().slice(0, 10),
    universeName: effectiveConfig.universeType,
    totalScanned: universe.inputs.length,
    longBuyCount,
    shortSellCount,
    statusChangedCount,
    guardrailAlertCount,
    status: 'COMPLETED',
    durationMs: Date.now() - t0,
    createdAt: new Date().toISOString(),
  };

  if (options?.persist !== false) {
    await store.persistRun(meta, effectiveConfig, [...longResults, ...shortResults], universe.breadth);
  }

  return {
    run: meta,
    config: effectiveConfig,
    breadth: universe.breadth,
    longResults,
    shortResults,
    watchlistResults,
    storage: store.getStorageInfo(),
  };
}

export async function getMarketBreadthSnapshot(
  index: 'SP500' | 'NDX100' | 'COMBINED' = 'COMBINED',
  days = 30
): Promise<MarketBreadthSnapshot> {
  const universe = await buildScannerUniverseInputs(new Set<string>(), false);
  const snapshot = computeMarketBreadth(universe.inputs, index);
  return {
    ...snapshot,
    history: snapshot.history.slice(-Math.max(5, Math.min(60, days))),
  };
}

export async function getInstitutionalFlowForTicker(
  ticker: string,
  days = 20
): Promise<{ flow: InstitutionalFlowSummary; sectorBreadth: MarketBreadthSnapshot['sectorBreadth'][number] | null }> {
  const sym = ticker.trim().toUpperCase();
  const engine = getServerEngine();
  const detail = await engine.getEquityDetailAsync(sym);
  let bars = detail?.candles['1D'] ?? [];
  if (bars.length < 30) {
    const liveBars = await fetchDailyAdjustedCandles(sym);
    if (liveBars.length > bars.length) bars = liveBars;
  }
  const flow = computeInstitutionalFlow(sym, bars);
  const breadth = await getMarketBreadthSnapshot('COMBINED', 30);
  const sectorBreadth =
    breadth.sectorBreadth.find((s) => s.sector === (detail?.sector ?? '')) ?? null;

  return {
    flow: {
      ...flow,
      dailySeries: flow.dailySeries.slice(-Math.max(5, Math.min(30, days))),
    },
    sectorBreadth,
  };
}

export async function calculateStopForSymbol(params: {
  ticker: string;
  vectorType: VectorType;
  entryPrice: number;
  currentPrice?: number;
  extremePriceSinceEntry?: number;
  currentActiveStop?: number | null;
  stopMode?: StopMode;
  atrMultiplier?: number;
  fixedTrailPct?: number;
}): Promise<{ ticker: string; stop: StopCalculationResult; analystTarget: number | null }> {
  const sym = params.ticker.trim().toUpperCase();
  const engine = getServerEngine();
  const detail = await engine.getEquityDetailAsync(sym);
  const bars = detail?.candles['1D'] ?? [];
  const atrSeries = computeATRSeries(bars, 14);
  const currentPrice = params.currentPrice ?? detail?.tick.lastPrice ?? params.entryPrice;
  const atr14 =
    atrSeries[atrSeries.length - 1] ?? Number(Math.max(0.25, currentPrice * 0.025).toFixed(2));
  const analystTarget = detail?.consensus.targetMean ?? null;

  const stop = calculateDynamicStop({
    vectorType: params.vectorType,
    entryPrice: params.entryPrice,
    currentPrice,
    extremePriceSinceEntry: params.extremePriceSinceEntry,
    currentActiveStop: params.currentActiveStop,
    atr14,
    analystTarget,
    stopMode: params.stopMode ?? 'ATR',
    atrMultiplier: params.atrMultiplier ?? 2.0,
    fixedTrailPct: params.fixedTrailPct ?? 8.0,
  });

  return { ticker: sym, stop, analystTarget };
}

// === Portfolio Risk Enrichment + Background Premium Monitor Sweep (Sections 8.4, 8.5, 9) ===

export interface EnrichedPositionRisk {
  positionId: string;
  vectorType: VectorType;
  stopMode: StopMode;
  atrMultiplier: number;
  fixedTrailPct: number;
  stopCalc: StopCalculationResult;
  radarRecommendation: ScannerAction;
  radarScore: number;
  radarReasonTag: string;
  instFlowStatus: string;
  lastSampledAt: string;
}

export async function enrichPortfolioWithRiskAndMonitor(
  userId: string,
  positions: PortfolioPosition[],
  options?: { runMonitorSweep?: boolean }
): Promise<{
  riskByPositionId: Record<string, EnrichedPositionRisk>;
  portfolioRisk: PortfolioRiskAnalysis;
  entitlement: UserEntitlement;
  generatedNotifications: NotificationLogItem[];
}> {
  const store = getScannerStore();
  const [config, entitlement] = await Promise.all([
    store.getConfig(userId),
    store.getEntitlement(userId),
  ]);

  const engine = getServerEngine();
  const breadth = await getMarketBreadthSnapshot('COMBINED', 30);
  const riskByPositionId: Record<string, EnrichedPositionRisk> = {};
  const exposureInputs: Array<{
    id: string;
    symbol: string;
    sector: string;
    vectorType: VectorType;
    marketValue: number;
    bars1D?: OHLCVBar[];
  }> = [];
  const generatedNotifications: NotificationLogItem[] = [];
  const nowIso = new Date().toISOString();

  for (const pos of positions) {
    const sym = pos.symbol.toUpperCase();
    const detail = await engine.getEquityDetailAsync(sym);
    const currentPrice = detail?.tick.lastPrice ?? pos.avgCost;
    const bars1D = detail?.candles['1D'] ?? [];
    const atrSeries = computeATRSeries(bars1D, 14);
    const atr14 =
      atrSeries[atrSeries.length - 1] ?? Number(Math.max(0.01, currentPrice * 0.024).toFixed(2));

    let profile = await store.getPositionProfile(pos.id);
    const vectorType: VectorType = profile?.vectorType ?? pos.vectorType ?? 'LONG';
    const stopMode: StopMode = profile?.stopMode ?? pos.stopMode ?? 'ATR';
    const atrMultiplier = profile?.atrMultiplier ?? pos.atrMultiplier ?? 2.0;
    const fixedTrailPct = profile?.fixedTrailPct ?? pos.fixedTrailPct ?? 8.0;

    // Self-heal corrupted/stale risk profiles (e.g. if avgCost was edited from $140 down to $1.41
    // or a previous symbol's pre-filled price polluted extremePriceSinceEntry / activeStopLoss)
    const maxBarHigh = bars1D.length > 0 ? Math.max(...bars1D.map((b) => b.high)) : currentPrice;
    const minBarLow = bars1D.length > 0 ? Math.min(...bars1D.map((b) => b.low)) : currentPrice;
    const maxValidPrice = Math.max(pos.avgCost, currentPrice, maxBarHigh);
    const minValidPrice = Math.max(0.01, Math.min(pos.avgCost, currentPrice, minBarLow));

    const profileCorrupted = Boolean(
      profile &&
        (profile.symbol !== sym ||
          (vectorType === 'LONG' &&
            (profile.extremePriceSinceEntry > maxValidPrice * 1.05 ||
              (profile.activeStopLoss !== null && profile.activeStopLoss > maxValidPrice * 1.05))) ||
          (vectorType === 'SHORT' &&
            (profile.extremePriceSinceEntry < minValidPrice * 0.95 ||
              (profile.activeStopLoss !== null &&
                (profile.activeStopLoss > maxValidPrice * 2.5 ||
                  profile.activeStopLoss < minValidPrice * 0.2)))))
    );

    const safePrevExtreme = profileCorrupted
      ? vectorType === 'LONG'
        ? Math.max(pos.avgCost, currentPrice)
        : Math.min(pos.avgCost, currentPrice)
      : (profile?.extremePriceSinceEntry ??
        pos.extremePriceSinceEntry ??
        (vectorType === 'LONG'
          ? Math.max(pos.avgCost, currentPrice)
          : Math.min(pos.avgCost, currentPrice)));

    const nextExtreme =
      vectorType === 'LONG'
        ? Math.max(pos.avgCost, safePrevExtreme, currentPrice)
        : Math.min(pos.avgCost, safePrevExtreme, currentPrice);

    const safeActiveStop = profileCorrupted
      ? null
      : (profile?.activeStopLoss ?? pos.activeStopLoss ?? null);

    const stopCalc = calculateDynamicStop({
      vectorType,
      entryPrice: pos.avgCost,
      currentPrice,
      extremePriceSinceEntry: nextExtreme,
      currentActiveStop: safeActiveStop,
      atr14,
      analystTarget: detail?.consensus.targetMean ?? null,
      stopMode,
      atrMultiplier,
      fixedTrailPct,
      minUpgradeDeltaPct: entitlement.minStopUpgradePct,
    });

    // Save/sync profile
    profile = await store.upsertPositionProfile({
      positionId: pos.id,
      userId,
      symbol: sym,
      vectorType,
      extremePriceSinceEntry: stopCalc.extremePriceSinceEntry,
      activeStopLoss: stopCalc.activeStopLoss,
      recommendedStopLoss: stopCalc.recommendedStopLoss,
      stopMode,
      atrMultiplier,
      fixedTrailPct,
      lockedProfitPct: stopCalc.lockedProfitPct,
      updatedAt: nowIso,
    });

    // Run full scanner evaluation for this position
    const evalRes = evaluateStockForVector(
      {
        ticker: sym,
        name: detail?.name ?? sym,
        sector: detail?.sector ?? 'Equities',
        closePrice: currentPrice,
        changePct: detail?.tick.changePct ?? 0,
        marketCapB: detail?.marketCapB ?? 20,
        avgVolume: detail?.tick.volume ?? 2_000_000,
        analystCount: detail?.consensus.analystCount ?? 10,
        consensusTarget: detail?.consensus.targetMean ?? currentPrice * 1.1,
        isInWatchlist: true,
        bars1D,
      },
      vectorType,
      config,
      breadth.breadthRegime,
      'daily'
    );

    riskByPositionId[pos.id] = {
      positionId: pos.id,
      vectorType,
      stopMode,
      atrMultiplier,
      fixedTrailPct,
      stopCalc,
      radarRecommendation: evalRes.recommendation,
      radarScore: evalRes.finalScore,
      radarReasonTag: evalRes.reasonTag,
      instFlowStatus: evalRes.instFlowStatus,
      lastSampledAt: nowIso,
    };

    exposureInputs.push({
      id: pos.id,
      symbol: sym,
      sector: detail?.sector ?? 'Equities',
      vectorType,
      marketValue: Number((pos.shares * currentPrice).toFixed(2)),
      bars1D,
    });

    // Background Monitoring Sweep with 3-point hysteresis & cooldown (Section 9.3 & 9.4)
    if (options?.runMonitorSweep && entitlement.subscriptionTier === 'PREMIUM' && entitlement.monitoringEnabled) {
      const prevState = await store.getMonitorState(pos.id);
      const cooldownUntil = new Date(Date.now() + 4 * 3_600_000).toISOString();
      const scoreDelta = prevState ? Math.abs(evalRes.finalScore - prevState.lastFinalScore) : 99;
      const crossedWithHysteresis = !prevState || scoreDelta >= 3;

      const emit = async (
        triggerType: MonitorTriggerType,
        severity: NotificationLogItem['severity'],
        title: string,
        body: string,
        deepLink: string,
        payload: Record<string, unknown>
      ) => {
        if (!entitlement.enabledTriggers.includes(triggerType)) return;
        const created = await store.addNotification({
          notificationId: `ntf-${crypto.randomBytes(5).toString('hex')}`,
          userId,
          positionId: pos.id,
          ticker: sym,
          triggerType,
          severity,
          title,
          body,
          deepLink,
          payload,
          deliveryStatus: 'DELIVERED',
          cooldownUntil: triggerType === 'STOP_BREACH' ? null : cooldownUntil,
          readAt: null,
          createdAt: nowIso,
        });
        if (created) generatedNotifications.push(created);
      };

      // Trigger 1: Trailing Stop-Loss Upgrade to exact price
      if (stopCalc.shouldUpgradeStop) {
        const verb = vectorType === 'LONG' ? 'rallied' : 'dropped';
        const dirWord = vectorType === 'LONG' ? 'raise' : 'lower';
        await emit(
          'STOP_UPGRADE',
          'HIGH',
          `${sym} (${vectorType}): Upgrade Stop-Loss to $${stopCalc.recommendedStopLoss.toFixed(2)}`,
          `${sym} ${verb} — recommended to ${dirWord} Stop-Loss from $${stopCalc.activeStopLoss.toFixed(2)} to $${stopCalc.recommendedStopLoss.toFixed(2)} (locks ${stopCalc.lockedProfitPct >= 0 ? '+' : ''}${stopCalc.lockedProfitPct.toFixed(1)}% profit).`,
          `/portfolio?positionId=${encodeURIComponent(pos.id)}&action=upgrade-stop`,
          {
            activeStop: stopCalc.activeStopLoss,
            recommendedStop: stopCalc.recommendedStopLoss,
            lockedProfitPct: stopCalc.lockedProfitPct,
            vectorType,
          }
        );
      }

      // Trigger 2: Stop-Loss Breach or Near Stop (< 1.5%)
      if (stopCalc.stopBreached || stopCalc.nearStopWarning) {
        await emit(
          'STOP_BREACH',
          'CRITICAL',
          `${sym} (${vectorType}): ${stopCalc.stopBreached ? 'Stop-Loss Breached' : 'Approaching Stop-Loss'}`,
          `Price $${currentPrice.toFixed(2)} is ${stopCalc.stopBreached ? 'through' : `within ${stopCalc.distanceToCurrentPct.toFixed(1)}% of`} your active stop $${stopCalc.activeStopLoss.toFixed(2)}.`,
          `/portfolio?positionId=${encodeURIComponent(pos.id)}`,
          { currentPrice, activeStop: stopCalc.activeStopLoss, breached: stopCalc.stopBreached }
        );
      }

      // Trigger 3: Status Change to SELL (Long) or CLOSE_SHORT (Short) with 3-point hysteresis
      if (crossedWithHysteresis && vectorType === 'LONG' && evalRes.recommendation === 'SELL' && prevState?.lastRecommendation !== 'SELL') {
        await emit(
          'STATUS_CHANGE_SELL',
          'CRITICAL',
          `${sym} (LONG): Status shifted to SELL`,
          `Radar score fell to ${evalRes.finalScore.toFixed(0)}/100 (${evalRes.reasonTag}). Review exit or tighten stop.`,
          `/radar?ticker=${encodeURIComponent(sym)}&tab=overview`,
          { finalScore: evalRes.finalScore, reasonTag: evalRes.reasonTag }
        );
      } else if (crossedWithHysteresis && vectorType === 'SHORT' && evalRes.recommendation === 'BUY' && prevState?.lastRecommendation !== 'BUY') {
        await emit(
          'CLOSE_SHORT',
          'CRITICAL',
          `${sym} (SHORT): Signal shifted to Close Short`,
          `Short score fell to ${evalRes.finalScore.toFixed(0)}/100 (${evalRes.reasonTag}). Consider covering short.`,
          `/radar?ticker=${encodeURIComponent(sym)}&tab=overview`,
          { finalScore: evalRes.finalScore, reasonTag: evalRes.reasonTag }
        );
      }

      // Trigger 4: Adverse Institutional Flow Alert (Section 10.4)
      if (
        (vectorType === 'LONG' && evalRes.instFlowStatus === 'CONFIRMED_DISTRIBUTION') ||
        (vectorType === 'SHORT' && evalRes.instFlowStatus === 'CONFIRMED_ACCUMULATION')
      ) {
        await emit(
          'INSTITUTIONAL_FLOW_ALERT',
          'HIGH',
          `${sym} (${vectorType}): Adverse Institutional Block Flow`,
          `Detected ${evalRes.instFlowStatus.replace(/_/g, ' ')} (CMF-20: ${evalRes.instFlowSummary.cmf20.toFixed(2)}) against your ${vectorType} position.`,
          `/radar?ticker=${encodeURIComponent(sym)}&tab=flow`,
          { instFlowStatus: evalRes.instFlowStatus, cmf20: evalRes.instFlowSummary.cmf20 }
        );
      }

      const stateHash = crypto
        .createHash('sha256')
        .update(`${evalRes.recommendation}:${Math.round(evalRes.finalScore)}:${stopCalc.recommendedStopLoss}`)
        .digest('hex')
        .slice(0, 16);

      await store.saveMonitorState({
        positionId: pos.id,
        lastSampledAt: nowIso,
        lastFinalScore: evalRes.finalScore,
        lastRecommendation: evalRes.recommendation,
        lastGateFlags: evalRes.gateCheck.flags,
        lastRecommendedStop: stopCalc.recommendedStopLoss,
        stateHash,
      });
    }
  }

  const portfolioRisk = analyzePortfolioRisk(exposureInputs, config.sectorCapPct || 30);

  return {
    riskByPositionId,
    portfolioRisk,
    entitlement,
    generatedNotifications,
  };
}
