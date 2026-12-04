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
  AnalystConsensus,
  DataMode,
  EquitySummary,
  SpreadMetrics,
  SystemTelemetry,
  TickEvent,
  TrendOrientation,
  Watchlist,
} from '@meridian/core';
import { api } from '@/lib/api';

interface LiveFeedContextValue {
  activeSymbol: string;
  setActiveSymbol: (symbol: string) => void;
  equities: EquitySummary[];
  equitiesBySymbol: Record<string, EquitySummary>;
  flashMap: Record<string, 'up' | 'down' | null>;
  watchlists: Watchlist[];
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  unreadAlertCount: number;
  toasts: AlertEvent[];
  telemetry: SystemTelemetry | null;
  wsConnected: boolean;
  loading: boolean;
  refreshWatchlists: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  markAlertsRead: () => Promise<void>;
  dismissToast: (id: string) => void;
  setSystemMode: (mode: DataMode) => Promise<void>;
}

const LiveFeedContext = createContext<LiveFeedContextValue | null>(null);

export function LiveFeedProvider({ children }: { children: React.ReactNode }) {
  const [activeSymbol, setActiveSymbolState] = useState<string>('NVDA');
  const [equitiesBySymbol, setEquitiesBySymbol] = useState<Record<string, EquitySummary>>({});
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down' | null>>({});
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>([]);
  const [toasts, setToasts] = useState<AlertEvent[]>([]);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastPricesRef = useRef<Record<string, number>>({});

  const setActiveSymbol = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (clean) setActiveSymbolState(clean);
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      const [eqRes, wlRes, alRes, sysRes] = await Promise.all([
        api.getEquities(),
        api.getWatchlists(),
        api.getAlerts(),
        api.getSystemStatus(),
      ]);

      const map: Record<string, EquitySummary> = {};
      for (const e of eqRes.equities) {
        map[e.symbol] = e;
        lastPricesRef.current[e.symbol] = e.tick.lastPrice;
      }
      setEquitiesBySymbol(map);
      setWatchlists(wlRes.watchlists);
      setAlertRules(alRes.rules);
      setAlertEvents(alRes.events);
      setTelemetry(sysRes.telemetry);
    } catch (err) {
      console.error('[Meridian] Initial load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshWatchlists = useCallback(async () => {
    const res = await api.getWatchlists();
    setWatchlists(res.watchlists);
  }, []);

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

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  // Same-origin real-time push stream (/api/stream via SSE) with 1-second UI frame batching
  // so high-frequency market ticks never block the main UI thread.
  useEffect(() => {
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let flushTimer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    interface TickPayload {
      symbol: string;
      tick: TickEvent;
      spread: SpreadMetrics;
      rsi14: number;
      trend: TrendOrientation;
    }

    const pendingTicks = new Map<string, TickPayload>();
    let pendingTickCount = 0;
    let latestTickMeta: TickEvent | null = null;

    const flushPendingTicks = () => {
      if (pendingTicks.size === 0) return;
      const batch = Array.from(pendingTicks.values());
      const count = pendingTickCount;
      const meta = latestTickMeta;
      pendingTicks.clear();
      pendingTickCount = 0;

      const flashes: Record<string, 'up' | 'down' | null> = {};
      for (const data of batch) {
        const prevPrice = lastPricesRef.current[data.symbol];
        lastPricesRef.current[data.symbol] = data.tick.lastPrice;
        if (typeof prevPrice === 'number') {
          if (data.tick.lastPrice > prevPrice) flashes[data.symbol] = 'up';
          else if (data.tick.lastPrice < prevPrice) flashes[data.symbol] = 'down';
        }
      }

      setEquitiesBySymbol((prev) => {
        const next = { ...prev };
        for (const data of batch) {
          const existing = next[data.symbol];
          if (!existing) continue;
          next[data.symbol] = {
            ...existing,
            tick: data.tick,
            spread: data.spread,
            technical1D: {
              ...existing.technical1D,
              rsi14: data.rsi14,
              trend: data.trend,
            },
          };
        }
        return next;
      });

      if (Object.keys(flashes).length > 0) {
        setFlashMap((prev) => ({ ...prev, ...flashes }));
        for (const sym of Object.keys(flashes)) {
          if (flashTimers.current[sym]) clearTimeout(flashTimers.current[sym]);
          flashTimers.current[sym] = setTimeout(() => {
            setFlashMap((prev) => ({ ...prev, [sym]: null }));
          }, 550);
        }
      }

      if (meta) {
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                dataMode: meta.dataMode,
                delaySeconds: meta.delaySeconds,
                simulatedLatencyMs: meta.latencyMs,
                marketSession: meta.session,
                ticksProcessed: prev.ticksProcessed + count,
                timestamp: meta.timestamp,
              }
            : prev
        );
      }
    };

    const handleFrame = (raw: string) => {
      try {
        const msg = JSON.parse(raw) as {
          type: string;
          telemetry?: SystemTelemetry;
          payload?: unknown;
        };

        if (msg.type === 'connected' && msg.telemetry) {
          setTelemetry(msg.telemetry);
          setWsConnected(true);
          return;
        }

        if (msg.type === 'system_status' && msg.payload) {
          setTelemetry(msg.payload as SystemTelemetry);
          return;
        }

        if (msg.type === 'tick' && msg.payload) {
          const data = msg.payload as TickPayload;
          pendingTicks.set(data.symbol, data);
          pendingTickCount++;
          latestTickMeta = data.tick;
          return;
        }

        if (msg.type === 'revision' && msg.payload) {
          const data = msg.payload as {
            symbol: string;
            consensus: AnalystConsensus;
            spread: SpreadMetrics;
          };
          setEquitiesBySymbol((prev) => {
            const existing = prev[data.symbol];
            if (!existing) return prev;
            return {
              ...prev,
              [data.symbol]: {
                ...existing,
                consensus: data.consensus,
                spread: data.spread,
              },
            };
          });
          return;
        }

        if (msg.type === 'alert' && msg.payload) {
          const alertEvt = msg.payload as AlertEvent;
          setAlertEvents((prev) => [alertEvt, ...prev].slice(0, 50));
          setToasts((prev) => [alertEvt, ...prev].slice(0, 3));
          setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== alertEvt.id));
          }, 6500);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const connect = () => {
      if (disposed || typeof window === 'undefined') return;
      es = new EventSource('/api/stream');
      es.onopen = () => {
        setWsConnected(true);
      };
      es.onmessage = (evt) => {
        handleFrame(evt.data as string);
      };
      es.onerror = () => {
        setWsConnected(false);
      };
    };

    connect();
    flushTimer = setInterval(flushPendingTicks, 900);

    pollTimer = setInterval(async () => {
      try {
        const sys = await api.getSystemStatus();
        setTelemetry(sys.telemetry);
      } catch {
        // Ignore transient network hiccup
      }
    }, 5000);

    return () => {
      disposed = true;
      if (flushTimer) clearInterval(flushTimer);
      if (pollTimer) clearInterval(pollTimer);
      es?.close();
      Object.values(flashTimers.current).forEach(clearTimeout);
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
      alertRules,
      alertEvents,
      unreadAlertCount,
      toasts,
      telemetry,
      wsConnected,
      loading,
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
      alertRules,
      alertEvents,
      unreadAlertCount,
      toasts,
      telemetry,
      wsConnected,
      loading,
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
