'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  computeWeightedAnalystAnalysis,
  type AggregationMode,
  type EquityDetail,
  type SignalMatrixScenario,
  type StockConsensusSnapshotRecord,
  type WeightedAnalysisResult,
} from '@meridian/core';
import { api, type WatchlistStorageInfo } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { translateRating } from '@/lib/i18n';
import { formatPrice, formatSignedDollar, formatSignedPct } from '@/lib/format';

interface WeightedAnalystEngineProps {
  equity: EquityDetail;
}

type SortKey = 'weightPct' | 'adjustedScore' | 'priceTarget' | 'publishedAt' | 'evaluatedCount' | 'avgBiasPct';

function ConfidenceSemiGauge({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 46;
  const cx = 60;
  const cy = 56;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor =
    clamped >= 70 ? '#10b981' : clamped >= 50 ? '#38bdf8' : clamped >= 35 ? '#f59e0b' : '#ef4444';

  return (
    <svg width="120" height="70" viewBox="0 0 120 70" style={{ flexShrink: 0, display: 'block' }}>
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#1b2635"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
      />
      <text
        x={cx}
        y={cy - 8}
        textAnchor="middle"
        fill="#f1f5f9"
        fontSize="19"
        fontWeight="750"
        className="mono"
      >
        {Math.round(clamped)}
      </text>
      <text x={cx} y={cy + 7} textAnchor="middle" fill="#64748b" fontSize="9.5" className="mono">
        / 100
      </text>
    </svg>
  );
}

function SnapshotSparkline({ snapshots }: { snapshots: StockConsensusSnapshotRecord[] }) {
  if (snapshots.length < 2) return null;
  const w = 320;
  const h = 48;
  const pad = 4;
  const allVals = snapshots.flatMap((s) => [s.simpleAvgTarget, s.weightedTarget]);
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(0.01, maxV - minV);

  const toX = (i: number) => pad + (i / (snapshots.length - 1)) * (w - pad * 2);
  const toY = (v: number) => h - pad - ((v - minV) / span) * (h - pad * 2);

  const simplePts = snapshots.map((s, i) => `${toX(i).toFixed(1)},${toY(s.simpleAvgTarget).toFixed(1)}`).join(' ');
  const weightedPts = snapshots.map((s, i) => `${toX(i).toFixed(1)},${toY(s.weightedTarget).toFixed(1)}`).join(' ');

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      <polyline fill="none" stroke="#64748b" strokeWidth="1.5" strokeDasharray="3 3" points={simplePts} />
      <polyline fill="none" stroke="#38bdf8" strokeWidth="2.2" points={weightedPts} />
    </svg>
  );
}

