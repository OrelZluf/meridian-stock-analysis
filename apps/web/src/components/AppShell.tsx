'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bookmark,
  CandlestickChart,
  Filter,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLiveFeed } from './LiveFeedProvider';
import { useLanguage } from './LanguageProvider';
import { translateSector, translateSession } from '@/lib/i18n';
import { formatPrice, formatSignedPct, formatTimestamp } from '@/lib/format';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useLanguage();

  const {
    activeSymbol,
    setActiveSymbol,
    equities,
    equitiesBySymbol,
    flashMap,
    watchlists,
    unreadAlertCount,
    toasts,
    dismissToast,
    telemetry,
    wsConnected,
    setSystemMode,
  } = useLiveFeed();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedWatchlistId && watchlists.length > 0) {
      setSelectedWatchlistId(watchlists[0].id);
    }
  }, [watchlists, selectedWatchlistId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return equities.slice(0, 8);
    return equities
      .filter(
        (e) =>
          e.symbol.toLowerCase().includes(q) ||
          e.name.toLowerCase().includes(q) ||
          e.sector.toLowerCase().includes(q) ||
          translateSector(e.sector, 'he').includes(q)
      )
      .slice(0, 8);
  }, [equities, query]);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === selectedWatchlistId) ?? watchlists[0],
    [watchlists, selectedWatchlistId]
  );

  const railSymbols = useMemo(() => {
    if (activeWatchlist && activeWatchlist.symbols.length > 0) {
      return activeWatchlist.symbols
        .map((sym) => equitiesBySymbol[sym])
        .filter(Boolean);
    }
    return equities.slice(0, 10);
  }, [activeWatchlist, equitiesBySymbol, equities]);

  const jumpToSymbol = (symbol: string) => {
    setSearchOpen(false);
    setQuery('');
    setActiveSymbol(symbol);
    const target = `/?symbol=${encodeURIComponent(symbol)}`;
    if (pathname === '/') {
      router.push(target);
    } else {
      window.location.assign(target);
    }
  };

  const dataMode = telemetry?.dataMode ?? 'live_ws';
  const modeClass =
    dataMode === 'delayed'
      ? 'delayed'
      : dataMode === 'rest_fallback' || !wsConnected
        ? 'rest'
        : 'live';

  const modeLabel =
    dataMode === 'delayed'
      ? t('delayedFeed')
      : dataMode === 'rest_fallback'
        ? `${t('restPoll')} · ${telemetry?.simulatedLatencyMs ?? 720}ms`
        : wsConnected
          ? `${t('liveWs')} · ${telemetry?.simulatedLatencyMs ?? 42}ms`
          : t('reconnecting');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <Link href="/" className="brand-mark" id="brand-home-link">
            <span className="brand-cube" aria-hidden="true">
              <CandlestickChart size={14} />
            </span>
            <span>{t('brand')}</span>
          </Link>

          <div className="search-wrap" ref={searchWrapRef}>
            <div className="search-input-box">
              <Search size={14} className="text-muted" />
              <input
                ref={searchInputRef}
                id="global-symbol-search"
                type="text"
                value={query}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchMatches.length > 0) {
                    jumpToSymbol(searchMatches[0].symbol);
                  }
                }}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchPlaceholder')}
              />
              <span className="kbd-hint">/</span>
            </div>

            {searchOpen && (
              <div className="search-dropdown" role="listbox">
                {searchMatches.length === 0 ? (
                  <div style={{ padding: '12px', color: 'var(--text-muted)' }}>
                    {t('noMatches')}
                  </div>
                ) : (
                  searchMatches.map((eq) => (
                    <button
                      key={eq.symbol}
                      type="button"
                      className="search-item"
                      onClick={() => jumpToSymbol(eq.symbol)}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {eq.symbol}
                          </span>
                          <span className="text-secondary" style={{ fontSize: 11.5 }}>
                            {eq.name}
                          </span>
                        </div>
                        <div className="text-muted" style={{ fontSize: 10.5 }}>
                          {eq.exchange} · {translateSector(eq.sector, locale)} ·{' '}
                          {eq.consensus.analystCount} {t('analysts')}
                        </div>
                      </div>
                      <div style={{ textAlign: locale === 'he' ? 'left' : 'right' }}>
                        <div className="mono" style={{ fontWeight: 650 }}>
                          {formatPrice(eq.tick.lastPrice)}
                        </div>
                        <div
                          className={`mono ${
                            eq.spread.zone === 'upside'
                              ? 'text-up'
                              : eq.spread.zone === 'overvalued'
                                ? 'text-down'
                                : 'text-fair'
                          }`}
                          style={{ fontSize: 11, fontWeight: 600 }}
                        >
                          {formatSignedPct(eq.spread.meanSpreadPct, 1)} {t('vsTgt')}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="topbar-right">
          {/* ENG / HEB Language Switcher */}
          <div
            className="lang-switch"
            role="group"
            aria-label="Language switcher ENG / HEB"
            id="lang-switcher"
          >
            <button
              type="button"
              id="lang-btn-en"
              className={`lang-btn ${locale === 'en' ? 'active' : ''}`}
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
            >
              ENG
            </button>
            <button
              type="button"
              id="lang-btn-he"
              className={`lang-btn ${locale === 'he' ? 'active' : ''}`}
              aria-pressed={locale === 'he'}
              onClick={() => setLocale('he')}
            >
              HEB
            </button>
          </div>

          <div className="status-chip mono" title="Extended Hours Continuous Stream Coverage">
            <span>{translateSession(telemetry?.marketSession ?? 'REGULAR', locale)}</span>
          </div>

          <a
            href="/system"
            id="feed-status-indicator"
            className={`status-chip mono ${modeClass}`}
            title={t('navSystem')}
          >
            <span className="status-dot" />
            <span>{modeLabel}</span>
          </a>

          <a
            href="/watchlists#alerts"
            id="alerts-bell-link"
            className="alert-btn"
            aria-label={t('navWatchlists')}
            title={t('navWatchlists')}
          >
            <Bell size={15} />
            {unreadAlertCount > 0 && (
              <span className="alert-badge">{unreadAlertCount}</span>
            )}
          </a>
        </div>
      </header>

      {/* Persistent Degraded / 15-Minute Delayed Fallback Status Banner */}
      {dataMode !== 'live_ws' && (
        <div
          className={`degraded-banner ${dataMode === 'rest_fallback' ? 'rest' : ''}`}
          role="status"
          id="degraded-feed-banner"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={14} />
            {dataMode === 'delayed' ? (
              <span>
                <strong>{t('degradedDelayedTitle')}</strong>{' '}
                (<span className="mono">data_mode: &quot;delayed&quot;, delay_seconds: 900</span>).{' '}
                {t('degradedDelayedBody')}
              </span>
            ) : (
              <span>
                <strong>{t('degradedRestTitle')}</strong>. {t('degradedRestBody')}
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void setSystemMode('live_ws')}
          >
            {t('restoreLiveWs')}
          </button>
        </div>
      )}

      <div className="workspace-body">
        <aside className="nav-rail" aria-label={t('workspace')}>
          <nav className="rail-section">
            <div className="rail-label">{t('workspace')}</div>
            <a
              href={`/?symbol=${encodeURIComponent(activeSymbol)}`}
              id="nav-terminal"
              className={`rail-link ${pathname === '/' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <CandlestickChart size={14} />
                <span>{t('navTerminal')}</span>
              </span>
            </a>
            <a
              href="/screener"
              id="nav-screener"
              className={`rail-link ${pathname === '/screener' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <Filter size={14} />
                <span>{t('navScreener')}</span>
              </span>
              <span className="mono text-muted" style={{ fontSize: 10.5 }}>
                {equities.length}
              </span>
            </a>
            <a
              href="/watchlists"
              id="nav-watchlists"
              className={`rail-link ${pathname === '/watchlists' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <Bookmark size={14} />
                <span>{t('navWatchlists')}</span>
              </span>
              {unreadAlertCount > 0 && (
                <span className="pill pill-down mono" style={{ padding: '0 6px' }}>
                  {unreadAlertCount}
                </span>
              )}
            </a>
            <a
              href="/system"
              id="nav-system"
              className={`rail-link ${pathname === '/system' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <Activity size={14} />
                <span>{t('navSystem')}</span>
              </span>
            </a>
          </nav>

          <div className="rail-section" style={{ flex: 1, borderBottom: 'none' }}>
            <div className="rail-label">{t('liveWatchlistStrip')}</div>
            {watchlists.length > 0 && (
              <select
                aria-label={t('liveWatchlistStrip')}
                className="rail-watchlist-select"
                value={activeWatchlist?.id ?? ''}
                onChange={(e) => setSelectedWatchlistId(e.target.value)}
              >
                {watchlists.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.symbols.length})
                  </option>
                ))}
              </select>
            )}

            <div className="ticker-list">
              {railSymbols.map((eq) => {
                const isSelected = pathname === '/' && activeSymbol === eq.symbol;
                const flash = flashMap[eq.symbol];
                const spreadColor =
                  eq.spread.zone === 'upside'
                    ? 'text-up'
                    : eq.spread.zone === 'overvalued'
                      ? 'text-down'
                      : 'text-fair';
                return (
                  <button
                    key={eq.symbol}
                    type="button"
                    id={`rail-ticker-${eq.symbol}`}
                    onClick={() => jumpToSymbol(eq.symbol)}
                    className={`ticker-row ${isSelected ? 'selected' : ''} ${
                      flash === 'up'
                        ? 'flash-up'
                        : flash === 'down'
                          ? 'flash-down'
                          : ''
                    }`}
                  >
                    <div>
                      <div className="ticker-sym mono">{eq.symbol}</div>
                      <div className="ticker-sub">{eq.name}</div>
                    </div>
                    <div className="ticker-right">
                      <div className="ticker-price mono">
                        {formatPrice(eq.tick.lastPrice)}
                      </div>
                      <div className={`ticker-spread mono ${spreadColor}`}>
                        {formatSignedPct(eq.spread.meanSpreadPct, 1)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <main className="main-content">
          {children}
          <footer className="disclaimer-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, maxWidth: 960 }}>
              <ShieldCheck size={13} className="text-muted" style={{ flexShrink: 0 }} />
              <span>{t('disclaimer')}</span>
            </div>
            <div className="mono">
              {t('feedSync')}: {telemetry ? formatTimestamp(telemetry.timestamp) : '—'} ·{' '}
              {telemetry?.provider ?? t('connecting')}
            </div>
          </footer>
        </main>
      </div>

      {/* Live Smart Alert Toast Stack */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                }}
              >
                <span className="mono text-fair" style={{ fontSize: 11, fontWeight: 700 }}>
                  {t('smartAlertToast')} · {toast.symbol}
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => dismissToast(toast.id)}
                  aria-label={t('close')}
                  style={{ border: 'none', padding: 2 }}
                >
                  <X size={13} />
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                {toast.message}
              </div>
              <div className="mono text-muted" style={{ fontSize: 10.5, marginTop: 4 }}>
                {t('channels')}: {toast.channels.join(', ')} ·{' '}
                {formatTimestamp(toast.triggeredAt)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
