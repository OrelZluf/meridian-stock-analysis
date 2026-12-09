import type {
  AISynthesisOutput,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  DataMode,
  EquityDetail,
  EquitySummary,
  ScreenerFilters,
  StockConsensusSnapshotRecord,
  SynthesisAuditRecord,
  SystemTelemetry,
  Watchlist,
  WeightedAnalysisResult,
  WeightedTargetParams,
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

  // Auth
  getMe: () =>
    apiFetch<{
      user: ClientUser | null;
      googleConfigured: boolean;
      storage?: WatchlistStorageInfo;
    }>('/api/auth/me'),

  demoLogin: (email: string, name?: string) =>
    apiFetch<{ user: ClientUser }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ email, name }),
    }),

  logout: () => apiFetch<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Portfolio & P/L Positions
  getPortfolio: () =>
    apiFetch<{
      positions: ClientPortfolioPosition[];
      summary: ClientPortfolioSummary;
      authenticated: boolean;
      storage?: WatchlistStorageInfo;
    }>('/api/portfolio'),

  addPosition: (payload: {
    symbol: string;
    shares: number;
    avgCost: number;
    notes?: string;
  }) =>
    apiFetch<{
      position: ClientPortfolioPosition;
      positions: ClientPortfolioPosition[];
      summary: ClientPortfolioSummary;
      storage?: WatchlistStorageInfo;
    }>('/api/portfolio', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePosition: (
    id: string,
    patch: { shares?: number; avgCost?: number; notes?: string }
  ) =>
    apiFetch<{
      position: ClientPortfolioPosition;
      positions: ClientPortfolioPosition[];
      summary: ClientPortfolioSummary;
      storage?: WatchlistStorageInfo;
    }>(`/api/portfolio/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deletePosition: (id: string) =>
    apiFetch<{
      deleted: boolean;
      positions: ClientPortfolioPosition[];
      summary: ClientPortfolioSummary;
      storage?: WatchlistStorageInfo;
    }>(`/api/portfolio/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Manager Dashboard (orelz16@gmail.com only)
  getManagerOverview: () => apiFetch<ManagerOverviewResponse>('/api/manager/overview'),

  // Weighted Analyst Price Targets & Generic Market Confidence Engine
  getWeightedAnalysis: (symbol: string, params?: WeightedTargetParams) => {
    const qs = new URLSearchParams();
    if (params?.windowDays !== undefined) qs.set('windowDays', String(params.windowDays));
    if (params?.alpha !== undefined) qs.set('alpha', String(params.alpha));
    if (params?.minForecasts !== undefined) qs.set('minForecasts', String(params.minForecasts));
    if (params?.aggregation) qs.set('aggregation', params.aggregation);
    if (params?.winsorizeOutliers === false) qs.set('winsorize', '0');
    if (params?.earningsStalenessPenalty === false) qs.set('earningsPenalty', '0');
    const query = qs.toString();
    return apiFetch<{
      analysis: WeightedAnalysisResult;
      snapshots: StockConsensusSnapshotRecord[];
      storage: WatchlistStorageInfo;
      dataSource: string;
    }>(
      `/api/equities/${encodeURIComponent(symbol)}/weighted-analysis${query ? `?${query}` : ''}`
    );
  },

  syncWeightedAnalysis: (symbol: string) =>
    apiFetch<{
      synced: boolean;
      analysis: WeightedAnalysisResult;
      snapshots: StockConsensusSnapshotRecord[];
      storage: WatchlistStorageInfo;
      dataSource: string;
    }>(`/api/equities/${encodeURIComponent(symbol)}/weighted-analysis/sync`, {
      method: 'POST',
    }),

  searchTickers: (q: string) =>
    apiFetch<{
      results: Array<{
        symbol: string;
        name: string;
        exchange: string;
        sector: string;
      }>;
    }>(`/api/search?q=${encodeURIComponent(q)}`),
};

export interface ClientUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'google' | 'demo';
  role: 'manager' | 'user';
  createdAt: string;
  lastLoginAt: string;
}

export interface ClientPortfolioPosition {
  id: string;
  userId: string;
  symbol: string;
  shares: number;
  avgCost: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  name: string;
  sector: string;
  livePrice: number;
  dayChangePct: number;
  targetMean: number;
  meanSpreadPct: number;
  trend: string;
  ratingLabel: string;
  costBasis: number;
  marketValue: number;
  unrealizedPl: number;
  unrealizedPlPct: number;
  projectedValueAtTarget: number;
  projectedPlAtTarget: number;
  projectedUpsideFromSpot: number;
  weightPct: number;
}

export interface ClientPortfolioSummary {
  totalCostBasis: number;
  totalMarketValue: number;
  totalUnrealizedPl: number;
  totalUnrealizedPlPct: number;
  projectedValueAtTarget: number;
  projectedUpsideDollar: number;
  projectedUpsidePct: number;
  positionsCount: number;
  topHoldingSymbol: string | null;
  topHoldingWeightPct: number;
}

export interface ManagerUserPosition {
  id: string;
  symbol: string;
  name: string;
  shares: number;
  avgCost: number;
  livePrice: number;
  marketValue: number;
  unrealizedPl: number;
  unrealizedPlPct: number;
  targetMean: number;
  meanSpreadPct: number;
  notes: string;
  updatedAt: string;
}

export interface ManagerUserEntry extends ClientUser {
  holdingsCount: number;
  watchlistsCount: number;
  totalCostBasis: number;
  totalMarketValue: number;
  totalUnrealizedPl: number;
  totalUnrealizedPlPct: number;
  projectedValueAtTarget: number;
  positions: ManagerUserPosition[];
  watchlists: Array<{
    watchlistId: string;
    userId: string;
    name: string;
    symbols: string[];
    updatedAt: string;
  }>;
}

export interface ManagerTopStock {
  symbol: string;
  name: string;
  livePrice: number;
  targetMean: number;
  meanSpreadPct: number;
  trend: string;
  holdersCount: number;
  watchersCount: number;
  totalShares: number;
  combinedMarketValue: number;
}

export interface ManagerOverviewResponse {
  manager: { email: string; name: string };
  storage: WatchlistStorageInfo;
  stats: {
    totalUsers: number;
    activeLast24h: number;
    totalPositions: number;
    totalUserWatchlists: number;
    totalTrackedAum: number;
    totalCostBasis: number;
    totalUnrealizedPl: number;
    totalUnrealizedPlPct: number;
    totalProjectedAum: number;
    uniqueSymbolsHeld: number;
  };
  users: ManagerUserEntry[];
  topStocks: ManagerTopStock[];
}
