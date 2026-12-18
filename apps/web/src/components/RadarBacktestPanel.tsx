'use client';

import React from 'react';
import {
  Activity,
  Award,
  Check,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  BacktestVectorHorizonMetrics,
  BacktestWeightProfileRow,
  ScannerBacktestReport,
} from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import { formatPrice, formatSignedPct } from '@/lib/format';

interface Props {
  report: ScannerBacktestReport | null;
  loading: boolean;
  onRunBacktest: () => void;
  onApplyOptimalWeights: (weights: BacktestWeightProfileRow['weights']) => void;
  appliedProfileId: string | null;
}

export function RadarBacktestPanel({
  report,
  loading,
  onRunBacktest,
  onApplyOptimalWeights,
  appliedProfileId,
}: Props) {
  const { locale } = useLanguage();
  const isHe = locale === 'he';

  const renderHorizonCards = (
    title: string,
    icon: React.ReactNode,
    metrics: BacktestVectorHorizonMetrics[],
    containerId: string,
    isShort: boolean
  ) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 700 }}>
        {icon}
        <span>{title}</span>
      </div>
      <div className="backtest-grid-3" id={containerId}>
        {metrics.map((m) => {
          const retTone = m.avgReturnPct >= 0 ? 'text-up' : 'text-down';
          const alphaTone = m.alphaPct >= 0 ? 'text-up' : 'text-down';
          return (
            <div key={`${m.vectorType}-${m.horizonDays}`} className="radar-subcard backtest-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className={`pill ${isShort ? 'pill-down' : 'pill-up'} mono`}>
                  {m.horizonDays}D {m.vectorType}
                </span>
                <span className="text-muted mono" style={{ fontSize: 11 }}>
                  {m.totalSignals} {isHe ? 'איתותים' : 'signals'}
                </span>
              </div>

              <div className="backtest-kv-grid mono">
                <div>
                  <div className="kpi-label">{isHe ? 'תשואה ממוצעת' : 'Avg Return'}</div>
                  <div className={retTone} style={{ fontSize: 16, fontWeight: 700 }}>
                    {formatSignedPct(m.avgReturnPct, 2)}
                  </div>
                </div>
                <div>
                  <div className="kpi-label">{isHe ? 'אחוז הצלחה' : 'Win Rate'}</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>
                    {m.winRatePct.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="kpi-label">{isHe ? 'אלפא מול שוק' : 'Alpha vs Mkt'}</div>
                  <div className={alphaTone} style={{ fontSize: 13, fontWeight: 650 }}>
                    {formatSignedPct(m.alphaPct, 2)}
                  </div>
                </div>
                <div>
                  <div className="kpi-label">{isHe ? 'Profit Factor' : 'Profit Factor'}</div>
                  <div style={{ fontSize: 13, fontWeight: 650 }}>
                    {m.profitFactor.toFixed(2)}x
                  </div>
                </div>
                <div>
                  <div className="kpi-label">{isHe ? 'תשואה חציונית' : 'Median Ret'}</div>
                  <div style={{ fontSize: 12.5 }}>
                    {formatSignedPct(m.medianReturnPct, 2)}
                  </div>
                </div>
                <div>
                  <div className="kpi-label">{isHe ? 'מקס׳ ירידה (DD)' : 'Max Drawdown'}</div>
                  <div className="text-down" style={{ fontSize: 12.5 }}>
                    -{m.maxDrawdownPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div id="radar-backtest-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 14 }}>
      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Activity size={16} className="text-info" />
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>
              {isHe
                ? 'בק-טסטינג היסטורי (30 / 60 / 90 יום) וכיול משקולות אופטימלי'
                : 'Walk-Forward Backtesting (30 / 60 / 90D) & Optimal Weight Calibration'}
            </h2>
            {report && (
              <span className="pill pill-info mono" style={{ fontSize: 11 }}>
                {report.universeEvaluated} {isHe ? 'מניות נבדקו' : 'equities tested'}
              </span>
            )}
          </div>
          <p className="text-muted" style={{ fontSize: 12, margin: '4px 0 0' }}>
            {isHe
              ? 'סימולציה נקודתית ללא הצצה לעתיד (Point-in-Time) בנפרד לווקטור לונג ולווקטור שורט על נתוני OHLCV מתואמים.'
              : 'Point-in-time historical simulation (zero lookahead) separating Long & Short vectors across split-adjusted OHLCV bars.'}
          </p>
        </div>

        <button
          type="button"
          id="btn-run-backtest"
          className="btn btn-sm btn-primary"
          disabled={loading}
          onClick={onRunBacktest}
          style={{ minHeight: 36 }}
        >
          <RefreshCw size={13} />{' '}
          {loading
            ? isHe
              ? 'מריץ בק-טסט...'
              : 'Running Backtest...'
            : isHe
              ? 'הרץ בק-טסט מחדש'
              : 'Re-run Backtest'}
        </button>
      </div>

      {loading && !report ? (
        <div style={{ padding: 28, textAlign: 'center' }} className="text-muted">
          {isHe
            ? 'מריץ סימולציה היסטורית 30/60/90 יום על יקום המניות...'
            : 'Running 30 / 60 / 90-day walk-forward simulation across universe...'}
        </div>
      ) : report ? (
        <>
          {/* Long & Short Separate 30/60/90D Performance */}
          {renderHorizonCards(
            isHe ? 'ביצועי וקטור לונג (30 / 60 / 90 יום)' : 'Long Vector Historical Performance (30 / 60 / 90D)',
            <TrendingUp size={15} className="text-up" />,
            report.longMetrics,
            'backtest-long-cards',
            false
          )}

          {renderHorizonCards(
            isHe ? 'ביצועי וקטור שורט (30 / 60 / 90 יום)' : 'Short Vector Historical Performance (30 / 60 / 90D)',
            <TrendingDown size={15} className="text-down" />,
            report.shortMetrics,
            'backtest-short-cards',
            true
          )}

          {/* Optimal Weight Calibration Matrix */}
          <div className="radar-subcard" id="backtest-weight-opt" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
                <Award size={15} style={{ color: '#10b981' }} />
                <span>
                  {isHe
                    ? 'כיול משקולות אופטימלי (חלון 60 יום)'
                    : 'Optimal 4-Weight Calibration Ranking (60D Window)'}
                </span>
              </div>
              {report.recommendedProfile && (
                <button
                  type="button"
                  id="btn-apply-optimal-weights"
                  className="btn btn-sm btn-primary"
                  style={{ minHeight: 34 }}
                  onClick={() => onApplyOptimalWeights(report.recommendedProfile.weights)}
                >
                  <Check size={13} />{' '}
                  {appliedProfileId === report.recommendedProfile.profileId
                    ? isHe
                      ? 'משקולות הוחלו!'
                      : 'Optimal Weights Applied!'
                    : isHe
                      ? `החל משקולות אופטימליות (${report.recommendedProfile.label})`
                      : `Apply Optimal (${report.recommendedProfile.label})`}
                </button>
              )}
            </div>

            <div className="backtest-opt-grid">
              {report.weightOptimization.map((prof) => (
                <div
                  key={prof.profileId}
                  className="radar-subcard"
                  style={{
                    borderColor: prof.isRecommended ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)',
                    background: 'var(--bg-panel)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <strong style={{ fontSize: 12.5 }}>{prof.label}</strong>
                    {prof.isRecommended && (
                      <span className="pill pill-up" style={{ fontSize: 10 }}>
                        {isHe ? 'אופטימלי' : 'OPTIMAL'}
                      </span>
                    )}
                  </div>
                  <div className="mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11.5 }}>
                    <div>
                      <span className="text-muted">Long:</span>{' '}
                      <strong className={prof.longAvgReturnPct >= 0 ? 'text-up' : 'text-down'}>
                        {formatSignedPct(prof.longAvgReturnPct, 1)}
                      </strong>{' '}
                      <span className="text-muted">({prof.longWinRatePct.toFixed(0)}%)</span>
                    </div>
                    <div>
                      <span className="text-muted">Short:</span>{' '}
                      <strong className={prof.shortAvgReturnPct >= 0 ? 'text-up' : 'text-down'}>
                        {formatSignedPct(prof.shortAvgReturnPct, 1)}
                      </strong>{' '}
                      <span className="text-muted">({prof.shortWinRatePct.toFixed(0)}%)</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <span className="mono text-muted" style={{ fontSize: 11 }}>
                      Score: <strong>{prof.combinedScore.toFixed(1)}</strong>
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 26, fontSize: 11 }}
                      onClick={() => onApplyOptimalWeights(prof.weights)}
                    >
                      {isHe ? 'החל' : 'Apply'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Sample Trades (60D Window) */}
          {report.sampleTrades.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {isHe ? 'דוגמאות עסקאות היסטוריות (אופק 60 יום)' : 'Sample Historical Signals (60-Day Horizon)'}
              </div>

              {/* Desktop Table */}
              <div className="table-scroll hide-mobile">
                <table className="data-table" id="backtest-trades-table">
                  <thead>
                    <tr>
                      <th>{isHe ? 'סימול' : 'Ticker'}</th>
                      <th>{isHe ? 'וקטור' : 'Vector'}</th>
                      <th>{isHe ? 'תאריך כניסה' : 'Entry Date'}</th>
                      <th className="th-num">{isHe ? 'מחיר כניסה' : 'Entry'}</th>
                      <th className="th-num">{isHe ? 'מחיר יציאה' : 'Exit'}</th>
                      <th className="th-num">{isHe ? 'ציון בכניסה' : 'Entry Score'}</th>
                      <th className="th-num">{isHe ? 'תשואה בפועל' : 'Realized Return'}</th>
                      <th className="th-num">{isHe ? 'מקס׳ ירידה' : 'Max DD'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.sampleTrades.slice(0, 14).map((tr) => (
                      <tr key={`${tr.ticker}-${tr.vectorType}-${tr.horizonDays}`}>
                        <td className="mono" style={{ fontWeight: 700 }}>{tr.ticker}</td>
                        <td>
                          <span className={`pill ${tr.vectorType === 'SHORT' ? 'pill-down' : 'pill-up'}`}>
                            {tr.vectorType}
                          </span>
                        </td>
                        <td className="mono text-muted">{tr.entryDate}</td>
                        <td className="td-num mono">{formatPrice(tr.entryPrice)}</td>
                        <td className="td-num mono">{formatPrice(tr.exitPrice)}</td>
                        <td className="td-num mono">{tr.entryScore.toFixed(0)}</td>
                        <td className={`td-num mono ${tr.returnPct >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
                          {formatSignedPct(tr.returnPct, 2)}
                        </td>
                        <td className="td-num mono text-down">-{tr.maxDrawdownPct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Trade Cards */}
              <div className="show-mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {report.sampleTrades.slice(0, 8).map((tr) => (
                  <div
                    key={`${tr.ticker}-${tr.vectorType}-${tr.horizonDays}-mob`}
                    className="radar-subcard"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{tr.ticker}</span>
                        <span className={`pill ${tr.vectorType === 'SHORT' ? 'pill-down' : 'pill-up'}`} style={{ fontSize: 10 }}>
                          {tr.vectorType}
                        </span>
                      </div>
                      <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                        {formatPrice(tr.entryPrice)} → {formatPrice(tr.exitPrice)} · {tr.entryDate}
                      </div>
                    </div>
                    <div style={{ textAlign: 'end' }}>
                      <div className={`mono ${tr.returnPct >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700, fontSize: 14 }}>
                        {formatSignedPct(tr.returnPct, 2)}
                      </div>
                      <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                        Score {tr.entryScore.toFixed(0)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
