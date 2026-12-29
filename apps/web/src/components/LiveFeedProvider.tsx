'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AlertEvent,
  AlertRule,
  DataMode,
  EquitySummary,
  SystemTelemetry,
  Watchlist,
} from '@meridian/core';
import { api, type WatchlistStorageInfo } from '@/lib/api';

export type RefreshIntervalMin = 1 | 5;

interface LiveFeedContextValue {
  activeSymbol: string;
  setActiveSymbol: (symbol: string) => void;
  equities: EquitySummary[];
  equitiesBySymbol: Record<string, EquitySummary>;
  flashMap: Record<string, 'up' | 'down' | null>;
  watchlists: Watchlist[];
  watchlistStorage: WatchlistStorageInfo | null;
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  unreadAlertCount: number;
  toasts: AlertEvent[];
  telemetry: SystemTelemetry | null;
  wsConnected: boolean;
  loading: boolean;
  isRefreshing: boolean;
  refreshIntervalMin: RefreshIntervalMin;
  setRefreshIntervalMin: (mins: RefreshIntervalMin) => void;
  syncVersion: number;
  lastSyncedAt: string | null;
  refreshNow: () => Promise<void>;
  refreshWatchlists: (updatedLists?: Watchlist[], storage?: WatchlistStorageInfo) => Promise<void>;
  refreshAlerts: () => Promise<void>;
  markAlertsRead: () => Promise<void>;
  dismissToast: (id: string) => void;
  setSystemMode: (mode: DataMode) => Promise<void>;
}

const INTERVAL_KEY = 'meridian_refresh_interval_min';
const LOCAL_WL_BACKUP_KEY = 'meridian_saved_watchlists_v1';
const LiveFeedContext = createContext<LiveFeedContextValue | null>(null);

function readLocalWatchlistsBackup(): Watchlist[] | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_WL_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Watchlist[]) : null;
  } catch {
    return null;
  }
}

function writeLocalWatchlistsBackup(lists: Watchlist[]): void {
  try {
    window.localStorage.setItem(LOCAL_WL_BACKUP_KEY, JSON.stringify(lists));
  } catch {
    // Ignore storage access restrictions
  }
}

