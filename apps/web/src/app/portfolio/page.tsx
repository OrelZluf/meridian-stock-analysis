'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Bell,
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Database,
  Edit3,
  ExternalLink,
  LogIn,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sliders,
  Trash2,
  Upload,
  VolumeX,
  Webhook,
} from 'lucide-react';
import type { PortfolioRiskAnalysis, StopMode, VectorType } from '@meridian/core';
import {
  api,
  type ClientPortfolioPosition,
  type ClientPortfolioSummary,
  type ClientUserEntitlement,
  type WatchlistStorageInfo,
} from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { translateTrend } from '@/lib/i18n';
import { formatPrice, formatSignedDollar, formatSignedPct } from '@/lib/format';

// Institutional palette — zero purple/violet accents
const ALLOCATION_COLORS = [
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#22c55e',
  '#fb7185',
  '#60a5fa',
  '#34d399',
];

const EMPTY_SUMMARY: ClientPortfolioSummary = {
  totalCostBasis: 0,
  totalMarketValue: 0,
  totalUnrealizedPl: 0,
  totalUnrealizedPlPct: 0,
  projectedValueAtTarget: 0,
  projectedUpsideDollar: 0,
  projectedUpsidePct: 0,
  positionsCount: 0,
  topHoldingSymbol: null,
  topHoldingWeightPct: 0,
};

