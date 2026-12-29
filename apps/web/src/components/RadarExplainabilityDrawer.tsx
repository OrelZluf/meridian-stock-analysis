'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Newspaper,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  calculateDynamicStop,
  type DailyScanResult,
  type MarketBreadthSnapshot,
  type ScannerUserConfig,
  type StopCalculationResult,
  type StopMode,
  type VectorType,
} from '@meridian/core';
import { api } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { translateReasonTag } from '@/lib/i18n';
import { formatPrice, formatSignedPct } from '@/lib/format';

export type DrawerTab = 'overview' | 'chart' | 'flow' | 'risk';

interface Props {
  item: DailyScanResult;
  config: ScannerUserConfig;
  breadth: MarketBreadthSnapshot | null;
  initialTab?: DrawerTab;
  onClose: () => void;
  onQuickAddWatchlist: (ticker: string) => Promise<void>;
  onQuickOpenPosition: (payload: {
    symbol: string;
    shares: number;
    avgCost: number;
    vectorType: VectorType;
    stopMode: StopMode;
    atrMultiplier: number;
    fixedTrailPct: number;
    activeStopLoss: number;
  }) => Promise<void>;
}

export function RadarExplainabilityDrawer({
  item,
  config,
  breadth,
  initialTab = 'overview',
  onClose,
  onQuickAddWatchlist,
  onQuickOpenPosition,
}: Props) {
  const { locale, t } = useLanguage();
  const [tab, setTab] = useState<DrawerTab>(initialTab);

  // Risk calculator state
  const [calcVector, setCalcVector] = useState<VectorType>(item.vectorType);
  const [entryInput, setEntryInput] = useState<string>(item.closePrice.toFixed(2));
  const [peakInput, setPeakInput] = useState<string>(
    (item.vectorType === 'LONG' ? item.closePrice * 1.12 : item.closePrice * 0.88).toFixed(2)
  );
  const [stopMode, setStopMode] = useState<StopMode>('ATR');
  const [atrMult, setAtrMult] = useState<number>(2.0);
  const [fixedPct, setFixedPct] = useState<number>(8.0);
  const [sharesInput, setSharesInput] = useState<string>('10');
  const [calcResult, setCalcResult] = useState<StopCalculationResult | null>(() =>
    calculateDynamicStop({
      vectorType: item.vectorType,
      entryPrice: item.closePrice,
      currentPrice: item.closePrice,
      extremePriceSinceEntry:
        item.vectorType === 'LONG' ? item.closePrice * 1.12 : item.closePrice * 0.88,
      atr14: item.atr14 > 0 ? item.atr14 : Math.max(0.05, item.closePrice * 0.024),
      analystTarget: item.targetPrice > 0 ? item.targetPrice : null,
      stopMode: 'ATR',
      atrMultiplier: 2.0,
      fixedTrailPct: 8.0,
    })
  );
  const [calcLoading, setCalcLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setCalcVector(item.vectorType);
    setEntryInput(item.closePrice.toFixed(2));
    setPeakInput(
      (item.vectorType === 'LONG' ? item.closePrice * 1.12 : item.closePrice * 0.88).toFixed(2)
    );
  }, [item.ticker, item.vectorType, item.closePrice, initialTab]);

  // Escape closes drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Instant local calculation + server sync whenever risk inputs change
  useEffect(() => {
    const entryNum = Number(entryInput);
    const peakNum = Number(peakInput);
    if (!Number.isFinite(entryNum) || entryNum <= 0) return;

    const safeExtreme = Number.isFinite(peakNum) && peakNum > 0 ? peakNum : item.closePrice;
    setCalcResult(
      calculateDynamicStop({
        vectorType: calcVector,
        entryPrice: entryNum,
        currentPrice: item.closePrice,
        extremePriceSinceEntry: safeExtreme,
        atr14: item.atr14 > 0 ? item.atr14 : Math.max(0.05, item.closePrice * 0.024),
        analystTarget: item.targetPrice > 0 ? item.targetPrice : null,
        stopMode,
        atrMultiplier: atrMult,
        fixedTrailPct: fixedPct,
      })
    );

    let cancelled = false;
    setCalcLoading(true);
    const timer = setTimeout(() => {
      void api
        .calculateStop({
          ticker: item.ticker,
          vectorType: calcVector,
          entryPrice: entryNum,
          currentPrice: item.closePrice,
          extremePriceSinceEntry: safeExtreme,
          stopMode,
          atrMultiplier: atrMult,
          fixedTrailPct: fixedPct,
        })
        .then((res) => {
          if (!cancelled) setCalcResult(res.stop);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setCalcLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [item.ticker, item.closePrice, item.atr14, item.targetPrice, calcVector, entryInput, peakInput, stopMode, atrMult, fixedPct]);

  const sectorInfo = useMemo(
    () => breadth?.sectorBreadth.find((s) => s.sector === item.sector) ?? null,
    [breadth, item.sector]
  );

  const actionLabel = useMemo(() => {
    if (item.vectorType === 'SHORT') {
      if (item.recommendation === 'SELL') return t('radarShortSell');
      if (item.recommendation === 'HOLD') return t('radarShortWatch');
      return t('radarShortClose');
    }
    if (item.recommendation === 'BUY') return t('radarActionBuy');
    if (item.recommendation === 'HOLD') return t('radarActionHold');
    return t('radarActionSell');
  }, [item.vectorType, item.recommendation, t]);

  const actionPillClass =
    item.vectorType === 'LONG'
      ? item.recommendation === 'BUY'
        ? 'pill-up'
        : item.recommendation === 'HOLD'
          ? 'pill-fair'
          : 'pill-down'
      : item.recommendation === 'SELL'
        ? 'pill-down'
        : item.recommendation === 'HOLD'
          ? 'pill-fair'
          : 'pill-info';

  const contributions = [
    {
      key: 'target',
      label: t('radarWeightTarget'),
      weight: Math.round(config.weightTarget * 100),
      score: item.targetScore,
      pts: Number((item.targetScore * config.weightTarget).toFixed(1)),
      color: '#38bdf8',
      detail: `${formatSignedPct(item.targetGapPct)} (${item.targetSource})`,
    },
    {
      key: 'rsi',
      label: t('radarWeightRsi'),
      weight: Math.round(config.weightRsi * 100),
      score: item.rsiScore,
      pts: Number((item.rsiScore * config.weightRsi).toFixed(1)),
      color: '#10b981',
      detail: `RSI ${item.rsi14.toFixed(1)} · Stoch ${item.stochK.toFixed(0)}/${item.stochD.toFixed(0)}`,
    },
    {
      key: 'vol',
      label: t('radarWeightVol'),
      weight: Math.round(config.weightVolatility * 100),
      score: item.volatilityScore,
      pts: Number((item.volatilityScore * config.weightVolatility).toFixed(1)),
      color: '#f59e0b',
      detail: `ATR ${item.atr14Pct.toFixed(2)}% · Ratio ${item.atrRatio7_30.toFixed(2)}x`,
    },
    {
      key: 'news',
      label: t('radarWeightNews'),
      weight: Math.round(config.weightNews * 100),
      score: item.newsScore,
      pts: Number((item.newsScore * config.weightNews).toFixed(1)),
      color: '#06b6d4',
      detail: `${item.newsCount14d} headlines · avg ${item.newsSentimentAvg >= 0 ? '+' : ''}${item.newsSentimentAvg.toFixed(2)}`,
    },
  ];

  // SVG 30d Price + Bollinger + RSI Chart geometry
  const chartSvg = useMemo(() => {
    const pts = item.chart30d;
    if (pts.length < 3) return null;
    const W = 520;
    const H = 175;
    const padX = 12;
    const padY = 14;
    const vals: number[] = [];
    for (const p of pts) {
      vals.push(p.close);
      if (p.bbUpper) vals.push(p.bbUpper);
      if (p.bbLower) vals.push(p.bbLower);
    }
    const minV = Math.min(...vals) * 0.99;
    const maxV = Math.max(...vals) * 1.01;
    const span = Math.max(0.01, maxV - minV);
    const xAt = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2);
    const yAt = (v: number) => H - padY - ((v - minV) / span) * (H - padY * 2);

    const closePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.close).toFixed(1)}`).join(' ');
    const upperPts = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.bbUpper ?? p.close).toFixed(1)}`).join(' ');
    const lowerPts = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.bbLower ?? p.close).toFixed(1)}`).join(' ');
    const bandPoly = `${upperPts} ${pts
      .map((p, i) => `${xAt(pts.length - 1 - i).toFixed(1)},${yAt(pts[pts.length - 1 - i].bbLower ?? pts[pts.length - 1 - i].close).toFixed(1)}`)
      .join(' ')}`;

    const rsiH = 68;
    const rsiPath = pts
      .map((p, i) => {
        const rv = p.rsi14 ?? 50;
        const ry = rsiH - 8 - (rv / 100) * (rsiH - 16);
        return `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${ry.toFixed(1)}`;
      })
      .join(' ');

    return { W, H, rsiH, closePath, upperPts, lowerPts, bandPoly, rsiPath, minV, maxV };
  }, [item.chart30d]);

  const handleWatchlistClick = async () => {
    await onQuickAddWatchlist(item.ticker);
    setActionMsg(locale === 'he' ? `${item.ticker} נוסף למעקב` : `${item.ticker} added to watchlist`);
    setTimeout(() => setActionMsg(null), 2600);
  };

  const handleOpenPositionClick = async () => {
    const entryNum = Number(entryInput) || item.closePrice;
    const qty = Math.max(1, Number(sharesInput) || 10);
    await onQuickOpenPosition({
      symbol: item.ticker,
      shares: qty,
      avgCost: entryNum,
      vectorType: calcVector,
      stopMode,
      atrMultiplier: atrMult,
      fixedTrailPct: fixedPct,
      activeStopLoss: calcResult?.initialStopLoss ?? Number((entryNum * 0.94).toFixed(2)),
    });
    setActionMsg(
      locale === 'he'
        ? `פוזיציית ${calcVector} ב-${item.ticker} נשמרה בתיק`
        : `${calcVector} position in ${item.ticker} saved to Portfolio`
    );
    setTimeout(() => setActionMsg(null), 3200);
  };

  return (
    <div
      className="radar-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.ticker} Explainability`}
      id="radar-explainability-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="radar-drawer-panel">
        {/* Drawer Header */}
        <div className="radar-drawer-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 20, fontWeight: 700 }} id="drawer-ticker-heading">
                {item.ticker}
              </span>
              <span className={`pill ${actionPillClass}`}>{actionLabel}</span>
              <span className="pill pill-info mono">{item.finalScore.toFixed(0)} / 100</span>
            </div>
            <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>
              {item.name} · {item.sector} ·{' '}
              <span className="mono">{formatPrice(item.closePrice)}</span> ({formatSignedPct(item.changePct)})
            </div>
          </div>
          <button
            type="button"
            id="btn-close-radar-drawer"
            className="btn btn-sm"
            onClick={onClose}
            aria-label={t('close')}
            style={{ minWidth: 38, minHeight: 38 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* 4 Internal Tabs */}
        <div className="radar-drawer-tabs" role="tablist">
          {(
            [
              ['overview', t('drawerTabOverview')],
              ['chart', t('drawerTabChart')],
              ['flow', t('drawerTabFlow')],
              ['risk', t('drawerTabRisk')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`drawer-tab-${key}`}
              aria-selected={tab === key}
              className={`radar-drawer-tab ${tab === key ? 'active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="radar-drawer-body">
          {/* TAB 1: SCORE BREAKDOWN, GATES & NEWS */}
          {tab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="radar-subcard">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                    {translateReasonTag(item.reasonTag, locale)}
                  </span>
                  <span className="mono text-muted" style={{ fontSize: 11.5 }}>
                    {item.vectorType}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {contributions.map((c) => (
                    <div key={c.key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                        <span>
                          {c.label} <span className="text-muted mono">({c.weight}%)</span>
                        </span>
                        <span className="mono">
                          <strong>{c.score.toFixed(0)}</strong>/100 → <strong>+{c.pts}</strong>
                        </span>
                      </div>
                      <div className="meter-track">
                        <div
                          className="meter-fill"
                          style={{ width: `${Math.min(100, c.score)}%`, background: c.color }}
                        />
                      </div>
                      <div className="text-muted mono" style={{ fontSize: 11, marginTop: 2 }}>
                        {c.detail}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gate Checklist */}
              <div className="radar-subcard">
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>{t('radarGatesTitle')}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`pill ${item.gateCheck.ma200Passed ? 'pill-up' : 'pill-down'}`}>
                    MA200: {formatPrice(item.ma200)} ({item.aboveMa200 ? 'Above' : 'Below'})
                  </span>
                  <span className={`pill ${item.gateCheck.ma150Passed ? 'pill-up' : 'pill-fair'}`}>
                    MA150: {formatPrice(item.ma150)}
                  </span>
                  <span className={`pill ${item.gateCheck.bollingerWarning ? 'pill-down' : 'pill-up'}`}>
                    BB Pos: {item.bbPositionPct.toFixed(0)}%
                  </span>
                  <span className={`pill ${item.gateCheck.rvolDistributionWarning ? 'pill-down' : 'pill-info'}`}>
                    RVOL: {item.rvol.toFixed(2)}x
                  </span>
                  <span className={`pill ${item.gateCheck.liquidityPassed ? 'pill-up' : 'pill-down'}`}>
                    Cap ${item.marketCapB.toFixed(1)}B
                  </span>
                  {item.daysToEarnings !== null && (
                    <span className={`pill ${item.gateCheck.earningsImminent ? 'pill-down' : 'pill-info'}`}>
                      Earnings: {item.daysToEarnings}d
                    </span>
                  )}
                </div>
                {item.guardrailsTriggered.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {item.guardrailsTriggered.map((g) => (
                      <span key={g} className="pill pill-fair" style={{ gap: 4 }}>
                        <ShieldAlert size={11} />
                        {g.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* News Headlines (14d) */}
              <div className="radar-subcard">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                  <Newspaper size={13} />
                  <span>
                    {t('radarWeightNews')} ({item.newsCount14d})
                  </span>
                </div>
                {item.newsHeadlines.length === 0 ? (
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    {locale === 'he'
                      ? 'אין כותרות מהותיות ב-14 הימים האחרונים (ציון ניטרלי 50).'
                      : 'No material headlines in the last 14 days (neutral score 50).'}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {item.newsHeadlines.map((h, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '7px 9px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                          <span style={{ fontSize: 12, lineHeight: 1.35 }}>{h.title}</span>
                          <span
                            className={`pill mono ${
                              h.sentiment > 0.15 ? 'pill-up' : h.sentiment < -0.15 ? 'pill-down' : 'pill-info'
                            }`}
                          >
                            {h.sentiment >= 0 ? '+' : ''}
                            {h.sentiment.toFixed(2)}
                          </span>
                        </div>
                        <div className="text-muted" style={{ fontSize: 10.5, marginTop: 3 }}>
                          {h.publisher} · {h.publishedAt.slice(0, 10)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: 30D TECHNICAL CHART (BOLLINGER + RSI) */}
          {tab === 'chart' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="radar-subcard">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontWeight: 600 }}>30D Close + Bollinger Bands (20,2)</span>
                  <span className="mono text-muted">
                    BB [{formatPrice(item.bbLower)} – {formatPrice(item.bbUpper)}] · MA200 {formatPrice(item.ma200)}
                  </span>
                </div>
                {chartSvg ? (
                  <>
                    <svg viewBox={`0 0 ${chartSvg.W} ${chartSvg.H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                      <polygon points={chartSvg.bandPoly} fill="rgba(56, 189, 248, 0.10)" />
                      <polyline points={chartSvg.upperPts} fill="none" stroke="#38bdf8" strokeDasharray="3 3" strokeWidth="1" opacity="0.6" />
                      <polyline points={chartSvg.lowerPts} fill="none" stroke="#38bdf8" strokeDasharray="3 3" strokeWidth="1" opacity="0.6" />
                      <path d={chartSvg.closePath} fill="none" stroke="#f8fafc" strokeWidth="2" />
                    </svg>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 10, marginBottom: 4 }}>
                      <span className="text-secondary">RSI (14) · <strong className="mono">{item.rsi14.toFixed(1)}</strong></span>
                      <span className="text-muted mono">Stoch(14,3,3): %K {item.stochK.toFixed(0)} / %D {item.stochD.toFixed(0)}</span>
                    </div>
                    <svg viewBox={`0 0 ${chartSvg.W} ${chartSvg.rsiH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                      <line x1="12" y1={chartSvg.rsiH - 8 - 0.7 * (chartSvg.rsiH - 16)} x2={chartSvg.W - 12} y2={chartSvg.rsiH - 8 - 0.7 * (chartSvg.rsiH - 16)} stroke="#ef4444" strokeDasharray="3 3" strokeWidth="1" opacity="0.55" />
                      <line x1="12" y1={chartSvg.rsiH - 8 - 0.3 * (chartSvg.rsiH - 16)} x2={chartSvg.W - 12} y2={chartSvg.rsiH - 8 - 0.3 * (chartSvg.rsiH - 16)} stroke="#10b981" strokeDasharray="3 3" strokeWidth="1" opacity="0.55" />
                      <path d={chartSvg.rsiPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                    </svg>
                  </>
                ) : (
                  <div className="text-muted">Insufficient 30-day history.</div>
                )}
              </div>

              <div className="radar-subcard" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <div>
                  <div className="kpi-label">ATR (14) / %</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                    {formatPrice(item.atr14)} ({item.atr14Pct.toFixed(2)}%)
                  </div>
                </div>
                <div>
                  <div className="kpi-label">ATR Ratio (7 / 30)</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                    {item.atrRatio7_30.toFixed(2)}x
                  </div>
                </div>
                <div>
                  <div className="kpi-label">StdDev (10d / 21d)</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                    {item.stddev10dPct.toFixed(2)}% / {item.stddev21dPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div className="kpi-label">Target Gap / 7d Delta</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                    {formatSignedPct(item.targetGapPct)} ({formatSignedPct(item.gapDelta7d)})
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INSTITUTIONAL FLOW & BLOCK TRADES (20D) */}
          {tab === 'flow' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="radar-subcard">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>20-Day Buy vs. Sell Institutional Blocks</span>
                  <span
                    className={`pill ${
                      item.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                        ? 'pill-up'
                        : item.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                          ? 'pill-down'
                          : 'pill-info'
                    }`}
                  >
                    {item.instFlowStatus === 'CONFIRMED_ACCUMULATION'
                      ? t('radarInstAccum')
                      : item.instFlowStatus === 'CONFIRMED_DISTRIBUTION'
                        ? t('radarInstDist')
                        : t('radarInstNeutral')}
                  </span>
                </div>

                {/* Buy vs Sell Block SVG Bar Chart */}
                <div className="inst-block-chart">
                  {item.instFlowSummary.dailySeries.slice(-20).map((d) => {
                    const maxDay = Math.max(
                      1,
                      ...item.instFlowSummary.dailySeries.map((x) => Math.max(x.buyBlockVolume, x.sellBlockVolume))
                    );
                    const buyH = Math.max(4, Math.round((d.buyBlockVolume / maxDay) * 52));
                    const sellH = Math.max(4, Math.round((d.sellBlockVolume / maxDay) * 52));
                    return (
                      <div
                        key={d.tradeDate}
                        className="inst-block-col"
                        title={`${d.tradeDate}: Buy ${(d.buyBlockVolume / 1000).toFixed(0)}k vs Sell ${(d.sellBlockVolume / 1000).toFixed(0)}k · CMF ${d.cmf20.toFixed(2)}`}
                      >
                        <div className="inst-bar-buy" style={{ height: buyH }} />
                        <div className="inst-bar-sell" style={{ height: sellH }} />
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 12 }}>
                  <div>
                    <div className="kpi-label">CMF-20</div>
                    <div
                      className={`mono ${item.instFlowSummary.cmf20 >= 0.05 ? 'text-up' : item.instFlowSummary.cmf20 <= -0.05 ? 'text-down' : ''}`}
                      style={{ fontSize: 15, fontWeight: 700 }}
                    >
                      {item.instFlowSummary.cmf20 >= 0 ? '+' : ''}
                      {item.instFlowSummary.cmf20.toFixed(3)}
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">Net Block Ratio (5d / 20d)</div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {(item.instFlowSummary.netBlockFlowRatio5d * 100).toFixed(1)}% /{' '}
                      {(item.instFlowSummary.netBlockFlowRatio20d * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">5D Net Block Flow ($)</div>
                    <div
                      className={`mono ${item.instFlowSummary.netBlockFlowUsd5d >= 0 ? 'text-up' : 'text-down'}`}
                      style={{ fontSize: 14, fontWeight: 700 }}
                    >
                      {item.instFlowSummary.netBlockFlowUsd5d >= 0 ? '+' : '-'}$
                      {(Math.abs(item.instFlowSummary.netBlockFlowUsd5d) / 1e6).toFixed(1)}M
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">Dark Pool / Inst Share</div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {item.instFlowSummary.darkPoolVolumePct.toFixed(1)}% /{' '}
                      {item.instFlowSummary.institutionalVolumeSharePct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>

              {sectorInfo && (
                <div className="radar-subcard">
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    GICS Sector Breadth · {sectorInfo.sector}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span
                      className={`pill ${
                        sectorInfo.regime === 'RISK_ON'
                          ? 'pill-up'
                          : sectorInfo.regime === 'RISK_OFF'
                            ? 'pill-down'
                            : 'pill-fair'
                      }`}
                    >
                      {sectorInfo.regime}
                    </span>
                    <span className="mono text-secondary" style={{ fontSize: 12 }}>
                      {sectorInfo.advancing}↑ / {sectorInfo.declining}↓ (A/D {sectorInfo.adRatio.toFixed(2)})
                    </span>
                    <span className="mono text-muted" style={{ fontSize: 12 }}>
                      &gt;MA50: {sectorInfo.pctAboveMa50.toFixed(0)}% · &gt;MA200: {sectorInfo.pctAboveMa200.toFixed(0)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: DYNAMIC TRAILING STOP-LOSS & RISK CALCULATOR */}
          {tab === 'risk' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="radar-subcard" style={{ borderColor: 'rgba(56,189,248,0.28)' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  <Activity size={15} style={{ flexShrink: 0, color: '#38bdf8', marginTop: 2 }} />
                  <span>{t('noTakeProfitNote')}</span>
                </div>
              </div>

              <div className="radar-subcard" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('riskCalcTitle')}</div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id="risk-vec-long"
                    className={`btn btn-sm ${calcVector === 'LONG' ? 'btn-active' : ''}`}
                    onClick={() => setCalcVector('LONG')}
                  >
                    <TrendingUp size={13} /> LONG
                  </button>
                  <button
                    type="button"
                    id="risk-vec-short"
                    className={`btn btn-sm ${calcVector === 'SHORT' ? 'btn-active' : ''}`}
                    onClick={() => setCalcVector('SHORT')}
                  >
                    <TrendingDown size={13} /> SHORT
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="kpi-label">Entry ($)</span>
                    <input
                      id="risk-entry-input"
                      type="number"
                      step="0.01"
                      value={entryInput}
                      onChange={(e) => setEntryInput(e.target.value)}
                      className="radar-input mono"
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="kpi-label">{calcVector === 'LONG' ? 'Peak ($)' : 'Trough ($)'}</span>
                    <input
                      id="risk-extreme-input"
                      type="number"
                      step="0.01"
                      value={peakInput}
                      onChange={(e) => setPeakInput(e.target.value)}
                      className="radar-input mono"
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="kpi-label">Shares</span>
                    <input
                      id="risk-shares-input"
                      type="number"
                      step="1"
                      value={sharesInput}
                      onChange={(e) => setSharesInput(e.target.value)}
                      className="radar-input mono"
                    />
                  </label>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['ATR', t('riskStopModeAtr')],
                      ['FIXED_PCT', t('riskStopModeFixed')],
                      ['PROFIT_TIERS', t('riskStopModeTiers')],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      id={`risk-mode-${mode.toLowerCase()}`}
                      className={`filter-chip ${stopMode === mode ? 'selected' : ''}`}
                      onClick={() => setStopMode(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {stopMode === 'FIXED_PCT' ? (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="kpi-label">Trailing Distance: {fixedPct.toFixed(1)}%</span>
                    <input
                      type="range"
                      min="3"
                      max="20"
                      step="0.5"
                      value={fixedPct}
                      onChange={(e) => setFixedPct(Number(e.target.value))}
                    />
                  </label>
                ) : (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="kpi-label">ATR Multiplier (K): {atrMult.toFixed(1)}x</span>
                    <input
                      type="range"
                      min="1.2"
                      max="3.0"
                      step="0.1"
                      value={atrMult}
                      onChange={(e) => setAtrMult(Number(e.target.value))}
                    />
                  </label>
                )}
              </div>

              {calcResult && (
                <div
                  id="risk-calc-output"
                  className="radar-subcard"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}
                >
                  <div>
                    <div className="kpi-label">{t('riskInitialStop')}</div>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 700 }} id="risk-initial-stop-val">
                      {formatPrice(calcResult.initialStopLoss)}
                    </div>
                    <div className="text-muted mono" style={{ fontSize: 11 }}>
                      ATR-14: {formatPrice(calcResult.atr14)}
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">{t('riskRecStop')}</div>
                    <div className="mono text-up" style={{ fontSize: 16, fontWeight: 700 }} id="risk-rec-stop-val">
                      {formatPrice(calcResult.recommendedStopLoss)}
                    </div>
                    <div className="text-muted mono" style={{ fontSize: 11 }}>
                      {calcResult.activeTierLabel}
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">{t('riskLockedProfit')}</div>
                    <div
                      className={`mono ${calcResult.lockedProfitPct >= 0 ? 'text-up' : 'text-down'}`}
                      style={{ fontSize: 15, fontWeight: 700 }}
                    >
                      {formatSignedPct(calcResult.lockedProfitPct)}
                    </div>
                  </div>
                  <div>
                    <div className="kpi-label">{t('riskRewardLbl')}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="mono" style={{ fontSize: 15, fontWeight: 700 }} id="risk-rr-val">
                        {calcResult.riskRewardRatio !== null ? `1 : ${calcResult.riskRewardRatio.toFixed(2)}` : '—'}
                      </span>
                      {calcResult.riskRewardStatus === 'FAVORABLE' && (
                        <CheckCircle2 size={14} className="text-up" />
                      )}
                      {calcResult.riskRewardStatus === 'WARNING' && (
                        <AlertTriangle size={14} className="text-down" />
                      )}
                    </div>
                  </div>
                </div>
              )}
              {calcLoading && <div className="text-muted" style={{ fontSize: 11 }}>Recalculating...</div>}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar (PC + Mobile One-Tap Operations) */}
        <div className="radar-drawer-footer">
          {actionMsg && (
            <div className="pill pill-up" style={{ width: '100%', justifyContent: 'center', marginBottom: 6 }}>
              {actionMsg}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, width: '100%', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="drawer-btn-open-position"
              className="btn btn-primary"
              style={{ flex: 1, minHeight: 40, justifyContent: 'center' }}
              onClick={() => void handleOpenPositionClick()}
            >
              <Briefcase size={14} /> {t('riskOpenPosition')}
            </button>
            <button
              type="button"
              id="drawer-btn-add-watchlist"
              className="btn"
              style={{ minHeight: 40 }}
              onClick={() => void handleWatchlistClick()}
            >
              <Bookmark size={14} /> {t('riskAddWatchlist')}
            </button>
            <a
              href={`/?symbol=${encodeURIComponent(item.ticker)}`}
              className="btn"
              style={{ minHeight: 40 }}
              title="Open Full Terminal"
            >
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </aside>
    </div>
  );
}
