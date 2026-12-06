import type {
  AISynthesisOutput,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  DataMode,
  EquityDetail,
  EquitySummary,
  ScreenerFilters,
  SynthesisAuditRecord,
  SystemTelemetry,
  Watchlist,
} from '@meridian/core';

export interface WatchlistStorageInfo {
  backend: 'postgresql' | 'sqlite_local' | 'sqlite_ephemeral';
  persistent: boolean;
  label: string;
}

export function getWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.hostname}:4000/ws`;
  }
  return 'ws://localhost:4000/ws';
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export const api = {
  getEquities: (force = false) =>
    apiFetch<{
      equities: EquitySummary[];
      count: number;
      data_mode: DataMode;
      delay_seconds: number;
      _disclaimer: string;
    }>(force ? '/api/equities?refresh=1' : '/api/equities'),

  getEquityDetail: (symbol: string, force = false) =>
    apiFetch<{
      equity: EquityDetail;
      data_mode: DataMode;
      delay_seconds: number;
      _disclaimer: string;
    }>(
      `/api/equities/${encodeURIComponent(symbol)}${force ? '?refresh=1' : ''}`
    ),

  refreshSynthesis: (symbol: string) =>
    apiFetch<{ synthesis: AISynthesisOutput; _disclaimer: string }>(
      `/api/equities/${encodeURIComponent(symbol)}/synthesis/refresh`,
      { method: 'POST' }
    ),

  runScreener: (filters: ScreenerFilters) =>
    apiFetch<{
      results: EquitySummary[];
      totalMatches: number;
      executionTimeMs: number;
      data_mode: DataMode;
      delay_seconds: number;
      _disclaimer: string;
    }>('/api/screener', {
      method: 'POST',
      body: JSON.stringify(filters),
    }),

  getWatchlists: () =>
    apiFetch<{ watchlists: Watchlist[]; storage?: WatchlistStorageInfo }>('/api/watchlists'),

  createWatchlist: (payload: {
    name: string;
    category: Watchlist['category'];
    symbols: string[];
  }) =>
    apiFetch<{ watchlist: Watchlist; watchlists?: Watchlist[]; storage?: WatchlistStorageInfo }>(
      '/api/watchlists',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateWatchlist: (
    id: string,
    patch: { name?: string; category?: Watchlist['category']; symbols?: string[] }
  ) =>
    apiFetch<{ watchlist: Watchlist; watchlists?: Watchlist[]; storage?: WatchlistStorageInfo }>(
      `/api/watchlists/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  deleteWatchlist: (id: string) =>
    apiFetch<{ deleted: boolean; watchlists?: Watchlist[]; storage?: WatchlistStorageInfo }>(
      `/api/watchlists/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  getAlerts: () =>
    apiFetch<{ rules: AlertRule[]; events: AlertEvent[] }>('/api/alerts'),

  createAlert: (payload: {
    symbol: string;
    ruleType: AlertRuleType;
    threshold: number;
    channels: AlertRule['channels'];
  }) =>
    apiFetch<{ rule: AlertRule }>('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleAlert: (id: string, enabled: boolean) =>
    apiFetch<{ rule: AlertRule }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),

  deleteAlert: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  markAlertsRead: () =>
    apiFetch<{ ok: boolean }>('/api/alerts/events/mark-read', { method: 'POST' }),

  getSystemStatus: () =>
    apiFetch<{ telemetry: SystemTelemetry }>('/api/system/status'),

  setSystemMode: (mode: DataMode) =>
    apiFetch<{
      telemetry: SystemTelemetry;
      data_mode: DataMode;
      delay_seconds: number;
    }>('/api/system/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  getSynthesisAudits: (symbol?: string) =>
    apiFetch<{ audits: SynthesisAuditRecord[] }>(
      symbol
        ? `/api/audit/synthesis?symbol=${encodeURIComponent(symbol)}`
        : '/api/audit/synthesis'
    ),
};
