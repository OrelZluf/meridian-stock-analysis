'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { AnalystConsensus, SpreadMetrics } from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import { translateRating, translateRevisionDir } from '@/lib/i18n';
import {
  formatPrice,
  formatShortDate,
  formatSignedDollar,
  formatSignedPct,
  formatTimestamp,
} from '@/lib/format';

interface SpreadGaugeProps {
  symbol: string;
  consensus: AnalystConsensus;
  spread: SpreadMetrics;
}

type TipKey = 'mean' | 'high' | 'low' | 'median';

export function SpreadGauge({ symbol, consensus, spread }: SpreadGaugeProps) {
  const { locale, t } = useLanguage();
  const [openTip, setOpenTip] = useState<TipKey | null>(null);
  const kpiStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (
        kpiStripRef.current &&
        !kpiStripRef.current.contains(e.target as Node)
      ) {
        setOpenTip(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenTip(null);
    };
    document.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const rangeSpan = Math.max(1, consensus.targetHigh - consensus.targetLow);
  const meanPosPct = Math.max(
    4,
    Math.min(96, ((consensus.targetMean - consensus.targetLow) / rangeSpan) * 100)
  );
  const pricePosPct = Math.max(2, Math.min(98, spread.positionInRangePct));
  const priceTagLeftPct = Math.max(16, Math.min(84, pricePosPct));
  const meanLabelLeftPct = Math.max(16, Math.min(84, meanPosPct));

  const zoneMeta =
    spread.zone === 'upside'
      ? { label: t('zoneUpside'), pill: 'pill-up', text: 'text-up', color: '#10b981' }
      : spread.zone === 'overvalued'
        ? { label: t('zoneOvervalued'), pill: 'pill-down', text: 'text-down', color: '#ef4444' }
        : { label: t('zoneFair'), pill: 'pill-fair', text: 'text-fair', color: '#f59e0b' };

  const totalRatings = Math.max(1, consensus.analystCount);
  const { strongBuy, buy, hold, underperform, sell } = consensus.distribution;

  const renderInfoButton = (
    key: TipKey,
    buttonId: string,
    popoverId: string,
    title: string,
    body: string,
    alignEnd = false
  ) => {
    const isOpen = openTip === key;
    return (
      <span className="kpi-tip-wrap">
        <button
          type="button"
          id={buttonId}
          className={`kpi-tip-btn ${isOpen ? 'active' : ''}`}
          aria-label={`${title} — info`}
          aria-expanded={isOpen}
          aria-controls={popoverId}
          onClick={(e) => {
            e.stopPropagation();
            setOpenTip((prev) => (prev === key ? null : key));
          }}
        >
          ?
        </button>
        {isOpen && (
          <div
            id={popoverId}
            role="tooltip"
            className={`kpi-popover ${alignEnd ? 'align-end' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kpi-popover-title">{title}</div>
            <div className="kpi-popover-body">{body}</div>
          </div>
        )}
      </span>
    );
  };

  return (
    <section className="spread-grid" aria-label={t('spreadDashboardTitle')}>
      {/* Dynamic Spread Gauge & Target Spread KPIs */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{t('spreadDashboardTitle')}</h2>
            <div className="panel-subtitle">
              {t('spreadDashboardSub')} {consensus.analystCount} {t('coveringAnalystsSuffix')}
            </div>
          </div>
          <span className={`pill ${zoneMeta.pill}`}>{zoneMeta.label}</span>
        </div>

        <div className="panel-body">
          <div className="spread-kpi-strip" ref={kpiStripRef}>
            <div className="spread-kpi-box">
              <div className="kpi-label-row">
                <span className="kpi-label">{t('meanTargetSpread')}</span>
                {renderInfoButton(
                  'mean',
                  'info-mean-target-spread',
                  'popover-mean-target-spread',
                  t('meanTargetSpread'),
                  t('tipMeanSpread')
                )}
              </div>
              <div className={`kpi-value mono ${zoneMeta.text}`} id="kpi-mean-spread">
                {formatSignedPct(spread.meanSpreadPct, 2)}
              </div>
              <div className="kpi-sub">
                <span className="mono">{formatSignedDollar(spread.meanDollarDelta)}</span>{' '}
                {t('toWord')} <span className="mono">{formatPrice(consensus.targetMean)}</span>
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label-row">
                <span className="kpi-label">{t('highTargetHeadroom')}</span>
                {renderInfoButton(
                  'high',
                  'info-high-target',
                  'popover-high-target',
                  t('highTargetHeadroom'),
                  t('tipHighHeadroom')
                )}
              </div>
              <div
                className={`kpi-value mono ${
                  spread.highSpreadPct >= 0 ? 'text-up' : 'text-down'
                }`}
              >
                {formatSignedPct(spread.highSpreadPct, 1)}
              </div>
              <div className="kpi-sub">
                {t('streetHigh')} <span className="mono">{formatPrice(consensus.targetHigh)}</span>
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label-row">
                <span className="kpi-label">{t('lowTargetFloor')}</span>
                {renderInfoButton(
                  'low',
                  'info-low-target',
                  'popover-low-target',
                  t('lowTargetFloor'),
                  t('tipLowFloor')
                )}
              </div>
              <div
                className={`kpi-value mono ${
                  spread.lowSpreadPct >= 0 ? 'text-up' : 'text-down'
                }`}
              >
                {formatSignedPct(spread.lowSpreadPct, 1)}
              </div>
              <div className="kpi-sub">
                {t('streetLow')} <span className="mono">{formatPrice(consensus.targetLow)}</span>
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label-row">
                <span className="kpi-label">{t('medianDispersion')}</span>
                {renderInfoButton(
                  'median',
                  'info-median-dispersion',
                  'popover-median-dispersion',
                  t('medianDispersion'),
                  t('tipMedianDispersion'),
                  true
                )}
              </div>
              <div className="kpi-value mono">{formatPrice(consensus.targetMedian)}</div>
              <div className="kpi-sub mono">σ = ±${consensus.targetStdDev.toFixed(1)}</div>
            </div>
          </div>

          {/* Interactive Horizontal Spread Gauge (kept LTR mathematically: Low -> High) */}
          <div className="gauge-track-wrapper" id="spread-gauge-bar">
            <div className="gauge-track">
              <div
                className="gauge-mean-label mono"
                style={{ left: `${meanLabelLeftPct}%` }}
              >
                {t('meanWord')} {formatPrice(consensus.targetMean)}
              </div>
              <div
                className="gauge-mean-marker"
                style={{ left: `${meanPosPct}%` }}
                title={`${t('meanWord')}: ${formatPrice(consensus.targetMean)}`}
              />

              <div
                className="gauge-price-pin"
                style={{
                  left: `${pricePosPct}%`,
                  color: zoneMeta.color,
                  background: zoneMeta.color,
                }}
                title={`${symbol}: ${formatPrice(spread.currentPrice)}`}
              />
              <div
                className={`gauge-price-tag mono ${zoneMeta.pill}`}
                style={{ left: `${priceTagLeftPct}%` }}
              >
                {t('spotWord')} {formatPrice(spread.currentPrice)}
              </div>
            </div>
          </div>

          <div className="gauge-endpoints mono">
            <span>
              {t('lowTargetLbl')}: {formatPrice(consensus.targetLow)}
            </span>
            <span>
              {t('medianLbl')}: {formatPrice(consensus.targetMedian)}
            </span>
            <span>
              {t('highTargetLbl')}: {formatPrice(consensus.targetHigh)}
            </span>
          </div>
        </div>
      </div>

      {/* Coverage Breadth & Rating Distribution */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{t('institutionalCoverageTitle')}</h2>
            <div className="panel-subtitle">
              {t('consensusUpdated')} {formatShortDate(consensus.lastUpdatedAt)} ·{' '}
              <span className="mono">{formatTimestamp(consensus.lastUpdatedAt)}</span>
            </div>
          </div>
          <span
            className={`pill ${
              consensus.ratingLabel === 'Strong Buy' || consensus.ratingLabel === 'Buy'
                ? 'pill-up'
                : consensus.ratingLabel === 'Hold'
                  ? 'pill-fair'
                  : 'pill-down'
            }`}
          >
            {translateRating(consensus.ratingLabel, locale)}
          </span>
        </div>

        <div className="panel-body">
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <span className="mono" style={{ fontSize: 26, fontWeight: 700 }}>
                {consensus.consensusScore.toFixed(2)}
              </span>
              <span className="mono text-muted" style={{ fontSize: 12 }}>
                {' '}
                / 5.00
              </span>
            </div>
            <div className="text-secondary" style={{ fontSize: 12 }}>
              <strong className="mono text-primary">{consensus.analystCount}</strong>{' '}
              {t('coveringAnalysts')}
            </div>
          </div>

          <div className="rating-bar" aria-label={t('consensusRating')}>
            {strongBuy > 0 && (
              <div
                style={{ width: `${(strongBuy / totalRatings) * 100}%`, background: '#10b981' }}
                title={`${t('strBuyShort')}: ${strongBuy}`}
              />
            )}
            {buy > 0 && (
              <div
                style={{ width: `${(buy / totalRatings) * 100}%`, background: '#34d399' }}
                title={`${t('buyShort')}: ${buy}`}
              />
            )}
            {hold > 0 && (
              <div
                style={{ width: `${(hold / totalRatings) * 100}%`, background: '#f59e0b' }}
                title={`${t('holdShort')}: ${hold}`}
              />
            )}
            {underperform > 0 && (
              <div
                style={{ width: `${(underperform / totalRatings) * 100}%`, background: '#f97316' }}
                title={`${t('underperfShort')}: ${underperform}`}
              />
            )}
            {sell > 0 && (
              <div
                style={{ width: `${(sell / totalRatings) * 100}%`, background: '#ef4444' }}
                title={`${t('sellShort')}: ${sell}`}
              />
            )}
          </div>

          <div className="rating-legend">
            <div className="rating-cell">
              <div className="rating-cell-val mono text-up">{strongBuy}</div>
              <div className="rating-cell-lbl">{t('strBuyShort')}</div>
            </div>
            <div className="rating-cell">
              <div className="rating-cell-val mono text-up">{buy}</div>
              <div className="rating-cell-lbl">{t('buyShort')}</div>
            </div>
            <div className="rating-cell">
              <div className="rating-cell-val mono text-fair">{hold}</div>
              <div className="rating-cell-lbl">{t('holdShort')}</div>
            </div>
            <div className="rating-cell">
              <div className="rating-cell-val mono text-down">{underperform}</div>
              <div className="rating-cell-lbl">{t('underperfShort')}</div>
            </div>
            <div className="rating-cell">
              <div className="rating-cell-val mono text-down">{sell}</div>
              <div className="rating-cell-lbl">{t('sellShort')}</div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 14,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: 11.5,
            }}
          >
            <span className="text-secondary">{t('revisions30d')}</span>
            <span>
              <strong className="mono">{consensus.recentRevisionCount30d}</strong>{' '}
              {t('notesWord')} · {t('trend7d')}:{' '}
              <span
                className={
                  consensus.revisionDirection7d === 'up'
                    ? 'text-up'
                    : consensus.revisionDirection7d === 'down'
                      ? 'text-down'
                      : 'text-secondary'
                }
                style={{ fontWeight: 650 }}
              >
                {translateRevisionDir(consensus.revisionDirection7d, locale)}
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
