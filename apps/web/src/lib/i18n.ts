import type {
  AlertRuleType,
  AnalystConsensus,
  ConsensusLabel,
  FundamentalMetrics,
  MarketSession,
  RsiPosture,
  SpreadMetrics,
  TechnicalSnapshot,
  TrendOrientation,
  Watchlist,
} from '@meridian/core';

export type Locale = 'en' | 'he';

export const DICTIONARY = {
  en: {
    brand: 'MERIDIAN',
    searchPlaceholder: 'Jump to ticker, company, or sector...',
    noMatches: 'No matching equities in coverage universe.',
    analysts: 'analysts',
    vsTgt: 'vs tgt',
    workspace: 'Workspace',
    navTerminal: 'Analysis Terminal',
    navScreener: 'Opportunity Screener',
    navWatchlists: 'Watchlists & Alerts',
    navSystem: 'Pipeline & Audit',
    liveWatchlistStrip: 'Live Watchlist Strip',
    feedSync: 'Feed Sync',
    connecting: 'Connecting',
    reconnecting: 'RECONNECTING...',
    liveWs: 'LIVE',
    restPoll: 'REST POLL',
    delayedFeed: 'DELAYED · 15m',
    lookupTicker: 'Lookup live ticker',
    refreshNow: 'Refresh live data',
    navTerminalShort: 'Terminal',
    navScreenerShort: 'Screener',
    navWatchlistsShort: 'Alerts',
    navSystemShort: 'System',
    watchlistsDrawerTitle: 'Watchlists',
    degradedDelayedTitle: 'DEGRADED FEED — 15-MINUTE DELAYED MODE ACTIVE',
    degradedDelayedBody: 'Primary WebSocket vendor unavailable; quotes reflect 15-minute delayed pricing.',
    degradedRestTitle: 'CIRCUIT BREAKER HALF-OPEN — 1-SECOND REST FALLBACK',
    degradedRestBody: 'Primary WebSocket latency exceeded 1,500ms SLA; polling secondary REST endpoint.',
    restoreLiveWs: 'Restore Live WS',
    disclaimer:
      'Informational purposes only. Not investment, financial, or trading advice. Past performance and analyst consensus estimates are not indicative of future market results.',
    smartAlertToast: 'SMART ALERT',
    channels: 'Channels',

    // Terminal Hero & Modals
    mktCap: 'Mkt Cap',
    vol: 'Vol',
    bid: 'Bid',
    ask: 'Ask',
    tick: 'Tick',
    watchlistBtn: 'Watchlist',
    setAlertBtn: 'Set Alert',
    loadingFeed: 'Loading institutional feed and technical indicators for',
    symbolNotFound: 'Symbol Not Found',
    symbolNotFoundBody:
      'is not in the current coverage universe. Use the top search bar (/) to select a covered equity.',
    assignWatchlists: 'Assign to Watchlists',
    close: 'Close',
    add: '+ Add',
    createSmartAlert: 'Create Smart Alert',
    triggerCondition: 'Trigger Condition',
    thresholdValue: 'Threshold Value',
    cancel: 'Cancel',
    armSmartAlert: 'Arm Smart Alert',
    alertArmedPrefix: 'Smart alert armed for',

    // Spread Gauge
    spreadDashboardTitle: 'Price-to-Target Spread Dashboard',
    spreadDashboardSub: 'Real-time valuation discrepancy vs.',
    coveringAnalystsSuffix: 'covering Wall Street analysts',
    zoneUpside: 'IMPLIED UPSIDE',
    zoneOvervalued: 'TRADING ABOVE TARGET',
    zoneFair: 'NEAR FAIR VALUE',
    meanTargetSpread: 'Mean Target Spread',
    tipMeanSpread:
      'Compares the live share price to the Wall Street average (mean) target. Top value (%) is the implied percentage move; bottom value ($) is the exact dollar gap per share.',
    highTargetHeadroom: 'High Target Headroom',
    tipHighHeadroom:
      'Implied upside or downside from the current price to the highest analyst price target on Wall Street.',
    lowTargetFloor: 'Low Target Floor',
    tipLowFloor:
      'Distance from the current price to the lowest analyst price target (bear-case consensus floor).',
    medianDispersion: 'Median / Dispersion',
    tipMedianDispersion:
      'Middle (median) Wall Street target price and standard deviation (σ), showing how widely analysts disagree.',
    toWord: 'to',
    streetHigh: 'Street High',
    streetLow: 'Street Low',
    meanWord: 'Mean',
    spotWord: 'Spot',
    lowTargetLbl: 'LOW TARGET',
    medianLbl: 'MEDIAN',
    highTargetLbl: 'HIGH TARGET',
    institutionalCoverageTitle: 'Institutional Coverage Context',
    consensusUpdated: 'Consensus updated',
    coveringAnalysts: 'Covering Analysts',
    strBuyShort: 'Str. Buy',
    buyShort: 'Buy',
    holdShort: 'Hold',
    underperfShort: 'Underperf',
    sellShort: 'Sell',
    revisions30d: '30-Day Target Revisions',
    notesWord: 'notes',
    trend7d: '7d trend',

    // Price Chart
    marketStructureTitle: 'Market Structure & Targets',
    overlayMeanTarget: 'Mean Target',
    overlayEma: 'EMA 9 / 21',
    overlaySma: 'SMA 50',
    overlayBB: 'Bollinger (20,2)',
    overlayPivots: 'Pivot S/R',

    // Technical Module
    technicalTitle: 'Concise Technical Analysis',
    rsiLabel: 'RSI (14-Period Momentum)',
    rsiOversoldAxis: '0 OVERSOLD (30)',
    rsiNeutralAxis: 'NEUTRAL (50)',
    rsiOverboughtAxis: 'OVERBOUGHT (70) 100',
    macdLabel: 'MACD (12, 26, 9)',
    sigShort: 'Sig',
    rvolLabel: 'Relative Volume (RVOL)',
    bollingerLabel: 'Bollinger (20, 2σ)',
    primarySupport: 'Primary Support (30d Pivot)',
    primaryResistance: 'Primary Resistance',
    movingAverages: 'Moving Averages',
    aiTechnicalSynthesis: 'AI TECHNICAL SYNTHESIS',

    // Fundamental Module
    fundamentalTitle: 'Concise Fundamental Health',
    lastFiling: 'Last 10-Q/10-K filing',
    cacheTtl: 'Cache TTL',
    gradeLabel: 'GRADE',
    peLabel: 'Trailing / Forward P/E',
    psEvLabel: 'P/S · EV/EBITDA',
    divYield: 'Div Yield',
    yoyRevGrowth: 'YoY Revenue Growth',
    qoqEps: 'QoQ EPS',
    netDebtEquity: 'Net Debt / Equity',
    currentRatio: 'Current Ratio',
    ocfFcfLabel: 'Operating CF · FCF Yield',
    fcfYield: 'FCF Yield',
    grossOpMargin: 'Gross / Op Margin',
    opMargin: 'Op Margin',
    catalystLog: 'Catalyst Log',
    nextReport: 'Next Report',
    epsWord: 'EPS',
    revWord: 'Rev',
    vsWord: 'vs',
    operationalStrengths: 'Operational Strengths',
    materialRiskFlags: 'Material Risk Flags',
    aiFundamentalSynthesis: 'AI FUNDAMENTAL SYNTHESIS',
    guardrailsLabel: 'Guardrails',
    verified: 'VERIFIED',
    fallback: 'FALLBACK',

    // Analyst Coverage Table
    coverageLedgerTitle: 'Institutional Analyst Coverage & Revision Ledger',
    coverageLedgerSub:
      'Scheduled 15-minute institutional feed ingestion tracking individual covering firms for',
    recentNotes: 'recent research notes',
    colPublished: 'Published',
    colFirm: 'Covering Firm',
    colAnalyst: 'Analyst',
    colAction: 'Action',
    colRating: 'Rating',
    colPriorTarget: 'Prior Target',
    colNewTarget: 'New Target',
    colImpliedSpread: 'Implied Spread',

    // Screener Page
    screenerTitle: 'Screening & Opportunity Discovery Engine',
    screenerSub:
      'Filter equities across real-time target spreads, analyst coverage depth, valuation multiples, and revision triggers.',
    presetDeepValue: 'Deep Target Discount (≥15% · Fwd P/E ≤35)',
    presetSwing: 'Bullish + 7d Upward Revisions',
    presetOvervalued: 'Trading Above Consensus (<-5%)',
    reset: 'Reset',
    filterKeyword: 'Keyword / Symbol',
    filterKeywordPh: 'e.g. NVDA, Semi, Cloud',
    filterMinSpread: 'Min Mean Spread (%)',
    filterMaxSpread: 'Max Mean Spread (%)',
    filterMinAnalysts: 'Min Covering Analysts',
    filterMaxPe: 'Max Forward P/E',
    filterMinMcap: 'Min Market Cap ($B)',
    filterMinDiv: 'Min Dividend Yield (%)',
    filterTrend: 'Technical Trend (1D)',
    anyOrientation: 'Any Orientation',
    filterRevWindow: 'Revision Window',
    last7d: 'Last 7 Days',
    last14d: 'Last 14 Days',
    last30d: 'Last 30 Days',
    filterRevTrigger: 'Revision Trigger',
    anyRevision: 'Any Revision Activity',
    upRevisions: 'Upward Target Revisions',
    downRevisions: 'Downward Target Revisions',
    consensusRating: 'Consensus Rating',
    sectorLabel: 'Sector',
    matchingEquities: 'Matching Equities',
    screenerClickHint: 'Click any row to open full real-time spread gauge, chart, and AI synthesis',
    queryTime: 'Query',
    executingScreen: 'Executing multi-factor screen...',
    noScreenMatches: 'No equities match the active filter combination. Adjust thresholds or click Reset.',
    colSymbolCompany: 'Symbol / Company',
    colSector: 'Sector',
    colSpotPrice: 'Spot Price',
    col1dChg: '1D CHG',
    colMeanTarget: 'Mean Target',
    colSpreadPct: 'SPREAD %',
    colConsensus: 'Consensus',
    colFwdPe: 'FWD P/E',
    colRsi14: 'RSI(14)',
    colTrend: 'Trend',
    colMktCap: 'MKT CAP',

    // Watchlists & Alerts Page
    watchlistsTitle: 'Custom Watchlists & Smart Alert Engine',
    watchlistsSub:
      'Organize holdings, swing setups, and sector baskets alongside real-time tick-evaluated threshold and analyst revision triggers.',
    newWatchlistPh: 'New watchlist name...',
    watchlistSymbolsPh: 'Symbols (e.g. NVDA, COIN, AAPL)',
    createList: 'Save Watchlist',
    savingWatchlist: 'Saving...',
    savedToDbToast: 'Saved to database',
    dbStorageLabel: 'DB Storage',
    dbBackendPostgres: 'PostgreSQL DB',
    dbBackendSqliteLocal: 'SQLite DB (Persistent)',
    dbBackendSqliteTmp: 'Browser Cookie + /tmp (connect Postgres for Cloud DB)',
    addCustomTickerPh: 'Or type any ticker (e.g. COIN)',
    loadingTickerData: 'Loading live quote...',
    createNewWatchlistHeading: 'Or create & save a new watchlist to DB',
    addSymbol: 'Add Symbol',
    colSymbol: 'Symbol',
    colLiveSpot: 'Live Spot',
    col1dChange: '1D Change',
    colMeanSpread: 'Mean Spread',
    colActionCol: 'Action',
    smartAlertRules: 'Smart Alert Rules',
    smartAlertRulesSub: 'Evaluated on every incoming price tick and institutional analyst revision',
    conditionLabel: 'Condition',
    thresholdLabel: 'Threshold',
    armRule: 'Arm Rule',
    armedListening: 'Armed & listening',
    lastFired: 'Last fired',
    active: 'Active',
    paused: 'Paused',
    liveAlertFeed: 'Live Triggered Alert Feed',
    liveAlertFeedSub: 'Multi-channel dispatch log (WebSocket, APNs/FCM push, webhook, daily email)',
    markAllRead: 'Mark All Read',
    noAlertsYet: 'No alert thresholds breached yet. Live ticks are continuously evaluated against armed rules.',
    dispatchedVia: 'Dispatched via',
    spreadWord: 'Spread',

    // System & Audit Page
    systemTitle: 'Pipeline Telemetry, Resilience & AI Compliance Audit',
    systemSub:
      'Real-time operational observability, ingestion circuit breaker failover simulation, multi-tier cache stats, and immutable AI synthesis audit logs.',
    slaLatency: 'Tick-to-Client Latency (SLA <1000ms)',
    circuitLabel: 'Circuit',
    ticksProcessed: 'Ticks & Alerts Processed',
    alertChecks: 'alert checks',
    wsClients: 'WS clients',
    cacheHitRate: 'Tier-2 Cache Hit Rate (Redis Layer)',
    activeDataMode: 'Active Data Mode & Delay',
    uptime: 'Uptime',
    circuitBreakerTitle: 'Ingestion Circuit Breaker & Graceful Degradation',
    circuitBreakerSub: 'Test automatic failover behaviors defined in Section 4 of the Technical Architecture Specification',
    primaryWsCard: 'Primary WebSocket Stream',
    primaryWsDesc: 'Sub-second multiplexed WebSocket tick delivery with <150ms latency and live spread recomputation.',
    restFallbackCard: '1-Second REST Poller Fallback',
    restFallbackDesc: 'Simulates primary WebSocket latency breach (>1,500ms), failing over automatically to secondary REST polling.',
    delayedCard: '15-Minute Delayed Fallback',
    delayedDescPrefix: 'Attaches',
    delayedDescSuffix: 'and renders persistent warning badges across the UI.',
    activeMode: 'Active Mode',
    switchToLive: 'Switch to Live WS',
    simulateRest: 'Simulate REST Failover',
    simulateDelayed: 'Simulate 15m Delayed Mode',
    auditTrailTitle: 'Immutable AI Synthesis Compliance Audit Trail',
    auditTrailSub:
      'Archived prompt parameters, underlying indicator snapshots, guardrails status, and SHA-256 input fingerprints (5-year compliance schema)',
    refreshLedger: 'Refresh Ledger',
    colTimestamp: 'Timestamp',
    colHash: 'SHA-256 Fingerprint',
    colProvider: 'Provider',
    colGuardrails: 'Guardrails',
    colLatency: 'Latency',
    colOutputExcerpt: 'Synthesized Output Excerpt',
    passed: 'PASSED',
    blocked: 'BLOCKED',

    // Navigation & Auth
    navPortfolio: 'Portfolio & P/L',
    navPortfolioShort: 'Portfolio',
    navManager: 'Manager Console',
    navManagerShort: 'Manager',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    signedInAs: 'Signed in as',
    managerRoleBadge: 'MANAGER',
    userRoleBadge: 'USER',

    // Login Page
    loginTitle: 'Sign in to Meridian',
    loginSub: 'Sync your personal portfolio positions, live P/L, and custom watchlists across sessions.',
    continueWithGoogle: 'Continue with Google',
    googleOAuthReady: 'Google OAuth 2.0 Connected',
    googleSetupNoticeTitle: 'Google OAuth Setup Required on Vercel',
    googleSetupNoticeBody:
      'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Environment Variables (and add /api/auth/google/callback as an Authorized Redirect URI in Google Cloud Console) to enable live Google Sign-In.',
    previewSignInHeading: 'Preview / Local Sign-In (until Google OAuth env vars are set)',
    emailLabel: 'Email Address',
    displayNameLabel: 'Display Name (optional)',
    signInPreviewBtn: 'Sign In',
    alreadySignedIn: 'You are signed in as',
    goToPortfolio: 'Open Portfolio & P/L',
    goToManager: 'Open Manager Console',

    // Portfolio Page
    portfolioTitle: 'Portfolio & Live P/L Position Tracker',
    portfolioSub:
      'Track your shares, average buy price, live unrealized P/L, allocation weights, and projected portfolio value at Wall Street Mean Targets.',
    signInPortfolioBanner:
      'Sign in with Google to tie your portfolio positions permanently to your personal account.',
    totalMarketValue: 'Total Market Value',
    costBasisLabel: 'Cost Basis',
    unrealizedPl: 'Unrealized P/L',
    projectedAtTarget: 'Projected at Mean Target',
    impliedUpside: 'Implied Upside',
    holdingsConcentration: 'Holdings & Top Weight',
    positionsWord: 'positions',
    topHoldingWord: 'Top',
    allocationTitle: 'Portfolio Weight Allocation',
    addPositionTitle: 'Add / Update Position',
    sharesLabel: 'Shares',
    avgBuyPriceLabel: 'Avg Buy Price ($)',
    notesLabel: 'Notes (optional)',
    savePositionBtn: 'Save Position',
    positionSavedToast: 'Position saved to DB',
    colShares: 'Shares',
    colAvgCost: 'Avg Cost',
    colMarketValue: 'Market Value',
    colUnrealizedPl: 'Unrealized P/L',
    colWeight: 'Weight %',
    colProjectedTarget: 'At Mean Target',
    emptyPortfolio: 'No holdings added yet. Enter a ticker, shares, and average buy price above to start tracking live P/L.',
    editPosition: 'Edit',
    saveChanges: 'Save',

    // Manager Page (orelz16@gmail.com)
    managerTitle: 'Manager Control Center',
    managerSub: 'Restricted executive overview of all registered Meridian users, their stock holdings, P/L, and watchlists.',
    managerAccessDeniedTitle: 'Manager Access Restricted',
    managerAccessDeniedBody: 'This page is restricted exclusively to the authorized manager account (orelz16@gmail.com).',
    statTotalUsers: 'Registered Users',
    statActive24h: 'active last 24h',
    statTrackedAum: 'Total Tracked AUM',
    statCombinedPl: 'Combined P/L',
    statOpenPositions: 'Total Open Positions',
    statUniqueTickers: 'unique tickers',
    statProjectedAum: 'Projected AUM at Targets',
    statUserWatchlists: 'user watchlists',
    topStocksTitle: 'Most Held & Watched Stocks Across Users',
    colHolders: 'Holders',
    colWatchers: 'Watchers',
    colTotalShares: 'Total Shares',
    colCombinedValue: 'Combined Value',
    usersDirectoryTitle: 'Registered Users & Portfolio Inspector',
    searchUsersPh: 'Search user by email or name...',
    exportCsvBtn: 'Export CSV',
    colUser: 'User',
    colRole: 'Role / Auth',
    colLastLogin: 'Last Login',
    colHoldings: 'Holdings',
    colPortfolioVal: 'Portfolio Value',
    colUserPl: 'Total P/L',
    colWatchlistsCount: 'Watchlists',
    inspectUserTitle: 'Portfolio & Watchlists for',
    noUserPositions: 'This user has not added portfolio positions yet.',
    noUserWatchlists: 'No custom watchlists recorded for this user yet.',
    clickUserHint: 'Click any user row to inspect their exact stock holdings and watchlists.',

    // Weighted Analyst Targets & Generic Market Confidence Engine
    weightedEngineTitle: 'Weighted Analyst Targets & Market Confidence Engine',
    weightedEngineSub: 'Accuracy-weighted 12-month target (Bayesian shrinkage + time decay) paired with collective market confidence',
    weightedTargetLabel: 'Weighted Price Target',
    weightedMedianLabel: 'Weighted Median Target',
    simpleConsensusAvg: 'Simple Consensus Avg',
    qualitySpreadBadge: 'Quality Spread',
    aboveSimpleAvg: 'above simple avg',
    belowSimpleAvg: 'below simple avg',
    marketConfidenceTitle: 'Generic Market Confidence',
    confDirectional: 'Directional Consensus (45%)',
    confAgreement: 'Target Agreement / 1-CV (30%)',
    confCoverage: 'Coverage Depth (25%)',
    lowCoverageWarn: 'Low Analyst Coverage (<3)',
    unifiedRangeTitle: 'Unified Target Range & Smart-Money Alignment',
    tuningDrawerBtn: 'Tuning Controls',
    runEvalSyncBtn: 'Sync & Evaluate 12m',
    tuningWindowLabel: 'Active Forecast Window',
    tuningAlphaLabel: 'Sharpness (α)',
    tuningMinForecastsLabel: 'Min Evaluated Forecasts (n)',
    tuningAggLabel: 'Aggregation',
    tuningAggMean: 'Weighted Mean',
    tuningAggMedian: 'Weighted Median',
    tuningWinsorize: 'Winsorize Outliers (±2.5σ)',
    tuningEarningsPenalty: 'Pre-Earnings Penalty (×0.6)',
    tuningAlphaHint: '0 = Equal Avg · 2 = Default · 3 = Elite Only',
    signalStrongTitle: 'Strong Quality Consensus',
    signalStrongDesc: 'Full alignment between broad market depth and the highest-accuracy analysts.',
    signalContrarianTitle: 'Positive Contrarian Signal',
    signalContrarianDesc: 'The broader market is hesitant or divided, while top-accuracy analysts see meaningful upside.',
    signalTrapTitle: 'Optimism Trap (Warning)',
    signalTrapDesc: 'Market consensus is highly bullish, but historically accurate analysts are notably more cautious.',
    signalWeakTitle: 'Consensus Weakness',
    signalWeakDesc: 'Broad negative sentiment with little backing from high-accuracy analysts.',
    signalNeutralTitle: 'Balanced Consensus',
    signalNeutralDesc: 'Weighted targets and collective market confidence are broadly aligned without extreme divergence.',
    analystBreakdownTitle: 'Analyst Accuracy & Weight Breakdown',
    filterAllRatings: 'All Ratings',
    hidePreEarnings: 'Hide Pre-Earnings',
    preEarningsTag: 'Pre-Earnings',
    colHistoricalAcc: 'Accuracy (Adj.)',
    colEvalCount: 'Forecasts (n)',
    colOptimismBias: 'Avg Bias',
    colActualWeight: 'Weight %',
    optimismBiasHint: 'Avg target overshoot vs. 12m actual price',
    snapshotTrendTitle: '14-Day Weighted vs. Simple Target Trend (DB Snapshots)',

    // Daily Dual-Vector Stock Radar & Risk / Institutional Engine
    navRadar: 'Daily Radar',
    navRadarShort: 'Radar',
    radarTitle: 'Daily Dual-Vector Stock Radar',
    radarSubtitle: 'Automated Long / Short entry scanner with MA 150/200 & Bollinger gates, 4-factor weighted scoring (40/30/20/10), Institutional Flow & Market Breadth.',
    radarVectorLong: 'Long Vector (Buy)',
    radarVectorShort: 'Short Vector (Sell)',
    radarVectorWatchlist: 'My Watchlist',
    radarHorizonDaily: 'Daily',
    radarHorizonWeekly: 'Weekly',
    radarHorizonMonthly: 'Monthly',
    radarRunScanNow: 'Run Daily Scan',
    radarScanning: 'Scanning...',
    radarKpiLongBuys: 'Long Buy Signals',
    radarKpiShortSells: 'Short Sell Signals',
    radarKpiStatusChanged: 'Status Changes (24h)',
    radarKpiGuardrails: 'Guardrail / Earnings Alerts',
    radarCalibrationTitle: 'Live What-If Weight & Gate Calibration',
    radarOpenFiltersMobile: 'Filters & Weights',
    radarApplyFilters: 'Apply Filters',
    radarSaveConfig: 'Save Config',
    radarConfigSaved: 'Calibration saved to DB',
    radarTargetSource: 'Analyst Target Source',
    radarTargetWeighted: 'Weighted Target',
    radarTargetConsensus: 'Consensus Mean',
    radarWeightTarget: 'Analyst Target',
    radarWeightRsi: 'RSI (14)',
    radarWeightVol: 'Volatility (ATR/σ)',
    radarWeightNews: 'News Sentiment',
    radarPresets: 'Weight Presets',
    radarPresetBalanced: 'Balanced (40/30/20/10)',
    radarPresetMomentum: 'Momentum (25/45/20/10)',
    radarPresetValue: 'Target Value (55/20/15/10)',
    radarPresetLowVol: 'Low-Vol (35/25/30/10)',
    radarGatesTitle: 'Threshold Gates (Outside Weights)',
    radarGateMa200: 'MA 200 Gate',
    radarGateMa150: 'MA 150 Gate',
    radarGateBollinger: 'Bollinger (20,2) Gate',
    radarConfirmTitle: 'Institutional & Breadth Confirmation',
    radarInstFilter: 'Institutional Flow Filter',
    radarBreadthFilter: 'Market Breadth Filter',
    radarModeAdvisory: 'Advisory Only',
    radarModeStrict: 'Strict Guardrail',
    radarActionBuy: 'BUY',
    radarActionHold: 'HOLD',
    radarActionSell: 'SELL',
    radarShortSell: 'SHORT',
    radarShortWatch: 'SHORT WATCH',
    radarShortClose: 'NO SHORT / CLOSE',
    radarInstAccum: 'Accumulation',
    radarInstDist: 'Distribution',
    radarInstNeutral: 'Neutral',
    breadthTitle: 'Market Breadth Health',
    breadthRiskOn: 'RISK ON',
    breadthNeutral: 'NEUTRAL / SELECTIVE',
    breadthRiskOff: 'RISK OFF / NARROW',
    breadthAdvDec: 'Adv / Dec',
    breadthAbove50: '> MA 50',
    breadthAbove200: '> MA 200',
    breadthUpDownVol: 'Up/Dn Vol',
    breadthDivergenceWarn: 'Bearish Breadth Divergence',
    urgentActionsTitle: 'Portfolio Urgent Actions',
    confirmStopUpgradeBtn: 'Confirm Stop Upgrade',
    drawerTabOverview: 'Score & Gates',
    drawerTabChart: '30d Technical',
    drawerTabFlow: 'Institutional Flow',
    drawerTabRisk: 'Risk & Stop-Loss',
    noTakeProfitNote: 'Let Winners Run — No Fixed Take-Profit: Analyst target is used strictly for Risk/Reward entry evaluation. Exits are managed dynamically via Trailing Stop-Loss.',
    riskCalcTitle: 'Dynamic Trailing Stop-Loss & Risk/Reward Calculator',
    riskStopModeAtr: 'ATR Chandelier',
    riskStopModeFixed: 'Fixed % Trail',
    riskStopModeTiers: 'Profit Tiers (Auto-BE)',
    riskInitialStop: 'Initial Stop-Loss',
    riskRecStop: 'Recommended Trailing Stop',
    riskLockedProfit: 'Locked Profit',
    riskRewardLbl: 'Risk / Reward vs Target',
    riskOpenPosition: 'Open Position in Portfolio',
    riskAddWatchlist: 'Add to Watchlist',
    portfolioVectorLong: 'LONG',
    portfolioVectorShort: 'SHORT',
    portfolioStopCol: 'Active / Rec Stop',
    portfolioUpgradeStopTo: 'Upgrade Stop to',
    portfolioSectorRiskTitle: 'Sector Exposure & 60-Day Correlation Risk',
    portfolioConcentrationWarn: 'Sector Concentration Alert (>30% cap)',
    portfolioCorrelationWarn: 'High 60d Correlation Alert (r > 0.80)',
    premiumMonitorTitle: 'Background Portfolio Monitoring & Push Alerts',
    premiumBadge: 'PREMIUM',
    premiumStandardBadge: 'STANDARD',
    premiumActiveStatus: 'Background Monitor Active',
    premiumRunSweep: 'Run Monitor Sweep Now',
    premiumUpgradeBtn: 'Activate Premium Monitor',
    premiumDowngradeBtn: 'Switch to Standard',
    premiumEnablePush: 'Enable Web Push',
    premiumPushActive: 'Push Armed',
    notificationsTitle: 'Monitor & Stop-Loss Push Alerts',
    notificationsEmpty: 'No background monitor notifications yet. Activate Premium monitoring and run a sweep.',
    notificationsMarkAllRead: 'Mark All Read',
  },
  he: {
    brand: 'MERIDIAN',
    searchPlaceholder: 'חיפוש סימול, חברה או סקטור...',
    noMatches: 'לא נמצאו מניות תואמות בכיסוי המערכת.',
    analysts: 'אנליסטים',
    vsTgt: 'מול יעד',
    workspace: 'סביבת עבודה',
    navTerminal: 'טרמינל ניתוח',
    navScreener: 'סורק הזדמנויות',
    navWatchlists: 'רשימות מעקב והתראות',
    navSystem: 'צנרת נתונים וביקורת',
    liveWatchlistStrip: 'רשימת מעקב חיה',
    feedSync: 'סנכרון נתונים',
    connecting: 'מתחבר',
    reconnecting: 'מתחבר מחדש...',
    liveWs: 'חי',
    restPoll: 'גיבוי REST',
    delayedFeed: 'עיכוב 15 דק׳',
    lookupTicker: 'טען סימול חי',
    refreshNow: 'רענן נתונים חיים',
    navTerminalShort: 'טרמינל',
    navScreenerShort: 'סורק',
    navWatchlistsShort: 'מעקב',
    navSystemShort: 'מערכת',
    watchlistsDrawerTitle: 'רשימות מעקב',
    degradedDelayedTitle: 'הזנה משובשת — מצב עיכוב של 15 דקות פעיל',
    degradedDelayedBody: 'ערוץ ה-WebSocket הראשי אינו זמין; הציטוטים משקפים מחירים בעיכוב של 15 דקות.',
    degradedRestTitle: 'מפסק פחת חצי-פתוח — גיבוי REST כל שנייה',
    degradedRestBody: 'שיהוי ה-WebSocket הראשי חרג מ-1,500 מ״ש; המערכת עברה לתשאול REST משני.',
    restoreLiveWs: 'שחזר שידור חי',
    disclaimer:
      'למטרות מידע ומחקר בלבד. אינו מהווה ייעוץ השקעות, ייעוץ פיננסי או המלצת מסחר. ביצועי עבר ותחזיות קונצנזוס אנליסטים אינם מעידים על תוצאות עתידיות.',
    smartAlertToast: 'התראה חכמה',
    channels: 'ערוצים',

    // Terminal Hero & Modals
    mktCap: 'שווי שוק',
    vol: 'מחזור',
    bid: 'קנייה',
    ask: 'מכירה',
    tick: 'עדכון',
    watchlistBtn: 'רשימת מעקב',
    setAlertBtn: 'הגדר התראה',
    loadingFeed: 'טוען נתוני שוק ואינדיקטורים טכניים עבור',
    symbolNotFound: 'הסימול לא נמצא',
    symbolNotFoundBody:
      'אינו מופיע ביקום הסיקור הנוכחי. השתמש בשורת החיפוש העליונה (/) לבחירת מניה.',
    assignWatchlists: 'שיוך לרשימות מעקב',
    close: 'סגור',
    add: '+ הוסף',
    createSmartAlert: 'יצירת התראה חכמה',
    triggerCondition: 'תנאי הפעלה',
    thresholdValue: 'ערך סף',
    cancel: 'ביטול',
    armSmartAlert: 'הפעל התראה חכמה',
    alertArmedPrefix: 'התראה חכמה הופעלה עבור',

    // Spread Gauge
    spreadDashboardTitle: 'לוח פער מחיר מול יעד אנליסטים',
    spreadDashboardSub: 'פער תמחור בזמן אמת מול',
    coveringAnalystsSuffix: 'אנליסטים מוסדיים בוול סטריט',
    zoneUpside: 'פוטנציאל עלייה',
    zoneOvervalued: 'נסחר מעל היעד',
    zoneFair: 'קרוב לשווי הוגן',
    meanTargetSpread: 'פער למחיר יעד ממוצע',
    tipMeanSpread:
      'משווה את מחיר המניה הנוכחי למחיר היעד הממוצע של אנליסטים בוול סטריט. הערך העליון (%) הוא השינוי המשתמע באחוזים, והערך התחתון ($) הוא הפער המדויק בדולרים למניה.',
    highTargetHeadroom: 'פוטנציאל ליעד עליון',
    tipHighHeadroom:
      'העלייה או הירידה המשתמעת מהמחיר הנוכחי ועד למחיר היעד הגבוה ביותר בוול סטריט.',
    lowTargetFloor: 'רצפת יעד תחתון',
    tipLowFloor:
      'המרחק מהמחיר הנוכחי ועד למחיר היעד הנמוך ביותר של האנליסטים (תרחיש שמרני).',
    medianDispersion: 'חציון / סטיית תקן',
    tipMedianDispersion:
      'מחיר היעד החציוני וסטיית התקן (σ) בין תחזיות האנליסטים, המשקפים את מידת הפיזור בהערכות.',
    toWord: 'לעבר',
    streetHigh: 'יעד עליון',
    streetLow: 'יעד תחתון',
    meanWord: 'ממוצע',
    spotWord: 'מחיר שוק',
    lowTargetLbl: 'יעד תחתון',
    medianLbl: 'חציון',
    highTargetLbl: 'יעד עליון',
    institutionalCoverageTitle: 'הקשר וכיסוי מוסדי',
    consensusUpdated: 'קונצנזוס עודכן',
    coveringAnalysts: 'אנליסטים מסקרים',
    strBuyShort: 'קנייה חזקה',
    buyShort: 'קנייה',
    holdShort: 'החזק',
    underperfShort: 'תשואת חסר',
    sellShort: 'מכירה',
    revisions30d: 'עדכוני יעדים (30 יום)',
    notesWord: 'סקירות',
    trend7d: 'מגמת 7 ימים',

    // Price Chart
    marketStructureTitle: 'מבנה מחיר ויעדי אנליסטים',
    overlayMeanTarget: 'יעד ממוצע',
    overlayEma: 'EMA 9 / 21',
    overlaySma: 'SMA 50',
    overlayBB: 'בולינגר (20,2)',
    overlayPivots: 'תמיכה / התנגדות',

    // Technical Module
    technicalTitle: 'ניתוח טכני תמציתי',
    rsiLabel: 'מדד עוצמה יחסית RSI (14)',
    rsiOversoldAxis: '0 מכירת יתר (30)',
    rsiNeutralAxis: 'ניטרלי (50)',
    rsiOverboughtAxis: 'קניית יתר (70) 100',
    macdLabel: 'MACD (12, 26, 9)',
    sigShort: 'איתות',
    rvolLabel: 'מחזור יחסי (RVOL)',
    bollingerLabel: 'רצועות בולינגר (20, 2σ)',
    primarySupport: 'תמיכה ראשית (30 יום)',
    primaryResistance: 'התנגדות ראשית',
    movingAverages: 'ממוצעים נעים',
    aiTechnicalSynthesis: 'סינתזת AI טכנית',

    // Fundamental Module
    fundamentalTitle: 'בריאות פונדמנטלית תמציתית',
    lastFiling: 'דוח 10-Q/10-K אחרון',
    cacheTtl: 'תוקף מטמון',
    gradeLabel: 'ציון',
    peLabel: 'מכפיל רווח נוכחי / עתידי',
    psEvLabel: 'P/S · EV/EBITDA',
    divYield: 'תשואת דיבידנד',
    yoyRevGrowth: 'צמיחת הכנסות שנתית',
    qoqEps: 'רווח למניה רבעוני',
    netDebtEquity: 'חוב נטו / הון עצמי',
    currentRatio: 'יחס שוטף',
    ocfFcfLabel: 'תזרים תפעולי · תשואת FCF',
    fcfYield: 'תשואת FCF',
    grossOpMargin: 'רווחיות גולמית / תפעולית',
    opMargin: 'שולי תפעול',
    catalystLog: 'יומן קטליזטורים ודוחות',
    nextReport: 'דוח הבא',
    epsWord: 'רווח למניה',
    revWord: 'הכנסות',
    vsWord: 'מול צפי',
    operationalStrengths: 'חוזקות תפעוליות',
    materialRiskFlags: 'דגלי סיכון מהותיים',
    aiFundamentalSynthesis: 'סינתזת AI פונדמנטלית',
    guardrailsLabel: 'בקרת ציות',
    verified: 'מאומת',
    fallback: 'גיבוי',

    // Analyst Coverage Table
    coverageLedgerTitle: 'כיסוי אנליסטים מוסדיים והיסטוריית עדכונים',
    coverageLedgerSub: 'איסוף מתוזמן כל 15 דקות של סקירות ועדכוני יעדים מגופי מחקר עבור',
    recentNotes: 'סקירות אחרונות',
    colPublished: 'תאריך',
    colFirm: 'גוף מחקר',
    colAnalyst: 'אנליסט',
    colAction: 'פעולה',
    colRating: 'דירוג',
    colPriorTarget: 'יעד קודם',
    colNewTarget: 'יעד חדש',
    colImpliedSpread: 'פער משתמע',

    // Screener Page
    screenerTitle: 'מנוע סריקה וגילוי הזדמנויות',
    screenerSub:
      'סינון מניות לפי פער למחיר יעד בזמן אמת, עומק כיסוי אנליסטים, מכפילי שווי וטריגרים של עדכוני יעדים.',
    presetDeepValue: 'הנחה עמוקה ליעד (≥15% · מכפיל עתידי ≤35)',
    presetSwing: 'מגמה שורית + העלאות יעד (7 ימים)',
    presetOvervalued: 'נסחר מעל קונצנזוס (<-5%)',
    reset: 'איפוס',
    filterKeyword: 'חיפוש / סימול',
    filterKeywordPh: 'לדוגמה NVDA, Semi, Cloud',
    filterMinSpread: 'פער מינימלי לממוצע (%)',
    filterMaxSpread: 'פער מקסימלי לממוצע (%)',
    filterMinAnalysts: 'מינימום אנליסטים',
    filterMaxPe: 'מכפיל רווח עתידי מקס׳',
    filterMinMcap: 'שווי שוק מינימלי ($B)',
    filterMinDiv: 'תשואת דיבידנד מינ׳ (%)',
    filterTrend: 'מגמה טכנית (1D)',
    anyOrientation: 'כל כיוון מגמה',
    filterRevWindow: 'חלון עדכונים',
    last7d: '7 ימים אחרונים',
    last14d: '14 ימים אחרונים',
    last30d: '30 ימים אחרונים',
    filterRevTrigger: 'טריגר עדכון יעד',
    anyRevision: 'כל פעילות עדכון',
    upRevisions: 'העלאות מחיר יעד',
    downRevisions: 'הורדות מחיר יעד',
    consensusRating: 'דירוג קונצנזוס',
    sectorLabel: 'סקטור',
    matchingEquities: 'מניות תואמות',
    screenerClickHint: 'לחץ על כל שורה לפתיחת לוח הפער המלא, הגרף וסינתזת ה-AI',
    queryTime: 'שאילתה',
    executingScreen: 'מבצע סריקה רב-ממדית...',
    noScreenMatches: 'אין מניות התואמות לסינון הנוכחי. התאם את הספים או לחץ על איפוס.',
    colSymbolCompany: 'סימול / חברה',
    colSector: 'סקטור',
    colSpotPrice: 'מחיר שוק',
    col1dChg: 'שינוי יומי',
    colMeanTarget: 'יעד ממוצע',
    colSpreadPct: 'פער %',
    colConsensus: 'קונצנזוס',
    colFwdPe: 'מכפיל עתידי',
    colRsi14: 'RSI(14)',
    colTrend: 'מגמה',
    colMktCap: 'שווי שוק',

    // Watchlists & Alerts Page
    watchlistsTitle: 'רשימות מעקב מותאמות ומנוע התראות חכמות',
    watchlistsSub:
      'ניהול אחזקות, תצורות סווינג וסלי סקטורים לצד חוקי סף והתראות עדכוני אנליסטים בזמן אמת.',
    newWatchlistPh: 'שם רשימת מעקב חדשה...',
    watchlistSymbolsPh: 'סימולים (לדוגמה NVDA, COIN, AAPL)',
    createList: 'שמור רשימה',
    savingWatchlist: 'שומר...',
    savedToDbToast: 'נשמר במסד הנתונים',
    dbStorageLabel: 'מסד נתונים',
    dbBackendPostgres: 'מסד נתונים PostgreSQL',
    dbBackendSqliteLocal: 'מסד נתונים SQLite (קבוע)',
    dbBackendSqliteTmp: 'שמירת דפדפן + /tmp (חבר Postgres למסד נתונים בענן)',
    addCustomTickerPh: 'או הקלד סימול (לדוגמה COIN)',
    loadingTickerData: 'טוען נתונים חיים...',
    createNewWatchlistHeading: 'או צור ושמור רשימת מעקב חדשה במסד הנתונים',
    addSymbol: 'הוסף סימול',
    colSymbol: 'סימול',
    colLiveSpot: 'מחיר חי',
    col1dChange: 'שינוי יומי',
    colMeanSpread: 'פער לממוצע',
    colActionCol: 'פעולה',
    smartAlertRules: 'חוקי התראה חכמים',
    smartAlertRulesSub: 'נבדקים בכל טיק מחיר נכנס ובכל פרסום עדכון אנליסטים',
    conditionLabel: 'תנאי',
    thresholdLabel: 'ערך סף',
    armRule: 'הפעל חוק',
    armedListening: 'פעיל ומאזין',
    lastFired: 'הופעל לאחרונה',
    active: 'פעיל',
    paused: 'מושהה',
    liveAlertFeed: 'יומן התראות שהופעלו בזמן אמת',
    liveAlertFeedSub: 'פיזור רב-ערוצי (WebSocket, התראות Push, Webhook ודוא״ל יומי)',
    markAllRead: 'סמן הכל כנקרא',
    noAlertsYet: 'טרם נחצו ספי התראה. השידור החי נבדק ברציפות מול החוקים הפעילים.',
    dispatchedVia: 'נשלח דרך',
    spreadWord: 'פער',

    // System & Audit Page
    systemTitle: 'טלמטריית צנרת נתונים, עמידות וביקורת ציות AI',
    systemSub:
      'ניטור תפעולי בזמן אמת, סימולציית מפסק פחת וגיבויים, מדדי מטמון רב-שכבתי ויומן ביקורת AI בלתי ניתן לשינוי.',
    slaLatency: 'שיהוי טיק ללקוח (SLA <1000ms)',
    circuitLabel: 'מפסק',
    ticksProcessed: 'טיקים והתראות שעובדו',
    alertChecks: 'בדיקות התראה',
    wsClients: 'לקוחות מחוברים',
    cacheHitRate: 'אחוז פגיעה במטמון (שכבת Redis)',
    activeDataMode: 'מצב הזנה פעיל ועיכוב',
    uptime: 'זמן פעילות',
    circuitBreakerTitle: 'מפסק פחת קליטה והתדרדרות מבוקרת',
    circuitBreakerSub: 'בדיקת מנגנוני Failover אוטומטיים לפי סעיף 4 באפיון הארכיטקטורה הטכנית',
    primaryWsCard: 'זרם WebSocket ראשי',
    primaryWsDesc: 'אספקת ציטוטים תת-שנייתית בשיהוי <150ms עם חישוב פערים בזמן אמת.',
    restFallbackCard: 'גיבוי REST כל שנייה',
    restFallbackDesc: 'מדמה חריגת שיהוי (>1,500ms) ומעבר אוטומטי לתשאול REST משני.',
    delayedCard: 'גיבוי בעיכוב של 15 דקות',
    delayedDescPrefix: 'מצרף דגל',
    delayedDescSuffix: 'ומציג באנר אזהרה קבוע בכל מסכי המערכת.',
    activeMode: 'מצב פעיל',
    switchToLive: 'עבור לשידור חי',
    simulateRest: 'הדמה מעבר ל-REST',
    simulateDelayed: 'הדמה עיכוב 15 דקות',
    auditTrailTitle: 'יומן ביקורת ציות AI בלתי ניתן לשינוי',
    auditTrailSub:
      'ארכיון פרמטרי פרומפט, אינדיקטורים, סטטוס בקרות ציות וחתימות SHA-256 (שמירה רגולטורית ל-5 שנים)',
    refreshLedger: 'רענן יומן',
    colTimestamp: 'חותמת זמן',
    colHash: 'חתימת SHA-256',
    colProvider: 'ספק',
    colGuardrails: 'בקרות ציות',
    colLatency: 'שיהוי',
    colOutputExcerpt: 'תקציר פלט מסונתז',
    passed: 'עבר',
    blocked: 'נחסם',

    // Navigation & Auth
    navPortfolio: 'תיק השקעות ורווח/הפסד',
    navPortfolioShort: 'תיק',
    navManager: 'ניהול מערכת',
    navManagerShort: 'מנהל',
    signIn: 'התחברות',
    signOut: 'התנתקות',
    signedInAs: 'מחובר בתור',
    managerRoleBadge: 'מנהל',
    userRoleBadge: 'משתמש',

    // Login Page
    loginTitle: 'התחברות ל-Meridian',
    loginSub: 'סנכרן את תיק ההשקעות האישי שלך, רווח/הפסד חי ורשימות המעקב בין הפעלות.',
    continueWithGoogle: 'המשך באמצעות חשבון Google',
    googleOAuthReady: 'חיבור Google OAuth 2.0 פעיל',
    googleSetupNoticeTitle: 'נדרשת הגדרת Google OAuth ב-Vercel',
    googleSetupNoticeBody:
      'הגדר את GOOGLE_CLIENT_ID ו-GOOGLE_CLIENT_SECRET במשתני הסביבה ב-Vercel (והוסף את /api/auth/google/callback כ-Authorized Redirect URI ב-Google Cloud Console) להפעלת התחברות Google חיה.',
    previewSignInHeading: 'התחברות מקומית / תצוגה מקדימה (עד להגדרת מפתחות Google OAuth)',
    emailLabel: 'כתובת אימייל',
    displayNameLabel: 'שם תצוגה (אופציונלי)',
    signInPreviewBtn: 'התחבר',
    alreadySignedIn: 'אתה מחובר כעת בתור',
    goToPortfolio: 'פתח תיק השקעות',
    goToManager: 'פתח מסך מנהל',

    // Portfolio Page
    portfolioTitle: 'מעקב תיק השקעות ורווח/הפסד חי',
    portfolioSub:
      'עקוב אחר כמות מניות, מחיר קנייה ממוצע, רווח/הפסד לא ממומש בזמן אמת, משקלי אחזקה ושווי חזוי לפי מחירי היעד של האנליסטים.',
    signInPortfolioBanner:
      'התחבר עם חשבון Google כדי לשמור את אחזקות התיק שלך באופן קבוע בחשבון האישי שלך.',
    totalMarketValue: 'שווי תיק כולל',
    costBasisLabel: 'עלות השקעה',
    unrealizedPl: 'רווח / הפסד לא ממומש',
    projectedAtTarget: 'שווי חזוי ביעד ממוצע',
    impliedUpside: 'אפסייד משתמע',
    holdingsConcentration: 'אחזקות ומשקל שיא',
    positionsWord: 'אחזקות',
    topHoldingWord: 'מובילה',
    allocationTitle: 'התפלגות משקלים בתיק',
    addPositionTitle: 'הוספה / עדכון אחזקה',
    sharesLabel: 'כמות מניות',
    avgBuyPriceLabel: 'מחיר קנייה ממוצע ($)',
    notesLabel: 'הערות (אופציונלי)',
    savePositionBtn: 'שמור אחזקה',
    positionSavedToast: 'האחזקה נשמרה במסד הנתונים',
    colShares: 'מניות',
    colAvgCost: 'מחיר קנייה',
    colMarketValue: 'שווי שוק',
    colUnrealizedPl: 'רווח/הפסד',
    colWeight: 'משקל %',
    colProjectedTarget: 'ביעד ממוצע',
    emptyPortfolio: 'טרם נוספו אחזקות לתיק. הזן סימול, כמות מניות ומחיר קנייה ממוצע למעלה כדי להתחיל לעקוב.',
    editPosition: 'ערוך',
    saveChanges: 'שמור',

    // Manager Page (orelz16@gmail.com)
    managerTitle: 'מרכז בקרה למנהל המערכת',
    managerSub: 'תצוגת ניהול מורשית של כלל המשתמשים באפליקציה, אחזקות המניות שלהם, רווח/הפסד ורשימות המעקב.',
    managerAccessDeniedTitle: 'הגישה למסך המנהל מוגבלת',
    managerAccessDeniedBody: 'עמוד זה זמין אך ורק לחשבון המנהל המורשה (orelz16@gmail.com).',
    statTotalUsers: 'משתמשים רשומים',
    statActive24h: 'פעילים ב-24 שעות',
    statTrackedAum: 'סה״כ שווי תיקים מנוהלים',
    statCombinedPl: 'רווח/הפסד מצרפי',
    statOpenPositions: 'סה״כ אחזקות פתוחות',
    statUniqueTickers: 'מניות ייחודיות',
    statProjectedAum: 'שווי חזוי ביעדי אנליסטים',
    statUserWatchlists: 'רשימות מעקב',
    topStocksTitle: 'המניות המוחזקות והנעקבות ביותר בין המשתמשים',
    colHolders: 'מחזיקים',
    colWatchers: 'עוקבים',
    colTotalShares: 'סה״כ מניות',
    colCombinedValue: 'שווי מצרפי',
    usersDirectoryTitle: 'רשימת משתמשים ובחינת תיקים',
    searchUsersPh: 'חיפוש משתמש לפי אימייל או שם...',
    exportCsvBtn: 'ייצוא CSV',
    colUser: 'משתמש',
    colRole: 'תפקיד / התחברות',
    colLastLogin: 'כניסה אחרונה',
    colHoldings: 'אחזקות',
    colPortfolioVal: 'שווי תיק',
    colUserPl: 'רווח/הפסד',
    colWatchlistsCount: 'רשימות מעקב',
    inspectUserTitle: 'תיק השקעות ורשימות מעקב עבור',
    noUserPositions: 'משתמש זה טרם הוסיף אחזקות מניות.',
    noUserWatchlists: 'לא נמצאו רשימות מעקב מותאמות עבור משתמש זה.',
    clickUserHint: 'לחץ על כל שורת משתמש כדי לראות את המניות והרשימות המדויקות שלו.',

    // Weighted Analyst Targets & Generic Market Confidence Engine
    weightedEngineTitle: 'מנוע יעדי מחיר משוקללים ומדד ביטחון שוק',
    weightedEngineSub: 'יעד מחיר משוקלל ל-12 חודשים (דיוק היסטורי, תיקון בייסיאני ודעיכת זמן) לצד מדד ביטחון שוק גנרי',
    weightedTargetLabel: 'יעד מחיר משוקלל',
    weightedMedianLabel: 'חציון מחיר משוקלל',
    simpleConsensusAvg: 'ממוצע קונצנזוס רגיל',
    qualitySpreadBadge: 'פער איכות מול קונצנזוס',
    aboveSimpleAvg: 'מעל הממוצע הרגיל',
    belowSimpleAvg: 'מתחת לממוצע הרגיל',
    marketConfidenceTitle: 'מדד ביטחון שוק גנרי',
    confDirectional: 'כיוון הקונצנזוס (45%)',
    confAgreement: 'הסכמה ופיזור יעדים (30%)',
    confCoverage: 'עומק הכיסוי (25%)',
    lowCoverageWarn: 'כיסוי אנליסטים נמוך (<3)',
    unifiedRangeTitle: 'סרגל טווח מחירים ויישור כסף חכם',
    tuningDrawerBtn: 'פאנל כיול אישי',
    runEvalSyncBtn: 'סנכרון והערכת דיוק',
    tuningWindowLabel: 'חלון זמן להמלצות פעילות',
    tuningAlphaLabel: 'חדות השקלול (α)',
    tuningMinForecastsLabel: 'סף מינימום תחזיות (n)',
    tuningAggLabel: 'שיטת שקלול',
    tuningAggMean: 'ממוצע משוקלל',
    tuningAggMedian: 'חציון משוקלל',
    tuningWinsorize: 'סינון קיצונים (±2.5σ)',
    tuningEarningsPenalty: 'הפחתת משקל לפני דוח (×0.6)',
    tuningAlphaHint: '0 = ממוצע רגיל · 2 = ברירת מחדל · 3 = דגש קיצוני על מצטיינים',
    signalStrongTitle: 'קונצנזוס איכותי חזק',
    signalStrongDesc: 'התאמה מלאה בין עומק השוק לבין האנליסטים המדויקים ביותר.',
    signalContrarianTitle: 'אות קונטרריאני חיובי',
    signalContrarianDesc: 'השוק הכללי מהסס או חלוק, אך האנליסטים המדויקים ביותר רואים הזדמנות.',
    signalTrapTitle: 'מלכודת אופטימיות (נורת אזהרה)',
    signalTrapDesc: 'השוק נסחף באופטימיות, אך האנליסטים בעלי ההיסטוריה הטובה ביותר זהירים בהרבה.',
    signalWeakTitle: 'חולשה מוסכמת',
    signalWeakDesc: 'סנטימנט שלילי רחב ללא גיבוי מצד אנליסטים איכותיים.',
    signalNeutralTitle: 'קונצנזוס מאוזן',
    signalNeutralDesc: 'היעד המשוקלל ומדד ביטחון השוק מאוזנים ללא פער קיצוני.',
    analystBreakdownTitle: 'טבלת פירוט אנליסטים ודיוק היסטורי',
    filterAllRatings: 'כל הדירוגים',
    hidePreEarnings: 'הסתר תחזיות לפני דוח',
    preEarningsTag: 'לפני דוח אחרון',
    colHistoricalAcc: 'דיוק היסטורי',
    colEvalCount: 'תחזיות (n)',
    colOptimismBias: 'הטיה ממוצעת',
    colActualWeight: 'משקל בפועל',
    optimismBiasHint: 'פער ממוצע בין יעד האנליסט למחיר בפועל לאחר 12 חודשים',
    snapshotTrendTitle: 'מגמת יעד משוקלל מול רגיל (14 ימים · DB)',

    // Daily Dual-Vector Stock Radar & Risk / Institutional Engine (Hebrew)
    navRadar: 'רדאר יומי',
    navRadarShort: 'רדאר',
    radarTitle: 'סורק מניות יומי דו-וקטורי (לונג / שורט)',
    radarSubtitle: 'סורק כניסות אוטומטי עם שערי MA 150/200 ובולינגר, שקלול 4 פרמטרים (40/30/20/10), זרימה מוסדית ורוחב שוק.',
    radarVectorLong: 'וקטור לונג (קנייה)',
    radarVectorShort: 'וקטור שורט (מכירה)',
    radarVectorWatchlist: 'רשימת המעקב שלי',
    radarHorizonDaily: 'יומי',
    radarHorizonWeekly: 'שבועי',
    radarHorizonMonthly: 'חודשי',
    radarRunScanNow: 'הרץ סריקה יומית',
    radarScanning: 'סורק...',
    radarKpiLongBuys: 'הזדמנויות קנייה (לונג)',
    radarKpiShortSells: 'הזדמנויות שורט',
    radarKpiStatusChanged: 'שינויי המלצה (24 ש׳)',
    radarKpiGuardrails: 'בלמי ריסון / דוחות',
    radarCalibrationTitle: 'כיול משקולות ושערי סף בזמן אמת (What-If)',
    radarOpenFiltersMobile: 'סינון ומשקולות',
    radarApplyFilters: 'החל סינון',
    radarSaveConfig: 'שמור כיול',
    radarConfigSaved: 'הכיול נשמר בבסיס הנתונים',
    radarTargetSource: 'מקור יעד אנליסטים',
    radarTargetWeighted: 'יעד משוקלל',
    radarTargetConsensus: 'קונצנזוס פשוט',
    radarWeightTarget: 'יעד אנליסטים',
    radarWeightRsi: 'מדד RSI-14',
    radarWeightVol: 'תנודתיות (ATR/σ)',
    radarWeightNews: 'סנטימנט חדשות',
    radarPresets: 'פרופילי משקולות',
    radarPresetBalanced: 'מאוזן (40/30/20/10)',
    radarPresetMomentum: 'מומנטום (25/45/20/10)',
    radarPresetValue: 'פער יעד (55/20/15/10)',
    radarPresetLowVol: 'תנודתיות נמוכה (35/25/30/10)',
    radarGatesTitle: 'שערי סף (מחוץ למשקולות)',
    radarGateMa200: 'שער MA 200',
    radarGateMa150: 'שער MA 150',
    radarGateBollinger: 'שער בולינגר (20,2)',
    radarConfirmTitle: 'פילטר אימות מוסדי ורוחב שוק',
    radarInstFilter: 'פילטר זרימה מוסדית',
    radarBreadthFilter: 'פילטר רוחב שוק',
    radarModeAdvisory: 'חיווי בלבד',
    radarModeStrict: 'פילטר אוכף',
    radarActionBuy: 'קנייה',
    radarActionHold: 'החזקה',
    radarActionSell: 'מכירה',
    radarShortSell: 'שורט מומלץ',
    radarShortWatch: 'מעקב שורט',
    radarShortClose: 'לא לשורט / סגירה',
    radarInstAccum: 'צבירה מוסדית',
    radarInstDist: 'הפצה מוסדית',
    radarInstNeutral: 'ניטרלי',
    breadthTitle: 'מדד בריאות ורוחב השוק',
    breadthRiskOn: 'רוחב חיובי (RISK ON)',
    breadthNeutral: 'שוק בררני (NEUTRAL)',
    breadthRiskOff: 'רוחב חלש (RISK OFF)',
    breadthAdvDec: 'עולות / יורדות',
    breadthAbove50: 'מעל MA 50',
    breadthAbove200: 'מעל MA 200',
    breadthUpDownVol: 'נפח עולה/יורד',
    breadthDivergenceWarn: 'סטייה שלילית ברוחב השוק',
    urgentActionsTitle: 'פעולות דחופות בתיק',
    confirmStopUpgradeBtn: 'אשר קידום סטופ',
    drawerTabOverview: 'סקירה וציון',
    drawerTabChart: 'גרף טכני (30 יום)',
    drawerTabFlow: 'זרימה מוסדית',
    drawerTabRisk: 'ניהול סיכונים וסטופ',
    noTakeProfitNote: 'ללא פקודת Take-Profit קבועה (Let Winners Run): יעד האנליסטים משמש להערכת כדאיות הכניסה בלבד. קיבוע הרווחים מתבצע דינמית באמצעות סטופ-לוס נגרר.',
    riskCalcTitle: 'מחשבון סטופ-לוס נגרר דינמי ויחס סיכון/סיכוי',
    riskStopModeAtr: 'ATR נגרר (Chandelier)',
    riskStopModeFixed: 'אחוז נגרר קבוע',
    riskStopModeTiers: 'מדרגות רווח (Auto-BE)',
    riskInitialStop: 'סטופ-לוס ראשוני',
    riskRecStop: 'סטופ-לוס נגרר מומלץ',
    riskLockedProfit: 'רווח מקובע',
    riskRewardLbl: 'יחס סיכון/סיכוי מול יעד',
    riskOpenPosition: 'פתח פוזיציה בתיק',
    riskAddWatchlist: 'הוסף למעקב',
    portfolioVectorLong: 'לונג',
    portfolioVectorShort: 'שורט',
    portfolioStopCol: 'סטופ פעיל / מומלץ',
    portfolioUpgradeStopTo: 'קדם סטופ ל-',
    portfolioSectorRiskTitle: 'חשיפה סקטוריאלית ומתאם פנימי (60 יום)',
    portfolioConcentrationWarn: 'אזהרת ריכוזיות סקטור (מעל 30%)',
    portfolioCorrelationWarn: 'אזהרת מתאם גבוה 60 יום (r > 0.80)',
    premiumMonitorTitle: 'ניטור רקע רציף והתראות Push',
    premiumBadge: 'פרימיום',
    premiumStandardBadge: 'רגיל',
    premiumActiveStatus: 'ניטור רקע פעיל',
    premiumRunSweep: 'הרץ דגימת תיק כעת',
    premiumUpgradeBtn: 'הפעל ניטור פרימיום',
    premiumDowngradeBtn: 'עבור למסלול רגיל',
    premiumEnablePush: 'הפעל התראות Push',
    premiumPushActive: 'Push פעיל',
    notificationsTitle: 'התראות ניטור וקידום סטופ-לוס',
    notificationsEmpty: 'אין עדיין התראות מניטור הרקע. הפעל מצב פרימיום והרץ דגימה.',
    notificationsMarkAllRead: 'סמן הכל כנקרא',
  },
} as const;

