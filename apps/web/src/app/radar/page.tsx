'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bookmark,
  Check,
  Database,
  Newspaper,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sliders,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BacktestWeightProfileRow,
  DailyScanResult,
  MarketBreadthSnapshot,
  ScannerBacktestReport,
  ScannerHorizon,
  ScannerUserConfig,
  StopMode,
  VectorType,
} from '@meridian/core';
import {
  api,
  type ClientPortfolioPosition,
  type ClientScannerRunMeta,
  type WatchlistStorageInfo,
} from '@/lib/api';
import { useLanguage } from '@/components/LanguageProvider';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { translateReasonTag } from '@/lib/i18n';
import { formatPrice, formatSignedPct } from '@/lib/format';
import {
  RadarExplainabilityDrawer,
  type DrawerTab,
} from '@/components/RadarExplainabilityDrawer';
import { RadarBacktestPanel } from '@/components/RadarBacktestPanel';

type RadarTab = 'LONG' | 'SHORT' | 'WATCHLIST' | 'BACKTEST';

const WEIGHT_PRESETS: Array<{
  id: string;
  labelKey: 'radarPresetBalanced' | 'radarPresetMomentum' | 'radarPresetValue' | 'radarPresetLowVol';
  weights: { weightTarget: number; weightRsi: number; weightVolatility: number; weightNews: number };
}> = [
  {
    id: 'balanced',
    labelKey: 'radarPresetBalanced',
    weights: { weightTarget: 0.4, weightRsi: 0.3, weightVolatility: 0.2, weightNews: 0.1 },
  },
  {
    id: 'momentum',
    labelKey: 'radarPresetMomentum',
    weights: { weightTarget: 0.25, weightRsi: 0.45, weightVolatility: 0.2, weightNews: 0.1 },
  },
  {
    id: 'value',
    labelKey: 'radarPresetValue',
    weights: { weightTarget: 0.55, weightRsi: 0.2, weightVolatility: 0.15, weightNews: 0.1 },
  },
  {
    id: 'lowvol',
    labelKey: 'radarPresetLowVol',
    weights: { weightTarget: 0.35, weightRsi: 0.25, weightVolatility: 0.3, weightNews: 0.1 },
  },
];

