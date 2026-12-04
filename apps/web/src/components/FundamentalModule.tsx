'use client';

import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { AISynthesisOutput, FundamentalMetrics } from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import { formatRatio, formatShortDate, formatSignedPct } from '@/lib/format';

interface FundamentalModuleProps {
  fundamentals: FundamentalMetrics;
  synthesis: AISynthesisOutput;
  localizedSummary?: string;
}

export function FundamentalModule({
  fundamentals,
  synthesis,
  localizedSummary,
}: FundamentalModuleProps) {
  const { t } = useLanguage();
  const { valuation, solvencyAndGrowth, catalystLog, scorecard } = fundamentals;

  return (
    <section className="panel" aria-label={t('fundamentalTitle')}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">{t('fundamentalTitle')}</h2>
          <div className="panel-subtitle">
            {t('lastFiling')} {formatShortDate(fundamentals.lastFilingDate)} · {t('cacheTtl')}{' '}
            <span className="mono">{fundamentals.ttlHours}h</span>
          </div>
        </div>
        <span className="pill pill-info mono">
          {t('gradeLabel')} {scorecard.overallGrade}
        </span>
      </div>

      <div className="panel-body">
        <div className="metric-grid">
          <div className="metric-tile">
            <div className="metric-tile-label">{t('peLabel')}</div>
            <div className="metric-tile-value mono">
              {formatRatio(valuation.trailingPE)} / {formatRatio(valuation.forwardPE)}
            </div>
            <div className="text-muted mono" style={{ fontSize: 10.5 }}>
              PEG {formatRatio(valuation.pegRatio, '')}
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('psEvLabel')}</div>
            <div className="metric-tile-value mono">
              {formatRatio(valuation.priceToSales)} · {formatRatio(valuation.evToEbitda)}
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('divYield')} <span className="mono">{valuation.dividendYieldPct.toFixed(2)}%</span>
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('yoyRevGrowth')}</div>
            <div
              className={`metric-tile-value mono ${
                solvencyAndGrowth.yoyRevenueGrowthPct >= 0 ? 'text-up' : 'text-down'
              }`}
            >
              {formatSignedPct(solvencyAndGrowth.yoyRevenueGrowthPct, 1)}
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('qoqEps')}{' '}
              <span className="mono">
                {formatSignedPct(solvencyAndGrowth.qoqEpsGrowthPct, 1)}
              </span>
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('netDebtEquity')}</div>
            <div
              className={`metric-tile-value mono ${
                solvencyAndGrowth.netDebtToEquity <= 0.3
                  ? 'text-up'
                  : solvencyAndGrowth.netDebtToEquity >= 1.0
                    ? 'text-fair'
                    : ''
              }`}
            >
              {solvencyAndGrowth.netDebtToEquity.toFixed(2)}x
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('currentRatio')}{' '}
              <span className="mono">{solvencyAndGrowth.currentRatio.toFixed(2)}x</span>
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('ocfFcfLabel')}</div>
            <div className="metric-tile-value mono">
              ${solvencyAndGrowth.operatingCashFlowB.toFixed(1)}B
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('fcfYield')}{' '}
              <span className="mono">{solvencyAndGrowth.fcfYieldPct.toFixed(2)}%</span>
            </div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile-label">{t('grossOpMargin')}</div>
            <div className="metric-tile-value mono">
              {solvencyAndGrowth.grossMarginPct.toFixed(1)}%
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              {t('opMargin')}{' '}
              <span className="mono">{solvencyAndGrowth.operatingMarginPct.toFixed(1)}%</span>
            </div>
          </div>
        </div>

        {/* Earnings Catalyst Log */}
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            background: 'var(--bg-panel-elevated)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 6,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 650,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              {t('catalystLog')} · <span className="mono">{catalystLog.quarter}</span> (
              {formatShortDate(catalystLog.reportDate)})
            </span>
            <span className="mono text-info" style={{ fontSize: 11 }}>
              {t('nextReport')}: {formatShortDate(catalystLog.nextEarningsDate)}
            </span>
          </div>

          <div
            style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, marginBottom: 5 }}
          >
            <span>
              {t('epsWord')} <span className="mono">${catalystLog.epsActual.toFixed(2)}</span>{' '}
              {t('vsWord')} <span className="mono">${catalystLog.epsEstimate.toFixed(2)}</span>{' '}
              <strong
                className={`mono ${catalystLog.epsSurprisePct >= 0 ? 'text-up' : 'text-down'}`}
              >
                ({formatSignedPct(catalystLog.epsSurprisePct, 1)})
              </strong>
            </span>
            <span>
              {t('revWord')}{' '}
              <span className="mono">${catalystLog.revenueActualB.toFixed(2)}B</span> {t('vsWord')}{' '}
              <span className="mono">${catalystLog.revenueEstimateB.toFixed(2)}B</span>{' '}
              <strong
                className={`mono ${catalystLog.revenueSurprisePct >= 0 ? 'text-up' : 'text-down'}`}
              >
                ({formatSignedPct(catalystLog.revenueSurprisePct, 1)})
              </strong>
            </span>
          </div>
          <div className="text-secondary" style={{ fontSize: 11.5 }}>
            {catalystLog.highlights}
          </div>
        </div>

        {/* Qualitative Scorecard */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            marginTop: 10,
          }}
        >
          <div>
            <div className="kpi-label" style={{ marginBottom: 5 }}>
              {t('operationalStrengths')}
            </div>
            {scorecard.strengths.map((s, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  gap: 6,
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  marginBottom: 4,
                }}
              >
                <CheckCircle2 size={13} className="text-up" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{s}</span>
              </div>
            ))}
          </div>

          <div>
            <div className="kpi-label" style={{ marginBottom: 5 }}>
              {t('materialRiskFlags')}
            </div>
            {scorecard.riskFlags.map((r, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  gap: 6,
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  marginBottom: 4,
                }}
              >
                <AlertCircle size={13} className="text-fair" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{r}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="synthesis-box">
          <div className="synthesis-header">
            <span style={{ fontWeight: 650, color: 'var(--signal-info-text)' }}>
              {t('aiFundamentalSynthesis')}
            </span>
            <span className="mono">
              {t('guardrailsLabel')}: {synthesis.guardrailsPassed ? t('verified') : t('fallback')}
            </span>
          </div>
          <p className="synthesis-text">{localizedSummary ?? synthesis.fundamentalSummary}</p>
        </div>
      </div>
    </section>
  );
}