export function translateReasonTag(tag: string, locale: Locale): string {
  const map: Record<string, { en: string; he: string }> = {
    STRONG_LONG_SETUP: { en: 'Balanced upside above MA 200', he: 'אפסייד מאוזן מעל MA 200' },
    CONFIRMED_BUY_INST_BREADTH: {
      en: 'Confirmed Buy · Institutional + Breadth Backing',
      he: 'קנייה מאומתת · גיבוי מוסדי ורוחב שוק',
    },
    MIXED_WAIT_PULLBACK: { en: 'Mixed · Wait for better entry', he: 'תמונה מעורבת · המתן לתיקון' },
    WEAK_MOMENTUM_EXIT: { en: 'Weak setup / below key support', he: 'חולשה טכנית / מתחת לתמיכה' },
    BELOW_MA200_FALLING_KNIFE: {
      en: 'Below MA 200 · Falling-knife block',
      he: 'מתחת ל-MA 200 · חסימת סכין נופלת',
    },
    ABOVE_MA200_NO_SHORT: { en: 'Above MA 200 · Uptrend active', he: 'מעל MA 200 · מגמת עלייה פעילה' },
    OVERBOUGHT_CORRECTION_RISK: {
      en: 'Overbought · Pullback risk',
      he: 'קניית יתר · סיכון לתיקון טכני',
    },
    OVERSOLD_REBOUND_RISK: {
      en: 'Oversold · Short-squeeze rebound risk',
      he: 'מכירת יתר · סיכון לריבאונד/סקוויז',
    },
    EXTREME_VOLATILITY_WAIT: {
      en: 'Extreme volatility · Wait for calm',
      he: 'תנודתיות קיצונית · המתן לרגיעה',
    },
    EARNINGS_WITHIN_5D: {
      en: 'Earnings within 5 trading days',
      he: 'דוחות כספיים ב-5 ימי המסחר הקרובים',
    },
    ADVERSE_NEWS_VETO: { en: 'Adverse material news veto', he: 'בלם אירוע חדשותי מהותי' },
    INST_DISTRIBUTION_WARNING: {
      en: 'Institutional distribution warning',
      he: 'אזהרת הפצה מוסדית',
    },
    INST_ACCUMULATION_SQUEEZE_RISK: {
      en: 'Institutional accumulation · Squeeze risk',
      he: 'אזהרת צבירה מוסדית · סיכון סקוויז',
    },
    CONFIRMED_SHORT_SETUP: { en: 'Downtrend short setup < MA 200', he: 'סטאפ שורט במגמת ירידה' },
    CONFIRMED_SHORT_INST_BREADTH: {
      en: 'Confirmed Short · Institutional Selling + Weak Breadth',
      he: 'שורט מאומת · לחץ מוכרים מוסדי ושוק חלש',
    },
    SHORT_WATCH_MID_BB: {
      en: 'Short Watch · Wait for mid-Bollinger bounce',
      he: 'מעקב שורט · המתן לעלייה לרצועה אמצעית',
    },
    NO_SHORT_REBOUND_RISK: {
      en: 'No Short / Cover · Rebound risk',
      he: 'לא לשורט / סגירה · סיכון היפוך',
    },
  };
  const entry = map[tag];
  if (!entry) return tag.replace(/_/g, ' ');
  return locale === 'he' ? entry.he : entry.en;
}