export function WeightedAnalystEngine({ equity }: WeightedAnalystEngineProps) {
  const { locale, t } = useLanguage();

  const [baseAnalysis, setBaseAnalysis] = useState<WeightedAnalysisResult | null>(null);
  const [snapshots, setSnapshots] = useState<StockConsensusSnapshotRecord[]>([]);
  const [storage, setStorage] = useState<WatchlistStorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Personal Tuning Drawer controls (reactive in <1ms client-side!)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [windowDays, setWindowDays] = useState<90 | 180 | 365>(180);
  const [alpha, setAlpha] = useState<number>(2.0);
  const [minForecasts, setMinForecasts] = useState<number>(0);
  const [aggregation, setAggregation] = useState<AggregationMode>('mean');
  const [winsorizeOutliers, setWinsorizeOutliers] = useState<boolean>(true);
  const [earningsStalenessPenalty, setEarningsStalenessPenalty] = useState<boolean>(true);

  // Analyst Breakdown table sort & filter
  const [sortKey, setSortKey] = useState<SortKey>('weightPct');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [ratingFilter, setRatingFilter] = useState<'all' | 'buy' | 'hold' | 'sell'>('all');
  const [hidePreEarnings, setHidePreEarnings] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Load full 365-day window from DB once so client tuning drawer can slice 90/180/365d instantaneously!
      const res = await api.getWeightedAnalysis(equity.symbol, {
        windowDays: 365,
        alpha: 2.0,
        minForecasts: 0,
        aggregation: 'mean',
      });
      setBaseAnalysis(res.analysis);
      setSnapshots(res.snapshots);
      setStorage(res.storage);
    } catch (err) {
      console.error('[Meridian] Weighted analysis load error:', err);
    } finally {
      setLoading(false);
    }
  }, [equity.symbol]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunSync = async () => {
    setSyncing(true);
    try {
      const res = await api.syncWeightedAnalysis(equity.symbol);
      setBaseAnalysis(res.analysis);
      setSnapshots(res.snapshots);
      setStorage(res.storage);
    } finally {
      setSyncing(false);
    }
  };

  // Real-time tuned calculation using @meridian/core pure engine
  const liveAnalysis = useMemo(() => {
    if (!baseAnalysis) return null;
    return computeWeightedAnalystAnalysis({
      symbol: equity.symbol,
      currentPrice: equity.tick.lastPrice,
      forecasts: baseAnalysis.analysts,
      lastEarningsDate: baseAnalysis.lastEarningsDate ?? equity.fundamentals.catalystLog.reportDate,
      params: {
        windowDays,
        alpha,
        minForecasts,
        aggregation,
        winsorizeOutliers,
        earningsStalenessPenalty,
      },
      overrideDistribution: equity.consensus.distribution,
    });
  }, [
    baseAnalysis,
    equity.symbol,
    equity.tick.lastPrice,
    equity.fundamentals.catalystLog.reportDate,
    equity.consensus.distribution,
    windowDays,
    alpha,
    minForecasts,
    aggregation,
    winsorizeOutliers,
    earningsStalenessPenalty,
  ]);

  const sortedAnalysts = useMemo(() => {
    if (!liveAnalysis) return [];
    let rows = [...liveAnalysis.analysts];
    if (ratingFilter === 'buy') rows = rows.filter((r) => r.normalizedRating >= 4);
    else if (ratingFilter === 'hold') rows = rows.filter((r) => r.normalizedRating === 3);
    else if (ratingFilter === 'sell') rows = rows.filter((r) => r.normalizedRating <= 2);
    if (hidePreEarnings) rows = rows.filter((r) => !r.isPreEarnings);

    rows.sort((a, b) => {
      const dir = sortDesc ? -1 : 1;
      if (sortKey === 'publishedAt') {
        return a.publishedAt.localeCompare(b.publishedAt) * dir;
      }
      return (Number(a[sortKey]) - Number(b[sortKey])) * dir;
    });
    return rows;
  }, [liveAnalysis, ratingFilter, hidePreEarnings, sortKey, sortDesc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const getSignalMeta = (scenario: SignalMatrixScenario) => {
    switch (scenario) {
      case 'strong_quality_consensus':
        return {
          cls: 'strong',
          pill: 'pill-up',
          title: t('signalStrongTitle'),
          desc: t('signalStrongDesc'),
        };
      case 'contrarian_bullish':
        return {
          cls: 'contrarian',
          pill: 'pill-info',
          title: t('signalContrarianTitle'),
          desc: t('signalContrarianDesc'),
        };
      case 'optimism_trap':
        return {
          cls: 'trap',
          pill: 'pill-fair',
          title: t('signalTrapTitle'),
          desc: t('signalTrapDesc'),
        };
      case 'consensus_weakness':
        return {
          cls: 'weak',
          pill: 'pill-down',
          title: t('signalWeakTitle'),
          desc: t('signalWeakDesc'),
        };
      default:
        return {
          cls: 'neutral',
          pill: 'pill-neutral',
          title: t('signalNeutralTitle'),
          desc: t('signalNeutralDesc'),
        };
    }
  };

  if (loading && !liveAnalysis) {
    return (
      <section className="panel" aria-label={t('weightedEngineTitle')}>
        <div className="panel-body text-muted" style={{ textAlign: 'center', padding: 24 }}>
          Loading weighted analyst confidence model...
        </div>
      </section>
    );
  }

  if (!liveAnalysis) return null;

  const sig = getSignalMeta(liveAnalysis.signalScenario);
  const upsideTone =
    liveAnalysis.upsideWeightedPct >= 5
      ? 'text-up'
      : liveAnalysis.upsideWeightedPct <= -5
        ? 'text-down'
        : 'text-fair';
  const qualityTone =
    liveAnalysis.qualitySpreadPct >= 1
      ? 'pill-up'
      : liveAnalysis.qualitySpreadPct <= -1
        ? 'pill-fair'
        : 'pill-neutral';

  // Range axis normalization (Low..High including Spot)
  const axisMin = Math.min(liveAnalysis.targetLow, liveAnalysis.currentPrice) * 0.98;
  const axisMax = Math.max(liveAnalysis.targetHigh, liveAnalysis.currentPrice) * 1.02;
  const axisSpan = Math.max(0.01, axisMax - axisMin);
  const pctOnAxis = (val: number) =>
    Math.max(2, Math.min(98, ((val - axisMin) / axisSpan) * 100));

  const conf = liveAnalysis.marketConfidence;
  const distTotal = Math.max(1, conf.buyCount + conf.holdCount + conf.sellCount);

  return (
    <section className="panel" id="weighted-analyst-engine" aria-label={t('weightedEngineTitle')}>
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={14} className="text-info" />
            <span>{t('weightedEngineTitle')}</span>
          </h2>
          <div className="panel-subtitle">{t('weightedEngineSub')}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {storage && (
            <span className="pill pill-neutral" style={{ gap: 4 }}>
              <Database size={11} /> {storage.label}
            </span>
          )}
          <button
            type="button"
            id="btn-toggle-tuning"
            className={`btn btn-sm ${drawerOpen ? 'btn-active' : ''}`}
            onClick={() => setDrawerOpen((o) => !o)}
          >
            <SlidersHorizontal size={12} />
            <span>{t('tuningDrawerBtn')}</span>
            {drawerOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          <button
            type="button"
            id="btn-sync-weighted"
            className="btn btn-sm"
            disabled={syncing}
            onClick={() => void handleRunSync()}
          >
            <RefreshCw size={12} className={syncing ? 'spin' : ''} />
            <span>{t('runEvalSyncBtn')}</span>
          </button>
        </div>
      </div>

      <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Collapsible Personal Tuning Drawer */}
        {drawerOpen && (
          <div className="tuning-drawer" id="personal-tuning-drawer">
            <div className="tuning-control">
              <label>{t('tuningWindowLabel')}</label>
              <div className="chip-row">
                {([90, 180, 365] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    id={`tuning-window-${days}`}
                    className={`btn btn-sm ${windowDays === days ? 'btn-active' : ''}`}
                    onClick={() => setWindowDays(days)}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            </div>

            <div className="tuning-control">
              <label htmlFor="tuning-alpha-slider">
                <span>{t('tuningAlphaLabel')}</span>
                <span className="mono text-info">{alpha.toFixed(1)}</span>
              </label>
              <input
                id="tuning-alpha-slider"
                type="range"
                min="0"
                max="3"
                step="0.2"
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
              />
              <span className="text-muted" style={{ fontSize: 10 }}>
                {t('tuningAlphaHint')}
              </span>
            </div>

            <div className="tuning-control">
              <label htmlFor="tuning-min-forecasts">
                <span>{t('tuningMinForecastsLabel')}</span>
                <span className="mono text-info">≥ {minForecasts}</span>
              </label>
              <input
                id="tuning-min-forecasts"
                type="range"
                min="0"
                max="20"
                step="1"
                value={minForecasts}
                onChange={(e) => setMinForecasts(Number(e.target.value))}
              />
            </div>

            <div className="tuning-control">
              <label>{t('tuningAggLabel')}</label>
              <div className="chip-row">
                <button
                  type="button"
                  id="tuning-agg-mean"
                  className={`btn btn-sm ${aggregation === 'mean' ? 'btn-active' : ''}`}
                  onClick={() => setAggregation('mean')}
                >
                  {t('tuningAggMean')}
                </button>
                <button
                  type="button"
                  id="tuning-agg-median"
                  className={`btn btn-sm ${aggregation === 'median' ? 'btn-active' : ''}`}
                  onClick={() => setAggregation('median')}
                >
                  {t('tuningAggMedian')}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                <label style={{ fontWeight: 400, cursor: 'pointer', justifyContent: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={winsorizeOutliers}
                    onChange={(e) => setWinsorizeOutliers(e.target.checked)}
                  />
                  <span>{t('tuningWinsorize')}</span>
                </label>
                <label style={{ fontWeight: 400, cursor: 'pointer', justifyContent: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={earningsStalenessPenalty}
                    onChange={(e) => setEarningsStalenessPenalty(e.target.checked)}
                  />
                  <span>{t('tuningEarningsPenalty')}</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Section 6.1: Stock Analyst Hero Card + Generic Market Confidence Gauge */}
        <div className="weighted-hero-grid">
          <div className="weighted-target-card">
            <div className="weighted-target-compare">
              <div>
                <div className="kpi-label">
                  {aggregation === 'median' ? t('weightedMedianLabel') : t('weightedTargetLabel')}
                  <span className="mono text-muted"> (α={alpha.toFixed(1)})</span>
                </div>
                <div id="weighted-target-value" className="weighted-primary-val mono text-info">
                  {formatPrice(liveAnalysis.activeWeightedTarget)}
                </div>
                <div className={`mono ${upsideTone}`} style={{ fontSize: 12.5, fontWeight: 700, marginTop: 4 }}>
                  {formatSignedPct(liveAnalysis.upsideWeightedPct, 1)} vs {formatPrice(liveAnalysis.currentPrice)}
                </div>
              </div>

              <div
                style={{
                  borderInlineStart: '1px solid var(--border-subtle)',
                  paddingInlineStart: 12,
                }}
              >
                <div className="kpi-label">{t('simpleConsensusAvg')}</div>
                <div id="simple-avg-target-value" className="weighted-secondary-val mono">
                  {formatPrice(liveAnalysis.simpleAvgTarget)}
                </div>
                <div style={{ marginTop: 6 }}>
                  <span id="quality-spread-badge" className={`pill ${qualityTone} mono`}>
                    {t('qualitySpreadBadge')}: {formatSignedDollar(liveAnalysis.qualitySpreadDollar)} (
                    {formatSignedPct(liveAnalysis.qualitySpreadPct, 1)})
                  </span>
                </div>
              </div>
            </div>

            {/* Combined Signal Matrix Interpretation */}
            <div className={`signal-matrix-callout ${sig.cls}`} id="signal-matrix-box">
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                  <span className={`pill ${sig.pill}`}>{sig.title}</span>
                  {liveAnalysis.lowCoverageWarning && (
                    <span className="pill pill-fair">
                      <AlertTriangle size={11} /> {t('lowCoverageWarn')}
                    </span>
                  )}
                </div>
                <div className="text-secondary" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                  {sig.desc}
                </div>
              </div>

              {snapshots.length >= 2 && (
                <div style={{ width: 150, flexShrink: 0 }}>
                  <div className="text-muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
                    {t('snapshotTrendTitle')}
                  </div>
                  <SnapshotSparkline snapshots={snapshots} />
                </div>
              )}
            </div>
          </div>

          {/* Generic Market Confidence (0–100) Gauge Card */}
          <div className="confidence-gauge-card" id="market-confidence-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="kpi-label" style={{ marginBottom: 0 }}>
                {t('marketConfidenceTitle')}
              </span>
              <span className="mono text-muted" style={{ fontSize: 10.5 }}>
                CV: {(conf.coefficientOfVariation * 100).toFixed(1)}% · n={conf.activeAnalystsCount}
              </span>
            </div>

            <div className="confidence-top-row">
              <div id="market-confidence-score" aria-label={`Market confidence ${conf.score}`}>
                <ConfidenceSemiGauge score={conf.score} />
              </div>
              <div className="confidence-sub-bars">
                <div className="conf-bar-row">
                  <div className="conf-bar-label">
                    <span>{t('confDirectional')}</span>
                    <span className="mono">{conf.directionalScore.toFixed(0)}</span>
                  </div>
                  <div className="conf-bar-track">
                    <div
                      className="conf-bar-fill"
                      style={{ width: `${conf.directionalScore}%`, background: '#10b981' }}
                    />
                  </div>
                </div>

                <div className="conf-bar-row">
                  <div className="conf-bar-label">
                    <span>{t('confAgreement')}</span>
                    <span className="mono">{conf.agreementScore.toFixed(0)}</span>
                  </div>
                  <div className="conf-bar-track">
                    <div
                      className="conf-bar-fill"
                      style={{ width: `${conf.agreementScore}%`, background: '#38bdf8' }}
                    />
                  </div>
                </div>

                <div className="conf-bar-row">
                  <div className="conf-bar-label">
                    <span>{t('confCoverage')}</span>
                    <span className="mono">{conf.coverageScore.toFixed(0)}</span>
                  </div>
                  <div className="conf-bar-track">
                    <div
                      className="conf-bar-fill"
                      style={{ width: `${conf.coverageScore}%`, background: '#f59e0b' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Recommendation Distribution Bar (Buy | Hold | Sell) */}
            <div>
              <div className="allocation-bar" style={{ height: 8 }}>
                <div
                  className="allocation-seg"
                  style={{ width: `${(conf.buyCount / distTotal) * 100}%`, background: '#10b981' }}
                />
                <div
                  className="allocation-seg"
                  style={{ width: `${(conf.holdCount / distTotal) * 100}%`, background: '#f59e0b' }}
                />
                <div
                  className="allocation-seg"
                  style={{ width: `${(conf.sellCount / distTotal) * 100}%`, background: '#ef4444' }}
                />
              </div>
              <div
                className="mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10.5,
                  marginTop: 5,
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="text-up">{conf.buyCount} Buy</span>
                <span className="text-fair">{conf.holdCount} Hold</span>
                <span className="text-down">{conf.sellCount} Sell</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 6.2: Unified Price Range Bar (Low, Spot, Simple Avg, Weighted Target, High) */}
        <div className="range-axis-wrap" id="unified-price-range-bar">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="kpi-label" style={{ marginBottom: 0 }}>
              {t('unifiedRangeTitle')}
            </span>
            <div className="mono text-muted" style={{ fontSize: 10.5, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <span>Low: {formatPrice(liveAnalysis.targetLow)}</span>
              <span>High: {formatPrice(liveAnalysis.targetHigh)}</span>
            </div>
          </div>

          <div className="range-axis-track-wrap">
            <div className="range-axis-track">
              {/* Spot Price Marker */}
              <div
                className="range-marker"
                style={{ left: `${pctOnAxis(liveAnalysis.currentPrice)}%`, zIndex: 2 }}
              >
                <div className="range-dot" style={{ background: '#f8fafc' }} />
                <div className="range-tag bottom mono" style={{ color: '#f8fafc' }}>
                  Spot {formatPrice(liveAnalysis.currentPrice)}
                </div>
              </div>

              {/* Simple Avg Marker */}
              <div
                className="range-marker"
                style={{ left: `${pctOnAxis(liveAnalysis.simpleAvgTarget)}%`, zIndex: 3 }}
              >
                <div className="range-dot" style={{ background: '#94a3b8' }} />
                <div className="range-tag bottom mono" style={{ color: '#cbd5e1', top: 34 }}>
                  Avg {formatPrice(liveAnalysis.simpleAvgTarget)}
                </div>
              </div>

              {/* Weighted Target Marker */}
              <div
                className="range-marker"
                style={{ left: `${pctOnAxis(liveAnalysis.activeWeightedTarget)}%`, zIndex: 4 }}
              >
                <div className="range-diamond" style={{ background: '#38bdf8' }} />
                <div className="range-tag top mono text-info">
                  Wgt {formatPrice(liveAnalysis.activeWeightedTarget)}
                </div>
              </div>
            </div>
          </div>
          <div style={{ height: 14 }} />
        </div>

        {/* Section 6.3: Sortable & Filterable Analyst Breakdown Table */}
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="panel-title">
                {t('analystBreakdownTitle')} ({sortedAnalysts.length})
              </span>
              {liveAnalysis.filteredOutCount > 0 && (
                <span className="pill pill-neutral mono">
                  -{liveAnalysis.filteredOutCount} filtered (n&lt;{minForecasts})
                </span>
              )}
            </div>

            <div className="chip-row" style={{ alignItems: 'center' }}>
              {(['all', 'buy', 'hold', 'sell'] as const).map((rf) => (
                <button
                  key={rf}
                  type="button"
                  className={`filter-chip ${ratingFilter === rf ? 'selected' : ''}`}
                  onClick={() => setRatingFilter(rf)}
                >
                  {rf === 'all' ? t('filterAllRatings') : rf.toUpperCase()}
                </button>
              ))}
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  marginInlineStart: 4,
                }}
              >
                <input
                  type="checkbox"
                  checked={hidePreEarnings}
                  onChange={(e) => setHidePreEarnings(e.target.checked)}
                />
                <span>{t('hidePreEarnings')}</span>
              </label>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table" id="analyst-breakdown-table">
              <thead>
                <tr>
                  <th>{t('colAnalyst')}</th>
                  <th>{t('colFirm')}</th>
                  <th>{t('colRating')}</th>
                  <th className="th-num clickable" onClick={() => toggleSort('priceTarget')}>
                    {t('colNewTarget')} <ArrowUpDown size={10} />
                  </th>
                  <th className="clickable" onClick={() => toggleSort('publishedAt')}>
                    {t('colPublished')} <ArrowUpDown size={10} />
                  </th>
                  <th className="th-num clickable" onClick={() => toggleSort('adjustedScore')}>
                    {t('colHistoricalAcc')} <ArrowUpDown size={10} />
                  </th>
                  <th className="th-num clickable" onClick={() => toggleSort('evaluatedCount')}>
                    {t('colEvalCount')} <ArrowUpDown size={10} />
                  </th>
                  <th
                    className="th-num clickable"
                    onClick={() => toggleSort('avgBiasPct')}
                    title={t('optimismBiasHint')}
                  >
                    {t('colOptimismBias')} <ArrowUpDown size={10} />
                  </th>
                  <th className="th-num clickable" onClick={() => toggleSort('weightPct')}>
                    {t('colActualWeight')} <ArrowUpDown size={10} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedAnalysts.map((row) => {
                  const accPct = row.adjustedScore * 100;
                  const accClass =
                    accPct >= 68 ? 'text-up' : accPct >= 52 ? 'text-info' : 'text-fair';
                  return (
                    <tr key={row.targetId}>
                      <td style={{ fontWeight: 600 }}>{row.fullName}</td>
                      <td className="text-secondary">{row.currentFirm}</td>
                      <td>
                        <span
                          className={`pill ${
                            row.normalizedRating >= 4
                              ? 'pill-up'
                              : row.normalizedRating === 3
                                ? 'pill-fair'
                                : 'pill-down'
                          }`}
                        >
                          {translateRating(row.ratingLabel, locale)}
                        </span>
                      </td>
                      <td className="td-num mono" style={{ fontWeight: 700 }}>
                        {formatPrice(row.priceTarget)}
                        {row.wasWinsorized && (
                          <span className="text-muted" style={{ fontSize: 10 }}>
                            {' '}
                            (±2.5σ)
                          </span>
                        )}
                      </td>
                      <td className="mono text-secondary" style={{ fontSize: 11 }}>
                        <span>{row.publishedAt.slice(0, 10)}</span>
                        {row.isPreEarnings && (
                          <span
                            className="pill pill-fair"
                            style={{ marginInlineStart: 6, fontSize: 9.5, padding: '0 5px' }}
                          >
                            {t('preEarningsTag')}
                          </span>
                        )}
                      </td>
                      <td className={`td-num mono ${accClass}`} style={{ fontWeight: 700 }}>
                        {accPct.toFixed(1)}%
                      </td>
                      <td className="td-num mono">{row.evaluatedCount}</td>
                      <td
                        className={`td-num mono ${
                          row.avgBiasPct >= 10 ? 'text-fair' : 'text-secondary'
                        }`}
                        title={
                          row.avgBiasPct >= 10
                            ? `${row.fullName}: +${row.avgBiasPct.toFixed(1)}% avg optimism bias`
                            : undefined
                        }
                      >
                        {formatSignedPct(row.avgBiasPct, 1)}
                      </td>
                      <td className="td-num mono text-info" style={{ fontWeight: 750 }}>
                        {row.weightPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