function formatCurrency(val: number): string {
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function PortfolioContent() {
  const { locale, t } = useLanguage();
  const { user } = useAuth();
  const { equities, syncVersion } = useLiveFeed();
  const searchParams = useSearchParams();
  const focusPositionId = searchParams.get('positionId');

  const [positions, setPositions] = useState<ClientPortfolioPosition[]>([]);
  const [summary, setSummary] = useState<ClientPortfolioSummary>(EMPTY_SUMMARY);
  const [portfolioRisk, setPortfolioRisk] = useState<PortfolioRiskAnalysis | null>(null);
  const [entitlement, setEntitlement] = useState<ClientUserEntitlement | null>(null);
  const [storage, setStorage] = useState<WatchlistStorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [pushArmed, setPushArmed] = useState(false);
  const [upgradingId, setUpgradingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [tickerSelect, setTickerSelect] = useState('NVDA');
  const [customTicker, setCustomTicker] = useState('');
  const [shares, setShares] = useState('10');
  const [avgCost, setAvgCost] = useState('');
  const [costTouched, setCostTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [vectorType, setVectorType] = useState<VectorType>('LONG');
  const [stopMode, setStopMode] = useState<StopMode>('ATR');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editShares, setEditShares] = useState('');
  const [editAvgCost, setEditAvgCost] = useState('');

  // Premium Alert Preferences: Quiet Hours, Triggers, Per-Ticker Mute, Webhook & Email Dispatch
  const [alertSettingsOpen, setAlertSettingsOpen] = useState(false);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [minUpgradePct, setMinUpgradePct] = useState('1.5');
  const [enabledTriggers, setEnabledTriggers] = useState<string[]>([
    'STATUS_CHANGE_SELL',
    'CLOSE_SHORT',
    'STOP_BREACH',
    'STOP_UPGRADE',
    'RISK_GUARDRAIL',
    'INSTITUTIONAL_FLOW_ALERT',
  ]);
  const [mutedTickersInput, setMutedTickersInput] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [emailAddress, setEmailAddress] = useState('');
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [testingDispatch, setTestingDispatch] = useState(false);
  const [mobileSectorOpen, setMobileSectorOpen] = useState(false);
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [importJsonInput, setImportJsonInput] = useState('');
  const [importingBackup, setImportingBackup] = useState(false);

  const entitlementSeqRef = useRef(0);
  const portfolioSeqRef = useRef(0);
  const syncedLocalKeysRef = useRef<Record<string, boolean>>({});
  const handledHashImportRef = useRef(false);

  const CLOUD_RUN_PORTFOLIO_URL =
    'https://meridian-stock-analysis-git-905001885284.europe-west1.run.app/portfolio';

  type LocalPortfolioBackupItem = {
    symbol: string;
    shares: number;
    avgCost: number;
    notes?: string;
    vectorType?: VectorType;
    stopMode?: StopMode;
    activeStopLoss?: number;
  };

  type LocalWatchlistBackupItem = {
    name: string;
    symbols: string[];
  };

  type TransferPayload = {
    v: 1;
    positions: LocalPortfolioBackupItem[];
    watchlists: LocalWatchlistBackupItem[];
  };

  const DEFAULT_WL_IDS = new Set(['wl-ai-core', 'wl-deep-value', 'wl-stretch-watch']);

  const sanitizePortfolioItems = (raw: unknown): LocalPortfolioBackupItem[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((x) => ({
        symbol: String(x.symbol || '').trim().toUpperCase(),
        shares: Number(x.shares || 0),
        avgCost: Number(x.avgCost || 0),
        notes: typeof x.notes === 'string' ? x.notes : '',
        vectorType: (x.vectorType === 'SHORT' ? 'SHORT' : 'LONG') as VectorType,
        stopMode: (
          x.stopMode === 'FIXED_PCT' || x.stopMode === 'PROFIT_TIERS' ? x.stopMode : 'ATR'
        ) as StopMode,
        activeStopLoss:
          typeof x.activeStopLoss === 'number' && Number.isFinite(x.activeStopLoss) && x.activeStopLoss > 0
            ? x.activeStopLoss
            : undefined,
      }))
      .filter((p) => /^[A-Z0-9.-]{1,10}$/.test(p.symbol) && p.shares > 0 && p.avgCost > 0);
  };

  const encodeTransferPayload = (payload: TransferPayload): string => {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  const decodeTransferPayload = (raw: string): TransferPayload | null => {
    try {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      let jsonStr = trimmed;
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
        const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
        const binary = atob(normalized + pad);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        jsonStr = new TextDecoder().decode(bytes);
      }
      const parsed = JSON.parse(jsonStr) as unknown;
      if (Array.isArray(parsed)) {
        return { v: 1, positions: sanitizePortfolioItems(parsed), watchlists: [] };
      }
      if (!parsed || typeof parsed !== 'object') return null;
      const obj = parsed as Record<string, unknown>;
      const cleanPositions = sanitizePortfolioItems(obj.positions);
      const cleanWatchlists: LocalWatchlistBackupItem[] = Array.isArray(obj.watchlists)
        ? obj.watchlists
            .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
            .map((w) => ({
              name: String(w.name || '').trim(),
              symbols: Array.isArray(w.symbols)
                ? w.symbols
                    .map((s) => String(s || '').trim().toUpperCase())
                    .filter((s) => /^[A-Z0-9.-]{1,10}$/.test(s))
                : [],
            }))
            .filter((w) => w.name.length > 0 && w.symbols.length > 0)
        : [];
      return { v: 1, positions: cleanPositions, watchlists: cleanWatchlists };
    } catch {
      return null;
    }
  };

  const getBackupKey = (uid: string) => `meridian_portfolio_backup_v1:${uid || 'guest'}`;

  const readLocalPortfolioBackup = (uid: string): LocalPortfolioBackupItem[] => {
    try {
      const raw = window.localStorage.getItem(getBackupKey(uid));
      if (!raw) return [];
      return sanitizePortfolioItems(JSON.parse(raw) as unknown);
    } catch {
      return [];
    }
  };

  const writeLocalPortfolioBackup = (uid: string, list: ClientPortfolioPosition[]) => {
    try {
      const compact: LocalPortfolioBackupItem[] = list.map((p) => ({
        symbol: p.symbol,
        shares: p.shares,
        avgCost: p.avgCost,
        notes: p.notes || '',
        vectorType: p.vectorType || 'LONG',
        stopMode: p.stopMode || 'ATR',
        activeStopLoss:
          typeof p.stopCalc?.activeStopLoss === 'number' && p.stopCalc.activeStopLoss > 0
            ? p.stopCalc.activeStopLoss
            : undefined,
      }));
      window.localStorage.setItem(getBackupKey(uid), JSON.stringify(compact));
      if (uid !== 'guest' && compact.length === 0) {
        window.localStorage.removeItem(getBackupKey('guest'));
      }
    } catch {
      // Ignore storage access restrictions
    }
  };

  const collectDeviceTransferPayload = (): TransferPayload => {
    const bySymbol = new Map<string, LocalPortfolioBackupItem>();
    for (const p of positions) {
      bySymbol.set(p.symbol.toUpperCase(), {
        symbol: p.symbol.toUpperCase(),
        shares: p.shares,
        avgCost: p.avgCost,
        notes: p.notes || '',
        vectorType: p.vectorType || 'LONG',
        stopMode: p.stopMode || 'ATR',
        activeStopLoss:
          typeof p.stopCalc?.activeStopLoss === 'number' && p.stopCalc.activeStopLoss > 0
            ? p.stopCalc.activeStopLoss
            : undefined,
      });
    }
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('meridian_portfolio_backup_v1:')) {
          const items = sanitizePortfolioItems(
            JSON.parse(window.localStorage.getItem(key) || '[]') as unknown
          );
          for (const item of items) {
            if (!bySymbol.has(item.symbol)) bySymbol.set(item.symbol, item);
          }
        }
      }
    } catch {
      // ignore localStorage read errors
    }

    const watchlists: LocalWatchlistBackupItem[] = [];
    try {
      const rawWl = window.localStorage.getItem('meridian_saved_watchlists_v1');
      if (rawWl) {
        const parsed = JSON.parse(rawWl) as Array<{ id?: string; name?: string; symbols?: string[] }>;
        if (Array.isArray(parsed)) {
          for (const wl of parsed) {
            if (wl.id && DEFAULT_WL_IDS.has(wl.id)) continue;
            const name = String(wl.name || '').trim();
            const symbols = Array.isArray(wl.symbols)
              ? wl.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
              : [];
            if (name && symbols.length > 0) {
              watchlists.push({ name, symbols });
            }
          }
        }
      }
    } catch {
      // ignore watchlist localStorage read errors
    }

    return {
      v: 1,
      positions: Array.from(bySymbol.values()),
      watchlists,
    };
  };

  const activeUserKey = user?.id ?? 'guest';

  const loadPortfolio = useCallback(async () => {
    const reqSeq = entitlementSeqRef.current;
    const pSeq = ++portfolioSeqRef.current;
    try {
      const res = await api.getPortfolio();
      if (portfolioSeqRef.current !== pSeq) return;

      // Auto-sync Local Storage -> DB if the DB is currently empty for this user
      if (res.positions.length === 0 && !syncedLocalKeysRef.current[activeUserKey]) {
        syncedLocalKeysRef.current[activeUserKey] = true;
        let localItems = readLocalPortfolioBackup(activeUserKey);
        let cameFromGuest = false;
        if (localItems.length === 0 && activeUserKey !== 'guest') {
          localItems = readLocalPortfolioBackup('guest');
          cameFromGuest = localItems.length > 0;
        }
        if (localItems.length > 0) {
          let latestRes = res;
          let importedCount = 0;
          for (const item of localItems) {
            try {
              const savedRes = await api.addPosition({
                symbol: item.symbol,
                shares: item.shares,
                avgCost: item.avgCost,
                notes: item.notes,
                vectorType: item.vectorType,
                stopMode: item.stopMode,
                activeStopLoss: item.activeStopLoss,
              });
              latestRes = {
                ...latestRes,
                positions: savedRes.positions,
                summary: savedRes.summary,
                portfolioRisk: savedRes.portfolioRisk ?? latestRes.portfolioRisk,
                entitlement: savedRes.entitlement ?? latestRes.entitlement,
                storage: savedRes.storage ?? latestRes.storage,
              };
              importedCount += 1;
            } catch {
              // Skip invalid local entry and continue syncing remaining items
            }
          }
          if (importedCount > 0) {
            if (cameFromGuest) {
              try {
                window.localStorage.removeItem(getBackupKey('guest'));
              } catch {
                // ignore
              }
            }
            if (portfolioSeqRef.current !== pSeq) return;
            setPositions(latestRes.positions);
            setSummary(latestRes.summary);
            if (latestRes.portfolioRisk) setPortfolioRisk(latestRes.portfolioRisk);
            if (latestRes.entitlement && entitlementSeqRef.current === reqSeq) {
              setEntitlement(latestRes.entitlement);
            }
            if (latestRes.storage) setStorage(latestRes.storage);
            writeLocalPortfolioBackup(activeUserKey, latestRes.positions);
            setFeedback(
              locale === 'he'
                ? `סונכרנו ${importedCount} אחזקות מהאחסון המקומי למסד הנתונים`
                : `Synced ${importedCount} holdings from Local Storage to DB`
            );
            setTimeout(() => setFeedback(null), 4000);
            return;
          }
        }
      }

      setPositions(res.positions);
      setSummary(res.summary);
      if (res.portfolioRisk) setPortfolioRisk(res.portfolioRisk);
      if (res.entitlement && entitlementSeqRef.current === reqSeq) {
        setEntitlement(res.entitlement);
      }
      if (res.storage) setStorage(res.storage);
      if (res.positions.length > 0) {
        writeLocalPortfolioBackup(activeUserKey, res.positions);
      }
    } catch (err) {
      console.error('[Meridian] Failed to load portfolio:', err);
    } finally {
      setLoading(false);
    }
  }, [activeUserKey, locale]);

  const applyTransferPayloadToDb = useCallback(
    async (payload: TransferPayload) => {
      if (payload.positions.length === 0 && payload.watchlists.length === 0) {
        setFeedback(
          locale === 'he'
            ? 'לא נמצאו אחזקות או רשימות מעקב בגיבוי'
            : 'No holdings or watchlists found in backup'
        );
        setTimeout(() => setFeedback(null), 4000);
        return;
      }

      setImportingBackup(true);
      try {
        // Save locally first so even if the user signs in right afterward, auto-sync preserves it
        try {
          if (payload.positions.length > 0) {
            window.localStorage.setItem(getBackupKey(activeUserKey), JSON.stringify(payload.positions));
            if (activeUserKey === 'guest') {
              window.localStorage.setItem(getBackupKey('guest'), JSON.stringify(payload.positions));
            }
          }
        } catch {
          // ignore
        }

        const currentPort = await api.getPortfolio();
        const existingSymbols = new Set(currentPort.positions.map((p) => p.symbol.toUpperCase()));
        let importedPositions = 0;
        let latestPositions = currentPort.positions;
        let latestSummary = currentPort.summary;
        let latestRisk = currentPort.portfolioRisk;
        let latestStorage = currentPort.storage;

        for (const item of payload.positions) {
          if (existingSymbols.has(item.symbol.toUpperCase())) continue;
          try {
            const saved = await api.addPosition({
              symbol: item.symbol,
              shares: item.shares,
              avgCost: item.avgCost,
              notes: item.notes,
              vectorType: item.vectorType,
              stopMode: item.stopMode,
              activeStopLoss: item.activeStopLoss,
            });
            latestPositions = saved.positions;
            latestSummary = saved.summary;
            if (saved.portfolioRisk) latestRisk = saved.portfolioRisk;
            if (saved.storage) latestStorage = saved.storage;
            existingSymbols.add(item.symbol.toUpperCase());
            importedPositions += 1;
          } catch {
            // Skip invalid entry and continue
          }
        }

        let importedWatchlists = 0;
        if (payload.watchlists.length > 0) {
          try {
            const wlRes = await api.getWatchlists();
            const existingNames = new Set(wlRes.watchlists.map((w) => w.name.trim().toLowerCase()));
            for (const wl of payload.watchlists) {
              if (existingNames.has(wl.name.trim().toLowerCase())) continue;
              await api.createWatchlist({ name: wl.name, category: 'Custom', symbols: wl.symbols });
              existingNames.add(wl.name.trim().toLowerCase());
              importedWatchlists += 1;
            }
          } catch {
            // Non-blocking
          }
        }

        setPositions(latestPositions);
        setSummary(latestSummary);
        if (latestRisk) setPortfolioRisk(latestRisk);
        if (latestStorage) setStorage(latestStorage);
        portfolioSeqRef.current += 1;
        if (latestPositions.length > 0) {
          writeLocalPortfolioBackup(activeUserKey, latestPositions);
        }

        const msg =
          locale === 'he'
            ? importedPositions > 0 || importedWatchlists > 0
              ? `יובאו ${importedPositions} אחזקות ו-${importedWatchlists} רשימות מעקב למסד הנתונים`
              : 'כל האחזקות מהגיבוי כבר קיימות במסד הנתונים'
            : importedPositions > 0 || importedWatchlists > 0
              ? `Imported ${importedPositions} holdings & ${importedWatchlists} watchlists to DB`
              : 'All holdings from backup are already saved in DB';
        setFeedback(msg);
        setTimeout(() => setFeedback(null), 5000);
        setImportJsonInput('');
        setSyncPanelOpen(false);
      } finally {
        setImportingBackup(false);
      }
    },
    [activeUserKey, locale]
  );

  // Automatic Cross-Domain Transfer receiver: #meridian_import=<base64url>
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const processHashImport = () => {
      const hash = window.location.hash || '';
      const prefix = '#meridian_import=';
      if (!hash.startsWith(prefix)) return;
      const encoded = hash.slice(prefix.length).trim();
      if (!encoded) return;
      const payload = decodeTransferPayload(encoded);
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
      if (payload) {
        handledHashImportRef.current = true;
        void applyTransferPayloadToDb(payload);
      }
    };
    processHashImport();
    window.addEventListener('hashchange', processHashImport);
    return () => window.removeEventListener('hashchange', processHashImport);
  }, [applyTransferPayloadToDb]);

  const handleOpenCloudTransfer = () => {
    const payload = collectDeviceTransferPayload();
    if (payload.positions.length === 0 && payload.watchlists.length === 0) {
      setFeedback(
        locale === 'he'
          ? 'אין נתונים מקומיים להעברה במכשיר זה'
          : 'No local holdings or watchlists found on this device to transfer'
      );
      setTimeout(() => setFeedback(null), 4000);
      return;
    }
    const encoded = encodeTransferPayload(payload);
    window.location.href = `${CLOUD_RUN_PORTFOLIO_URL}#meridian_import=${encoded}`;
  };

  const handleCopyBackupJson = async () => {
    const payload = collectDeviceTransferPayload();
    const text = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(
        locale === 'he'
          ? `הועתק גיבוי (${payload.positions.length} אחזקות, ${payload.watchlists.length} רשימות)`
          : `Copied backup (${payload.positions.length} holdings, ${payload.watchlists.length} watchlists)`
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setImportJsonInput(text);
      setSyncPanelOpen(true);
    }
  };

  const handleManualImport = async () => {
    const payload = decodeTransferPayload(importJsonInput);
    if (!payload) {
      setFeedback(
        locale === 'he'
          ? 'קוד גיבוי לא תקין — הדבק JSON או קוד שהועתק מהמובייל'
          : 'Invalid backup code — paste the JSON copied from your mobile device'
      );
      setTimeout(() => setFeedback(null), 4000);
      return;
    }
    await applyTransferPayloadToDb(payload);
  };

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio, syncVersion, user?.id]);

  // Pre-fill average buy price with live spot for dropdown ticker when untouched
  useEffect(() => {
    if (!customTicker.trim() && !costTouched && equities.length > 0) {
      const match = equities.find((e) => e.symbol === tickerSelect);
      if (match) setAvgCost(match.tick.lastPrice.toFixed(2));
    }
  }, [tickerSelect, customTicker, costTouched, equities]);

  // When user types a custom ticker (e.g., HMR), fetch its live price so dropdown price isn't left stale
  useEffect(() => {
    const clean = customTicker.trim().toUpperCase();
    if (!clean || !/^[A-Z0-9.-]{1,10}$/.test(clean)) return;
    if (costTouched) return;
    const known = equities.find((e) => e.symbol === clean);
    if (known) {
      setAvgCost(known.tick.lastPrice.toFixed(2));
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void api
        .getEquityDetail(clean)
        .then((res) => {
          if (!cancelled && res.equity?.tick?.lastPrice) {
            setAvgCost(res.equity.tick.lastPrice.toFixed(2));
          }
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customTicker, costTouched, equities]);

  const storageBadgeText = useMemo(() => {
    if (!storage) return t('dbBackendSqliteLocal');
    if (storage.backend === 'postgresql') return t('dbBackendPostgres');
    if (storage.backend === 'sqlite_local') return t('dbBackendSqliteLocal');
    return t('dbBackendSqliteTmp');
  }, [storage, t]);

  const flashFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    const symbol = (customTicker.trim() || tickerSelect).toUpperCase();
    const numShares = Number(shares);
    const numCost = Number(avgCost);
    if (!symbol || !Number.isFinite(numShares) || numShares <= 0 || !Number.isFinite(numCost) || numCost <= 0) {
      return;
    }
    setSaving(true);
    portfolioSeqRef.current += 1;
    try {
      const res = await api.addPosition({
        symbol,
        shares: numShares,
        avgCost: numCost,
        notes: notes.trim(),
        vectorType,
        stopMode,
      });
      setPositions(res.positions);
      setSummary(res.summary);
      if (res.portfolioRisk) setPortfolioRisk(res.portfolioRisk);
      if (res.entitlement) setEntitlement(res.entitlement);
      if (res.storage) setStorage(res.storage);
      writeLocalPortfolioBackup(activeUserKey, res.positions);
      setCustomTicker('');
      setCostTouched(false);
      setNotes('');
      flashFeedback(`${t('positionSavedToast')}: ${symbol}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save position';
      flashFeedback(
        locale === 'he' ? `שגיאה בשמירת ${symbol}: ${msg}` : `Error saving ${symbol}: ${msg}`
      );
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (pos: ClientPortfolioPosition) => {
    setEditingId(pos.id);
    setEditShares(String(pos.shares));
    setEditAvgCost(String(pos.avgCost));
  };

  const handleSaveEdit = async (id: string) => {
    const numShares = Number(editShares);
    const numCost = Number(editAvgCost);
    if (!Number.isFinite(numShares) || numShares <= 0 || !Number.isFinite(numCost) || numCost <= 0) {
      return;
    }
    setSaving(true);
    portfolioSeqRef.current += 1;
    try {
      await api.updatePosition(id, { shares: numShares, avgCost: numCost });
      await loadPortfolio();
      setEditingId(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update position';
      flashFeedback(locale === 'he' ? `שגיאה בעדכון: ${msg}` : `Error updating: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    portfolioSeqRef.current += 1;
    setPositions((prev) => {
      const next = prev.filter((p) => p.id !== id);
      writeLocalPortfolioBackup(activeUserKey, next);
      return next;
    });
    try {
      const res = await api.deletePosition(id);
      writeLocalPortfolioBackup(activeUserKey, res.positions ?? []);
      await loadPortfolio();
    } catch (err) {
      console.error('[Meridian] Failed to delete position:', err);
      await loadPortfolio();
    }
  };

  const handleApplyRecommendedStop = async (pos: ClientPortfolioPosition) => {
    setUpgradingId(pos.id);
    portfolioSeqRef.current += 1;
    try {
      const res = await api.applyRecommendedStop(pos.id, pos.stopCalc?.recommendedStopLoss);
      setPositions((prev) => {
        const next = prev.map((p) => {
          if (p.id !== pos.id) return p;
          const nextCalc =
            res.stopCalc ??
            (p.stopCalc
              ? {
                  ...p.stopCalc,
                  activeStopLoss: res.activeStopLoss,
                  recommendedStopLoss: res.activeStopLoss,
                  lockedProfitPct: res.lockedProfitPct,
                  shouldUpgradeStop: false,
                  upgradeDeltaPct: 0,
                }
              : undefined);
          return { ...p, stopCalc: nextCalc };
        });
        writeLocalPortfolioBackup(activeUserKey, next);
        return next;
      });
      flashFeedback(
        `${pos.symbol}: Stop upgraded to ${formatPrice(res.activeStopLoss)} (${formatSignedPct(res.lockedProfitPct)})`
      );
      await loadPortfolio();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upgrade Stop-Loss';
      flashFeedback(
        locale === 'he' ? `שגיאה בעדכון סטופ-לוס עבור ${pos.symbol}: ${msg}` : `${pos.symbol}: ${msg}`
      );
    } finally {
      setUpgradingId(null);
    }
  };

  useEffect(() => {
    const onPortfolioUpdated = () => {
      void loadPortfolio();
    };
    window.addEventListener('meridian:portfolio-updated', onPortfolioUpdated);
    return () => window.removeEventListener('meridian:portfolio-updated', onPortfolioUpdated);
  }, [loadPortfolio]);

  const handleTogglePremiumTier = async () => {
    entitlementSeqRef.current += 1;
    const isCurrentlyPremium = entitlement?.subscriptionTier === 'PREMIUM';
    const nextTier = isCurrentlyPremium ? 'FREE' : 'PREMIUM';
    const res = await api.updateNotificationPreferences({
      subscriptionTier: nextTier,
      monitoringEnabled: nextTier === 'PREMIUM',
      pollingIntervalMinutes: 5,
    });
    setEntitlement(res.entitlement);
    flashFeedback(
      nextTier === 'PREMIUM'
        ? locale === 'he'
          ? 'ניטור רקע פרימיום הופעל (דגימה כל 5 דק׳)'
          : 'Premium Background Monitor activated (5m sampling)'
        : locale === 'he'
          ? 'עברת למסלול רגיל'
          : 'Switched to Standard tier'
    );
  };

  const handleRunSweepNow = async () => {
    setSweeping(true);
    try {
      const res = await api.runMonitorSweep();
      setEntitlement(res.entitlement);
      await loadPortfolio();
      flashFeedback(
        locale === 'he'
          ? `נדגמו ${res.positionsSampled} פוזיציות · ${res.generatedCount} התראות חדשות`
          : `Sampled ${res.positionsSampled} positions · ${res.generatedCount} new alerts`
      );
    } finally {
      setSweeping(false);
    }
  };

  const handleEnableWebPush = async () => {
    const token = `web-push-${Date.now().toString(36)}`;
    await api.registerPushDevice(token, 'WEB_PUSH');
    setPushArmed(true);
    flashFeedback(locale === 'he' ? 'התראות Web Push הופעלו למכשיר זה' : 'Web Push registered for this device');
  };

  // Hydrate Quiet Hours / Triggers / Mute / Webhook / Email inputs whenever entitlement loads
  useEffect(() => {
    if (!entitlement) return;
    setQuietStart(entitlement.quietHoursStart ?? '');
    setQuietEnd(entitlement.quietHoursEnd ?? '');
    setMinUpgradePct(String(entitlement.minStopUpgradePct ?? 1.5));
    if (Array.isArray(entitlement.enabledTriggers)) {
      setEnabledTriggers(entitlement.enabledTriggers);
    }
    setMutedTickersInput((entitlement.mutedTickers ?? []).join(', '));
    setWebhookUrl(entitlement.webhookUrl ?? '');
    setWebhookEnabled(Boolean(entitlement.webhookAlertsEnabled));
    setEmailAddress(entitlement.emailAlertsAddress ?? user?.email ?? '');
    setEmailEnabled(Boolean(entitlement.emailAlertsEnabled));
  }, [entitlement, user?.email]);

  const toggleTriggerOption = (key: string) => {
    setEnabledTriggers((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleSaveAlertPreferences = async () => {
    setSavingPrefs(true);
    entitlementSeqRef.current += 1;
    try {
      const mutedList = mutedTickersInput
        .split(/[,\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z0-9.-]{1,10}$/.test(s));
      const res = await api.updateNotificationPreferences({
        quietHoursStart: quietStart.trim() || null,
        quietHoursEnd: quietEnd.trim() || null,
        minStopUpgradePct: Math.max(0.5, Number(minUpgradePct) || 1.5),
        enabledTriggers,
        mutedTickers: Array.from(new Set(mutedList)),
        webhookUrl: webhookUrl.trim() || null,
        webhookAlertsEnabled: webhookEnabled,
        emailAlertsAddress: emailAddress.trim() || null,
        emailAlertsEnabled: emailEnabled,
      });
      setEntitlement(res.entitlement);
      flashFeedback(
        locale === 'he'
          ? 'העדפות התראות, שעות שקט ו-Webhook נשמרו'
          : 'Alert preferences, quiet hours & channels saved'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTestAlertDispatch = async () => {
    setTestingDispatch(true);
    try {
      const res = await api.sendTestAlertDispatch();
      flashFeedback(
        locale === 'he'
          ? `בדיקת שיגור הושלמה · In-App: ${res.channels.inApp} · Webhook: ${res.channels.webhook}`
          : `Test dispatch sent · In-App: ${res.channels.inApp} · Webhook: ${res.channels.webhook} · Email: ${res.channels.email}`
      );
    } finally {
      setTestingDispatch(false);
    }
  };

  const handleToggleMuteTicker = async (symbol: string) => {
    const clean = symbol.toUpperCase();
    const cur = entitlement?.mutedTickers ?? [];
    const exists = cur.includes(clean);
    const next = exists ? cur.filter((s) => s !== clean) : [...cur, clean];
    entitlementSeqRef.current += 1;
    const res = await api.updateNotificationPreferences({ mutedTickers: next });
    setEntitlement(res.entitlement);
    flashFeedback(
      exists
        ? locale === 'he'
          ? `התראות הופעלו מחדש עבור ${clean}`
          : `Unmuted alerts for ${clean}`
        : locale === 'he'
          ? `התראות הושתקו עבור ${clean}`
          : `Muted alerts for ${clean}`
    );
  };

  const plTone = summary.totalUnrealizedPl >= 0 ? 'text-up' : 'text-down';
  const targetTone = summary.projectedUpsideDollar >= 0 ? 'text-up' : 'text-down';
  const isPremium = entitlement?.subscriptionTier === 'PREMIUM';

  return (
    <div className="page-container">
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {t('portfolioTitle')}
          </h1>
          <p className="text-secondary" style={{ fontSize: 12 }}>
            {t('portfolioSub')}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            id="portfolio-db-badge"
            className={`pill ${storage?.persistent !== false ? 'pill-up' : 'pill-fair'}`}
            style={{ gap: 5 }}
          >
            <Database size={12} />
            <span>
              {t('dbStorageLabel')}: {storageBadgeText}
            </span>
          </span>
          <button
            type="button"
            id="btn-toggle-sync-panel"
            className={`btn btn-sm ${syncPanelOpen ? 'btn-active' : ''}`}
            onClick={() => setSyncPanelOpen((v) => !v)}
          >
            <Upload size={12} />
            <span>{locale === 'he' ? 'העברה / גיבוי' : 'Transfer / Backup'}</span>
          </button>
          {feedback && (
            <span id="portfolio-save-feedback" className="pill pill-info">
              {feedback}
            </span>
          )}
        </div>
      </div>

      {syncPanelOpen && (
        <section
          id="portfolio-sync-panel"
          className="panel"
          style={{
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            background: '#0f1724',
            borderColor: 'rgba(56, 189, 248, 0.35)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {locale === 'he'
                  ? 'העברת אחזקות מהמובייל ל-Google Cloud (PostgreSQL)'
                  : 'Transfer Mobile Local Storage to Google Cloud (PostgreSQL)'}
              </div>
              <div className="text-secondary" style={{ fontSize: 11.5 }}>
                {locale === 'he'
                  ? 'העבר בלחיצה אחת את כל האחזקות, הסטופ-לוס ורשימות המעקב מדפדפן זה ישירות למסד הנתונים בענן — או העתק/הדבק JSON לגיבוי ידני.'
                  : 'Send all holdings, Stop-Loss settings & custom watchlists from this browser directly to Google Cloud PostgreSQL in one tap — or copy/paste JSON.'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                id="btn-transfer-to-gcp-panel"
                className="btn btn-sm btn-primary"
                onClick={handleOpenCloudTransfer}
              >
                <ExternalLink size={12} />{' '}
                {locale === 'he' ? 'העבר ל-Google Cloud ↗' : 'Transfer to Google Cloud ↗'}
              </button>
              <button
                type="button"
                id="btn-copy-backup-json"
                className="btn btn-sm"
                onClick={() => void handleCopyBackupJson()}
              >
                <Copy size={12} /> {locale === 'he' ? 'העתק גיבוי JSON' : 'Copy Backup JSON'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'stretch' }}>
            <textarea
              id="input-import-backup"
              value={importJsonInput}
              onChange={(e) => setImportJsonInput(e.target.value)}
              rows={2}
              placeholder={
                locale === 'he'
                  ? 'הדבק כאן גיבוי JSON שהועתק מהמובייל כדי לייבא ל-PostgreSQL...'
                  : 'Paste backup JSON copied from your mobile device to import into PostgreSQL...'
              }
              style={{
                flex: '1 1 260px',
                minWidth: 0,
                background: '#0b111b',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <button
              type="button"
              id="btn-import-backup-json"
              className="btn btn-sm btn-primary"
              disabled={importingBackup || !importJsonInput.trim()}
              onClick={() => void handleManualImport()}
              style={{ alignSelf: 'flex-end' }}
            >
              <Upload size={12} />{' '}
              {importingBackup
                ? locale === 'he'
                  ? 'מייבא...'
                  : 'Importing...'
                : locale === 'he'
                  ? 'ייבא למסד הנתונים'
                  : 'Import to DB'}
            </button>
          </div>
        </section>
      )}

      {/* PREMIUM BACKGROUND MONITORING & PUSH BAR (Section 9) */}
      <section className="panel" id="portfolio-premium-bar" aria-label={t('premiumMonitorTitle')}>
        <div
          className="panel-body"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '10px 14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              id="portfolio-tier-badge"
              className={`pill ${isPremium ? 'pill-up' : 'pill-fair'}`}
              style={{ gap: 5, fontWeight: 700 }}
            >
              <Crown size={12} />
              {isPremium ? t('premiumBadge') : t('premiumStandardBadge')}
            </span>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('premiumMonitorTitle')}</span>
            {isPremium ? (
              <span className="pill pill-info mono" style={{ fontSize: 11 }}>
                {t('premiumActiveStatus')} · {entitlement?.pollingIntervalMinutes ?? 5}m · max{' '}
                {entitlement?.maxMonitoredPositions ?? 50}
              </span>
            ) : (
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                {locale === 'he'
                  ? 'מסלול רגיל: סריקה יומית אחת ועד 5 פוזיציות · פרימיום: דגימה כל 5–15 דק׳ + Push + עד 50 פוזיציות'
                  : 'Standard: 1 daily scan & up to 5 positions · Premium: 5–15m continuous server monitoring + Push + up to 50 positions'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {isPremium && (
              <>
                <button
                  type="button"
                  id="btn-run-monitor-sweep"
                  className="btn btn-sm btn-primary"
                  disabled={sweeping}
                  onClick={() => void handleRunSweepNow()}
                >
                  <RefreshCw size={12} /> {t('premiumRunSweep')}
                </button>
                <button
                  type="button"
                  id="btn-enable-web-push"
                  className={`btn btn-sm ${pushArmed ? 'btn-active' : ''}`}
                  onClick={() => void handleEnableWebPush()}
                >
                  <Bell size={12} /> {pushArmed ? t('premiumPushActive') : t('premiumEnablePush')}
                </button>
                <button
                  type="button"
                  id="btn-toggle-alert-settings"
                  className={`btn btn-sm ${alertSettingsOpen ? 'btn-active' : ''}`}
                  onClick={() => setAlertSettingsOpen((v) => !v)}
                >
                  <Sliders size={12} />{' '}
                  {locale === 'he' ? 'הגדרות התראות ו-Webhook' : 'Alert Settings'}
                </button>
              </>
            )}
            <button
              type="button"
              id="btn-toggle-premium-tier"
              className={`btn btn-sm ${isPremium ? '' : 'btn-primary'}`}
              disabled={loading || !entitlement}
              onClick={() => void handleTogglePremiumTier()}
            >
              <Crown size={12} /> {isPremium ? t('premiumDowngradeBtn') : t('premiumUpgradeBtn')}
            </button>
          </div>
        </div>

        {/* Collapsible Quiet Hours, Triggers, Per-Ticker Mute & Webhook/Email Settings (Spec Section 9.4 & 7) */}
        {isPremium && alertSettingsOpen && (
          <div
            id="portfolio-alert-settings-panel"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              background: 'rgba(11, 17, 26, 0.45)',
            }}
          >
            <div className="portfolio-alert-settings-grid">
              <div className="field">
                <label htmlFor="pref-quiet-start">
                  {locale === 'he' ? 'שעות שקט — התחלה (HH:MM)' : 'Quiet Hours Start (HH:MM)'}
                </label>
                <input
                  id="pref-quiet-start"
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pref-quiet-end">
                  {locale === 'he' ? 'שעות שקט — סיום (HH:MM)' : 'Quiet Hours End (HH:MM)'}
                </label>
                <input
                  id="pref-quiet-end"
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pref-min-upgrade-pct">
                  {locale === 'he' ? 'סף מינימום לקידום סטופ (%)' : 'Min Stop-Upgrade Delta (%)'}
                </label>
                <input
                  id="pref-min-upgrade-pct"
                  type="number"
                  step="0.25"
                  min="0.5"
                  max="10"
                  value={minUpgradePct}
                  onChange={(e) => setMinUpgradePct(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pref-muted-tickers">
                  {locale === 'he' ? 'מניות מושתקות (מופרד בפסיק)' : 'Muted Tickers (comma-separated)'}
                </label>
                <input
                  id="pref-muted-tickers"
                  type="text"
                  value={mutedTickersInput}
                  onChange={(e) => setMutedTickersInput(e.target.value)}
                  placeholder="TSLA, COIN..."
                />
              </div>
            </div>

            {/* Trigger Types */}
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                {locale === 'he' ? 'טריגרים פעילים להתראות Push' : 'Enabled Push Alert Triggers'}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    ['STOP_UPGRADE', locale === 'he' ? 'קידום סטופ-לוס' : 'Stop-Loss Upgrade'],
                    ['STOP_BREACH', locale === 'he' ? 'חציית סטופ (קריטי)' : 'Stop Breach (Critical)'],
                    ['STATUS_CHANGE_SELL', locale === 'he' ? 'מעבר למכירה (לונג)' : 'Long → Sell'],
                    ['CLOSE_SHORT', locale === 'he' ? 'סגירת שורט' : 'Close Short'],
                    ['RISK_GUARDRAIL', locale === 'he' ? 'בלמי ריסון' : 'Risk Guardrail'],
                    ['INSTITUTIONAL_FLOW_ALERT', locale === 'he' ? 'זרימה מוסדית נגדית' : 'Adverse Inst. Flow'],
                  ] as const
                ).map(([tKey, tLbl]) => (
                  <button
                    key={tKey}
                    type="button"
                    id={`pref-trigger-${tKey.toLowerCase()}`}
                    className={`filter-chip ${enabledTriggers.includes(tKey) ? 'selected' : ''}`}
                    onClick={() => toggleTriggerOption(tKey)}
                  >
                    {tLbl}
                  </button>
                ))}
              </div>
            </div>

            {/* External Webhook & Email Backup Channels */}
            <div className="portfolio-alert-settings-grid">
              <div className="field">
                <label
                  htmlFor="pref-webhook-url"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Webhook size={12} /> {locale === 'he' ? 'כתובת Webhook (גיבוי)' : 'Webhook URL (Backup)'}
                  </span>
                  <input
                    id="pref-webhook-enabled"
                    type="checkbox"
                    checked={webhookEnabled}
                    onChange={(e) => setWebhookEnabled(e.target.checked)}
                    aria-label="Enable Webhook alerts"
                  />
                </label>
                <input
                  id="pref-webhook-url"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                />
              </div>

              <div className="field">
                <label
                  htmlFor="pref-email-address"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Mail size={12} /> {locale === 'he' ? 'דוא״ל לגיבוי התראות' : 'Backup Email Alerts'}
                  </span>
                  <input
                    id="pref-email-enabled"
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    aria-label="Enable Email alerts"
                  />
                </label>
                <input
                  id="pref-email-address"
                  type="email"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  placeholder="investor@domain.com"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                id="btn-save-alert-prefs"
                className="btn btn-sm btn-primary"
                disabled={savingPrefs}
                onClick={() => void handleSaveAlertPreferences()}
              >
                <Check size={12} />{' '}
                {locale === 'he' ? 'שמור העדפות התראות' : 'Save Alert Preferences'}
              </button>
              <button
                type="button"
                id="btn-test-alert-dispatch"
                className="btn btn-sm"
                disabled={testingDispatch}
                onClick={() => void handleTestAlertDispatch()}
              >
                <Send size={12} />{' '}
                {locale === 'he' ? 'שלח התראת בדיקה' : 'Send Test Dispatch'}
              </button>
              <span className="text-muted" style={{ fontSize: 11 }}>
                {locale === 'he'
                  ? 'חציית סטופ-לוס קריטית עוקפת שעות שקט.'
                  : 'Critical Stop-Loss breaches always bypass Quiet Hours.'}
              </span>
            </div>
          </div>
        )}
      </section>

      {!user && (
        <div
          className="panel"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: '#0f1724',
          }}
        >
          <span className="text-secondary" style={{ fontSize: 12 }}>
            {t('signInPortfolioBanner')}
          </span>
          <a href="/login?next=/portfolio" className="btn btn-sm btn-primary">
            <LogIn size={13} /> {t('continueWithGoogle')}
          </a>
        </div>
      )}

      {storage && !storage.persistent && (
        <div
          id="portfolio-cloud-db-banner"
          className="panel"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            borderColor: 'rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.08)',
          }}
        >
          <span style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 7, flex: '1 1 240px' }}>
            <AlertTriangle size={14} style={{ color: '#f59e0b', flexShrink: 0 }} />
            <span>
              {locale === 'he'
                ? 'הנתונים נשמרים כרגע בדפדפן המקומי בלבד — לחץ להעברה בלחיצה אחת ל-Google Cloud (PostgreSQL) כדי לסנכרן בין מובייל למחשב.'
                : 'Positions are currently saved only in this browser — tap below to transfer them in one tap to Google Cloud (PostgreSQL) for Mobile ↔ PC sync.'}
            </span>
          </span>
          <button
            type="button"
            id="btn-transfer-to-gcp"
            className="btn btn-sm btn-primary"
            onClick={handleOpenCloudTransfer}
          >
            <ExternalLink size={12} />{' '}
            {locale === 'he' ? 'העבר ל-Google Cloud ↗' : 'Transfer to Google Cloud ↗'}
          </button>
        </div>
      )}

      {/* 4 Portfolio KPI Cards */}
      <div className="spread-kpi-strip">
        <div className="spread-kpi-box">
          <div className="kpi-label">{t('totalMarketValue')}</div>
          <div id="kpi-market-value" className="kpi-value mono">
            {formatCurrency(summary.totalMarketValue)}
          </div>
          <div className="kpi-sub mono">
            {t('costBasisLabel')}: {formatCurrency(summary.totalCostBasis)}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('unrealizedPl')}</div>
          <div id="kpi-unrealized-pl" className={`kpi-value mono ${plTone}`}>
            {formatSignedDollar(summary.totalUnrealizedPl)}
          </div>
          <div className={`kpi-sub mono ${plTone}`}>
            {formatSignedPct(summary.totalUnrealizedPlPct, 2)}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('projectedAtTarget')}</div>
          <div id="kpi-projected-value" className="kpi-value mono text-info">
            {formatCurrency(summary.projectedValueAtTarget)}
          </div>
          <div className={`kpi-sub mono ${targetTone}`}>
            {t('impliedUpside')}: {formatSignedDollar(summary.projectedUpsideDollar)} (
            {formatSignedPct(summary.projectedUpsidePct, 1)})
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('holdingsConcentration')}</div>
          <div className="kpi-value mono">
            {summary.positionsCount} {t('positionsWord')}
          </div>
          <div className="kpi-sub mono">
            {summary.topHoldingSymbol
              ? `${t('topHoldingWord')}: ${summary.topHoldingSymbol} (${summary.topHoldingWeightPct.toFixed(1)}%)`
              : '—'}
          </div>
        </div>
      </div>

      {/* Allocation Bar + Sector Exposure & 60-Day Correlation Risk Panel (Section 8.5) */}
      {positions.length > 0 && (
        <section className="panel" id="portfolio-risk-panel" aria-label={t('portfolioSectorRiskTitle')}>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <span className="panel-title">{t('allocationTitle')}</span>
                <span className="mono text-muted" style={{ fontSize: 11 }}>
                  100.0%
                </span>
              </div>
              <div className="allocation-bar">
                {positions.map((pos, idx) => (
                  <div
                    key={pos.id}
                    className="allocation-seg"
                    style={{
                      width: `${Math.max(1, pos.weightPct)}%`,
                      background: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
                    }}
                    title={`${pos.symbol}: ${pos.weightPct.toFixed(1)}% (${formatCurrency(pos.marketValue)})`}
                  />
                ))}
              </div>
              <div className="allocation-legend">
                {positions.map((pos, idx) => (
                  <div key={pos.id} className="allocation-legend-item">
                    <span
                      className="allocation-swatch"
                      style={{ background: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length] }}
                    />
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {pos.symbol}
                    </span>
                    <span className="mono text-muted">{pos.weightPct.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>

            {portfolioRisk && portfolioRisk.sectors.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Activity size={13} className="text-info" />
                    {t('portfolioSectorRiskTitle')}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {portfolioRisk.concentrationWarnings.length > 0 && (
                      <span id="portfolio-concentration-alert" className="pill pill-down" style={{ gap: 4 }}>
                        <AlertTriangle size={11} /> {t('portfolioConcentrationWarn')}
                      </span>
                    )}
                    {portfolioRisk.correlationWarnings.length > 0 && (
                      <span id="portfolio-correlation-alert" className="pill pill-fair" style={{ gap: 4 }}>
                        <ShieldAlert size={11} /> {t('portfolioCorrelationWarn')}
                      </span>
                    )}
                    <button
                      type="button"
                      id="btn-mobile-sector-accordion"
                      className="btn btn-sm show-mobile-only"
                      style={{ height: 28, padding: '0 8px', fontSize: 11 }}
                      onClick={() => setMobileSectorOpen((v) => !v)}
                      aria-expanded={mobileSectorOpen}
                    >
                      {mobileSectorOpen ? (
                        <>
                          <ChevronUp size={13} /> {locale === 'he' ? 'הסתר' : 'Hide'}
                        </>
                      ) : (
                        <>
                          <ChevronDown size={13} /> {locale === 'he' ? 'פירוט סקטורים' : 'Details'}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className={`sector-accordion-body ${mobileSectorOpen ? 'is-open' : ''}`}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {portfolioRisk.sectors.map((sec) => (
                      <div
                        key={sec.sector}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface)',
                          border: `1px solid ${sec.exceedsCap ? 'rgba(239, 68, 68, 0.45)' : 'var(--border-subtle)'}`,
                          fontSize: 11.5,
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>{sec.sector}</span>{' '}
                        <span className={`mono ${sec.exceedsCap ? 'text-down' : 'text-info'}`}>
                          {sec.grossWeightPct.toFixed(1)}%
                        </span>{' '}
                        <span className="text-muted mono">({sec.symbols.join(', ')})</span>
                      </div>
                    ))}
                  </div>

                  {portfolioRisk.topCorrelations.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      {portfolioRisk.topCorrelations.slice(0, 4).map((pair) => (
                        <span
                          key={`${pair.symbolA}-${pair.symbolB}`}
                          className={`pill mono ${pair.isHighRisk ? 'pill-down' : 'pill-info'}`}
                        >
                          {pair.symbolA} ↔ {pair.symbolB}: r={pair.correlation60d.toFixed(2)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Add / Merge Position Form (LONG/SHORT + Stop Mode + all existing selectors preserved) */}
      <section className="panel" aria-label={t('addPositionTitle')}>
        <div className="panel-header">
          <h2 className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Briefcase size={14} className="text-info" />
            <span>{t('addPositionTitle')}</span>
          </h2>
        </div>
        <div className="panel-body">
          <form onSubmit={(e) => void handleAddPosition(e)} className="portfolio-form-grid">
            <div className="field">
              <label htmlFor="pos-ticker-select">{t('colSymbol')}</label>
              <select
                id="pos-ticker-select"
                value={tickerSelect}
                onChange={(e) => {
                  const sym = e.target.value;
                  setTickerSelect(sym);
                  setCostTouched(false);
                  const found = equities.find((eq) => eq.symbol === sym);
                  if (found) setAvgCost(found.tick.lastPrice.toFixed(2));
                }}
              >
                {equities.map((eq) => (
                  <option key={eq.symbol} value={eq.symbol}>
                    {eq.symbol} — {eq.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pos-custom-ticker">{t('addCustomTickerPh')}</label>
              <input
                id="pos-custom-ticker"
                type="text"
                value={customTicker}
                onChange={(e) => {
                  const nextSym = e.target.value.toUpperCase();
                  setCustomTicker(nextSym);
                  setCostTouched(false);
                }}
                placeholder="COIN, ARM..."
              />
            </div>

            <div className="field">
              <label htmlFor="pos-vector-select">Vector (Long / Short)</label>
              <select
                id="pos-vector-select"
                value={vectorType}
                onChange={(e) => setVectorType(e.target.value as VectorType)}
              >
                <option value="LONG">{t('portfolioVectorLong')}</option>
                <option value="SHORT">{t('portfolioVectorShort')}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="pos-shares">{t('sharesLabel')}</label>
              <input
                id="pos-shares"
                type="number"
                step="any"
                min="0.0001"
                required
                value={shares}
                onChange={(e) => setShares(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pos-avg-cost">{t('avgBuyPriceLabel')}</label>
              <input
                id="pos-avg-cost"
                type="number"
                step="any"
                min="0.01"
                required
                value={avgCost}
                onChange={(e) => {
                  setCostTouched(true);
                  setAvgCost(e.target.value);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="pos-stop-mode-select">Trailing Stop Mode</label>
              <select
                id="pos-stop-mode-select"
                value={stopMode}
                onChange={(e) => setStopMode(e.target.value as StopMode)}
              >
                <option value="ATR">{t('riskStopModeAtr')}</option>
                <option value="FIXED_PCT">{t('riskStopModeFixed')}</option>
                <option value="PROFIT_TIERS">{t('riskStopModeTiers')}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="pos-notes">{t('notesLabel')}</label>
              <input
                id="pos-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Core long..."
              />
            </div>

            <button
              id="btn-save-position"
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ height: 34 }}
            >
              <Plus size={14} />
              <span>{t('savePositionBtn')}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Holdings Table (Desktop >=768px) + Dedicated Action-Focused Position Cards (Mobile <768px) */}
      <section className="panel" aria-label={t('portfolioTitle')}>
        <div className="table-wrap hide-mobile">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('colSymbol')}</th>
                <th className="th-num">{t('colShares')}</th>
                <th className="th-num">{t('colAvgCost')}</th>
                <th className="th-num">{t('colLiveSpot')}</th>
                <th className="th-num">{t('colMarketValue')}</th>
                <th className="th-num">{t('colUnrealizedPl')}</th>
                <th className="th-num">{t('colWeight')}</th>
                <th>{t('portfolioStopCol')}</th>
                <th className="th-num">{t('colMeanTarget')}</th>
                <th className="th-num">{t('colProjectedTarget')}</th>
                <th>{t('colTrend')}</th>
                <th className="th-num">{t('colActionCol')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: 24 }} className="text-muted">
                    Loading...
                  </td>
                </tr>
              ) : positions.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: 28 }} className="text-muted">
                    {t('emptyPortfolio')}
                  </td>
                </tr>
              ) : (
                positions.map((pos) => {
                  const isEditing = editingId === pos.id;
                  const isFocused = focusPositionId === pos.id;
                  const rowPlTone = pos.unrealizedPl >= 0 ? 'text-up' : 'text-down';
                  const rowTargetTone = pos.projectedUpsideFromSpot >= 0 ? 'text-up' : 'text-down';
                  const stop = pos.stopCalc;
                  const isMuted = (entitlement?.mutedTickers ?? []).includes(pos.symbol.toUpperCase());
                  return (
                    <tr
                      key={pos.id}
                      className="clickable"
                      style={isFocused ? { background: 'rgba(56, 189, 248, 0.12)' } : undefined}
                      onClick={() => {
                        if (!isEditing) {
                          window.location.assign(`/?symbol=${encodeURIComponent(pos.symbol)}`);
                        }
                      }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {pos.symbol}
                          </span>
                          <span
                            className={`pill ${pos.vectorType === 'SHORT' ? 'pill-down' : 'pill-info'}`}
                            style={{ fontSize: 9.5, padding: '1px 5px' }}
                          >
                            {pos.vectorType || 'LONG'}
                          </span>
                          {isMuted && (
                            <span className="pill pill-fair" style={{ fontSize: 9, padding: '1px 4px' }} title="Alerts muted">
                              <VolumeX size={9} />
                            </span>
                          )}
                        </div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          {pos.name}
                          {pos.notes ? ` · ${pos.notes}` : ''}
                        </div>
                      </td>

                      <td className="td-num mono" onClick={(e) => isEditing && e.stopPropagation()}>
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editShares}
                            onChange={(e) => setEditShares(e.target.value)}
                            style={{
                              width: 72,
                              height: 26,
                              padding: '0 6px',
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border-focus)',
                              borderRadius: 'var(--radius-sm)',
                            }}
                          />
                        ) : (
                          pos.shares
                        )}
                      </td>

                      <td className="td-num mono" onClick={(e) => isEditing && e.stopPropagation()}>
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editAvgCost}
                            onChange={(e) => setEditAvgCost(e.target.value)}
                            style={{
                              width: 82,
                              height: 26,
                              padding: '0 6px',
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border-focus)',
                              borderRadius: 'var(--radius-sm)',
                            }}
                          />
                        ) : (
                          formatPrice(pos.avgCost)
                        )}
                      </td>

                      <td className="td-num mono" style={{ fontWeight: 650 }}>
                        {formatPrice(pos.livePrice)}
                      </td>

                      <td className="td-num mono" style={{ fontWeight: 700 }}>
                        {formatCurrency(pos.marketValue)}
                      </td>

                      <td className={`td-num mono ${rowPlTone}`} style={{ fontWeight: 700 }}>
                        <div>{formatSignedDollar(pos.unrealizedPl)}</div>
                        <div style={{ fontSize: 10.5 }}>
                          {formatSignedPct(pos.unrealizedPlPct, 2)}
                        </div>
                      </td>

                      <td className="td-num mono">{pos.weightPct.toFixed(1)}%</td>

                      {/* Dynamic Trailing Stop-Loss Column with One-Tap Upgrade */}
                      <td onClick={(e) => e.stopPropagation()}>
                        {stop ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <div className="mono" style={{ fontSize: 11.5 }}>
                              <span className="text-muted">Act:</span>{' '}
                              <strong className={stop.stopBreached ? 'text-down' : ''}>
                                {formatPrice(stop.activeStopLoss)}
                              </strong>{' '}
                              <span className="text-muted">({stop.distanceToCurrentPct.toFixed(1)}%)</span>
                            </div>
                            {stop.shouldUpgradeStop ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                data-upgrade-stop-symbol={pos.symbol}
                                style={{ height: 24, fontSize: 10.5, padding: '0 7px' }}
                                disabled={upgradingId === pos.id}
                                onClick={() => void handleApplyRecommendedStop(pos)}
                              >
                                <Check size={11} /> {t('portfolioUpgradeStopTo')}{' '}
                                {formatPrice(stop.recommendedStopLoss)} (
                                {formatSignedPct(stop.lockedProfitPct, 1)})
                              </button>
                            ) : (
                              <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                                Rec: {formatPrice(stop.recommendedStopLoss)} · Lock{' '}
                                {formatSignedPct(stop.lockedProfitPct, 1)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>

                      <td className="td-num mono text-info">
                        {formatPrice(pos.targetMean)}
                      </td>

                      <td className={`td-num mono ${rowTargetTone}`}>
                        <div>{formatCurrency(pos.projectedValueAtTarget)}</div>
                        <div style={{ fontSize: 10.5 }}>
                          {formatSignedPct(pos.meanSpreadPct, 1)}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span
                            className={`pill ${
                              pos.trend === 'Bullish'
                                ? 'pill-up'
                                : pos.trend === 'Bearish'
                                  ? 'pill-down'
                                  : 'pill-fair'
                            }`}
                          >
                            {translateTrend(
                              pos.trend as 'Bullish' | 'Bearish' | 'Consolidating',
                              locale
                            )}
                          </span>
                          {pos.radarRecommendation && (
                            <span
                              className={`pill mono ${
                                pos.radarRecommendation === 'BUY'
                                  ? 'pill-up'
                                  : pos.radarRecommendation === 'SELL'
                                    ? 'pill-down'
                                    : 'pill-fair'
                              }`}
                              style={{ fontSize: 9.5 }}
                            >
                              Radar: {pos.radarRecommendation} ({Math.round(pos.radarScore ?? 0)})
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="td-num" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          {isPremium && (
                            <button
                              type="button"
                              className={`btn btn-sm btn-ghost ${isMuted ? 'text-fair' : 'text-secondary'}`}
                              onClick={() => void handleToggleMuteTicker(pos.symbol)}
                              title={isMuted ? `Unmute ${pos.symbol}` : `Mute ${pos.symbol}`}
                              aria-label={isMuted ? `Unmute ${pos.symbol}` : `Mute ${pos.symbol}`}
                            >
                              <VolumeX size={13} />
                            </button>
                          )}
                          {isEditing ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => void handleSaveEdit(pos.id)}
                            >
                              <Check size={12} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost text-secondary"
                              onClick={() => startEdit(pos)}
                              title={t('editPosition')}
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost text-down"
                            onClick={() => void handleDelete(pos.id)}
                            aria-label={`Delete ${pos.symbol}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* MOBILE ACTION-FOCUSED POSITION CARDS (< 768px — Spec Section 11.2 Item 4) */}
        <div className="show-mobile-only portfolio-mobile-cards" id="portfolio-mobile-cards">
          {loading ? (
            <div style={{ padding: 20, textAlign: 'center' }} className="text-muted">
              Loading...
            </div>
          ) : positions.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center' }} className="text-muted">
              {t('emptyPortfolio')}
            </div>
          ) : (
            positions.map((pos) => {
              const isEditing = editingId === pos.id;
              const isFocused = focusPositionId === pos.id;
              const rowPlTone = pos.unrealizedPl >= 0 ? 'text-up' : 'text-down';
              const stop = pos.stopCalc;
              const isMuted = (entitlement?.mutedTickers ?? []).includes(pos.symbol.toUpperCase());
              return (
                <div
                  key={`${pos.id}-mob`}
                  className={`portfolio-mobile-card ${isFocused ? 'is-focused' : ''}`}
                  data-portfolio-card={pos.symbol}
                >
                  {/* Card Top Row: Ticker + Vector + Radar + P/L */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <a
                          href={`/?symbol=${encodeURIComponent(pos.symbol)}`}
                          className="mono"
                          style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}
                        >
                          {pos.symbol}
                        </a>
                        <span className={`pill ${pos.vectorType === 'SHORT' ? 'pill-down' : 'pill-info'}`}>
                          {pos.vectorType || 'LONG'}
                        </span>
                        {pos.radarRecommendation && (
                          <span
                            className={`pill mono ${
                              pos.radarRecommendation === 'BUY'
                                ? 'pill-up'
                                : pos.radarRecommendation === 'SELL'
                                  ? 'pill-down'
                                  : 'pill-fair'
                            }`}
                          >
                            {pos.radarRecommendation} {Math.round(pos.radarScore ?? 0)}
                          </span>
                        )}
                      </div>
                      <div className="text-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                        {pos.name} · {pos.weightPct.toFixed(1)}%
                      </div>
                    </div>
                    <div style={{ textAlign: 'end' }} className={`mono ${rowPlTone}`}>
                      <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                        {formatSignedDollar(pos.unrealizedPl)}
                      </div>
                      <div style={{ fontSize: 11 }}>{formatSignedPct(pos.unrealizedPlPct, 2)}</div>
                    </div>
                  </div>

                  {/* Entry / Live / Shares / Value Grid */}
                  {isEditing ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                      <label className="field">
                        <span>{t('colShares')}</span>
                        <input
                          type="number"
                          step="any"
                          value={editShares}
                          onChange={(e) => setEditShares(e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>{t('colAvgCost')}</span>
                        <input
                          type="number"
                          step="any"
                          value={editAvgCost}
                          onChange={(e) => setEditAvgCost(e.target.value)}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="portfolio-mob-metrics mono">
                      <div>
                        <span className="text-muted">{t('colShares')}:</span>{' '}
                        <strong>{pos.shares}</strong>
                      </div>
                      <div>
                        <span className="text-muted">{t('colAvgCost')}:</span>{' '}
                        <strong>{formatPrice(pos.avgCost)}</strong>
                      </div>
                      <div>
                        <span className="text-muted">{t('colLiveSpot')}:</span>{' '}
                        <strong>{formatPrice(pos.livePrice)}</strong>
                      </div>
                      <div>
                        <span className="text-muted">{t('colMarketValue')}:</span>{' '}
                        <strong>{formatCurrency(pos.marketValue)}</strong>
                      </div>
                    </div>
                  )}

                  {/* Highlighted Dynamic Trailing Stop-Loss Action Strip */}
                  {stop && (
                    <div
                      className={`portfolio-mob-stop-banner ${
                        stop.stopBreached
                          ? 'is-breach'
                          : stop.shouldUpgradeStop
                            ? 'is-upgrade'
                            : ''
                      }`}
                    >
                      <div className="mono" style={{ fontSize: 11.5 }}>
                        <span className="text-muted">Stop:</span>{' '}
                        <strong>{formatPrice(stop.activeStopLoss)}</strong>{' '}
                        <span className="text-muted">
                          → Rec {formatPrice(stop.recommendedStopLoss)} (Lock{' '}
                          {formatSignedPct(stop.lockedProfitPct, 1)})
                        </span>
                      </div>
                      {stop.shouldUpgradeStop && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          data-mobile-upgrade-stop={pos.symbol}
                          style={{ minHeight: 36, width: '100%', justifyContent: 'center', marginTop: 6 }}
                          disabled={upgradingId === pos.id}
                          onClick={() => void handleApplyRecommendedStop(pos)}
                        >
                          <Check size={13} /> {t('portfolioUpgradeStopTo')}{' '}
                          {formatPrice(stop.recommendedStopLoss)} (
                          {formatSignedPct(stop.lockedProfitPct, 1)})
                        </button>
                      )}
                    </div>
                  )}

                  {/* Touch Action Footer */}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    {isPremium && (
                      <button
                        type="button"
                        className={`btn btn-sm ${isMuted ? 'btn-active' : ''}`}
                        style={{ minHeight: 36 }}
                        onClick={() => void handleToggleMuteTicker(pos.symbol)}
                        aria-label={isMuted ? `Unmute ${pos.symbol}` : `Mute ${pos.symbol}`}
                      >
                        <VolumeX size={13} /> {isMuted ? (locale === 'he' ? 'מושתק' : 'Muted') : (locale === 'he' ? 'השתק' : 'Mute')}
                      </button>
                    )}
                    {isEditing ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        data-mobile-save-edit={pos.symbol}
                        style={{ minHeight: 36 }}
                        onClick={() => void handleSaveEdit(pos.id)}
                      >
                        <Check size={13} /> {t('saveChanges')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ minHeight: 36 }}
                        onClick={() => startEdit(pos)}
                        title={t('editPosition')}
                      >
                        <Edit3 size={13} /> {t('editPosition')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm text-down"
                      style={{ minHeight: 36 }}
                      onClick={() => void handleDelete(pos.id)}
                      aria-label={`Delete ${pos.symbol}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

export default function PortfolioPage() {
  return (
    <Suspense fallback={<div className="page-container text-muted">Loading Portfolio...</div>}>
      <PortfolioContent />
    </Suspense>
  );
}