export type TranslationKey = keyof typeof DICTIONARY.en;

export function translateSession(session: MarketSession | string, locale: Locale): string {
  if (locale === 'en') {
    switch (session) {
      case 'PRE_MARKET':
        return 'PRE-MARKET (04:00–09:30 EST)';
      case 'REGULAR':
        return 'REGULAR SESSION (09:30–16:00 EST)';
      case 'AFTER_HOURS':
        return 'AFTER-HOURS (16:00–20:00 EST)';
      default:
        return 'EXTENDED / OVERNIGHT FEED';
    }
  }
  switch (session) {
    case 'PRE_MARKET':
      return 'טרום-מסחר (04:00–09:30 EST)';
    case 'REGULAR':
      return 'מסחר סדיר (09:30–16:00 EST)';
    case 'AFTER_HOURS':
      return 'מסחר מאוחר (16:00–20:00 EST)';
    default:
      return 'שידור מורחב / לילה';
  }
}

export function translateRating(rating: ConsensusLabel, locale: Locale): string {
  if (locale === 'en') return rating;
  const map: Record<ConsensusLabel, string> = {
    'Strong Buy': 'קנייה חזקה',
    Buy: 'קנייה',
    Hold: 'החזק',
    Underperform: 'תשואת חסר',
    Sell: 'מכירה',
  };
  return map[rating] ?? rating;
}

