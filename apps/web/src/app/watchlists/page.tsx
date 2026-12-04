'use client';

import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, Plus, Trash2 } from 'lucide-react';
import type { AlertRule, AlertRuleType, Watchlist } from '@meridian/core';
import { api } from '@/lib/api';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { useLanguage } from '@/components/LanguageProvider';
import {
  translateAlertRuleType,
  translateRating,
  translateTrend,
  translateWatchlistCategory,
} from '@/lib/i18n';
import { formatPrice, formatSignedPct, formatTimestamp } from '@/lib/format';

const ALERT_TYPES: AlertRuleType[] = [
  'target_proximity_pct',
  'spread_above_pct',
  'price_above',
  'price_below',
  'rsi_above',
  'rsi_below',
  'analyst_revision',
];

export default function WatchlistsPage() {
  const { locale, t } = useLanguage();
  const {
    equities,
    equitiesBySymbol,
    watchlists,
    alertRules,
    alertEvents,
    refreshWatchlists,
    refreshAlerts,
    markAlertsRead,
  } = useLiveFeed();

  const [selectedWlId, setSelectedWlId] = useState<string>('');
  const [newWlName, setNewWlName] = useState('');
  const [newWlCategory, setNewWlCategory] =
    useState<Watchlist['category']>('Swing Setups');
  const [addTicker, setAddTicker] = useState('NVDA');

  const [ruleSymbol, setRuleSymbol] = useState('NVDA');
  const [ruleType, setRuleType] = useState<AlertRuleType>('spread_above_pct');
  const [ruleThreshold, setRuleThreshold] = useState('20');
  const [channels, setChannels] = useState<AlertRule['channels']>(['websocket', 'push']);

  const activeWl = useMemo(
    () => watchlists.find((w) => w.id === selectedWlId) ?? watchlists[0],
    [watchlists, selectedWlId]
  );

  const handleCreateWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWlName.trim()) return;
    const res = await api.createWatchlist({
      name: newWlName,
      category: newWlCategory,
      symbols: ['NVDA', 'MSFT'],
    });
    setNewWlName('');
    await refreshWatchlists();
    setSelectedWlId(res.watchlist.id);
  };

  const handleAddSymbol = async () => {
    if (!activeWl || !addTicker) return;
    if (activeWl.symbols.includes(addTicker)) return;
    await api.updateWatchlist(activeWl.id, {
      symbols: [...activeWl.symbols, addTicker],
    });
    await refreshWatchlists();
  };

  const handleRemoveSymbol = async (sym: string) => {
    if (!activeWl) return;
    await api.updateWatchlist(activeWl.id, {
      symbols: activeWl.symbols.filter((s) => s !== sym),
    });
    await refreshWatchlists();
  };

  const handleDeleteWatchlist = async (id: string) => {
    await api.deleteWatchlist(id);
    await refreshWatchlists();
    if (selectedWlId === id) setSelectedWlId('');
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createAlert({
      symbol: ruleSymbol,
      ruleType,
      threshold: Number(ruleThreshold || 0),
      channels: channels.length > 0 ? channels : ['websocket'],
    });
    await refreshAlerts();
  };

  const toggleChannel = (ch: AlertRule['channels'][number]) => {
    setChannels((prev) =>
      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
    );
  };

  return (
    <div className="page-container">
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
          {t('watchlistsTitle')}
        </h1>
        <p className="text-secondary" style={{ fontSize: 12 }}>
          {t('watchlistsSub')}
        </p>
      </div>

      {/* Multi-Watchlist Architecture */}
      <section className="panel" aria-label={t('watchlistsTitle')}>
        <div className="panel-header">
          <div className="chip-row">
            {watchlists.map((wl) => (
              <button
                key={wl.id}
                type="button"
                className={`btn btn-sm ${activeWl?.id === wl.id ? 'btn-active' : ''}`}
                onClick={() => setSelectedWlId(wl.id)}
              >
                <span>{wl.name}</span>
                <span className="mono text-muted">({wl.symbols.length})</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => void handleCreateWatchlist(e)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
          >
            <input
              type="text"
              value={newWlName}
              onChange={(e) => setNewWlName(e.target.value)}
              placeholder={t('newWatchlistPh')}
              style={{
                height: 28,
                padding: '0 8px',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 12,
              }}
            />
            <select
              value={newWlCategory}
              onChange={(e) => setNewWlCategory(e.target.value as Watchlist['category'])}
              style={{
                height: 28,
                padding: '0 6px',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 11.5,
              }}
            >
              {(['Core Holdings', 'Swing Setups', 'Sector Focus', 'Custom'] as const).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {translateWatchlistCategory(cat, locale)}
                  </option>
                )
              )}
            </select>
            <button type="submit" className="btn btn-sm btn-primary">
              <Plus size={13} />
              <span>{t('createList')}</span>
            </button>
          </form>
        </div>

        {activeWl && (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 16px',
                borderBottom: '1px solid var(--border-subtle)',
                background: '#0b1017',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong style={{ fontSize: 13 }}>{activeWl.name}</strong>
                <span className="pill pill-neutral">
                  {translateWatchlistCategory(activeWl.category, locale)}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <select
                  aria-label={t('addSymbol')}
                  value={addTicker}
                  onChange={(e) => setAddTicker(e.target.value)}
                  style={{
                    height: 28,
                    padding: '0 8px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: 12,
                  }}
                >
                  {equities.map((eq) => (
                    <option key={eq.symbol} value={eq.symbol}>
                      {eq.symbol} — {eq.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleAddSymbol()}
                >
                  <Plus size={12} /> {t('addSymbol')}
                </button>
                {watchlists.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost text-down"
                    onClick={() => void handleDeleteWatchlist(activeWl.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('colSymbol')}</th>
                    <th className="th-num">{t('colLiveSpot')}</th>
                    <th className="th-num">{t('col1dChange')}</th>
                    <th className="th-num">{t('colMeanTarget')}</th>
                    <th className="th-num">{t('colMeanSpread')}</th>
                    <th>{t('colConsensus')}</th>
                    <th className="th-num">{t('colRsi14')}</th>
                    <th>{t('colTrend')}</th>
                    <th className="th-num">{t('colActionCol')}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeWl.symbols.map((sym) => {
                    const eq = equitiesBySymbol[sym];
                    if (!eq) return null;
                    const spreadClass =
                      eq.spread.zone === 'upside'
                        ? 'text-up'
                        : eq.spread.zone === 'overvalued'
                          ? 'text-down'
                          : 'text-fair';
                    return (
                      <tr
                        key={sym}
                        className="clickable"
                        onClick={() =>
                          window.location.assign(`/?symbol=${encodeURIComponent(sym)}`)
                        }
                      >
                        <td>
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {eq.symbol}
                          </span>{' '}
                          <span className="text-muted" style={{ fontSize: 11.5 }}>
                            {eq.name}
                          </span>
                        </td>
                        <td className="td-num mono" style={{ fontWeight: 650 }}>
                          {formatPrice(eq.tick.lastPrice)}
                        </td>
                        <td
                          className={`td-num mono ${
                            eq.tick.changePct >= 0 ? 'text-up' : 'text-down'
                          }`}
                        >
                          {formatSignedPct(eq.tick.changePct, 2)}
                        </td>
                        <td className="td-num mono text-info">
                          {formatPrice(eq.consensus.targetMean)}
                        </td>
                        <td className={`td-num mono ${spreadClass}`} style={{ fontWeight: 700 }}>
                          {formatSignedPct(eq.spread.meanSpreadPct, 1)}
                        </td>
                        <td>{translateRating(eq.consensus.ratingLabel, locale)}</td>
                        <td className="td-num mono">{eq.technical1D.rsi14.toFixed(1)}</td>
                        <td>
                          <span
                            className={`pill ${
                              eq.technical1D.trend === 'Bullish'
                                ? 'pill-up'
                                : eq.technical1D.trend === 'Bearish'
                                  ? 'pill-down'
                                  : 'pill-fair'
                            }`}
                          >
                            {translateTrend(eq.technical1D.trend, locale)}
                          </span>
                        </td>
                        <td className="td-num" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost text-muted"
                            onClick={() => void handleRemoveSymbol(sym)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Smart Alert Rules & Live Trigger Log */}
      <div className="dual-grid" id="alerts">
        <section className="panel" aria-label={t('smartAlertRules')}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                {t('smartAlertRules')} ({alertRules.length})
              </h2>
              <div className="panel-subtitle">{t('smartAlertRulesSub')}</div>
            </div>
          </div>

          <div className="panel-body">
            <form
              onSubmit={(e) => void handleCreateRule(e)}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1.6fr 0.9fr',
                gap: 10,
                paddingBottom: 14,
                marginBottom: 14,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div className="field">
                <label htmlFor="al-sym">{t('colSymbol')}</label>
                <select
                  id="al-sym"
                  value={ruleSymbol}
                  onChange={(e) => setRuleSymbol(e.target.value)}
                >
                  {equities.map((eq) => (
                    <option key={eq.symbol} value={eq.symbol}>
                      {eq.symbol}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="al-type">{t('conditionLabel')}</label>
                <select
                  id="al-type"
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as AlertRuleType)}
                >
                  {ALERT_TYPES.map((k) => (
                    <option key={k} value={k}>
                      {translateAlertRuleType(k, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="al-thresh">{t('thresholdLabel')}</label>
                <input
                  id="al-thresh"
                  type="number"
                  step="0.5"
                  disabled={ruleType === 'analyst_revision'}
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(e.target.value)}
                />
              </div>

              <div
                style={{
                  gridColumn: '1 / -1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div className="chip-row">
                  <span className="text-muted" style={{ fontSize: 11, alignSelf: 'center' }}>
                    {t('channels')}:
                  </span>
                  {(['websocket', 'push', 'webhook', 'email'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      className={`filter-chip ${channels.includes(ch) ? 'selected' : ''}`}
                      onClick={() => toggleChannel(ch)}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
                <button type="submit" id="btn-arm-alert" className="btn btn-sm btn-primary">
                  <Bell size={12} /> {t('armRule')}
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {alertRules.map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    background: 'var(--bg-panel-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {rule.symbol}
                      </span>
                      <span className="text-secondary" style={{ fontSize: 12 }}>
                        {translateAlertRuleType(rule.ruleType, locale)}
                        {rule.ruleType !== 'analyst_revision' && (
                          <strong className="mono text-primary"> {rule.threshold}</strong>
                        )}
                      </span>
                    </div>
                    <div className="text-muted" style={{ fontSize: 10.5, marginTop: 2 }}>
                      {t('channels')}: <span className="mono">{rule.channels.join(', ')}</span>
                      {rule.lastTriggeredAt
                        ? ` · ${t('lastFired')} ${formatTimestamp(rule.lastTriggeredAt)}`
                        : ` · ${t('armedListening')}`}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${rule.enabled ? 'btn-active' : ''}`}
                      onClick={async () => {
                        await api.toggleAlert(rule.id, !rule.enabled);
                        await refreshAlerts();
                      }}
                    >
                      {rule.enabled ? t('active') : t('paused')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost text-down"
                      onClick={async () => {
                        await api.deleteAlert(rule.id);
                        await refreshAlerts();
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel" aria-label={t('liveAlertFeed')}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                {t('liveAlertFeed')} ({alertEvents.length})
              </h2>
              <div className="panel-subtitle">{t('liveAlertFeedSub')}</div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void markAlertsRead()}
            >
              <CheckCheck size={13} /> {t('markAllRead')}
            </button>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {alertEvents.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                {t('noAlertsYet')}
              </div>
            ) : (
              alertEvents.map((evt) => (
                <div
                  key={evt.id}
                  style={{
                    padding: '10px 12px',
                    background: 'var(--bg-panel-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderInlineStart: `3px solid ${
                      evt.read ? 'var(--border-strong)' : 'var(--signal-fair)'
                    }`,
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 4,
                    }}
                  >
                    <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                      {evt.symbol}{' '}
                      <span className="text-info">{formatPrice(evt.currentPrice)}</span>
                    </span>
                    <span className="mono text-muted" style={{ fontSize: 11 }}>
                      {formatTimestamp(evt.triggeredAt)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                    {evt.message}
                  </div>
                  <div className="text-muted" style={{ fontSize: 10.5, marginTop: 4 }}>
                    {t('dispatchedVia')}{' '}
                    <span className="mono">[{evt.channels.join(', ')}]</span> ·{' '}
                    {t('spreadWord')}{' '}
                    <span className="mono">{formatSignedPct(evt.spreadPct, 1)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
