'use client';

import React, { useEffect, useState } from 'react';
import { ArrowUpDown, RotateCcw } from 'lucide-react';
import type {
  ConsensusLabel,
  EquitySummary,
  ScreenerFilters,
  TrendOrientation,
} from '@meridian/core';
import { api } from '@/lib/api';
import { useLanguage } from '@/components/LanguageProvider';
import { translateRating, translateSector, translateTrend } from '@/lib/i18n';
import {
  formatMarketCap,
  formatPrice,
  formatRatio,
  formatSignedPct,
} from '@/lib/format';

const SECTORS = [
  'Technology',
  'Communication Services',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Healthcare',
  'Financial Services',
  'Energy',
];

const RATINGS: ConsensusLabel[] = [
  'Strong Buy',
  'Buy',
  'Hold',
  'Underperform',
  'Sell',
];

export default function ScreenerPage() {
  const { locale, t } = useLanguage();

  const [query, setQuery] = useState('');
  const [minSpread, setMinSpread] = useState<string>('');
  const [maxSpread, setMaxSpread] = useState<string>('');
  const [minAnalysts, setMinAnalysts] = useState<string>('5');
  const [selectedRatings, setSelectedRatings] = useState<ConsensusLabel[]>([]);
  const [selectedSectors, setSelectedSectors] = useState<string[]>([]);
  const [minMarketCap, setMinMarketCap] = useState<string>('');
  const [maxForwardPE, setMaxForwardPE] = useState<string>('');
  const [minDivYield, setMinDivYield] = useState<string>('');
  const [revisionWindow, setRevisionWindow] = useState<'7d' | '14d' | '30d'>('14d');
  const [revisionDir, setRevisionDir] = useState<'any' | 'up' | 'down'>('any');
  const [trend, setTrend] = useState<TrendOrientation | 'any'>('any');
  const [sortBy, setSortBy] = useState<ScreenerFilters['sortBy']>('meanSpreadPct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [results, setResults] = useState<EquitySummary[]>([]);
  const [execMs, setExecMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const filters: ScreenerFilters = {
          query: query.trim() || undefined,
          minSpreadPct: minSpread !== '' ? Number(minSpread) : undefined,
          maxSpreadPct: maxSpread !== '' ? Number(maxSpread) : undefined,
          minAnalysts: minAnalysts !== '' ? Number(minAnalysts) : undefined,
          consensusRatings: selectedRatings.length > 0 ? selectedRatings : undefined,
          sectors: selectedSectors.length > 0 ? selectedSectors : undefined,
          minMarketCapB: minMarketCap !== '' ? Number(minMarketCap) : undefined,
          maxForwardPE: maxForwardPE !== '' ? Number(maxForwardPE) : undefined,
          minDividendYieldPct: minDivYield !== '' ? Number(minDivYield) : undefined,
          revisionWindow,
          revisionDirection: revisionDir,
          trend,
          sortBy,
          sortDir,
        };
        const res = await api.runScreener(filters);
        if (!cancelled) {
          setResults(res.results);
          setExecMs(res.executionTimeMs);
        }
      } catch (err) {
        console.error('[Meridian] Screener query error:', err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    query,
    minSpread,
    maxSpread,
    minAnalysts,
    selectedRatings,
    selectedSectors,
    minMarketCap,
    maxForwardPE,
    minDivYield,
    revisionWindow,
    revisionDir,
    trend,
    sortBy,
    sortDir,
  ]);

  const resetFilters = () => {
    setQuery('');
    setMinSpread('');
    setMaxSpread('');
    setMinAnalysts('5');
    setSelectedRatings([]);
    setSelectedSectors([]);
    setMinMarketCap('');
    setMaxForwardPE('');
    setMinDivYield('');
    setRevisionWindow('14d');
    setRevisionDir('any');
    setTrend('any');
    setSortBy('meanSpreadPct');
    setSortDir('desc');
  };

  const applyPreset = (preset: 'deep_value' | 'swing_breakout' | 'overvalued') => {
    resetFilters();
    if (preset === 'deep_value') {
      setMinSpread('15');
      setMaxForwardPE('35');
      setMinAnalysts('20');
      setSortBy('meanSpreadPct');
      setSortDir('desc');
    } else if (preset === 'swing_breakout') {
      setMinSpread('10');
      setTrend('Bullish');
      setRevisionWindow('7d');
      setRevisionDir('up');
    } else {
      setMaxSpread('-5');
      setSortBy('meanSpreadPct');
      setSortDir('asc');
    }
  };

  const toggleSort = (col: NonNullable<ScreenerFilters['sortBy']>) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const toggleItem = <T extends string>(
    list: T[],
    item: T,
    setter: React.Dispatch<React.SetStateAction<T[]>>
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  return (
    <div className="page-container">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {t('screenerTitle')}
          </h1>
          <p className="text-secondary" style={{ fontSize: 12 }}>
            {t('screenerSub')}
          </p>
        </div>

        <div className="chip-row">
          <button
            type="button"
            id="preset-deep-value"
            className="btn btn-sm"
            onClick={() => applyPreset('deep_value')}
          >
            {t('presetDeepValue')}
          </button>
          <button
            type="button"
            id="preset-swing"
            className="btn btn-sm"
            onClick={() => applyPreset('swing_breakout')}
          >
            {t('presetSwing')}
          </button>
          <button
            type="button"
            id="preset-overvalued"
            className="btn btn-sm"
            onClick={() => applyPreset('overvalued')}
          >
            {t('presetOvervalued')}
          </button>
          <button
            type="button"
            id="btn-reset-screener"
            className="btn btn-sm btn-ghost"
            onClick={resetFilters}
          >
            <RotateCcw size={13} />
            <span>{t('reset')}</span>
          </button>
        </div>
      </div>

      {/* Multivariate Filter Panel */}
      <section className="panel" aria-label={t('screenerTitle')}>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="filter-grid">
            <div className="field">
              <label htmlFor="scr-query">{t('filterKeyword')}</label>
              <input
                id="scr-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('filterKeywordPh')}
              />
            </div>

            <div className="field">
              <label htmlFor="scr-min-spread">{t('filterMinSpread')}</label>
              <input
                id="scr-min-spread"
                type="number"
                value={minSpread}
                onChange={(e) => setMinSpread(e.target.value)}
                placeholder="15"
              />
            </div>

            <div className="field">
              <label htmlFor="scr-max-spread">{t('filterMaxSpread')}</label>
              <input
                id="scr-max-spread"
                type="number"
                value={maxSpread}
                onChange={(e) => setMaxSpread(e.target.value)}
                placeholder="-5"
              />
            </div>

            <div className="field">
              <label htmlFor="scr-min-analysts">{t('filterMinAnalysts')}</label>
              <input
                id="scr-min-analysts"
                type="number"
                min={0}
                value={minAnalysts}
                onChange={(e) => setMinAnalysts(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="scr-max-pe">{t('filterMaxPe')}</label>
              <input
                id="scr-max-pe"
                type="number"
                value={maxForwardPE}
                onChange={(e) => setMaxForwardPE(e.target.value)}
                placeholder="30"
              />
            </div>

            <div className="field">
              <label htmlFor="scr-min-mcap">{t('filterMinMcap')}</label>
              <input
                id="scr-min-mcap"
                type="number"
                value={minMarketCap}
                onChange={(e) => setMinMarketCap(e.target.value)}
                placeholder="200"
              />
            </div>

            <div className="field">
              <label htmlFor="scr-min-div">{t('filterMinDiv')}</label>
              <input
                id="scr-min-div"
                type="number"
                step="0.1"
                value={minDivYield}
                onChange={(e) => setMinDivYield(e.target.value)}
                placeholder="1.0"
              />
            </div>

            <div className="field">
              <label htmlFor="scr-trend">{t('filterTrend')}</label>
              <select
                id="scr-trend"
                value={trend}
                onChange={(e) => setTrend(e.target.value as TrendOrientation | 'any')}
              >
                <option value="any">{t('anyOrientation')}</option>
                <option value="Bullish">{translateTrend('Bullish', locale)} (EMA9 &gt; EMA21 &gt; SMA50)</option>
                <option value="Consolidating">{translateTrend('Consolidating', locale)}</option>
                <option value="Bearish">{translateTrend('Bearish', locale)}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="scr-rev-window">{t('filterRevWindow')}</label>
              <select
                id="scr-rev-window"
                value={revisionWindow}
                onChange={(e) => setRevisionWindow(e.target.value as '7d' | '14d' | '30d')}
              >
                <option value="7d">{t('last7d')}</option>
                <option value="14d">{t('last14d')}</option>
                <option value="30d">{t('last30d')}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="scr-rev-dir">{t('filterRevTrigger')}</label>
              <select
                id="scr-rev-dir"
                value={revisionDir}
                onChange={(e) => setRevisionDir(e.target.value as 'any' | 'up' | 'down')}
              >
                <option value="any">{t('anyRevision')}</option>
                <option value="up">{t('upRevisions')}</option>
                <option value="down">{t('downRevisions')}</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                {t('consensusRating')}
              </div>
              <div className="chip-row">
                {RATINGS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`filter-chip ${selectedRatings.includes(r) ? 'selected' : ''}`}
                    onClick={() => toggleItem(selectedRatings, r, setSelectedRatings)}
                  >
                    {translateRating(r, locale)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                {t('sectorLabel')}
              </div>
              <div className="chip-row">
                {SECTORS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`filter-chip ${selectedSectors.includes(s) ? 'selected' : ''}`}
                    onClick={() => toggleItem(selectedSectors, s, setSelectedSectors)}
                  >
                    {translateSector(s, locale)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Screener Results Table */}
      <section className="panel" aria-label={t('matchingEquities')}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {t('matchingEquities')} ({results.length})
            </h2>
            <div className="panel-subtitle">{t('screenerClickHint')}</div>
          </div>
          <span className="pill pill-info mono" id="screener-latency-badge">
            {t('queryTime')}: {execMs.toFixed(2)} ms (SLA &lt;50ms)
          </span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('colSymbolCompany')}</th>
                <th>{t('colSector')}</th>
                <th className="th-num">{t('colSpotPrice')}</th>
                <th className="th-num">
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 10, fontWeight: 650 }}
                    onClick={() => toggleSort('changePct')}
                  >
                    {t('col1dChg')} <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="th-num">{t('colMeanTarget')}</th>
                <th className="th-num">
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 10, fontWeight: 650 }}
                    onClick={() => toggleSort('meanSpreadPct')}
                  >
                    {t('colSpreadPct')} <ArrowUpDown size={10} />
                  </button>
                </th>
                <th>{t('colConsensus')}</th>
                <th className="th-num">
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 10, fontWeight: 650 }}
                    onClick={() => toggleSort('forwardPE')}
                  >
                    {t('colFwdPe')} <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="th-num">
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 10, fontWeight: 650 }}
                    onClick={() => toggleSort('rsi14')}
                  >
                    {t('colRsi14')} <ArrowUpDown size={10} />
                  </button>
                </th>
                <th>{t('colTrend')}</th>
                <th className="th-num">
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 10, fontWeight: 650 }}
                    onClick={() => toggleSort('marketCapB')}
                  >
                    {t('colMktCap')} <ArrowUpDown size={10} />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && results.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {t('executingScreen')}
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {t('noScreenMatches')}
                  </td>
                </tr>
              ) : (
                results.map((eq) => {
                  const spreadClass =
                    eq.spread.zone === 'upside'
                      ? 'text-up'
                      : eq.spread.zone === 'overvalued'
                        ? 'text-down'
                        : 'text-fair';
                  const trendPill =
                    eq.technical1D.trend === 'Bullish'
                      ? 'pill-up'
                      : eq.technical1D.trend === 'Bearish'
                        ? 'pill-down'
                        : 'pill-fair';

                  return (
                    <tr
                      key={eq.symbol}
                      className="clickable"
                      onClick={() =>
                        window.location.assign(`/?symbol=${encodeURIComponent(eq.symbol)}`)
                      }
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>
                          {eq.symbol}
                        </div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          {eq.name}
                        </div>
                      </td>
                      <td className="text-secondary" style={{ fontSize: 11.5 }}>
                        {translateSector(eq.sector, locale)}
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
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 11.5 }}>
                          {translateRating(eq.consensus.ratingLabel, locale)}
                        </div>
                        <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                          {eq.consensus.analystCount} {t('analysts')}
                        </div>
                      </td>
                      <td className="td-num mono">
                        {formatRatio(eq.fundamentals.valuation.forwardPE)}
                      </td>
                      <td className="td-num mono">{eq.technical1D.rsi14.toFixed(1)}</td>
                      <td>
                        <span className={`pill ${trendPill}`}>
                          {translateTrend(eq.technical1D.trend, locale)}
                        </span>
                      </td>
                      <td className="td-num mono text-secondary">
                        {formatMarketCap(eq.marketCapB)}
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