export function translateTrend(trend: TrendOrientation, locale: Locale): string {
  if (locale === 'en') return trend;
  const map: Record<TrendOrientation, string> = {
    Bullish: 'שורי',
    Bearish: 'דובי',
    Consolidating: 'דשדוש',
  };
  return map[trend] ?? trend;
}

export function translateRsiPosture(posture: RsiPosture, locale: Locale): string {
  if (locale === 'en') return posture;
  const map: Record<RsiPosture, string> = {
    Oversold: 'מכירת יתר',
    Neutral: 'ניטרלי',
    Overbought: 'קניית יתר',
  };
  return map[posture] ?? posture;
}

export function translateMacdState(state: string, locale: Locale): string {
  if (locale === 'en') return state;
  if (state === 'Bullish Momentum') return 'מומנטום שורי';
  if (state === 'Bearish Momentum') return 'מומנטום דובי';
  return 'ניטרלי / חצייה';
}

export function translateVolumeAnomaly(anomaly: string, locale: Locale): string {
  if (locale === 'en') return anomaly;
  if (anomaly === 'High Institutional Activity') return 'פעילות מוסדית גבוהה';
  if (anomaly === 'Elevated') return 'מחזור מוגבר';
  if (anomaly === 'Normal') return 'רגיל';
  return 'מחזור דליל';
}

