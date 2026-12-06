'use client';

import React, { useMemo, useState } from 'react';
import type {
  AnalystConsensus,
  IndicatorSeriesPoint,
  OHLCVBar,
  PivotLevels,
  Timeframe,
} from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import { formatPrice, formatVolume } from '@/lib/format';

interface PriceChartProps {
  symbol: string;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  candles: OHLCVBar[];
  series: IndicatorSeriesPoint[];
  consensus: AnalystConsensus;
  pivots: PivotLevels;
}

export function PriceChart({
  symbol,
  timeframe,
  onTimeframeChange,
  candles,
  series,
  consensus,
  pivots,
}: PriceChartProps) {
  const { t } = useLanguage();
  const [showTargets, setShowTargets] = useState(true);
  const [showEma, setShowEma] = useState(true);
  const [showSma, setShowSma] = useState(true);
  const [showBB, setShowBB] = useState(false);
  const [showPivots, setShowPivots] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visibleCount = 72;
  const viewCandles = useMemo(() => candles.slice(-visibleCount), [candles]);
  const viewSeries = useMemo(() => series.slice(-visibleCount), [series]);

  const width = 960;
  const height = 340;
  const padLeft = 14;
  const padRight = 72;
  const padTop = 26;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const priceH = 225;
  const volTop = padTop + priceH + 14;
  const volH = height - volTop - padBottom;

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let mVol = 1;

    for (let i = 0; i < viewCandles.length; i++) {
      const c = viewCandles[i];
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
      if (c.volume > mVol) mVol = c.volume;

      const s = viewSeries[i];
      if (showBB && s?.bbUpper && s.bbUpper > max) max = s.bbUpper;
      if (showBB && s?.bbLower && s.bbLower < min) min = s.bbLower;
    }

    if (showTargets) {
      const mean = consensus.targetMean;
      if (mean > max && mean < max * 1.45) max = mean;
      if (mean < min && mean > min * 0.65) min = mean;
    }

    if (showPivots) {
      if (pivots.nearestResistance > max && pivots.nearestResistance < max * 1.2) {
        max = pivots.nearestResistance;
      }
      if (pivots.nearestSupport < min && pivots.nearestSupport > min * 0.8) {
        min = pivots.nearestSupport;
      }
    }

    const span = Math.max(1, max - min);
    return {
      minPrice: min - span * 0.08,
      maxPrice: max + span * 0.08,
      maxVol: mVol,
    };
  }, [viewCandles, viewSeries, showBB, showTargets, showPivots, consensus.targetMean, pivots]);

  const xFor = (i: number) =>
    padLeft + ((i + 0.5) / Math.max(1, viewCandles.length)) * chartW;
  const yFor = (price: number) =>
    padTop + ((maxPrice - price) / Math.max(0.01, maxPrice - minPrice)) * priceH;

  const buildPath = (getter: (s: IndicatorSeriesPoint) => number | null): string => {
    let d = '';
    for (let i = 0; i < viewSeries.length; i++) {
      const v = getter(viewSeries[i]);
      if (v === null) continue;
      const x = xFor(i).toFixed(1);
      const y = yFor(v).toFixed(1);
      d += d === '' ? `M ${x} ${y}` : ` L ${x} ${y}`;
    }
    return d;
  };

  const activeIdx = hoverIdx !== null ? hoverIdx : viewCandles.length - 1;
  const activeBar = viewCandles[activeIdx];
  const activeInd = viewSeries[activeIdx];

  const candleWidth = Math.max(3.5, (chartW / Math.max(1, viewCandles.length)) * 0.62);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((tVal) => maxPrice - tVal * (maxPrice - minPrice));
  const targetMeanY = yFor(consensus.targetMean);
  const targetMeanVisible = targetMeanY >= padTop - 4 && targetMeanY <= padTop + priceH + 4;

  return (
    <section className="panel" aria-label={`${symbol} ${t('marketStructureTitle')}`}>
      <div className="panel-header chart-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h2 className="panel-title">
            <span className="mono">{symbol}</span> · {t('marketStructureTitle')}
          </h2>
          <div className="chip-row" role="group" aria-label="Chart timeframe">
            {(['15m', '1h', '1D'] as Timeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                id={`chart-tf-${tf}`}
                className={`btn btn-sm mono ${timeframe === tf ? 'btn-active' : ''}`}
                onClick={() => onTimeframeChange(tf)}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div className="chip-row" aria-label="Chart technical overlays">
          <button
            type="button"
            className={`filter-chip ${showTargets ? 'selected' : ''}`}
            onClick={() => setShowTargets((v) => !v)}
          >
            {t('overlayMeanTarget')}
          </button>
          <button
            type="button"
            className={`filter-chip ${showEma ? 'selected' : ''}`}
            onClick={() => setShowEma((v) => !v)}
          >
            {t('overlayEma')}
          </button>
          <button
            type="button"
            className={`filter-chip ${showSma ? 'selected' : ''}`}
            onClick={() => setShowSma((v) => !v)}
          >
            {t('overlaySma')}
          </button>
          <button
            type="button"
            className={`filter-chip ${showBB ? 'selected' : ''}`}
            onClick={() => setShowBB((v) => !v)}
          >
            {t('overlayBB')}
          </button>
          <button
            type="button"
            className={`filter-chip ${showPivots ? 'selected' : ''}`}
            onClick={() => setShowPivots((v) => !v)}
          >
            {t('overlayPivots')}
          </button>
        </div>
      </div>

      <div className="panel-body" style={{ padding: 12 }}>
        <div className="chart-canvas-wrap">
          {activeBar && (
            <div className="chart-tooltip mono">
              <span className="text-muted">
                {new Date(activeBar.timestamp).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}
                {timeframe !== '1D' &&
                  ` ${new Date(activeBar.timestamp).toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}`}
              </span>
              <span>
                O <strong className="text-primary">{formatPrice(activeBar.open)}</strong>
              </span>
              <span>
                H <strong className="text-up">{formatPrice(activeBar.high)}</strong>
              </span>
              <span>
                L <strong className="text-down">{formatPrice(activeBar.low)}</strong>
              </span>
              <span>
                C{' '}
                <strong
                  className={
                    activeBar.close >= activeBar.open ? 'text-up' : 'text-down'
                  }
                >
                  {formatPrice(activeBar.close)}
                </strong>
              </span>
              <span className="text-secondary">Vol {formatVolume(activeBar.volume)}</span>
              {activeInd?.rsi14 !== null && activeInd?.rsi14 !== undefined && (
                <span className="text-info">RSI {activeInd.rsi14.toFixed(1)}</span>
              )}
            </div>
          )}

          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' }}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchEnd={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * width;
              const idx = Math.floor(
                ((relX - padLeft) / chartW) * viewCandles.length
              );
              if (idx >= 0 && idx < viewCandles.length) {
                setHoverIdx(idx);
              }
            }}
            onTouchMove={(e) => {
              const touch = e.touches[0];
              if (!touch) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((touch.clientX - rect.left) / rect.width) * width;
              const idx = Math.floor(
                ((relX - padLeft) / chartW) * viewCandles.length
              );
              if (idx >= 0 && idx < viewCandles.length) {
                setHoverIdx(idx);
              }
            }}
          >
            {/* Horizontal Price Gridlines */}
            {yTicks.map((tick, idx) => {
              const y = yFor(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke="#182230"
                    strokeWidth="1"
                  />
                  <text
                    x={width - padRight + 8}
                    y={y + 4}
                    fill="#64748b"
                    fontSize="10.5"
                    fontFamily="var(--font-mono), monospace"
                  >
                    ${tick.toFixed(tick >= 100 ? 0 : 2)}
                  </text>
                </g>
              );
            })}

            {/* Bollinger Bands Envelope */}
            {showBB && (
              <>
                <path
                  d={buildPath((s) => s.bbUpper)}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.45)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <path
                  d={buildPath((s) => s.bbLower)}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.45)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              </>
            )}

            {/* Pivot Support & Resistance Horizontal Lines */}
            {showPivots && (
              <>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={yFor(pivots.nearestResistance)}
                  y2={yFor(pivots.nearestResistance)}
                  stroke="rgba(239, 68, 68, 0.55)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yFor(pivots.nearestResistance) - 4}
                  fill="#f87171"
                  fontSize="10"
                  fontFamily="var(--font-mono), monospace"
                >
                  RES {formatPrice(pivots.nearestResistance)}
                </text>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={yFor(pivots.nearestSupport)}
                  y2={yFor(pivots.nearestSupport)}
                  stroke="rgba(16, 185, 129, 0.55)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft + 6}
                  y={yFor(pivots.nearestSupport) - 4}
                  fill="#34d399"
                  fontSize="10"
                  fontFamily="var(--font-mono), monospace"
                >
                  SUP {formatPrice(pivots.nearestSupport)}
                </text>
              </>
            )}

            {/* Wall Street Mean Target Line */}
            {showTargets && targetMeanVisible && (
              <g>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={targetMeanY}
                  y2={targetMeanY}
                  stroke="#38bdf8"
                  strokeWidth="1.4"
                  strokeDasharray="6 4"
                />
                <rect
                  x={width - padRight + 2}
                  y={targetMeanY - 9}
                  width={66}
                  height={18}
                  rx={3}
                  fill="#0c2d42"
                  stroke="#38bdf8"
                  strokeWidth="0.8"
                />
                <text
                  x={width - padRight + 7}
                  y={targetMeanY + 3.5}
                  fill="#7dd3fc"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono), monospace"
                >
                  T ${consensus.targetMean.toFixed(0)}
                </text>
              </g>
            )}

            {/* Moving Averages */}
            {showSma && (
              <path
                d={buildPath((s) => s.sma50)}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.4"
              />
            )}
            {showEma && (
              <>
                <path
                  d={buildPath((s) => s.ema9)}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.25"
                />
                <path
                  d={buildPath((s) => s.ema21)}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                />
              </>
            )}

            {/* Candlesticks & Volume Histogram */}
            {viewCandles.map((bar, i) => {
              const cx = xFor(i);
              const isUp = bar.close >= bar.open;
              const color = isUp ? '#10b981' : '#ef4444';
              const bodyTop = yFor(Math.max(bar.open, bar.close));
              const bodyBot = yFor(Math.min(bar.open, bar.close));
              const bodyH = Math.max(1.5, bodyBot - bodyTop);

              const vHeight = (bar.volume / maxVol) * volH;
              const vY = volTop + volH - vHeight;

              return (
                <g key={bar.timestamp}>
                  <line
                    x1={cx}
                    x2={cx}
                    y1={yFor(bar.high)}
                    y2={yFor(bar.low)}
                    stroke={color}
                    strokeWidth="1.15"
                  />
                  <rect
                    x={cx - candleWidth / 2}
                    y={bodyTop}
                    width={candleWidth}
                    height={bodyH}
                    fill={isUp ? '#10b981' : '#ef4444'}
                    rx="0.8"
                  />
                  <rect
                    x={cx - candleWidth / 2}
                    y={vY}
                    width={candleWidth}
                    height={Math.max(1, vHeight)}
                    fill={isUp ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)'}
                  />
                </g>
              );
            })}

            {/* Interactive Crosshair */}
            {hoverIdx !== null && viewCandles[hoverIdx] && (
              <g pointerEvents="none">
                <line
                  x1={xFor(hoverIdx)}
                  x2={xFor(hoverIdx)}
                  y1={padTop}
                  y2={height - padBottom}
                  stroke="rgba(148, 163, 184, 0.35)"
                  strokeDasharray="3 3"
                />
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={yFor(viewCandles[hoverIdx].close)}
                  y2={yFor(viewCandles[hoverIdx].close)}
                  stroke="rgba(148, 163, 184, 0.35)"
                  strokeDasharray="3 3"
                />
              </g>
            )}

            {/* Legend Bottom Left */}
            <g transform={`translate(${padLeft + 4}, ${height - 10})`}>
              <text fill="#64748b" fontSize="10" fontFamily="var(--font-mono), monospace">
                {showEma ? 'EMA9 (Cyan) · EMA21 (Slate)  ' : ''}
                {showSma ? 'SMA50 (Amber)  ' : ''}
                {showTargets ? `Mean Target $${consensus.targetMean.toFixed(2)}` : ''}
              </text>
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}
