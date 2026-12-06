'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, Check, Database, Edit3, LogIn, Plus, Trash2 } from 'lucide-react';
import {
  api,
  type ClientPortfolioPosition,
  type ClientPortfolioSummary,
  type WatchlistStorageInfo,
} from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { translateTrend } from '@/lib/i18n';
import { formatPrice, formatSignedDollar, formatSignedPct } from '@/lib/format';

// Institutional palette — zero purple/violet accents
const ALLOCATION_COLORS = [
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#22c55e',
  '#fb7185',
  '#60a5fa',
  '#34d399',
];

const EMPTY_SUMMARY: ClientPortfolioSummary = {
  totalCostBasis: 0,
  totalMarketValue: 0,
  totalUnrealizedPl: 0,
  totalUnrealizedPlPct: 0,
  projectedValueAtTarget: 0,
  projectedUpsideDollar: 0,
  projectedUpsidePct: 0,
  positionsCount: 0,
  topHoldingSymbol: null,
  topHoldingWeightPct: 0,
};

function formatCurrency(val: number): string {
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PortfolioPage() {
  const { locale, t } = useLanguage();
  const { user } = useAuth();
  const { equities, syncVersion } = useLiveFeed();

  const [positions, setPositions] = useState<ClientPortfolioPosition[]>([]);
  const [summary, setSummary] = useState<ClientPortfolioSummary>(EMPTY_SUMMARY);
  const [storage, setStorage] = useState<WatchlistStorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [tickerSelect, setTickerSelect] = useState('NVDA');
  const [customTicker, setCustomTicker] = useState('');
  const [shares, setShares] = useState('10');
  const [avgCost, setAvgCost] = useState('');
  const [notes, setNotes] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editShares, setEditShares] = useState('');
  const [editAvgCost, setEditAvgCost] = useState('');

  const loadPortfolio = useCallback(async () => {
    try {
      const res = await api.getPortfolio();
      setPositions(res.positions);
      setSummary(res.summary);
      if (res.storage) setStorage(res.storage);
    } catch (err) {
      console.error('[Meridian] Failed to load portfolio:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio, syncVersion, user?.id]);

  // Pre-fill average buy price with live spot when switching dropdown ticker if empty
  useEffect(() => {
    if (!avgCost && equities.length > 0) {
      const match = equities.find((e) => e.symbol === tickerSelect);
      if (match) setAvgCost(match.tick.lastPrice.toFixed(2));
    }
  }, [tickerSelect, equities, avgCost]);

  const storageBadgeText = useMemo(() => {
    if (!storage) return t('dbBackendSqliteLocal');
    if (storage.backend === 'postgresql') return t('dbBackendPostgres');
    if (storage.backend === 'sqlite_local') return t('dbBackendSqliteLocal');
    return t('dbBackendSqliteTmp');
  }, [storage, t]);

  const flashFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    const symbol = (customTicker.trim() || tickerSelect).toUpperCase();
    const numShares = Number(shares);
    const numCost = Number(avgCost);
    if (!symbol || !Number.isFinite(numShares) || numShares <= 0 || !Number.isFinite(numCost) || numCost <= 0) {
      return;
    }
    setSaving(true);
    try {
      const res = await api.addPosition({
        symbol,
        shares: numShares,
        avgCost: numCost,
        notes: notes.trim(),
      });
      setPositions(res.positions);
      setSummary(res.summary);
      if (res.storage) setStorage(res.storage);
      setCustomTicker('');
      setNotes('');
      flashFeedback(`${t('positionSavedToast')}: ${symbol}`);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (pos: ClientPortfolioPosition) => {
    setEditingId(pos.id);
    setEditShares(String(pos.shares));
    setEditAvgCost(String(pos.avgCost));
  };

  const handleSaveEdit = async (id: string) => {
    const numShares = Number(editShares);
    const numCost = Number(editAvgCost);
    if (!Number.isFinite(numShares) || numShares <= 0 || !Number.isFinite(numCost) || numCost <= 0) {
      return;
    }
    setSaving(true);
    try {
      const res = await api.updatePosition(id, { shares: numShares, avgCost: numCost });
      setPositions(res.positions);
      setSummary(res.summary);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await api.deletePosition(id);
    setPositions(res.positions);
    setSummary(res.summary);
  };

  const plTone = summary.totalUnrealizedPl >= 0 ? 'text-up' : 'text-down';
  const targetTone = summary.projectedUpsideDollar >= 0 ? 'text-up' : 'text-down';

  return (
    <div className="page-container">
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {t('portfolioTitle')}
          </h1>
          <p className="text-secondary" style={{ fontSize: 12 }}>
            {t('portfolioSub')}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            id="portfolio-db-badge"
            className={`pill ${storage?.persistent !== false ? 'pill-up' : 'pill-fair'}`}
            style={{ gap: 5 }}
          >
            <Database size={12} />
            <span>
              {t('dbStorageLabel')}: {storageBadgeText}
            </span>
          </span>
          {feedback && (
            <span id="portfolio-save-feedback" className="pill pill-info">
              {feedback}
            </span>
          )}
        </div>
      </div>

      {!user && (
        <div
          className="panel"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: '#0f1724',
          }}
        >
          <span className="text-secondary" style={{ fontSize: 12 }}>
            {t('signInPortfolioBanner')}
          </span>
          <a href="/login?next=/portfolio" className="btn btn-sm btn-primary">
            <LogIn size={13} /> {t('continueWithGoogle')}
          </a>
        </div>
      )}

      {/* 4 Portfolio KPI Cards */}
      <div className="spread-kpi-strip">
        <div className="spread-kpi-box">
          <div className="kpi-label">{t('totalMarketValue')}</div>
          <div id="kpi-market-value" className="kpi-value mono">
            {formatCurrency(summary.totalMarketValue)}
          </div>
          <div className="kpi-sub mono">
            {t('costBasisLabel')}: {formatCurrency(summary.totalCostBasis)}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('unrealizedPl')}</div>
          <div id="kpi-unrealized-pl" className={`kpi-value mono ${plTone}`}>
            {formatSignedDollar(summary.totalUnrealizedPl)}
          </div>
          <div className={`kpi-sub mono ${plTone}`}>
            {formatSignedPct(summary.totalUnrealizedPlPct, 2)}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('projectedAtTarget')}</div>
          <div id="kpi-projected-value" className="kpi-value mono text-info">
            {formatCurrency(summary.projectedValueAtTarget)}
          </div>
          <div className={`kpi-sub mono ${targetTone}`}>
            {t('impliedUpside')}: {formatSignedDollar(summary.projectedUpsideDollar)} (
            {formatSignedPct(summary.projectedUpsidePct, 1)})
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('holdingsConcentration')}</div>
          <div className="kpi-value mono">
            {summary.positionsCount} {t('positionsWord')}
          </div>
          <div className="kpi-sub mono">
            {summary.topHoldingSymbol
              ? `${t('topHoldingWord')}: ${summary.topHoldingSymbol} (${summary.topHoldingWeightPct.toFixed(1)}%)`
              : '—'}
          </div>
        </div>
      </div>

      {/* Allocation Bar */}
      {positions.length > 0 && (
        <section className="panel" aria-label={t('allocationTitle')}>
          <div className="panel-body">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <span className="panel-title">{t('allocationTitle')}</span>
              <span className="mono text-muted" style={{ fontSize: 11 }}>
                100.0%
              </span>
            </div>
            <div className="allocation-bar">
              {positions.map((pos, idx) => (
                <div
                  key={pos.id}
                  className="allocation-seg"
                  style={{
                    width: `${Math.max(1, pos.weightPct)}%`,
                    background: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
                  }}
                  title={`${pos.symbol}: ${pos.weightPct.toFixed(1)}% (${formatCurrency(pos.marketValue)})`}
                />
              ))}
            </div>
            <div className="allocation-legend">
              {positions.map((pos, idx) => (
                <div key={pos.id} className="allocation-legend-item">
                  <span
                    className="allocation-swatch"
                    style={{ background: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length] }}
                  />
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {pos.symbol}
                  </span>
                  <span className="mono text-muted">{pos.weightPct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Add / Merge Position Form */}
      <section className="panel" aria-label={t('addPositionTitle')}>
        <div className="panel-header">
          <h2 className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Briefcase size={14} className="text-info" />
            <span>{t('addPositionTitle')}</span>
          </h2>
        </div>
        <div className="panel-body">
          <form onSubmit={(e) => void handleAddPosition(e)} className="portfolio-form-grid">
            <div className="field">
              <label htmlFor="pos-ticker-select">{t('colSymbol')}</label>
              <select
                id="pos-ticker-select"
                value={tickerSelect}
                onChange={(e) => {
                  const sym = e.target.value;
                  setTickerSelect(sym);
                  const found = equities.find((eq) => eq.symbol === sym);
                  if (found) setAvgCost(found.tick.lastPrice.toFixed(2));
                }}
              >
                {equities.map((eq) => (
                  <option key={eq.symbol} value={eq.symbol}>
                    {eq.symbol} — {eq.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pos-custom-ticker">{t('addCustomTickerPh')}</label>
              <input
                id="pos-custom-ticker"
                type="text"
                value={customTicker}
                onChange={(e) => setCustomTicker(e.target.value.toUpperCase())}
                placeholder="COIN, ARM..."
              />
            </div>

            <div className="field">
              <label htmlFor="pos-shares">{t('sharesLabel')}</label>
              <input
                id="pos-shares"
                type="number"
                step="any"
                min="0.0001"
                required
                value={shares}
                onChange={(e) => setShares(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pos-avg-cost">{t('avgBuyPriceLabel')}</label>
              <input
                id="pos-avg-cost"
                type="number"
                step="any"
                min="0.01"
                required
                value={avgCost}
                onChange={(e) => setAvgCost(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pos-notes">{t('notesLabel')}</label>
              <input
                id="pos-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Core long..."
              />
            </div>

            <button
              id="btn-save-position"
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ height: 34 }}
            >
              <Plus size={14} />
              <span>{t('savePositionBtn')}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Holdings Table */}
      <section className="panel" aria-label={t('portfolioTitle')}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('colSymbol')}</th>
                <th className="th-num">{t('colShares')}</th>
                <th className="th-num">{t('colAvgCost')}</th>
                <th className="th-num">{t('colLiveSpot')}</th>
                <th className="th-num">{t('colMarketValue')}</th>
                <th className="th-num">{t('colUnrealizedPl')}</th>
                <th className="th-num">{t('colWeight')}</th>
                <th className="th-num">{t('colMeanTarget')}</th>
                <th className="th-num">{t('colProjectedTarget')}</th>
                <th>{t('colTrend')}</th>
                <th className="th-num">{t('colActionCol')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: 24 }} className="text-muted">
                    Loading...
                  </td>
                </tr>
              ) : positions.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: 28 }} className="text-muted">
                    {t('emptyPortfolio')}
                  </td>
                </tr>
              ) : (
                positions.map((pos) => {
                  const isEditing = editingId === pos.id;
                  const rowPlTone = pos.unrealizedPl >= 0 ? 'text-up' : 'text-down';
                  const rowTargetTone = pos.projectedUpsideFromSpot >= 0 ? 'text-up' : 'text-down';
                  return (
                    <tr
                      key={pos.id}
                      className="clickable"
                      onClick={() => {
                        if (!isEditing) {
                          window.location.assign(`/?symbol=${encodeURIComponent(pos.symbol)}`);
                        }
                      }}
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>
                          {pos.symbol}
                        </div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          {pos.name}
                          {pos.notes ? ` · ${pos.notes}` : ''}
                        </div>
                      </td>

                      <td className="td-num mono" onClick={(e) => isEditing && e.stopPropagation()}>
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editShares}
                            onChange={(e) => setEditShares(e.target.value)}
                            style={{
                              width: 72,
                              height: 26,
                              padding: '0 6px',
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border-focus)',
                              borderRadius: 'var(--radius-sm)',
                            }}
                          />
                        ) : (
                          pos.shares
                        )}
                      </td>

                      <td className="td-num mono" onClick={(e) => isEditing && e.stopPropagation()}>
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editAvgCost}
                            onChange={(e) => setEditAvgCost(e.target.value)}
                            style={{
                              width: 82,
                              height: 26,
                              padding: '0 6px',
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border-focus)',
                              borderRadius: 'var(--radius-sm)',
                            }}
                          />
                        ) : (
                          formatPrice(pos.avgCost)
                        )}
                      </td>

                      <td className="td-num mono" style={{ fontWeight: 650 }}>
                        {formatPrice(pos.livePrice)}
                      </td>

                      <td className="td-num mono" style={{ fontWeight: 700 }}>
                        {formatCurrency(pos.marketValue)}
                      </td>

                      <td className={`td-num mono ${rowPlTone}`} style={{ fontWeight: 700 }}>
                        <div>{formatSignedDollar(pos.unrealizedPl)}</div>
                        <div style={{ fontSize: 10.5 }}>
                          {formatSignedPct(pos.unrealizedPlPct, 2)}
                        </div>
                      </td>

                      <td className="td-num mono">{pos.weightPct.toFixed(1)}%</td>

                      <td className="td-num mono text-info">
                        {formatPrice(pos.targetMean)}
                      </td>

                      <td className={`td-num mono ${rowTargetTone}`}>
                        <div>{formatCurrency(pos.projectedValueAtTarget)}</div>
                        <div style={{ fontSize: 10.5 }}>
                          {formatSignedPct(pos.meanSpreadPct, 1)}
                        </div>
                      </td>

                      <td>
                        <span
                          className={`pill ${
                            pos.trend === 'Bullish'
                              ? 'pill-up'
                              : pos.trend === 'Bearish'
                                ? 'pill-down'
                                : 'pill-fair'
                          }`}
                        >
                          {translateTrend(
                            pos.trend as 'Bullish' | 'Bearish' | 'Consolidating',
                            locale
                          )}
                        </span>
                      </td>

                      <td className="td-num" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          {isEditing ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => void handleSaveEdit(pos.id)}
                            >
                              <Check size={12} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost text-secondary"
                              onClick={() => startEdit(pos)}
                              title={t('editPosition')}
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost text-down"
                            onClick={() => void handleDelete(pos.id)}
                            aria-label={`Delete ${pos.symbol}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