export function translateRevisionAction(action: string, locale: Locale): string {
  if (locale === 'en') return action;
  const map: Record<string, string> = {
    Upgrade: 'שדרוג',
    Downgrade: 'הורדת דירוג',
    Reiterated: 'אישור מחדש',
    Initiated: 'תחילת סיקור',
    'Target Raised': 'העלאת יעד',
    'Target Lowered': 'הורדת יעד',
  };
  return map[action] ?? action;
}

export function translateSector(sector: string, locale: Locale): string {
  if (locale === 'en') return sector;
  const map: Record<string, string> = {
    Technology: 'טכנולוגיה',
    'Communication Services': 'שירותי תקשורת',
    'Consumer Cyclical': 'צריכה מחזורית',
    'Consumer Defensive': 'צריכה בסיסית',
    Healthcare: 'בריאות ופארמה',
    'Financial Services': 'שירותים פיננסיים',
    Energy: 'אנרגיה',
  };
  return map[sector] ?? sector;
}

export function translateWatchlistCategory(
  cat: Watchlist['category'],
  locale: Locale
): string {
  if (locale === 'en') return cat;
  const map: Record<Watchlist['category'], string> = {
    'Core Holdings': 'אחזקות ליבה',
    'Swing Setups': 'תצורות סווינג',
    'Sector Focus': 'מיקוד סקטוריאלי',
    Custom: 'מותאם אישית',
  };
  return map[cat] ?? cat;
}

