'use client';

import React from 'react';
import type { AnalystRevision } from '@meridian/core';
import { useLanguage } from './LanguageProvider';
import { translateRating, translateRevisionAction } from '@/lib/i18n';
import { formatPrice, formatShortDate, formatSignedPct } from '@/lib/format';

interface AnalystCoverageProps {
  symbol: string;
  currentPrice: number;
  revisions: AnalystRevision[];
}

export function AnalystCoverage({
  symbol,
  currentPrice,
  revisions,
}: AnalystCoverageProps) {
  const { locale, t } = useLanguage();

  return (
    <section className="panel" aria-label={t('coverageLedgerTitle')}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">{t('coverageLedgerTitle')}</h2>
          <div className="panel-subtitle">
            {t('coverageLedgerSub')} <span className="mono">{symbol}</span>
          </div>
        </div>
        <span className="mono text-muted" style={{ fontSize: 11 }}>
          {revisions.length} {t('recentNotes')}
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('colPublished')}</th>
              <th>{t('colFirm')}</th>
              <th>{t('colAnalyst')}</th>
              <th>{t('colAction')}</th>
              <th>{t('colRating')}</th>
              <th className="th-num">{t('colPriorTarget')}</th>
              <th className="th-num">{t('colNewTarget')}</th>
              <th className="th-num">{t('colImpliedSpread')}</th>
            </tr>
          </thead>
          <tbody>
            {revisions.map((rev) => {
              const impliedSpread =
                currentPrice > 0
                  ? ((rev.newTarget - currentPrice) / currentPrice) * 100
                  : 0;
              const actionPill =
                rev.action === 'Upgrade' || rev.action === 'Target Raised'
                  ? 'pill-up'
                  : rev.action === 'Downgrade' || rev.action === 'Target Lowered'
                    ? 'pill-down'
                    : 'pill-neutral';

              return (
                <tr key={rev.id}>
                  <td className="mono text-secondary">{formatShortDate(rev.publishedAt)}</td>
                  <td style={{ fontWeight: 600 }}>{rev.firm}</td>
                  <td className="text-secondary">{rev.analystName}</td>
                  <td>
                    <span className={`pill ${actionPill}`}>
                      {translateRevisionAction(rev.action, locale)}
                    </span>
                  </td>
                  <td>{translateRating(rev.rating, locale)}</td>
                  <td className="td-num mono text-muted">
                    {rev.previousTarget !== null ? formatPrice(rev.previousTarget) : '—'}
                  </td>
                  <td className="td-num mono" style={{ fontWeight: 700 }}>
                    {formatPrice(rev.newTarget)}
                  </td>
                  <td
                    className={`td-num mono ${
                      impliedSpread >= 5
                        ? 'text-up'
                        : impliedSpread <= -5
                          ? 'text-down'
                          : 'text-fair'
                    }`}
                    style={{ fontWeight: 650 }}
                  >
                    {formatSignedPct(impliedSpread, 1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