function RadarContent() {
  const { locale, t } = useLanguage();
  const { watchlists, refreshWatchlists } = useLiveFeed();
  const searchParams = useSearchParams();

  const initialVecRaw = (searchParams.get('vector') || 'LONG').toUpperCase();
  const initialVec: RadarTab =
    initialVecRaw === 'SHORT' || initialVecRaw === 'WATCHLIST' || initialVecRaw === 'BACKTEST'
      ? initialVecRaw
      : 'LONG';
  const initialHorizonRaw = (searchParams.get('timeframe') || 'daily').toLowerCase();
  const initialHorizon: ScannerHorizon =
    initialHorizonRaw === 'weekly' || initialHorizonRaw === 'monthly' ? initialHorizonRaw : 'daily';
  const deepTicker = (searchParams.get('ticker') || '').trim().toUpperCase();
  const deepTabRaw = (searchParams.get('tab') || 'overview').toLowerCase();
  const deepTab: DrawerTab =
    deepTabRaw === 'chart' || deepTabRaw === 'flow' || deepTabRaw === 'risk'
      ? deepTabRaw
      : 'overview';

  const [vectorTab, setVectorTab] = useState<RadarTab>(initialVec);
  const [horizon, setHorizon] = useState<ScannerHorizon>(initialHorizon);
  const [universeType, setUniverseType] = useState<'SP500_NDX100' | 'NDX100'>('SP500_NDX100');
  const [runMeta, setRunMeta] = useState<ClientScannerRunMeta | null>(null);
  const [config, setConfig] = useState<ScannerUserConfig | null>(null);
  const [breadth, setBreadth] = useState<MarketBreadthSnapshot | null>(null);
  const [longResults, setLongResults] = useState<DailyScanResult[]>([]);
  const [shortResults, setShortResults] = useState<DailyScanResult[]>([]);
  const [watchlistResults, setWatchlistResults] = useState<DailyScanResult[]>([]);
  const [storage, setStorage] = useState<WatchlistStorageInfo | null>(null);
  const [cronSchedule, setCronSchedule] = useState<string>('30 21 * * 1-5 (23:30 IL)');
  const [liveQuotesCount, setLiveQuotesCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [batchRunning, setBatchRunning] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configToast, setConfigToast] = useState<string | null>(null);
  const [onlyPassedGates, setOnlyPassedGates] = useState(false);
  const [recFilter, setRecFilter] = useState<'ALL' | 'BUY' | 'HOLD' | 'SELL'>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'score' | 'gap' | 'rsi' | 'atr' | 'mcap'>('score');
  const [visibleCount, setVisibleCount] = useState<number>(50);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<DailyScanResult | null>(null);
  const [drawerInitialTab, setDrawerInitialTab] = useState<DrawerTab>(deepTab);

  // Backtesting (30/60/90d) state
  const [backtestReport, setBacktestReport] = useState<ScannerBacktestReport | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [appliedProfileId, setAppliedProfileId] = useState<string | null>(null);

  // Portfolio urgent actions strip (Tier 1 Macro Command)
  const [urgentPositions, setUrgentPositions] = useState<ClientPortfolioPosition[]>([]);
  const [upgradingStopId, setUpgradingStopId] = useState<string | null>(null);

  const openDrawerForItem = useCallback(
    (row: DailyScanResult, tab: DrawerTab = 'overview') => {
      setDrawerInitialTab(tab);
      setSelectedItem(row);
      if (row.chart30d.length < 15 || row.instFlowSummary.dailySeries.length < 10) {
        void api
          .getScannerTickerDetail(row.ticker, row.vectorType, horizon)
          .then((res) => {
            if (res.result) {
              setSelectedItem((cur) =>
                cur && cur.ticker === res.result.ticker ? res.result : cur
              );
            }
          })
          .catch(() => {});
      }
    },
    [horizon]
  );

  const loadPortfolioUrgent = useCallback(async () => {
    try {
      const res = await api.getPortfolio();
      const urgent = res.positions.filter(
        (p) =>
          p.stopCalc?.shouldUpgradeStop ||
          p.stopCalc?.stopBreached ||
          p.stopCalc?.nearStopWarning ||
          (p.vectorType === 'LONG' && p.radarRecommendation === 'SELL') ||
          (p.vectorType === 'SHORT' && p.radarRecommendation === 'BUY')
      );
      setUrgentPositions(urgent);
    } catch {
      // optional when unauthenticated/empty
    }
  }, []);

  const loadScan = useCallback(
    async (
      refresh = false,
      targetHorizon: ScannerHorizon = horizon,
      targetUniverse: 'SP500_NDX100' | 'NDX100' = universeType
    ) => {
      setLoading(true);
      try {
        const res = await api.getScannerLatest({
          timeframe: targetHorizon,
          universe: targetUniverse,
          refresh,
        });
        setRunMeta(res.run);
        setConfig(res.config);
        setBreadth(res.breadth);
        setLongResults(res.longResults);
        setShortResults(res.shortResults);
        setWatchlistResults(res.watchlistResults);
        if (res.storage) setStorage(res.storage);
        if (res.cronSchedule) setCronSchedule(res.cronSchedule);
        if (typeof res.liveQuotesCount === 'number') setLiveQuotesCount(res.liveQuotesCount);

        if (deepTicker) {
          const all = [...res.longResults, ...res.shortResults];
          const found = all.find((x) => x.ticker === deepTicker);
          if (found) {
            openDrawerForItem(found, deepTab);
          }
        }
      } catch (err) {
        console.error('[Meridian Radar] Failed to load scanner:', err);
      } finally {
        setLoading(false);
      }
    },
    [horizon, universeType, deepTicker, deepTab, openDrawerForItem]
  );

  const handleRunFullBatch = async () => {
    setBatchRunning(true);
    try {
      await api.runNightlyBatchCron(30);
      await loadScan(false, horizon, universeType);
    } finally {
      setBatchRunning(false);
    }
  };

  const loadBacktest = useCallback(
    async (cfgOverride?: Partial<ScannerUserConfig>) => {
      setBacktestLoading(true);
      try {
        const res = await api.runScannerBacktest({
          config: cfgOverride ?? config ?? undefined,
          universe: universeType,
          horizons: [30, 60, 90],
        });
        setBacktestReport(res.report);
      } catch (err) {
        console.error('[Meridian Radar] Backtest failed:', err);
      } finally {
        setBacktestLoading(false);
      }
    },
    [config, universeType]
  );

  useEffect(() => {
    void loadScan(false, horizon, universeType);
    void loadPortfolioUrgent();
  }, [loadScan, loadPortfolioUrgent, horizon, universeType]);

  useEffect(() => {
    if (vectorTab === 'BACKTEST' && !backtestReport && !backtestLoading) {
      void loadBacktest();
    }
  }, [vectorTab, backtestReport, backtestLoading, loadBacktest]);

  // Live What-If simulation whenever user adjusts weights/gates/confirmation settings
  const runWhatIf = useCallback(
    async (nextConfig: ScannerUserConfig) => {
      setConfig(nextConfig);
      setSimulating(true);
      try {
        const res = await api.simulateScanner(nextConfig, horizon);
        setRunMeta(res.run);
        setBreadth(res.breadth);
        setLongResults(res.longResults);
        setShortResults(res.shortResults);
        setWatchlistResults(res.watchlistResults);
        if (selectedItem) {
          const pool = selectedItem.vectorType === 'SHORT' ? res.shortResults : res.longResults;
          const updated = pool.find((x) => x.ticker === selectedItem.ticker);
          if (updated) setSelectedItem(updated);
        }
      } catch (err) {
        console.error('[Meridian Radar] What-If simulation error:', err);
      } finally {
        setSimulating(false);
      }
    },
    [horizon, selectedItem]
  );

  // Rebalance remaining 3 weights proportionally so sum is ALWAYS exactly 100%
  const handleWeightSlider = (
    changedKey: 'weightTarget' | 'weightRsi' | 'weightVolatility' | 'weightNews',
    newPct: number
  ) => {
    if (!config) return;
    const clampedPct = Math.max(0, Math.min(85, newPct));
    const newVal = Number((clampedPct / 100).toFixed(2));
    const remaining = Math.max(0, Number((1 - newVal).toFixed(2)));
    const otherKeys = (
      ['weightTarget', 'weightRsi', 'weightVolatility', 'weightNews'] as const
    ).filter((k) => k !== changedKey);
    const otherSum = otherKeys.reduce((acc, k) => acc + config[k], 0);

    const next: ScannerUserConfig = { ...config, [changedKey]: newVal };
    let allocated = 0;
    otherKeys.forEach((k, idx) => {
      if (idx === otherKeys.length - 1) {
        next[k] = Number(Math.max(0, remaining - allocated).toFixed(2));
      } else {
        const share =
          otherSum > 0 ? (config[k] / otherSum) * remaining : remaining / otherKeys.length;
        const rounded = Number(share.toFixed(2));
        next[k] = rounded;
        allocated += rounded;
      }
    });
    void runWhatIf(next);
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await api.saveScannerConfig(config);
      setConfig(res.config);
      setConfigToast(t('radarConfigSaved'));
      setTimeout(() => setConfigToast(null), 2800);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleQuickAddWatchlist = async (ticker: string) => {
    const targetWl = watchlists[0];
    if (!targetWl) return;
    if (targetWl.symbols.includes(ticker)) return;
    await api.updateWatchlist(targetWl.id, {
      symbols: [...targetWl.symbols, ticker],
    });
    await refreshWatchlists();
  };

  const handleQuickOpenPosition = async (payload: {
    symbol: string;
    shares: number;
    avgCost: number;
    vectorType: VectorType;
    stopMode: StopMode;
    atrMultiplier: number;
    fixedTrailPct: number;
    activeStopLoss: number;
  }) => {
    await api.addPosition(payload);
    await loadPortfolioUrgent();
  };

  const handleOneTapUpgradeStop = async (pos: ClientPortfolioPosition) => {
    setUpgradingStopId(pos.id);
    try {
      const res = await api.applyRecommendedStop(pos.id, pos.stopCalc?.recommendedStopLoss);
      setUrgentPositions((prev) => prev.filter((p) => p.id !== pos.id));
      setConfigToast(`${pos.symbol}: Stop → ${formatPrice(res.activeStopLoss)}`);
      setTimeout(() => setConfigToast(null), 3000);
      await loadPortfolioUrgent();
    } catch (err) {
      console.error('[Meridian Radar] Stop upgrade failed:', err);
    } finally {
      setUpgradingStopId(null);
    }
  };

  const activeRawList = useMemo(() => {
    if (vectorTab === 'SHORT') return shortResults;
    if (vectorTab === 'WATCHLIST') return watchlistResults;
    return longResults;
  }, [vectorTab, longResults, shortResults, watchlistResults]);

  const sectors = useMemo(() => {
    const s = new Set<string>();
    for (const r of longResults) s.add(r.sector);
    return Array.from(s).sort();
  }, [longResults]);

  const displayedRows = useMemo(() => {
    let rows = activeRawList;
    if (onlyPassedGates && vectorTab !== 'WATCHLIST') {
      rows = rows.filter((r) => r.passedGates);
    }
    if (recFilter !== 'ALL') {
      rows = rows.filter((r) => r.recommendation === recFilter);
    }
    if (sectorFilter) {
      rows = rows.filter((r) => r.sector === sectorFilter);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.ticker.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.sector.toLowerCase().includes(q)
      );
    }
    if (sortBy !== 'score') {
      rows = [...rows].sort((a, b) => {
        if (sortBy === 'gap') return b.targetGapPct - a.targetGapPct;
        if (sortBy === 'rsi') return a.rsi14 - b.rsi14;
        if (sortBy === 'atr') return a.atr14Pct - b.atr14Pct;
        if (sortBy === 'mcap') return b.marketCapB - a.marketCapB;
        return b.finalScore - a.finalScore;
      });
    }
    return rows;
  }, [activeRawList, onlyPassedGates, vectorTab, recFilter, sectorFilter, searchQuery, sortBy]);

  const paginatedRows = useMemo(
    () => displayedRows.slice(0, visibleCount),
    [displayedRows, visibleCount]
  );

  useEffect(() => {
    setVisibleCount(50);
  }, [vectorTab, recFilter, sectorFilter, searchQuery, sortBy, universeType]);

  // Market Breadth 30d A/D Line SVG sparkline
  const adSparkPath = useMemo(() => {
    const pts = breadth?.history ?? [];
    if (pts.length < 3) return '';
    const W = 130;
    const H = 28;
    const vals = pts.map((p) => p.adLineCumulative);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(1, max - min);
    return pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * W;
        const y = H - 3 - ((p.adLineCumulative - min) / span) * (H - 6);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [breadth]);

  const getActionMeta = (r: DailyScanResult) => {
    if (r.vectorType === 'SHORT') {
      if (r.recommendation === 'SELL') return { label: t('radarShortSell'), cls: 'pill-down' };
      if (r.recommendation === 'HOLD') return { label: t('radarShortWatch'), cls: 'pill-fair' };
      return { label: t('radarShortClose'), cls: 'pill-info' };
    }
    if (r.recommendation === 'BUY') return { label: t('radarActionBuy'), cls: 'pill-up' };
    if (r.recommendation === 'HOLD') return { label: t('radarActionHold'), cls: 'pill-fair' };
    return { label: t('radarActionSell'), cls: 'pill-down' };
  };

  const renderCalibrationControls = (prefix: string) => {
    if (!config) return null;
    const wSum = Math.round(
      (config.weightTarget + config.weightRsi + config.weightVolatility + config.weightNews) * 100
    );
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Target Source Toggle */}
        <div>
          <div className="kpi-label" style={{ marginBottom: 6 }}>
            {t('radarTargetSource')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              id={`${prefix}-target-weighted`}
              className={`filter-chip ${config.targetSource === 'weighted' ? 'selected' : ''}`}
              onClick={() => void runWhatIf({ ...config, targetSource: 'weighted' })}
            >
              {t('radarTargetWeighted')}
            </button>
            <button
              type="button"
              id={`${prefix}-target-consensus`}
              className={`filter-chip ${config.targetSource === 'consensus' ? 'selected' : ''}`}
              onClick={() => void runWhatIf({ ...config, targetSource: 'consensus' })}
            >
              {t('radarTargetConsensus')}
            </button>
          </div>
        </div>

        {/* Weight Presets */}
        <div>
          <div className="kpi-label" style={{ marginBottom: 6 }}>
            {t('radarPresets')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {WEIGHT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                id={`${prefix}-preset-${p.id}`}
                className="btn btn-sm"
                style={{ fontSize: 11 }}
                onClick={() => void runWhatIf({ ...config, ...p.weights })}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Linked Weight Sliders */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">4-Parameter Weights</span>
            <span className="pill pill-info mono" id={`${prefix}-weight-sum`}>
              {wSum}%
            </span>
          </div>
          {(
            [
              ['weightTarget', t('radarWeightTarget'), '#38bdf8'],
              ['weightRsi', t('radarWeightRsi'), '#10b981'],
              ['weightVolatility', t('radarWeightVol'), '#f59e0b'],
              ['weightNews', t('radarWeightNews'), '#06b6d4'],
            ] as const
          ).map(([key, label, color]) => {
            const pct = Math.round(config[key] * 100);
            return (
              <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span>{label}</span>
                  <span className="mono" style={{ fontWeight: 700, color }}>
                    {pct}%
                  </span>
                </div>
                <input
                  id={`${prefix}-slider-${key}`}
                  type="range"
                  min="0"
                  max="85"
                  step="5"
                  value={pct}
                  onChange={(e) => handleWeightSlider(key, Number(e.target.value))}
                />
              </label>
            );
          })}
        </div>

        {/* Threshold Gates */}
        <div>
          <div className="kpi-label" style={{ marginBottom: 6 }}>
            {t('radarGatesTitle')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              id={`${prefix}-gate-ma200`}
              className={`filter-chip ${config.useMa200Gate ? 'selected' : ''}`}
              onClick={() => void runWhatIf({ ...config, useMa200Gate: !config.useMa200Gate })}
            >
              {t('radarGateMa200')}
            </button>
            <button
              type="button"
              id={`${prefix}-gate-ma150`}
              className={`filter-chip ${config.useMa150Gate ? 'selected' : ''}`}
              onClick={() => void runWhatIf({ ...config, useMa150Gate: !config.useMa150Gate })}
            >
              {t('radarGateMa150')}
            </button>
            <button
              type="button"
              id={`${prefix}-gate-bb`}
              className={`filter-chip ${config.useBollingerGate ? 'selected' : ''}`}
              onClick={() =>
                void runWhatIf({ ...config, useBollingerGate: !config.useBollingerGate })
              }
            >
              {t('radarGateBollinger')}
            </button>
          </div>
        </div>

        {/* Institutional & Breadth Confirmation Filter */}
        <div>
          <div className="kpi-label" style={{ marginBottom: 6 }}>
            {t('radarConfirmTitle')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            <button
              type="button"
              id={`${prefix}-toggle-inst`}
              className={`filter-chip ${config.useInstFlowFilter ? 'selected' : ''}`}
              onClick={() =>
                void runWhatIf({ ...config, useInstFlowFilter: !config.useInstFlowFilter })
              }
            >
              {t('radarInstFilter')}
            </button>
            <button
              type="button"
              id={`${prefix}-toggle-breadth`}
              className={`filter-chip ${config.useBreadthFilter ? 'selected' : ''}`}
              onClick={() =>
                void runWhatIf({ ...config, useBreadthFilter: !config.useBreadthFilter })
              }
            >
              {t('radarBreadthFilter')}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              id={`${prefix}-mode-advisory`}
              className={`btn btn-sm ${config.confirmationMode === 'ADVISORY' ? 'btn-active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void runWhatIf({ ...config, confirmationMode: 'ADVISORY' })}
            >
              {t('radarModeAdvisory')}
            </button>
            <button
              type="button"
              id={`${prefix}-mode-strict`}
              className={`btn btn-sm ${config.confirmationMode === 'STRICT' ? 'btn-active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void runWhatIf({ ...config, confirmationMode: 'STRICT' })}
            >
              {t('radarModeStrict')}
            </button>
          </div>
        </div>

        {/* Save Config Button */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            id={`${prefix}-btn-save-config`}
            className="btn btn-primary btn-sm"
            disabled={savingConfig}
            onClick={() => void handleSaveConfig()}
          >
            <Database size={13} /> {t('radarSaveConfig')}
          </button>
          {configToast && <span className="pill pill-up">{configToast}</span>}
          {simulating && <span className="text-muted mono" style={{ fontSize: 11 }}>What-If...</span>}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* TIER 1: URGENT PORTFOLIO ACTIONS STRIP (Priority Stack on Mobile, Top Banner on PC) */}
      {urgentPositions.length > 0 && (
        <section
          className="panel"
          id="radar-urgent-actions"
          aria-label={t('urgentActionsTitle')}
          style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}
        >
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>
              <AlertTriangle size={14} />
              <span>{t('urgentActionsTitle')} ({urgentPositions.length})</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {urgentPositions.slice(0, 4).map((pos) => (
                <div
                  key={pos.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="mono" style={{ fontWeight: 700 }}>{pos.symbol}</span>
                  <span className={`pill ${pos.vectorType === 'SHORT' ? 'pill-down' : 'pill-info'}`}>
                    {pos.vectorType || 'LONG'}
                  </span>
                  {pos.stopCalc?.shouldUpgradeStop ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={upgradingStopId === pos.id}
                      onClick={() => void handleOneTapUpgradeStop(pos)}
                    >
                      <Check size={12} /> {t('confirmStopUpgradeBtn')} →{' '}
                      {formatPrice(pos.stopCalc.recommendedStopLoss)} (
                      {formatSignedPct(pos.stopCalc.lockedProfitPct)})
                    </button>
                  ) : (
                    <a href={`/portfolio?positionId=${encodeURIComponent(pos.id)}`} className="btn btn-sm">
                      {pos.radarRecommendation} · {formatPrice(pos.livePrice)}
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TIER 1: MARKET BREADTH HEALTH BANNER (Section 10.3 & 10.5) */}
      <section className="panel" id="market-breadth-banner" aria-label={t('breadthTitle')}>
        <div className="panel-body radar-breadth-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={16} style={{ color: '#38bdf8' }} />
              <span style={{ fontWeight: 700, fontSize: 13 }}>{t('breadthTitle')}</span>
            </div>
            {breadth && (
              <span
                id="breadth-regime-badge"
                className={`pill ${
                  breadth.breadthRegime === 'RISK_ON'
                    ? 'pill-up'
                    : breadth.breadthRegime === 'RISK_OFF'
                      ? 'pill-down'
                      : 'pill-fair'
                }`}
              >
                {breadth.breadthRegime === 'RISK_ON'
                  ? t('breadthRiskOn')
                  : breadth.breadthRegime === 'RISK_OFF'
                    ? t('breadthRiskOff')
                    : t('breadthNeutral')}
              </span>
            )}
            {breadth?.divergenceFlag && (
              <span className="pill pill-down" style={{ gap: 4 }}>
                <AlertTriangle size={11} /> {t('breadthDivergenceWarn')}
              </span>
            )}
          </div>

          {breadth && (
            <div className="radar-breadth-metrics mono">
              <span>
                <span className="text-muted">{t('breadthAdvDec')}:</span>{' '}
                <strong className="text-up">{breadth.advancingCount}↑</strong> /{' '}
                <strong className="text-down">{breadth.decliningCount}↓</strong> (A/D{' '}
                <strong>{breadth.adRatio.toFixed(2)}</strong>)
              </span>
              <span>
                <span className="text-muted">{t('breadthAbove50')}:</span>{' '}
                <strong>{breadth.pctAboveMa50.toFixed(0)}%</strong>
              </span>
              <span>
                <span className="text-muted">{t('breadthAbove200')}:</span>{' '}
                <strong>{breadth.pctAboveMa200.toFixed(0)}%</strong>
              </span>
              <span>
                <span className="text-muted">{t('breadthUpDownVol')}:</span>{' '}
                <strong>{breadth.upVolumeRatio.toFixed(2)}x</strong>
              </span>
              {adSparkPath && (
                <svg width="130" height="28" viewBox="0 0 130 28" aria-label="30d A/D Line">
                  <path d={adSparkPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                </svg>
              )}
            </div>
          )}
        </div>
      </section>

      {/* HEADER & VECTOR / HORIZON SELECTORS */}
      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Radar size={18} style={{ color: '#38bdf8' }} />
                <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{t('radarTitle')}</h1>
                {storage && (
                  <span className="pill pill-info" style={{ gap: 4 }}>
                    <Database size={11} /> {storage.label}
                  </span>
                )}
                <span id="radar-cron-badge" className="pill pill-up mono" style={{ fontSize: 10.5 }}>
                  Auto Cron · {cronSchedule}
                </span>
                {liveQuotesCount > 0 && (
                  <span className="pill pill-info mono" style={{ fontSize: 10.5 }}>
                    {liveQuotesCount} live quotes
                  </span>
                )}
              </div>
              <p className="text-muted" style={{ fontSize: 12.5, margin: '4px 0 0' }}>
                {t('radarSubtitle')}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                id="radar-universe-select"
                aria-label="Universe Index"
                value={universeType}
                onChange={(e) => setUniverseType(e.target.value as 'SP500_NDX100' | 'NDX100')}
                className="radar-select"
              >
                <option value="SP500_NDX100">S&amp;P 500 + NDX 100 (500+)</option>
                <option value="NDX100">Nasdaq 100 (~103)</option>
              </select>

              {/* Horizon Selector */}
              <div className="chip-row" role="group" aria-label="Scanner Horizon">
                {(
                  [
                    ['daily', t('radarHorizonDaily')],
                    ['weekly', t('radarHorizonWeekly')],
                    ['monthly', t('radarHorizonMonthly')],
                  ] as const
                ).map(([hKey, label]) => (
                  <button
                    key={hKey}
                    type="button"
                    id={`radar-horizon-${hKey}`}
                    className={`btn btn-sm ${horizon === hKey ? 'btn-active' : ''}`}
                    onClick={() => setHorizon(hKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                id="btn-radar-run-scan"
                className="btn btn-sm btn-primary"
                disabled={loading || batchRunning}
                onClick={() => void handleRunFullBatch()}
              >
                <RefreshCw size={13} />{' '}
                {batchRunning || loading ? t('radarScanning') : t('radarRunScanNow')}
              </button>
            </div>
          </div>

          {/* Primary Vector Tabs */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="tablist">
              <button
                type="button"
                role="tab"
                id="radar-tab-long"
                aria-selected={vectorTab === 'LONG'}
                className={`btn ${vectorTab === 'LONG' ? 'btn-active' : ''}`}
                style={{ minHeight: 40 }}
                onClick={() => setVectorTab('LONG')}
              >
                <TrendingUp size={15} className="text-up" /> {t('radarVectorLong')} ({longResults.length})
              </button>
              <button
                type="button"
                role="tab"
                id="radar-tab-short"
                aria-selected={vectorTab === 'SHORT'}
                className={`btn ${vectorTab === 'SHORT' ? 'btn-active' : ''}`}
                style={{ minHeight: 40 }}
                onClick={() => setVectorTab('SHORT')}
              >
                <TrendingDown size={15} className="text-down" /> {t('radarVectorShort')} ({shortResults.length})
              </button>
              <button
                type="button"
                role="tab"
                id="radar-tab-watchlist"
                aria-selected={vectorTab === 'WATCHLIST'}
                className={`btn ${vectorTab === 'WATCHLIST' ? 'btn-active' : ''}`}
                style={{ minHeight: 40 }}
                onClick={() => setVectorTab('WATCHLIST')}
              >
                <Bookmark size={15} /> {t('radarVectorWatchlist')} ({watchlistResults.length})
              </button>
              <button
                type="button"
                role="tab"
                id="radar-tab-backtest"
                aria-selected={vectorTab === 'BACKTEST'}
                className={`btn ${vectorTab === 'BACKTEST' ? 'btn-active' : ''}`}
                style={{ minHeight: 40 }}
                onClick={() => setVectorTab('BACKTEST')}
              >
                <BarChart3 size={15} className="text-info" />{' '}
                {locale === 'he' ? 'בק-טסט 30/60/90 יום' : 'Backtest (30/60/90d)'}
              </button>
            </div>

            {/* Mobile Filters & Weights Bottom Sheet Trigger */}
            <button
              type="button"
              id="btn-mobile-open-calibration"
              className="btn btn-sm show-mobile-only"
              style={{ minHeight: 40 }}
              onClick={() => setMobileSheetOpen(true)}
            >
              <Sliders size={14} /> {t('radarOpenFiltersMobile')}
            </button>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-label">{t('radarKpiLongBuys')}</div>
              <div className="kpi-value text-up mono" id="radar-kpi-long-buys">
                {runMeta?.longBuyCount ?? 0}
              </div>
              <div className="kpi-sub mono">
                of {runMeta?.totalScanned ?? 0} scanned
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('radarKpiShortSells')}</div>
              <div className="kpi-value text-down mono" id="radar-kpi-short-sells">
                {runMeta?.shortSellCount ?? 0}
              </div>
              <div className="kpi-sub mono">Below MA 200</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('radarKpiStatusChanged')}</div>
              <div className="kpi-value mono">{runMeta?.statusChangedCount ?? 0}</div>
              <div className="kpi-sub mono">{runMeta?.runDate ?? '—'}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('radarKpiGuardrails')}</div>
              <div className="kpi-value mono" style={{ color: '#f59e0b' }}>
                {runMeta?.guardrailAlertCount ?? 0}
              </div>
              <div className="kpi-sub mono">
                {config?.confirmationMode ?? 'STRICT'} mode
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TIER 2: DESKTOP SPLIT (RESULTS + LIVE WHAT-IF CALIBRATION PANEL) */}
      <div className="radar-main-grid">
        {/* Left/Main Column: Backtest Lab OR Quick Filter Chips + Table (Desktop) / Compact Cards (Mobile) */}
        <section className="panel" style={{ minWidth: 0 }}>
          {vectorTab === 'BACKTEST' ? (
            <RadarBacktestPanel
              report={backtestReport}
              loading={backtestLoading}
              onRunBacktest={() => void loadBacktest()}
              appliedProfileId={appliedProfileId}
              onApplyOptimalWeights={(weights: BacktestWeightProfileRow['weights']) => {
                if (!config) return;
                const match = backtestReport?.weightOptimization.find(
                  (p) =>
                    p.weights.weightTarget === weights.weightTarget &&
                    p.weights.weightRsi === weights.weightRsi
                );
                setAppliedProfileId(match?.profileId ?? 'optimal');
                void runWhatIf({ ...config, ...weights });
              }}
            />
          ) : (
            <>
              <div className="panel-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    id="radar-search-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={locale === 'he' ? 'סנן סימול / חברה...' : 'Filter ticker / company...'}
                    className="radar-input"
                    style={{ width: 155 }}
                  />
                  {(['ALL', 'BUY', 'HOLD', 'SELL'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      id={`radar-filter-rec-${r.toLowerCase()}`}
                      className={`filter-chip ${recFilter === r ? 'selected' : ''}`}
                      onClick={() => setRecFilter(r)}
                    >
                      {r}
                    </button>
                  ))}
                  {vectorTab !== 'WATCHLIST' && (
                    <button
                      type="button"
                      id="radar-filter-gates-only"
                      className={`filter-chip ${onlyPassedGates ? 'selected' : ''}`}
                      onClick={() => setOnlyPassedGates((v) => !v)}
                    >
                      <ShieldCheck size={12} /> Gates Passed Only
                    </button>
                  )}
                  <select
                    aria-label="Sector filter"
                    value={sectorFilter}
                    onChange={(e) => setSectorFilter(e.target.value)}
                    className="radar-select"
                  >
                    <option value="">All Sectors</option>
                    {sectors.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                  <select
                    id="radar-sort-select"
                    aria-label="Sort results"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'score' | 'gap' | 'rsi' | 'atr' | 'mcap')
                    }
                    className="radar-select"
                  >
                    <option value="score">Sort: Score</option>
                    <option value="gap">Sort: Target Gap %</option>
                    <option value="rsi">Sort: RSI (Low→High)</option>
                    <option value="atr">Sort: ATR% (Low→High)</option>
                    <option value="mcap">Sort: Market Cap</option>
                  </select>
                </div>
                <span className="mono text-muted" style={{ fontSize: 11.5 }} id="radar-results-count">
                  Showing {paginatedRows.length} of {displayedRows.length}
                </span>
              </div>

              <div className="panel-body" style={{ padding: 0 }}>
            {loading && displayedRows.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center' }} className="text-muted">
                {t('radarScanning')}
              </div>
            ) : (
              <>
                {/* DESKTOP INTERACTIVE TABLE (>= 768px) */}
                <div className="table-scroll hide-mobile">
                  <table className="data-table" id="radar-results-table">
                    <thead>
                      <tr>
                        <th>Ticker</th>
                        <th>Action</th>
                        <th>Score</th>
                        <th>Target Gap</th>
                        <th>RSI (14)</th>
                        <th>ATR% / σ</th>
                        <th>MA200 / BB</th>
                        <th>Inst. Flow</th>
                        <th>News</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedRows.map((row) => {
                        const act = getActionMeta(row);
                        return (
                          <tr
                            key={`${row.ticker}-${row.vectorType}`}
                            className="clickable"
                            data-radar-ticker={row.ticker}
                            onClick={() => openDrawerForItem(row, 'overview')}
                          >
                            <td>
                              <div style={{ fontWeight: 700 }} className="mono">
                                {row.ticker}
                              </div>
                              <div className="text-muted" style={{ fontSize: 11 }}>
                                {formatPrice(row.closePrice)} ({formatSignedPct(row.changePct)})
                              </div>
                            </td>
                            <td>
                              <span className={`pill ${act.cls}`}>{act.label}</span>
                            </td>
                            <td>
                              <strong className="mono" style={{ fontSize: 14 }}>
                                {row.finalScore.toFixed(0)}
                              </strong>
                            </td>
                            <td className={`mono ${row.targetGapPct >= 0 ? 'text-up' : 'text-down'}`}>
                              {formatSignedPct(row.targetGapPct)}
                              <div className="text-muted" style={{ fontSize: 10.5 }}>
                                {formatPrice(row.targetPrice)}
                              </div>
                            </td>
                            <td
                              className={`mono ${
                                row.rsi14 >= 70 ? 'text-down' : row.rsi14 <= 45 ? 'text-up' : ''
                              }`}
                            >
                              {row.rsi14.toFixed(1)}
                            </td>
                            <td className="mono">
                              {row.atr14Pct.toFixed(2)}%
                              <div className="text-muted" style={{ fontSize: 10.5 }}>
                                {row.atrRatio7_30.toFixed(2)}x · σ{row.stddev10dPct.toFixed(1)}%
                              </div>
                            </td>
                            <td>
                              <span className={`pill ${row.gateCheck.ma200Passed ? 'pill-up' : 'pill-down'}`}>
                                {row.aboveMa200 ? '>MA200' : '<MA200'}
                              </span>
                              <div className="text-muted mono" style={{ fontSize: 10.5, marginTop: 2 }}>
                                BB {row.bbPositionPct.toFixed(0)}%
                              </div>
                            </td>
                            <td
                              title={`5d Net Block: ${(row.instFlowSummary.netBlockFlowRatio5d * 100).toFixed(1)}% · CMF-20: ${row.instFlowSummary.cmf20.toFixed(2)}`}
                            >
                              <span
                                className={`pill ${
                                  row.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                                    ? 'pill-up'
                                    : row.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                                      ? 'pill-down'
                                      : 'pill-info'
                                }`}
                              >
                                {row.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                                  ? t('radarInstAccum')
                                  : row.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                                    ? t('radarInstDist')
                                    : t('radarInstNeutral')}
                              </span>
                            </td>
                            <td title={row.newsTopHeadline ?? 'No recent headlines'}>
                              <span
                                className={`pill mono ${
                                  row.newsSentimentAvg > 0.15
                                    ? 'pill-up'
                                    : row.newsSentimentAvg < -0.15
                                      ? 'pill-down'
                                      : 'pill-info'
                                }`}
                                style={{ gap: 4 }}
                              >
                                <Newspaper size={11} /> {row.newsScore.toFixed(0)}
                              </span>
                            </td>
                            <td style={{ maxWidth: 210, fontSize: 11.5 }} className="text-secondary">
                              {translateReasonTag(row.reasonTag, locale)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* MOBILE COMPACT STOCK CARDS (< 768px — ZERO HORIZONTAL SCROLL!) */}
                <div className="show-mobile-only radar-mobile-cards" id="radar-mobile-cards">
                  {paginatedRows.map((row) => {
                    const act = getActionMeta(row);
                    return (
                      <button
                        key={`${row.ticker}-${row.vectorType}-mob`}
                        type="button"
                        className="radar-mobile-card"
                        data-radar-card={row.ticker}
                        onClick={() => openDrawerForItem(row, 'overview')}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
                              {row.ticker}
                            </span>
                            <span className={`pill ${act.cls}`}>{act.label}</span>
                          </div>
                          <span className="pill pill-info mono" style={{ fontWeight: 700 }}>
                            {row.finalScore.toFixed(0)}/100
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 12, marginTop: 6 }}>
                          <span className="mono">
                            {formatPrice(row.closePrice)}{' '}
                            <span className={row.changePct >= 0 ? 'text-up' : 'text-down'}>
                              ({formatSignedPct(row.changePct)})
                            </span>
                          </span>
                          <span className={`mono ${row.targetGapPct >= 0 ? 'text-up' : 'text-down'}`}>
                            Tgt {formatSignedPct(row.targetGapPct)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, width: '100%' }}>
                          <span className="pill pill-info mono">RSI {row.rsi14.toFixed(0)}</span>
                          <span className="pill pill-info mono">ATR {row.atr14Pct.toFixed(1)}%</span>
                          <span
                            className={`pill ${
                              row.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                                ? 'pill-up'
                                : row.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                                  ? 'pill-down'
                                  : 'pill-info'
                            }`}
                          >
                            {row.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                              ? t('radarInstAccum')
                              : row.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                                ? t('radarInstDist')
                                : t('radarInstNeutral')}
                          </span>
                        </div>
                        <div className="text-muted" style={{ fontSize: 11.5, marginTop: 6, textAlign: 'start', width: '100%' }}>
                          {translateReasonTag(row.reasonTag, locale)}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Pagination / Load More Footer for 500+ Rows */}
                {displayedRows.length > paginatedRows.length && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      gap: 10,
                      padding: 12,
                      borderTop: '1px solid var(--border-subtle)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      id="radar-btn-load-more"
                      className="btn btn-sm"
                      style={{ minHeight: 38 }}
                      onClick={() => setVisibleCount((c) => c + 50)}
                    >
                      {locale === 'he' ? 'טען עוד 50 מניות' : 'Load 50 More'} ({paginatedRows.length}/
                      {displayedRows.length})
                    </button>
                    <button
                      type="button"
                      id="radar-btn-show-all"
                      className="btn btn-sm btn-ghost"
                      style={{ minHeight: 38 }}
                      onClick={() => setVisibleCount(displayedRows.length)}
                    >
                      {locale === 'he' ? `הצג הכל (${displayedRows.length})` : `Show All (${displayedRows.length})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          </>
          )}
        </section>

        {/* Right Sidebar (Desktop >= 1024px): Live What-If Calibration Panel */}
        <aside className="panel hide-mobile" id="radar-calibration-panel">
          <div className="panel-header">
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sliders size={14} /> {t('radarCalibrationTitle')}
            </h2>
          </div>
          <div className="panel-body">{renderCalibrationControls('desk')}</div>
        </aside>
      </div>

      {/* MOBILE BOTTOM SHEET FOR WEIGHT CALIBRATION & GATES */}
      {mobileSheetOpen && (
        <div
          className="radar-sheet-backdrop show-mobile-only"
          id="radar-mobile-calibration-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSheetOpen(false);
          }}
        >
          <div className="radar-sheet-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 14 }}>{t('radarCalibrationTitle')}</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMobileSheetOpen(false)}
                aria-label={t('close')}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ overflowY: 'auto', maxHeight: '64vh', paddingBottom: 12 }}>
              {renderCalibrationControls('mob')}
            </div>
            <button
              type="button"
              id="btn-mobile-apply-filters"
              className="btn btn-primary"
              style={{ width: '100%', minHeight: 44, justifyContent: 'center', marginTop: 8 }}
              onClick={() => setMobileSheetOpen(false)}
            >
              {t('radarApplyFilters')} ({displayedRows.length})
            </button>
          </div>
        </div>
      )}

      {/* TIER 3: EXPLAINABILITY DRAWER (Desktop Slide-over / Mobile Full-Screen Sheet) */}
      {selectedItem && config && (
        <RadarExplainabilityDrawer
          item={selectedItem}
          config={config}
          breadth={breadth}
          initialTab={drawerInitialTab}
          onClose={() => setSelectedItem(null)}
          onQuickAddWatchlist={handleQuickAddWatchlist}
          onQuickOpenPosition={handleQuickOpenPosition}
        />
      )}
    </div>
  );
}

export default function RadarPage() {
  return (
    <Suspense fallback={<div className="panel"><div className="panel-body text-muted">Loading Daily Dual-Vector Radar...</div></div>}>
      <RadarContent />
    </Suspense>
  );
}