export function translateAlertRuleType(type: AlertRuleType, locale: Locale): string {
  if (locale === 'en') {
    const map: Record<AlertRuleType, string> = {
      target_proximity_pct: 'Within X% of Mean Target',
      spread_above_pct: 'Upside Spread ≥ X%',
      price_above: 'Price Breaks Above ($)',
      price_below: 'Price Drops Below ($)',
      rsi_above: 'RSI(14) Above',
      rsi_below: 'RSI(14) Below',
      analyst_revision: 'Analyst Rating / Target Revision',
    };
    return map[type];
  }
  const map: Record<AlertRuleType, string> = {
    target_proximity_pct: 'בטווח X% ממחיר היעד הממוצע',
    spread_above_pct: 'פוטנציאל עלייה ≥ X%',
    price_above: 'מחיר שוק חוצה מעל ($)',
    price_below: 'מחיר שוק יורד מתחת ($)',
    rsi_above: 'RSI(14) מעל',
    rsi_below: 'RSI(14) מתחת',
    analyst_revision: 'עדכון דירוג או מחיר יעד של אנליסט',
  };
  return map[type];
}

export function translateRevisionDir(dir: string, locale: Locale): string {
  if (locale === 'en') return dir.toUpperCase();
  if (dir === 'up') return 'עלייה';
  if (dir === 'down') return 'ירידה';
  if (dir === 'mixed') return 'מעורב';
  return 'ללא שינוי';
}

