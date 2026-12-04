'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { AISynthesisOutput, TechnicalSnapshot } from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import {
  translateMacdState,
  translateRsiPosture,
  translateTrend,
  translateVolumeAnomaly,
} from '@/lib/i18n';
import { formatPrice } from '@/lib/format';

interface TechnicalModuleProps {
  technical: TechnicalSnapshot;
  synthesis: AISynthesisOutput;
  localizedSummary?: string;
  refreshing: boolean;
  onRefreshSynthesis: () => void;
}

export function TechnicalModule({
  technical,
  synthesis,
  localizedSummary,
  refreshing,
  onRefreshSynthesis,
}: TechnicalModuleProps) {
  const { locale, t } = useLanguage();

  const trendPill =
    technical.trend === 'Bullish'
      ? 'pill-up'
      : technical.trend === 'Bearish'
        ? 'pill-down'
        : 'pill-fair';

  const rsiPill =
    technical.rsiPosture === 'Overbought'
      ? 'pill-down'
      : technical.rsiPosture === 'Oversold'
        ? 'pill-up'
        : 'pill-neutral';

  const rsiPct = Math.max(2, Math.min(98, technical.rsi14));

  return (
    <section className="panel" aria-label={t('technicalTitle')}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            {t('technicalTitle')} (<span className="mono">{technical.timeframe}</span>)
          </h2>
          <div className="panel-subtitle mono">{technical.emaStacking}</div>
        </div>
        <span className={`pill ${trendPill}`}>
          {translateTrend(technical.trend, locale).toUpperCase()}
        </span>
      </div>

      <div className="panel-body">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 4,
          }}
        >
          <span className="text-secondary" style={{ fontSize: 11.5, fontWeight: 600 }}>
            {t('rsiLabel')}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
              {technical.rsi14.toFixed(1)}
            </span>
            <span className={`pill ${rsiPill}`}>
              {translateRsiPosture(technical.rsiPosture, locale)}
            </span>
          </div>
        </div>

        <div className="rsi-bar-wrap">
          <div className="rsi-track">
            <div className="rsi-pointer" style={{ left: `${rsiPct}%` }} />
          </div>
          <div
            className="mono text-muted"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              marginTop: 4,
            }}
          >
            <span>{t('rsiOversoldAxis')}</span>
            <span>{t('rsiNeutralAxis')}</span>
            <span>{t('rsiOverboughtAxis')}</span>
          </div>
        </div>

        <div className="metric-grid">
          <div className="metric-tile">
            <div className="metric-tile-label">{t('macdLabel')}</div>
            <div
              className={`metric-tile-value mono ${
                technical.macd.histogram >= 0 ? 'text-up' : 'text-down'
              }`}
            >
              {technical.macd.line >= 0 ? '+' : ''}
              {technical.macd.line.toFixed(2)}
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('sigShort')} <span className="mono">{technical.macd.signal.toFixed(2)}</span> ·{' '}
              {translateMacdState(technical.macd.state, locale)}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('rvolLabel')}</div>
            <div
              className={`metric-tile-value mono ${
                technical.rvol >= 1.4 ? 'text-info' : ''
              }`}
            >
              {technical.rvol.toFixed(2)}x
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {translateVolumeAnomaly(technical.volumeAnomaly, locale)}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('bollingerLabel')}</div>
            <div className="metric-tile-value mono">
              {(technical.bollingerBands.percentB * 100).toFixed(0)}%B
            </div>
            <div className="text-muted mono" style={{ fontSize: 10.5 }}>
              BW {technical.bollingerBands.bandwidthPct.toFixed(1)}%
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('primarySupport')}</div>
            <div className="metric-tile-value mono text-up">
              {formatPrice(technical.pivots.nearestSupport)}
            </div>
            <div className="text-muted mono" style={{ fontSize: 10.5 }}>
              Fib S1 {formatPrice(technical.pivots.fibS1)}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('primaryResistance')}</div>
            <div className="metric-tile-value mono text-down">
              {formatPrice(technical.pivots.nearestResistance)}
            </div>
            <div className="text-muted mono" style={{ fontSize: 10.5 }}>
              Fib R1 {formatPrice(technical.pivots.fibR1)}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('movingAverages')}</div>
            <div className="metric-tile-value mono" style={{ fontSize: 12 }}>
              50d {formatPrice(technical.movingAverages.sma50)}
            </div>
            <div className="text-muted mono" style={{ fontSize: 10.5 }}>
              200d {formatPrice(technical.movingAverages.sma200)}
            </div>
          </div>
        </div>

        <div className="synthesis-box">
          <div className="synthesis-header">
            <span style={{ fontWeight: 650, color: 'var(--signal-info-text)' }}>
              {t('aiTechnicalSynthesis')} · {synthesis.provider.toUpperCase()}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="mono" title={`SHA-256: ${synthesis.hash}`}>
                #{synthesis.hash.slice(0, 10)}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={onRefreshSynthesis}
                disabled={refreshing}
                title="Recompute synthesis"
                style={{ height: 22, padding: '0 6px' }}
              >
                <RefreshCw size={11} className={refreshing ? 'spin' : ''} />
              </button>
            </div>
          </div>
          <p className="synthesis-text">{localizedSummary ?? synthesis.technicalSummary}</p>
        </div>
      </div>
    </section>
  );
}
