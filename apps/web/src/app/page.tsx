'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BellPlus, BookmarkPlus, Check, Database, Plus } from 'lucide-react';
import {
  computeSpreadMetrics,
  type AlertRuleType,
  type EquityDetail,
  type Timeframe,
  type Watchlist,
} from '@meridian/core';
import { api } from '@/lib/api';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { useLanguage } from '@/components/LanguageProvider';
import {
  buildHebrewSynthesis,
  translateAlertRuleType,
  translateSector,
  translateWatchlistCategory,
} from '@/lib/i18n';
import { SpreadGauge } from '@/components/SpreadGauge';
import { WeightedAnalystEngine } from '@/components/WeightedAnalystEngine';
import { PriceChart } from '@/components/PriceChart';
import { TechnicalModule } from '@/components/TechnicalModule';
import { FundamentalModule } from '@/components/FundamentalModule';
import { AnalystCoverage } from '@/components/AnalystCoverage';
import {
  formatMarketCap,
  formatPrice,
  formatSignedDollar,
  formatSignedPct,
  formatTimestamp,
  formatVolume,
} from '@/lib/format';

function TerminalView() {
  const searchParams = useSearchParams();
  const urlSymbol = searchParams.get('symbol');
  const { locale, t } = useLanguage();

  const {
    activeSymbol,
    setActiveSymbol,
    equitiesBySymbol,
    watchlists,
    watchlistStorage,
    syncVersion,
    refreshWatchlists,
    refreshAlerts,
  } = useLiveFeed();

  const symbol = (urlSymbol || activeSymbol || 'NVDA').toUpperCase();

  const [detail, setDetail] = useState<EquityDetail | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [refreshingSynthesis, setRefreshingSynthesis] = useState(false);

  const [showWatchlistModal, setShowWatchlistModal] = useState(false);
  const [quickWlName, setQuickWlName] = useState('');
  const [quickWlCategory, setQuickWlCategory] = useState<Watchlist['category']>('Custom');
  const [savingQuickWl, setSavingQuickWl] = useState(false);
  const [wlFeedback, setWlFeedback] = useState<string | null>(null);

  const [showAlertModal, setShowAlertModal] = useState(false);
  const [alertRuleType, setAlertRuleType] = useState<AlertRuleType>('target_proximity_pct');
  const [alertThreshold, setAlertThreshold] = useState('10');
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (urlSymbol) {
      setActiveSymbol(urlSymbol);
    }
  }, [urlSymbol, setActiveSymbol]);

  const loadDetail = useCallback(
    async (sym: string, force: boolean, isCancelled: () => boolean) => {
      setLoadingDetail(true);
      setNotFound(false);
      try {
        const res = await api.getEquityDetail(sym, force);
        if (!isCancelled()) {
          setDetail(res.equity);
        }
      } catch (err) {
        console.error('Failed to fetch equity detail:', err);
        if (!isCancelled()) {
          setNotFound(true);
        }
      } finally {
        if (!isCancelled()) {
          setLoadingDetail(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    void loadDetail(symbol, syncVersion > 1, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [symbol, syncVersion, loadDetail]);

  const liveSummary = equitiesBySymbol[symbol];
  const merged = useMemo(() => {
    if (!detail || detail.symbol !== symbol) return null;
    if (!liveSummary) return detail;

    const liveTs = new Date(liveSummary.tick.timestamp).getTime();
    const detailTs = new Date(detail.tick.timestamp).getTime();
    const activeTick =
      Number.isFinite(liveTs) && liveTs >= detailTs ? liveSummary.tick : detail.tick;

    const updatedCandles = { ...detail.candles };
    for (const tf of ['15m', '1h', '1D'] as Timeframe[]) {
      const arr = updatedCandles[tf];
      if (arr && arr.length > 0) {
        const last = arr[arr.length - 1];
        updatedCandles[tf] = [
          ...arr.slice(0, -1),
          {
            ...last,
            close: activeTick.lastPrice,
            high: Math.max(last.high, activeTick.lastPrice),
            low: Math.min(last.low, activeTick.lastPrice),
          },
        ];
      }
    }

    // Always preserve authoritative live detail.consensus fetched from /api/equities/[symbol]
    // so a background batch list refresh can never revert analyst targets to stale values.
    const spread = computeSpreadMetrics(activeTick.lastPrice, detail.consensus);

    return {
      ...detail,
      tick: activeTick,
      spread,
      candles: updatedCandles,
    };
  }, [detail, liveSummary, symbol]);

  const localizedSynthesis = useMemo(() => {
    if (!merged || locale === 'en') return null;
    return buildHebrewSynthesis({
      symbol: merged.symbol,
      currentPrice: merged.tick.lastPrice,
      consensus: merged.consensus,
      spread: merged.spread,
      technical: merged.technicals[timeframe],
      fundamentals: merged.fundamentals,
    });
  }, [merged, locale, timeframe]);

  const handleRefreshSynthesis = async () => {
    if (!merged) return;
    setRefreshingSynthesis(true);
    try {
      const res = await api.refreshSynthesis(merged.symbol);
      setDetail((prev) => (prev ? { ...prev, aiSynthesis: res.synthesis } : prev));
    } finally {
      setRefreshingSynthesis(false);
    }
  };

  const handleToggleInWatchlist = async (wlId: string) => {
    const wl = watchlists.find((w) => w.id === wlId);
    if (!wl || !merged) return;
    const exists = wl.symbols.includes(merged.symbol);
    const nextSymbols = exists
      ? wl.symbols.filter((s) => s !== merged.symbol)
      : [...wl.symbols, merged.symbol];
    const res = await api.updateWatchlist(wlId, { symbols: nextSymbols });
    await refreshWatchlists(res.watchlists, res.storage);
  };

  const handleCreateQuickWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merged || !quickWlName.trim() || savingQuickWl) return;
    setSavingQuickWl(true);
    try {
      const res = await api.createWatchlist({
        name: quickWlName.trim(),
        category: quickWlCategory,
        symbols: [merged.symbol],
      });
      setQuickWlName('');
      await refreshWatchlists(res.watchlists, res.storage);
      setWlFeedback(`${t('savedToDbToast')}: ${res.watchlist.name}`);
      setTimeout(() => setWlFeedback(null), 3000);
    } finally {
      setSavingQuickWl(false);
    }
  };

  const handleCreateQuickAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merged) return;
    await api.createAlert({
      symbol: merged.symbol,
      ruleType: alertRuleType,
      threshold: Number(alertThreshold || 0),
      channels: ['websocket', 'push'],
    });
    await refreshAlerts();
    setAlertFeedback(`${t('alertArmedPrefix')} ${merged.symbol}.`);
    setTimeout(() => {
      setAlertFeedback(null);
      setShowAlertModal(false);
    }, 1000);
  };

  if (!merged && !notFound) {
    return (
      <div className="page-container">
        <div className="panel" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
          {t('loadingFeed')} <strong className="mono">{symbol}</strong>...
        </div>
      </div>
    );
  }

  if (!merged || (notFound && !loadingDetail)) {
    return (
      <div className="page-container">
        <div className="panel" style={{ padding: 32 }}>
          <h1 style={{ fontSize: 18, marginBottom: 8 }}>{t('symbolNotFound')}</h1>
          <p className="text-secondary">
            <span className="mono">{symbol}</span> {t('symbolNotFoundBody')}
          </p>
        </div>
      </div>
    );
  }

  const activeTech = merged.technicals[timeframe];
  const isUpDay = merged.tick.change >= 0;

  return (
    <div className="page-container">
      {/* Asset Header Strip */}
      <section className="panel asset-hero" aria-label={merged.symbol}>
        <div className="asset-title-group">
          <div className="asset-h1-row">
            <h1 className="asset-h1 mono" id="active-symbol-heading">
              {merged.symbol}
            </h1>
            <span className="asset-name">{merged.name}</span>
            <span className="pill pill-neutral mono">{merged.exchange}</span>
          </div>
          <div className="asset-meta-row">
            <span>{translateSector(merged.sector, locale)}</span>
            <span>·</span>
            <span>{merged.industry}</span>
            <span>·</span>
            <span>
              {t('mktCap')}{' '}
              <span className="mono">{formatMarketCap(merged.marketCapB)}</span>
            </span>
            <span>·</span>
            <span>
              {t('vol')} <span className="mono">{formatVolume(merged.tick.volume)}</span> (RVOL{' '}
              <span className="mono">{merged.tick.rvol.toFixed(2)}x</span>)
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#cbd5e1', maxWidth: 680 }}>
            {localizedSynthesis?.combinedTakeaway ?? merged.aiSynthesis.combinedTakeaway}
          </div>
        </div>

        <div className="asset-price-group">
          <div className="spot-price-block">
            <div className="spot-price mono" id="live-spot-price">
              {formatPrice(merged.tick.lastPrice)}
            </div>
            <div className={`spot-delta mono ${isUpDay ? 'text-up' : 'text-down'}`}>
              {formatSignedDollar(merged.tick.change)} ({formatSignedPct(merged.tick.changePct, 2)})
            </div>
            <div className="quote-micro-meta">
              {t('bid')} <span className="mono">{formatPrice(merged.tick.bid)}</span> · {t('ask')}{' '}
              <span className="mono">{formatPrice(merged.tick.ask)}</span> · {t('tick')}{' '}
              <span className="mono">{formatTimestamp(merged.tick.timestamp)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              href={`/radar?ticker=${encodeURIComponent(merged.symbol)}&tab=risk`}
              id="btn-terminal-risk-radar"
              className="btn"
            >
              <span>{t('navRadarShort')} &amp; Stop</span>
            </a>
            <button
              type="button"
              id="btn-add-watchlist"
              className="btn"
              onClick={() => setShowWatchlistModal(true)}
            >
              <BookmarkPlus size={14} />
              <span>{t('watchlistBtn')}</span>
            </button>
            <button
              type="button"
              id="btn-create-alert"
              className="btn btn-primary"
              onClick={() => setShowAlertModal(true)}
            >
              <BellPlus size={14} />
              <span>{t('setAlertBtn')}</span>
            </button>
          </div>
        </div>
      </section>

      <SpreadGauge
        symbol={merged.symbol}
        consensus={merged.consensus}
        spread={merged.spread}
      />

      <WeightedAnalystEngine equity={merged} />

      <PriceChart
        symbol={merged.symbol}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        candles={merged.candles[timeframe]}
        series={merged.series[timeframe]}
        consensus={merged.consensus}
        pivots={activeTech.pivots}
      />

      <div className="dual-grid">
        <TechnicalModule
          technical={activeTech}
          synthesis={merged.aiSynthesis}
          localizedSummary={localizedSynthesis?.technicalSummary}
          refreshing={refreshingSynthesis}
          onRefreshSynthesis={() => void handleRefreshSynthesis()}
        />
        <FundamentalModule
          fundamentals={merged.fundamentals}
          synthesis={merged.aiSynthesis}
          localizedSummary={localizedSynthesis?.fundamentalSummary}
        />
      </div>

      <AnalystCoverage
        symbol={merged.symbol}
        currentPrice={merged.tick.lastPrice}
        revisions={merged.consensus.revisions}
      />

      {showWatchlistModal && (
        <div className="modal-backdrop" onClick={() => setShowWatchlistModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h3 className="panel-title">
                {t('assignWatchlists')} · <span className="mono">{merged.symbol}</span>
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setShowWatchlistModal(false)}
              >
                {t('close')}
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`pill ${watchlistStorage?.persistent !== false ? 'pill-up' : 'pill-fair'}`}
                  style={{ gap: 5 }}
                >
                  <Database size={11} />
                  <span>
                    {watchlistStorage?.backend === 'postgresql'
                      ? t('dbBackendPostgres')
                      : watchlistStorage?.backend === 'sqlite_ephemeral'
                        ? t('dbBackendSqliteTmp')
                        : t('dbBackendSqliteLocal')}
                  </span>
                </span>
                {wlFeedback && <span className="pill pill-info">{wlFeedback}</span>}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {watchlists.map((wl) => {
                  const included = wl.symbols.includes(merged.symbol);
                  return (
                    <button
                      key={wl.id}
                      type="button"
                      className={`btn ${included ? 'btn-active' : ''}`}
                      style={{ justifyContent: 'space-between', height: 38 }}
                      onClick={() => void handleToggleInWatchlist(wl.id)}
                    >
                      <span>
                        {wl.name}{' '}
                        <span className="text-muted" style={{ fontSize: 11 }}>
                          ({translateWatchlistCategory(wl.category, locale)})
                        </span>
                      </span>
                      {included ? <Check size={14} /> : <span className="text-muted">{t('add')}</span>}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => void handleCreateQuickWatchlist(e)}
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: 12,
                  marginTop: 4,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <span className="text-secondary" style={{ fontSize: 11.5, fontWeight: 600 }}>
                  {t('createNewWatchlistHeading')} (<span className="mono">{merged.symbol}</span>)
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <input
                    id="modal-new-watchlist-name"
                    type="text"
                    value={quickWlName}
                    onChange={(e) => setQuickWlName(e.target.value)}
                    placeholder={t('newWatchlistPh')}
                    style={{
                      flex: 1,
                      minWidth: 140,
                      height: 32,
                      padding: '0 8px',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: 12,
                    }}
                  />
                  <select
                    value={quickWlCategory}
                    onChange={(e) => setQuickWlCategory(e.target.value as Watchlist['category'])}
                    style={{
                      height: 32,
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
                </div>
                <button
                  id="modal-btn-save-watchlist"
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={savingQuickWl || !quickWlName.trim()}
                  style={{ alignSelf: 'flex-end' }}
                >
                  <Plus size={13} />
                  <span>{savingQuickWl ? t('savingWatchlist') : t('createList')}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {showAlertModal && (
        <div className="modal-backdrop" onClick={() => setShowAlertModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h3 className="panel-title">
                {t('createSmartAlert')} · <span className="mono">{merged.symbol}</span>
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setShowAlertModal(false)}
              >
                {t('close')}
              </button>
            </div>
            <form
              className="panel-body"
              onSubmit={(e) => void handleCreateQuickAlert(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div className="field">
                <label htmlFor="quick-alert-type">{t('triggerCondition')}</label>
                <select
                  id="quick-alert-type"
                  value={alertRuleType}
                  onChange={(e) => setAlertRuleType(e.target.value as AlertRuleType)}
                >
                  {(
                    [
                      'target_proximity_pct',
                      'spread_above_pct',
                      'price_above',
                      'price_below',
                      'rsi_above',
                      'rsi_below',
                      'analyst_revision',
                    ] as AlertRuleType[]
                  ).map((rt) => (
                    <option key={rt} value={rt}>
                      {translateAlertRuleType(rt, locale)}
                    </option>
                  ))}
                </select>
              </div>

              {alertRuleType !== 'analyst_revision' && (
                <div className="field">
                  <label htmlFor="quick-alert-threshold">{t('thresholdValue')}</label>
                  <input
                    id="quick-alert-threshold"
                    type="number"
                    step="0.5"
                    value={alertThreshold}
                    onChange={(e) => setAlertThreshold(e.target.value)}
                    required
                  />
                </div>
              )}

              {alertFeedback && <div className="pill pill-up">{alertFeedback}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowAlertModal(false)}
                >
                  {t('cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t('armSmartAlert')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TerminalPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading...</div>}>
      <TerminalView />
    </Suspense>
  );
}