/**
 * Generates concise, compliant Hebrew summaries mirroring the deterministic English synthesis
 * whenever the user switches the interface to Hebrew (HEB).
 */
export function buildHebrewSynthesis(params: {
  symbol: string;
  currentPrice: number;
  consensus: AnalystConsensus;
  spread: SpreadMetrics;
  technical: TechnicalSnapshot;
  fundamentals: FundamentalMetrics;
}) {
  const { symbol, currentPrice, consensus, spread, technical, fundamentals } = params;
  const absSpread = Math.abs(spread.meanSpreadPct).toFixed(1);
  const directionText =
    spread.meanSpreadPct >= 0
      ? `בדיסקאונט של ${absSpread}% מתחת למחיר היעד הממוצע ($${consensus.targetMean.toFixed(2)})`
      : `בפרמיה של ${absSpread}% מעל מחיר היעד הממוצע ($${consensus.targetMean.toFixed(2)})`;

  const structureDesc =
    technical.trend === 'Bullish'
      ? `שומרת על מבנה עולה מעל ממוצע נע 50 יום ($${technical.movingAverages.sma50.toFixed(2)})`
      : technical.trend === 'Bearish'
        ? `נסחרת במבנה יורד מתחת לממוצע נע 50 יום ($${technical.movingAverages.sma50.toFixed(2)})`
        : `נעה בדשדוש סביב אשכול הממוצעים הנעים (SMA 50 ב-$${technical.movingAverages.sma50.toFixed(2)})`;

  const rsiDesc =
    technical.rsiPosture === 'Overbought'
      ? `מדד RSI(14) ברמה של ${technical.rsi14.toFixed(1)} מצביע על אזור קניית יתר`
      : technical.rsiPosture === 'Oversold'
        ? `מדד RSI(14) ברמה של ${technical.rsi14.toFixed(1)} משקף תנאי מכירת יתר`
        : `מדד RSI(14) ברמה של ${technical.rsi14.toFixed(1)} מצביע על מומנטום מאוזן ללא חריגה קיצונית`;

  const technicalSummary = `מניית ${symbol} ${structureDesc}, בעוד ${rsiDesc}. רמת התמיכה המבנית הקרובה ניצבת ב-$${technical.pivots.nearestSupport.toFixed(2)} וההתנגדות הקרובה ב-$${technical.pivots.nearestResistance.toFixed(2)} (מחזור יחסי ${technical.rvol.toFixed(2)}x).`;

  const fwdPeText = fundamentals.valuation.forwardPE
    ? `מכפיל רווח עתידי של ${fundamentals.valuation.forwardPE.toFixed(1)}x`
    : `מכפיל מכירות של ${fundamentals.valuation.priceToSales.toFixed(1)}x`;

  const epsSurprise = fundamentals.catalystLog.epsSurprisePct;
  const surpriseText =
    epsSurprise >= 0
      ? `הפתעה חיובית של +${epsSurprise.toFixed(1)}% ברווח למניה`
      : `החמצה של ${epsSurprise.toFixed(1)}% ברווח למניה`;

  const fundamentalSummary = `המניה נסחרת לפי ${fwdPeText} לצד צמיחת הכנסות שנתית של ${fundamentals.solvencyAndGrowth.yoyRevenueGrowthPct >= 0 ? '+' : ''}${fundamentals.solvencyAndGrowth.yoyRevenueGrowthPct.toFixed(1)}% ותשואת תזרים חופשי של ${fundamentals.solvencyAndGrowth.fcfYieldPct.toFixed(1)}%. לאחר ${surpriseText} בדוח ${fundamentals.catalystLog.quarter}, ${consensus.analystCount} אנליסטים שומרים על קונצנזוס "${translateRating(consensus.ratingLabel, 'he')}" בטווח יעדים של $${consensus.targetLow.toFixed(0)}–$${consensus.targetHigh.toFixed(0)}.`;

  const combinedTakeaway = `${symbol} ($${currentPrice.toFixed(2)}) נסחרת כעת ${directionText} עם ${translateMacdState(technical.macd.state, 'he')} ומדד RSI ברמה של ${technical.rsi14.toFixed(1)}.`;

  return { technicalSummary, fundamentalSummary, combinedTakeaway };
}