export function LiveFeedProvider({ children }: { children: React.ReactNode }) {
  const [activeSymbol, setActiveSymbolState] = useState<string>('NVDA');
  const [equitiesBySymbol, setEquitiesBySymbol] = useState<Record<string, EquitySummary>>({});
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down' | null>>({});
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [watchlistStorage, setWatchlistStorage] = useState<WatchlistStorageInfo | null>(null);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>([]);
  const [toasts, setToasts] = useState<AlertEvent[]>([]);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshIntervalMin, setRefreshIntervalState] = useState<RefreshIntervalMin>(1);
  const [syncVersion, setSyncVersion] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastPricesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(INTERVAL_KEY);
      if (saved === '5') setRefreshIntervalState(5);
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const setRefreshIntervalMin = useCallback((mins: RefreshIntervalMin) => {
    setRefreshIntervalState(mins);
    try {
      window.localStorage.setItem(INTERVAL_KEY, String(mins));
    } catch {
      // Ignore
    }
  }, []);

  const setActiveSymbol = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (clean) setActiveSymbolState(clean);
  }, []);

  const applyEquitiesUpdate = useCallback((items: EquitySummary[]) => {
    const flashes: Record<string, 'up' | 'down' | null> = {};
    const map: Record<string, EquitySummary> = {};

    for (const e of items) {
      map[e.symbol] = e;
      const prev = lastPricesRef.current[e.symbol];
      if (typeof prev === 'number' && prev !== e.tick.lastPrice) {
        flashes[e.symbol] = e.tick.lastPrice > prev ? 'up' : 'down';
      }
      lastPricesRef.current[e.symbol] = e.tick.lastPrice;
    }

    setEquitiesBySymbol(map);
    setLastSyncedAt(new Date().toISOString());

    if (Object.keys(flashes).length > 0) {
      setFlashMap((prev) => ({ ...prev, ...flashes }));
      for (const sym of Object.keys(flashes)) {
        if (flashTimers.current[sym]) clearTimeout(flashTimers.current[sym]);
        flashTimers.current[sym] = setTimeout(() => {
          setFlashMap((prev) => ({ ...prev, [sym]: null }));
        }, 700);
      }
    }
  }, []);

  const hasSyncedPersistentWlRef = useRef(false);

  const reconcileWatchlists = useCallback(
    (serverLists: Watchlist[], storage?: WatchlistStorageInfo, isExplicitMutation = false) => {
      if (storage) setWatchlistStorage(storage);

      // When running on persistent DB (PostgreSQL / local SQLite):
      // if DB only has default seed watchlists (no custom lists yet), auto-migrate custom lists from localStorage!
      if (storage?.persistent) {
        if (isExplicitMutation) {
          setWatchlists(serverLists);
          writeLocalWatchlistsBackup(serverLists);
          return;
        }
        const defaultIds = new Set(['wl-ai-core', 'wl-deep-value', 'wl-stretch-watch']);
        const hasCustomInDb = serverLists.some((w) => !defaultIds.has(w.id));
        if (!hasCustomInDb && !hasSyncedPersistentWlRef.current) {
          hasSyncedPersistentWlRef.current = true;
          const localBackup = readLocalWatchlistsBackup();
          if (localBackup && localBackup.length > 0) {
            const serverNames = new Set(serverLists.map((w) => w.name.trim().toLowerCase()));
            const customLocal = localBackup.filter(
              (w) => !defaultIds.has(w.id) && !serverNames.has(w.name.trim().toLowerCase())
            );
            if (customLocal.length > 0) {
              setWatchlists([...serverLists, ...customLocal]);
              void (async () => {
                let latest = serverLists;
                for (const cw of customLocal) {
                  try {
                    const created = await api.createWatchlist({
                      name: cw.name,
                      category: cw.category,
                      symbols: cw.symbols,
                    });
                    if (created.watchlists) latest = created.watchlists;
                  } catch {
                    // ignore duplicate/error
                  }
                }
                setWatchlists(latest);
                writeLocalWatchlistsBackup(latest);
              })();
              return;
            }
          }
        }
        setWatchlists(serverLists);
        writeLocalWatchlistsBackup(serverLists);
        return;
      }

      // When on ephemeral serverless (Vercel before Postgres is attached),
      // mirror to localStorage and recover any custom lists if cookies were unavailable
      if (isExplicitMutation) {
        setWatchlists(serverLists);
        writeLocalWatchlistsBackup(serverLists);
        return;
      }

      const localBackup = readLocalWatchlistsBackup();
      if (localBackup && localBackup.length > 0) {
        const serverIds = new Set(serverLists.map((w) => w.id));
        const missingFromServer = localBackup.filter((w) => !serverIds.has(w.id));
        if (missingFromServer.length > 0) {
          const merged = [...serverLists, ...missingFromServer];
          setWatchlists(merged);
          writeLocalWatchlistsBackup(merged);
          // Re-sync missing lists back to server cookie in background
          for (const mw of missingFromServer) {
            void api
              .createWatchlist({ name: mw.name, category: mw.category, symbols: mw.symbols })
              .catch(() => {});
          }
          return;
        }
      }

      setWatchlists(serverLists);
      writeLocalWatchlistsBackup(serverLists);
    },
    []
  );

  const loadSnapshot = useCallback(
    async (force = false) => {
      setIsRefreshing(true);
      try {
        const [eqRes, wlRes, alRes, sysRes] = await Promise.all([
          api.getEquities(force),
          api.getWatchlists(),
          api.getAlerts(),
          api.getSystemStatus(),
        ]);

        applyEquitiesUpdate(eqRes.equities);
        reconcileWatchlists(wlRes.watchlists, wlRes.storage, false);
        setAlertRules(alRes.rules);
        setAlertEvents(alRes.events);
        setTelemetry(sysRes.telemetry);
        setWsConnected(true);
        setSyncVersion((v) => v + 1);
      } catch (err) {
        console.error('[Meridian] Live market sync error:', err);
        setWsConnected(false);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [applyEquitiesUpdate, reconcileWatchlists]
  );

  const refreshNow = useCallback(async () => {
    await loadSnapshot(true);
  }, [loadSnapshot]);

  const refreshWatchlists = useCallback(
    async (updatedLists?: Watchlist[], storage?: WatchlistStorageInfo) => {
      if (updatedLists) {
        reconcileWatchlists(updatedLists, storage ?? watchlistStorage ?? undefined, true);
        const eqRes = await api.getEquities(false);
        applyEquitiesUpdate(eqRes.equities);
        return;
      }
      const [res, eqRes] = await Promise.all([api.getWatchlists(), api.getEquities(false)]);
      reconcileWatchlists(res.watchlists, res.storage, true);
      applyEquitiesUpdate(eqRes.equities);
    },
    [applyEquitiesUpdate, reconcileWatchlists, watchlistStorage]
  );

  const refreshAlerts = useCallback(async () => {
    const res = await api.getAlerts();
    setAlertRules(res.rules);
    setAlertEvents(res.events);
  }, []);

  const markAlertsRead = useCallback(async () => {
    await api.markAlertsRead();
    setAlertEvents((prev) => prev.map((e) => ({ ...e, read: true })));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSystemMode = useCallback(async (mode: DataMode) => {
    const res = await api.setSystemMode(mode);
    setTelemetry(res.telemetry);
  }, []);

  // Initial live load
  useEffect(() => {
    void loadSnapshot(false);
  }, [loadSnapshot]);

  // Scheduled live market data sync (every 1 minute or 5 minutes — never every second)
  useEffect(() => {
    const ms = refreshIntervalMin * 60_000;
    const timer = setInterval(() => {
      void loadSnapshot(true);
    }, ms);
    return () => clearInterval(timer);
  }, [refreshIntervalMin, loadSnapshot]);

  // Cleanup flash timers
  useEffect(() => {
    const timers = flashTimers.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const equities = useMemo(
    () =>
      Object.values(equitiesBySymbol).sort(
        (a, b) => b.spread.meanSpreadPct - a.spread.meanSpreadPct
      ),
    [equitiesBySymbol]
  );

  const unreadAlertCount = useMemo(
    () => alertEvents.filter((e) => !e.read).length,
    [alertEvents]
  );

  const value = useMemo<LiveFeedContextValue>(
    () => ({
      activeSymbol,
      setActiveSymbol,
      equities,
      equitiesBySymbol,
      flashMap,
      watchlists,
      watchlistStorage,
      alertRules,
      alertEvents,
      unreadAlertCount,
      toasts,
      telemetry,
      wsConnected,
      loading,
      isRefreshing,
      refreshIntervalMin,
      setRefreshIntervalMin,
      syncVersion,
      lastSyncedAt,
      refreshNow,
      refreshWatchlists,
      refreshAlerts,
      markAlertsRead,
      dismissToast,
      setSystemMode,
    }),
    [
      activeSymbol,
      setActiveSymbol,
      equities,
      equitiesBySymbol,
      flashMap,
      watchlists,
      watchlistStorage,
      alertRules,
      alertEvents,
      unreadAlertCount,
      toasts,
      telemetry,
      wsConnected,
      loading,
      isRefreshing,
      refreshIntervalMin,
      setRefreshIntervalMin,
      syncVersion,
      lastSyncedAt,
      refreshNow,
      refreshWatchlists,
      refreshAlerts,
      markAlertsRead,
      dismissToast,
      setSystemMode,
    ]
  );

  return (
    <LiveFeedContext.Provider value={value}>{children}</LiveFeedContext.Provider>
  );
}

export function useLiveFeed(): LiveFeedContextValue {
  const ctx = useContext(LiveFeedContext);
  if (!ctx) {
    throw new Error('useLiveFeed must be used within LiveFeedProvider');
  }
  return ctx;
}
