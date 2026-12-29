import type {
  AISynthesisOutput,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  BacktestHorizonDays,
  DailyScanResult,
  DataMode,
  EquityDetail,
  EquitySummary,
  InstitutionalFlowSummary,
  MarketBreadthSnapshot,
  PortfolioRiskAnalysis,
  ScannerBacktestReport,
  ScannerHorizon,
  ScannerUserConfig,
  ScreenerFilters,
  StockConsensusSnapshotRecord,
  StopCalculationResult,
  StopMode,
  SynthesisAuditRecord,
  SystemTelemetry,
  VectorType,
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
      portfolioRisk?: PortfolioRiskAnalysis;
      entitlement?: ClientUserEntitlement;
      authenticated: boolean;
      storage?: WatchlistStorageInfo;
    }>('/api/portfolio'),

  addPosition: (payload: {
    symbol: string;
    shares: number;
    avgCost: number;
    notes?: string;
    vectorType?: VectorType;
    stopMode?: StopMode;
    atrMultiplier?: number;
    fixedTrailPct?: number;
    activeStopLoss?: number;
  }) =>
    apiFetch<{
      position: ClientPortfolioPosition;
      positions: ClientPortfolioPosition[];
      summary: ClientPortfolioSummary;
      portfolioRisk?: PortfolioRiskAnalysis;
      entitlement?: ClientUserEntitlement;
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

  updatePositionRisk: (payload: {
    positionId: string;
    vectorType?: VectorType;
    activeStopLoss?: number;
    stopMode?: StopMode;
    atrMultiplier?: number;
    fixedTrailPct?: number;
  }) =>
    apiFetch<{ profile: Record<string, unknown>; risk: Record<string, unknown> | null }>(
      '/api/positions',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  applyRecommendedStop: (positionId: string, stopPrice?: number, notificationId?: string) =>
    apiFetch<{
      applied: boolean;
      positionId: string;
      symbol: string;
      activeStopLoss: number;
      lockedProfitPct: number;
      stopCalc?: StopCalculationResult;
    }>(`/api/positions/${encodeURIComponent(positionId)}/apply-recommended-stop`, {
      method: 'POST',
      body: JSON.stringify({ stopPrice, notificationId }),
    }),

  calculateStop: (payload: {
    ticker: string;
    vectorType: VectorType;
    entryPrice: number;
    currentPrice?: number;
    extremePriceSinceEntry?: number;
    currentActiveStop?: number | null;
    stopMode?: StopMode;
    atrMultiplier?: number;
    fixedTrailPct?: number;
  }) =>
    apiFetch<{ ticker: string; stop: StopCalculationResult; analystTarget: number | null }>(
      '/api/risk/calculate-stop',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Daily Dual-Vector Scanner & Radar (500+ S&P 500 & Nasdaq 100)
  getScannerLatest: (params?: {
    vector?: 'LONG' | 'SHORT' | 'WATCHLIST';
    timeframe?: ScannerHorizon;
    universe?: 'SP500_NDX100' | 'SP500' | 'NDX100';
    refresh?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.vector) qs.set('vector', params.vector);
    if (params?.timeframe) qs.set('timeframe', params.timeframe);
    if (params?.universe) qs.set('universe', params.universe);
    if (params?.refresh) qs.set('refresh', '1');
    const q = qs.toString();
    return apiFetch<ClientScannerResponse>(`/api/scanner/latest${q ? `?${q}` : ''}`);
  },

  getScannerTickerDetail: (
    ticker: string,
    vector: VectorType = 'LONG',
    timeframe: ScannerHorizon = 'daily'
  ) =>
    apiFetch<{ result: DailyScanResult; liveHydrated: boolean }>(
      `/api/scanner/ticker/${encodeURIComponent(ticker)}?vector=${vector}&timeframe=${timeframe}`
    ),

  runNightlyBatchCron: (deepConsensusLimit = 30) =>
    apiFetch<{
      ok: boolean;
      schedule: string;
      run: ClientScannerRunMeta;
      liveQuotesCount: number;
      storage: WatchlistStorageInfo;
    }>('/api/cron/daily-scan', {
      method: 'POST',
      body: JSON.stringify({ deepConsensusLimit }),
    }),

  triggerScannerRun: (horizon: ScannerHorizon = 'daily') =>
    apiFetch<ClientScannerResponse>('/api/scanner/latest', {
      method: 'POST',
      body: JSON.stringify({ horizon }),
    }),

  simulateScanner: (config: Partial<ScannerUserConfig>, horizon: ScannerHorizon = 'daily') =>
    apiFetch<ClientScannerResponse>('/api/scanner/simulate', {
      method: 'POST',
      body: JSON.stringify({ config, horizon }),
    }),

  saveScannerConfig: (config: Partial<ScannerUserConfig>) =>
    apiFetch<{ config: ScannerUserConfig; saved: boolean; storage?: WatchlistStorageInfo }>(
      '/api/scanner/config',
      {
        method: 'PUT',
        body: JSON.stringify(config),
      }
    ),

  getMarketBreadth: (index: 'SP500' | 'NDX100' | 'COMBINED' = 'COMBINED', days = 30) =>
    apiFetch<{ breadth: MarketBreadthSnapshot }>(
      `/api/market/breadth?index=${index}&days=${days}`
    ),

  getInstitutionalFlow: (ticker: string, days = 20) =>
    apiFetch<{
      flow: InstitutionalFlowSummary;
      sectorBreadth: MarketBreadthSnapshot['sectorBreadth'][number] | null;
    }>(`/api/stocks/${encodeURIComponent(ticker)}/institutional-flow?days=${days}`),

  // Push Notifications & Premium Monitor Preferences
  getNotifications: () =>
    apiFetch<{
      notifications: ClientNotificationItem[];
      unreadCount: number;
      entitlement: ClientUserEntitlement;
    }>('/api/notifications'),

  markNotificationsRead: (notificationId?: string) =>
    apiFetch<{ notifications: ClientNotificationItem[]; unreadCount: number }>(
      '/api/notifications',
      {
        method: 'PATCH',
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      }
    ),

  runMonitorSweep: () =>
    apiFetch<{
      swept: boolean;
      positionsSampled: number;
      generatedCount: number;
      notifications: ClientNotificationItem[];
      unreadCount: number;
      entitlement: ClientUserEntitlement;
    }>('/api/notifications', { method: 'POST' }),

  updateNotificationPreferences: (patch: Partial<ClientUserEntitlement>) =>
    apiFetch<{ entitlement: ClientUserEntitlement; saved: boolean }>(
      '/api/notifications/preferences',
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      }
    ),

  registerPushDevice: (deviceToken: string, platform: 'WEB_PUSH' | 'IOS_APNS' | 'ANDROID_FCM' = 'WEB_PUSH') =>
    apiFetch<{ ok: boolean }>('/api/notifications/devices', {
      method: 'POST',
      body: JSON.stringify({ deviceToken, platform }),
    }),

  sendTestAlertDispatch: () =>
    apiFetch<{
      ok: boolean;
      notification: ClientNotificationItem | null;
      channels: { inApp: string; webhook: string; email: string };
      entitlement: ClientUserEntitlement;
    }>('/api/notifications/test-dispatch', { method: 'POST' }),

  runScannerBacktest: (params?: {
    config?: Partial<ScannerUserConfig>;
    universe?: 'SP500_NDX100' | 'NDX100';
    horizons?: BacktestHorizonDays[];
  }) =>
    apiFetch<{
      report: ScannerBacktestReport;
      config: ScannerUserConfig;
      universe: string;
    }>('/api/scanner/backtest', {
      method: 'POST',
      body: JSON.stringify(params ?? {}),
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

export interface ClientScannerRunMeta {
  runId: string;
  runDate: string;
  universeName: string;
  totalScanned: number;
  longBuyCount: number;
  shortSellCount: number;
  statusChangedCount: number;
  guardrailAlertCount: number;
  status: string;
  durationMs: number;
  createdAt: string;
}

export interface ClientScannerResponse {
  run: ClientScannerRunMeta;
  config: ScannerUserConfig;
  breadth: MarketBreadthSnapshot;
  longResults: DailyScanResult[];
  shortResults: DailyScanResult[];
  watchlistResults: DailyScanResult[];
  storage?: WatchlistStorageInfo;
  cronSchedule?: string;
  liveQuotesCount?: number;
}

export interface ClientUserEntitlement {
  userId: string;
  subscriptionTier: 'FREE' | 'PREMIUM';
  monitoringEnabled: boolean;
  pollingIntervalMinutes: number;
  maxMonitoredPositions: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  minStopUpgradePct: number;
  enabledTriggers: string[];
  mutedTickers?: string[];
  webhookUrl?: string | null;
  webhookAlertsEnabled?: boolean;
  emailAlertsAddress?: string | null;
  emailAlertsEnabled?: boolean;
  subscriptionExpiresAt: string | null;
  updatedAt: string;
}

export interface ClientNotificationItem {
  notificationId: string;
  userId: string;
  positionId: string | null;
  ticker: string;
  triggerType: string;
  severity: 'CRITICAL' | 'HIGH' | 'INFO';
  title: string;
  body: string;
  deepLink: string;
  payload: Record<string, unknown>;
  deliveryStatus: string;
  readAt: string | null;
  createdAt: string;
}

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
  vectorType?: VectorType;
  stopMode?: StopMode;
  stopCalc?: StopCalculationResult;
  radarRecommendation?: 'BUY' | 'HOLD' | 'SELL';
  radarScore?: number;
  radarReasonTag?: string;
  instFlowStatus?: string;
  lastSampledAt?: string;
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
