export type MarketSession = 'PRE_MARKET' | 'REGULAR' | 'AFTER_HOURS' | 'CLOSED';
export type DataMode = 'live_ws' | 'rest_fallback' | 'delayed';
export type Timeframe = '15m' | '1h' | '1D';
export type SpreadZone = 'upside' | 'fair_value' | 'overvalued';
export type TrendOrientation = 'Bullish' | 'Bearish' | 'Consolidating';
export type RsiPosture = 'Oversold' | 'Neutral' | 'Overbought';
export type ConsensusLabel = 'Strong Buy' | 'Buy' | 'Hold' | 'Underperform' | 'Sell';

export interface TickEvent {
  timestamp: string;
  symbol: string;
  bid: number;
  ask: number;
  lastPrice: number;
  previousClose: number;
  change: number;
  changePct: number;
  volume: number;
  avgVolume: number;
  rvol: number;
  tradeConditions: string[];
  session: MarketSession;
  dataMode: DataMode;
  delaySeconds: number;
  latencyMs: number;
}

export interface OHLCVBar {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RatingDistribution {
  strongBuy: number;
  buy: number;
  hold: number;
  underperform: number;
  sell: number;
}

export interface AnalystRevision {
  id: string;
  symbol: string;
  firm: string;
  analystName: string;
  action: 'Upgrade' | 'Downgrade' | 'Reiterated' | 'Initiated' | 'Target Raised' | 'Target Lowered';
  rating: ConsensusLabel;
  previousTarget: number | null;
  newTarget: number;
  publishedAt: string;
}

export interface AnalystConsensus {
  symbol: string;
  analystCount: number;
  ratingLabel: ConsensusLabel;
  consensusScore: number; // 1.0 (Sell) to 5.0 (Strong Buy)
  targetLow: number;
  targetMean: number;
  targetMedian: number;
  targetHigh: number;
  targetStdDev: number;
  distribution: RatingDistribution;
  revisions: AnalystRevision[];
  lastUpdatedAt: string;
  revisionDirection7d: 'up' | 'down' | 'mixed' | 'none';
  revisionDirection14d: 'up' | 'down' | 'mixed' | 'none';
  revisionDirection30d: 'up' | 'down' | 'mixed' | 'none';
  recentRevisionCount30d: number;
}

export interface SpreadMetrics {
  currentPrice: number;
  meanSpreadPct: number;
  medianSpreadPct: number;
  lowSpreadPct: number;
  highSpreadPct: number;
  meanDollarDelta: number;
  zone: SpreadZone;
  positionInRangePct: number; // 0% at Low, 100% at High (clamped visually)
}

export interface PivotLevels {
  pivot: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
  fibR1: number;
  fibR2: number;
  fibS1: number;
  fibS2: number;
  nearestSupport: number;
  nearestResistance: number;
}

export interface IndicatorSeriesPoint {
  timestamp: string;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema9: number | null;
  ema21: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
}

export interface TechnicalSnapshot {
  timeframe: Timeframe;
  trend: TrendOrientation;
  emaStacking: string;
  rsi14: number;
  rsiPosture: RsiPosture;
  macd: {
    line: number;
    signal: number;
    histogram: number;
    state: 'Bullish Momentum' | 'Bearish Momentum' | 'Neutral / Crossing';
  };
  movingAverages: {
    ema9: number;
    ema21: number;
    sma20: number;
    sma50: number;
    sma200: number;
  };
  bollingerBands: {
    upper: number;
    middle: number;
    lower: number;
    bandwidthPct: number;
    percentB: number;
  };
  pivots: PivotLevels;
  rvol: number;
  volumeAnomaly: 'High Institutional Activity' | 'Elevated' | 'Normal' | 'Light';
  computedAt: string;
}

export interface EarningsCatalyst {
  quarter: string;
  reportDate: string;
  epsActual: number;
  epsEstimate: number;
  epsSurprisePct: number;
  revenueActualB: number;
  revenueEstimateB: number;
  revenueSurprisePct: number;
  nextEarningsDate: string;
  highlights: string;
}

export interface FundamentalMetrics {
  symbol: string;
  valuation: {
    trailingPE: number | null;
    forwardPE: number | null;
    pegRatio: number | null;
    priceToSales: number;
    evToEbitda: number | null;
    dividendYieldPct: number;
  };
  solvencyAndGrowth: {
    netDebtToEquity: number;
    currentRatio: number;
    operatingCashFlowB: number;
    fcfYieldPct: number;
    yoyRevenueGrowthPct: number;
    qoqEpsGrowthPct: number;
    grossMarginPct: number;
    operatingMarginPct: number;
  };
  catalystLog: EarningsCatalyst;
  scorecard: {
    overallGrade: 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C';
    strengths: string[];
    riskFlags: string[];
  };
  lastFilingDate: string;
  ttlHours: number;
}

export interface AISynthesisOutput {
  symbol: string;
  technicalSummary: string;
  fundamentalSummary: string;
  combinedTakeaway: string;
  valuationTension: string;
  momentumContext: string;
  hash: string;
  provider: 'deterministic' | 'openai' | 'gemini';
  fallbackUsed: boolean;
  guardrailsPassed: boolean;
  latencyMs: number;
  generatedAt: string;
}

export interface EquitySummary {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  sector: string;
  industry: string;
  marketCapB: number;
  tick: TickEvent;
  consensus: AnalystConsensus;
  spread: SpreadMetrics;
  fundamentals: FundamentalMetrics;
  technical1D: TechnicalSnapshot;
  aiSynthesis: AISynthesisOutput;
}

export interface EquityDetail extends EquitySummary {
  technicals: Record<Timeframe, TechnicalSnapshot>;
  candles: Record<Timeframe, OHLCVBar[]>;
  series: Record<Timeframe, IndicatorSeriesPoint[]>;
  _disclaimer: string;
}

export interface ScreenerFilters {
  query?: string;
  minSpreadPct?: number;
  maxSpreadPct?: number;
  minAnalysts?: number;
  consensusRatings?: ConsensusLabel[];
  sectors?: string[];
  minMarketCapB?: number;
  maxMarketCapB?: number;
  maxForwardPE?: number;
  minDividendYieldPct?: number;
  revisionWindow?: '7d' | '14d' | '30d';
  revisionDirection?: 'up' | 'down' | 'any';
  trend?: TrendOrientation | 'any';
  sortBy?:
    | 'meanSpreadPct'
    | 'marketCapB'
    | 'changePct'
    | 'analystCount'
    | 'forwardPE'
    | 'rsi14'
    | 'rvol';
  sortDir?: 'asc' | 'desc';
}

export interface Watchlist {
  id: string;
  name: string;
  category: 'Core Holdings' | 'Swing Setups' | 'Sector Focus' | 'Custom';
  symbols: string[];
  createdAt: string;
  updatedAt: string;
}

export type AlertRuleType =
  | 'target_proximity_pct'
  | 'spread_above_pct'
  | 'price_above'
  | 'price_below'
  | 'rsi_above'
  | 'rsi_below'
  | 'analyst_revision';

export interface AlertRule {
  id: string;
  symbol: string;
  ruleType: AlertRuleType;
  threshold: number;
  channels: ('websocket' | 'push' | 'webhook' | 'email')[];
  enabled: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  symbol: string;
  ruleType: AlertRuleType;
  message: string;
  currentPrice: number;
  targetMean: number;
  spreadPct: number;
  channels: string[];
  triggeredAt: string;
  read: boolean;
}

export interface SynthesisAuditRecord {
  id: string;
  symbol: string;
  inputHash: string;
  provider: string;
  promptParameters: Record<string, unknown>;
  inputIndicators: Record<string, unknown>;
  outputPayload: AISynthesisOutput;
  guardrailsPassed: boolean;
  fallbackUsed: boolean;
  latencyMs: number;
  createdAt: string;
}

export interface SystemTelemetry {
  provider: string;
  dataMode: DataMode;
  delaySeconds: number;
  marketSession: MarketSession;
  circuitBreakerState: 'CLOSED' | 'HALF_OPEN' | 'OPEN';
  simulatedLatencyMs: number;
  activeWsClients: number;
  ticksProcessed: number;
  alertsEvaluated: number;
  cacheStats: {
    quotesCached: number;
    consensusCached: number;
    fundamentalsCached: number;
    synthesisCached: number;
    hitRatePct: number;
  };
  uptimeSeconds: number;
  timestamp: string;
}
