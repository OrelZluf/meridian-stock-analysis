'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bookmark,
  Briefcase,
  CandlestickChart,
  Check,
  Filter,
  List,
  LogIn,
  LogOut,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { api, type ClientNotificationItem } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { useLiveFeed } from './LiveFeedProvider';
import { useLanguage } from './LanguageProvider';
import { translateSector, translateSession } from '@/lib/i18n';
import { formatPrice, formatSignedPct, formatTimestamp } from '@/lib/format';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLanguage();
  const { user, isManager, logout } = useAuth();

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
    isRefreshing,
    refreshIntervalMin,
    setRefreshIntervalMin,
    refreshNow,
    setSystemMode,
  } = useLiveFeed();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [remoteMatches, setRemoteMatches] = useState<
    Array<{ symbol: string; name: string; exchange: string; sector: string }>
  >([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<ClientNotificationItem[]>([]);
  const [notifUnread, setNotifUnread] = useState(0);
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const mobileSearchWrapRef = useRef<HTMLDivElement>(null);
  const notifWrapRef = useRef<HTMLDivElement>(null);

  const loadNotifications = async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setNotifUnread(res.unreadCount);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, [user?.id]);

  useEffect(() => {
    if (!notifOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [notifOpen]);

  useEffect(() => {
    if (!selectedWatchlistId && watchlists.length > 0) {
      setSelectedWatchlistId(watchlists[0].id);
    }
  }, [watchlists, selectedWatchlistId]);

  // Live Yahoo Finance autocomplete for company names & tickers outside the default 20
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void api
        .searchTickers(trimmed)
        .then((res) => {
          if (!cancelled) setRemoteMatches(res.results ?? []);
        })
        .catch(() => {
          if (!cancelled) setRemoteMatches([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
        return;
      }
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
        setDrawerOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inDesktop = searchWrapRef.current?.contains(target) ?? false;
      const inMobile = mobileSearchWrapRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('touchstart', onClickOutside);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('touchstart', onClickOutside);
    };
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

  const extraRemoteMatches = useMemo(() => {
    const localSyms = new Set(searchMatches.map((e) => e.symbol));
    return remoteMatches.filter((r) => !localSyms.has(r.symbol)).slice(0, 6);
  }, [remoteMatches, searchMatches]);

  const rawTypedTicker = useMemo(() => {
    const cleaned = query.trim().toUpperCase();
    if (
      /^[A-Z][A-Z0-9.-]{0,6}$/.test(cleaned) &&
      !equitiesBySymbol[cleaned] &&
      !extraRemoteMatches.some((r) => r.symbol === cleaned)
    ) {
      return cleaned;
    }
    return null;
  }, [query, equitiesBySymbol, extraRemoteMatches]);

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
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setSearchOpen(false);
    setDrawerOpen(false);
    setQuery('');
    setActiveSymbol(clean);
    window.location.assign(`/?symbol=${encodeURIComponent(clean)}`);
  };

  const handleSearchEnter = () => {
    const exact = query.trim().toUpperCase();
    if (exact && equitiesBySymbol[exact]) {
      jumpToSymbol(exact);
      return;
    }
    if (searchMatches.length > 0) {
      jumpToSymbol(searchMatches[0].symbol);
      return;
    }
    if (extraRemoteMatches.length > 0) {
      jumpToSymbol(extraRemoteMatches[0].symbol);
      return;
    }
    if (rawTypedTicker) {
      jumpToSymbol(rawTypedTicker);
    }
  };

  const dataMode = telemetry?.dataMode ?? 'live_ws';
  const modeClass =
    dataMode === 'delayed'
      ? 'delayed'
      : dataMode === 'rest_fallback' || !wsConnected
        ? 'rest'
        : 'live';

  const renderWatchlistStrip = (idPrefix: string) => (
    <>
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
              id={`${idPrefix}-ticker-${eq.symbol}`}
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
    </>
  );

  const renderSearchBox = (inputId: string, ref?: React.RefObject<HTMLInputElement | null>) => (
    <div className="search-input-box">
      <Search size={14} className="text-muted" />
      <input
        ref={ref}
        id={inputId}
        type="text"
        value={query}
        onFocus={() => setSearchOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setSearchOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleSearchEnter();
          }
        }}
        placeholder={t('searchPlaceholder')}
        aria-label={t('searchPlaceholder')}
      />
      <span className="kbd-hint hide-mobile">/</span>
    </div>
  );

  const renderSearchDropdown = () =>
    searchOpen && (
      <div className="search-dropdown" role="listbox">
        {searchMatches.length === 0 && extraRemoteMatches.length === 0 && !rawTypedTicker ? (
          <div style={{ padding: '12px', color: 'var(--text-muted)' }}>
            {t('noMatches')}
          </div>
        ) : (
          <>
            {searchMatches.map((eq) => (
              <button
                key={eq.symbol}
                type="button"
                className="search-item"
                data-symbol={eq.symbol}
                onMouseDown={(e) => e.preventDefault()}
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
            ))}
            {extraRemoteMatches.map((rm) => (
              <button
                key={`remote-${rm.symbol}`}
                type="button"
                className="search-item"
                data-symbol={rm.symbol}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => jumpToSymbol(rm.symbol)}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono text-info" style={{ fontWeight: 700 }}>
                      {rm.symbol}
                    </span>
                    <span className="text-secondary" style={{ fontSize: 11.5 }}>
                      {rm.name}
                    </span>
                  </div>
                  <div className="text-muted" style={{ fontSize: 10.5 }}>
                    {rm.exchange} · {rm.sector}
                  </div>
                </div>
                <span className="pill pill-info mono">LIVE</span>
              </button>
            ))}
            {rawTypedTicker && (
              <button
                type="button"
                className="search-item"
                data-symbol={rawTypedTicker}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => jumpToSymbol(rawTypedTicker)}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono text-info" style={{ fontWeight: 700 }}>
                      {rawTypedTicker}
                    </span>
                    <span className="text-secondary" style={{ fontSize: 11.5 }}>
                      {t('lookupTicker')} ({rawTypedTicker})
                    </span>
                  </div>
                </div>
                <span className="pill pill-info mono">LIVE</span>
              </button>
            )}
          </>
        )}
      </div>
    );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            id="mobile-drawer-btn"
            className="alert-btn show-mobile-only"
            aria-label={t('watchlistsDrawerTitle')}
            onClick={() => setDrawerOpen(true)}
          >
            <List size={16} />
          </button>

          <Link href="/" className="brand-mark" id="brand-home-link">
            <span className="brand-cube" aria-hidden="true">
              <CandlestickChart size={14} />
            </span>
            <span>{t('brand')}</span>
          </Link>

          <div className="search-wrap hide-mobile" ref={searchWrapRef}>
            {renderSearchBox('global-symbol-search', searchInputRef)}
            {renderSearchDropdown()}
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

          {/* 1m / 5m Live Sync Cadence Toggle (Desktop & Tablet) */}
          <div
            className="lang-switch hide-mobile"
            role="group"
            aria-label="Live refresh cadence"
            id="cadence-switcher"
            title="Live market sync interval (1m or 5m)"
          >
            <button
              type="button"
              id="cadence-1m"
              className={`lang-btn ${refreshIntervalMin === 1 ? 'active' : ''}`}
              onClick={() => setRefreshIntervalMin(1)}
            >
              1m
            </button>
            <button
              type="button"
              id="cadence-5m"
              className={`lang-btn ${refreshIntervalMin === 5 ? 'active' : ''}`}
              onClick={() => setRefreshIntervalMin(5)}
            >
              5m
            </button>
          </div>

          <div className="status-chip mono hide-tablet" title="Extended Hours Continuous Stream Coverage">
            <span>{translateSession(telemetry?.marketSession ?? 'REGULAR', locale)}</span>
          </div>

          <a
            href="/system"
            id="feed-status-indicator"
            className={`status-chip ${modeClass}`}
            title={t('navSystem')}
          >
            <span className="status-dot" />
            <span>
              {dataMode === 'delayed' ? (
                t('delayedFeed')
              ) : dataMode === 'rest_fallback' ? (
                t('restPoll')
              ) : wsConnected ? (
                <>
                  {t('liveWs')} · <span className="mono">{refreshIntervalMin}m</span>
                </>
              ) : (
                t('reconnecting')
              )}
            </span>
          </a>

          <button
            type="button"
            id="btn-refresh-live"
            className="alert-btn"
            onClick={() => void refreshNow()}
            disabled={isRefreshing}
            aria-label={t('refreshNow')}
            title={t('refreshNow')}
          >
            <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} />
          </button>

          <div style={{ position: 'relative' }} ref={notifWrapRef}>
            <button
              type="button"
              id="alerts-bell-link"
              className="alert-btn"
              onClick={() => {
                const next = !notifOpen;
                setNotifOpen(next);
                if (next) void loadNotifications();
              }}
              aria-label={t('notificationsTitle')}
              title={t('notificationsTitle')}
            >
              <Bell size={15} />
              {unreadAlertCount + notifUnread > 0 && (
                <span className="alert-badge">{unreadAlertCount + notifUnread}</span>
              )}
            </button>

            {notifOpen && (
              <div className="notif-popover" id="notification-center-popover" role="dialog" aria-label={t('notificationsTitle')}>
                <div className="notif-popover-header">
                  <strong style={{ fontSize: 12.5 }}>{t('notificationsTitle')}</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {notifUnread > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 10.5, height: 24, padding: '0 6px' }}
                        onClick={() => {
                          void api.markNotificationsRead().then((r) => {
                            setNotifications(r.notifications);
                            setNotifUnread(r.unreadCount);
                          });
                        }}
                      >
                        {t('notificationsMarkAllRead')}
                      </button>
                    )}
                    <a
                      href="/watchlists#alerts"
                      className="btn btn-sm"
                      style={{ fontSize: 10.5, height: 24, padding: '0 6px' }}
                      onClick={() => setNotifOpen(false)}
                    >
                      {t('navWatchlistsShort')}
                    </a>
                  </div>
                </div>
                <div className="notif-popover-list">
                  {notifications.length === 0 ? (
                    <div className="text-muted" style={{ padding: 14, fontSize: 11.5 }}>
                      {t('notificationsEmpty')}
                    </div>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.notificationId}
                        className={`notif-item ${!n.readAt ? 'unread' : ''}`}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                            {n.ticker}
                          </span>
                          <span
                            className={`pill ${
                              n.severity === 'CRITICAL'
                                ? 'pill-down'
                                : n.severity === 'HIGH'
                                  ? 'pill-fair'
                                  : 'pill-info'
                            }`}
                            style={{ fontSize: 9.5 }}
                          >
                            {n.triggerType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, marginTop: 3, lineHeight: 1.35 }}>{n.body}</div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          {n.triggerType === 'STOP_UPGRADE' && n.positionId && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              style={{ height: 24, fontSize: 10.5, padding: '0 7px' }}
                              onClick={() => {
                                const recStop = Number(n.payload?.recommendedStop);
                                void api
                                  .applyRecommendedStop(
                                    n.positionId!,
                                    Number.isFinite(recStop) && recStop > 0 ? recStop : undefined,
                                    n.notificationId
                                  )
                                  .then(() => {
                                    window.dispatchEvent(new Event('meridian:portfolio-updated'));
                                    return loadNotifications();
                                  })
                                  .catch((err) => {
                                    console.error('[Meridian] Popover stop upgrade failed:', err);
                                  });
                              }}
                            >
                              <Check size={11} /> {t('confirmStopUpgradeBtn')}
                            </button>
                          )}
                          <a
                            href={n.deepLink}
                            className="btn btn-sm"
                            style={{ height: 24, fontSize: 10.5, padding: '0 7px' }}
                            onClick={() => setNotifOpen(false)}
                          >
                            Open →
                          </a>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {user ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <a
                href={isManager ? '/manager' : '/portfolio'}
                id="topbar-user-chip"
                className="user-chip hide-mobile"
                title={user.email}
              >
                <span className="user-avatar-dot">
                  {user.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.avatarUrl} alt={user.name} referrerPolicy="no-referrer" />
                  ) : (
                    user.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span
                  className="hide-mobile"
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.name}
                </span>
              </a>
              <button
                type="button"
                id="topbar-logout-btn"
                className="alert-btn"
                onClick={() => {
                  void logout().then(() => window.location.assign('/login'));
                }}
                aria-label={t('signOut')}
                title={t('signOut')}
              >
                <LogOut size={14} />
              </button>
            </div>
          ) : (
            <a
              href="/login"
              id="topbar-login-link"
              className="btn btn-sm"
              style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
            >
              <LogIn size={13} />
              <span className="hide-mobile">{t('signIn')}</span>
            </a>
          )}
        </div>
      </header>

      {/* Mobile Full-Width Ticker Search Bar */}
      <div className="mobile-search-bar show-mobile-only">
        <div style={{ position: 'relative', width: '100%' }} ref={mobileSearchWrapRef}>
          {renderSearchBox('mobile-symbol-search')}
          {renderSearchDropdown()}
        </div>
      </div>

      {/* Persistent Degraded / 15-Minute Delayed Fallback Status Banner */}
      {dataMode !== 'live_ws' && (
        <div
          className={`degraded-banner ${dataMode === 'rest_fallback' ? 'rest' : ''}`}
          role="status"
          id="degraded-feed-banner"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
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
        {/* Desktop Navigation & Live Watchlist Rail */}
        <aside className="nav-rail hide-mobile" aria-label={t('workspace')}>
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
              href="/radar"
              id="nav-radar"
              className={`rail-link ${pathname === '/radar' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <Radar size={14} />
                <span>{t('navRadar')}</span>
              </span>
              <span className="pill pill-up" style={{ padding: '0 5px', fontSize: 9.5 }}>
                L/S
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
              href="/portfolio"
              id="nav-portfolio"
              className={`rail-link ${pathname === '/portfolio' ? 'active' : ''}`}
            >
              <span className="rail-link-left">
                <Briefcase size={14} />
                <span>{t('navPortfolio')}</span>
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
            {isManager && (
              <a
                href="/manager"
                id="nav-manager"
                className={`rail-link ${pathname === '/manager' ? 'active' : ''}`}
              >
                <span className="rail-link-left">
                  <Users size={14} />
                  <span>{t('navManager')}</span>
                </span>
                <span className="pill pill-info" style={{ padding: '0 5px', fontSize: 9.5 }}>
                  {t('managerRoleBadge')}
                </span>
              </a>
            )}
          </nav>

          <div className="rail-section" style={{ flex: 1, borderBottom: 'none' }}>
            <div className="rail-label">{t('liveWatchlistStrip')}</div>
            {renderWatchlistStrip('rail')}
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

      {/* Mobile Slide-Over Watchlists Drawer */}
      {drawerOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          id="mobile-watchlist-drawer"
        >
          <aside className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <span className="panel-title">{t('liveWatchlistStrip')}</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('close')}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 12, overflowY: 'auto', flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingBottom: 10,
                  marginBottom: 10,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                {user ? (
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 650 }}>{user.name}</div>
                    <div className="text-muted mono" style={{ fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {user.email}
                    </div>
                  </div>
                ) : (
                  <a href="/login" className="btn btn-sm btn-primary">
                    <LogIn size={12} /> {t('signIn')}
                  </a>
                )}
                {user && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void logout().then(() => window.location.assign('/login'));
                    }}
                  >
                    <LogOut size={12} /> {t('signOut')}
                  </button>
                )}
              </div>

              {isManager && (
                <a
                  href="/manager"
                  className="btn btn-sm btn-active"
                  style={{ width: '100%', justifyContent: 'space-between', marginBottom: 10 }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Users size={13} /> {t('navManager')}
                  </span>
                  <span className="pill pill-info">{t('managerRoleBadge')}</span>
                </a>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 10,
                }}
              >
                <span className="text-muted" style={{ fontSize: 11 }}>
                  {t('feedSync')}
                </span>
                <div className="lang-switch">
                  <button
                    type="button"
                    className={`lang-btn ${refreshIntervalMin === 1 ? 'active' : ''}`}
                    onClick={() => setRefreshIntervalMin(1)}
                  >
                    1m
                  </button>
                  <button
                    type="button"
                    className={`lang-btn ${refreshIntervalMin === 5 ? 'active' : ''}`}
                    onClick={() => setRefreshIntervalMin(5)}
                  >
                    5m
                  </button>
                </div>
              </div>
              {renderWatchlistStrip('drawer')}
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav show-mobile-only" aria-label="Mobile Navigation">
        <a
          href={`/?symbol=${encodeURIComponent(activeSymbol)}`}
          id="mobile-nav-terminal"
          className={`mobile-tab ${pathname === '/' ? 'active' : ''}`}
        >
          <CandlestickChart size={17} />
          <span>{t('navTerminalShort')}</span>
        </a>
        <a
          href="/radar"
          id="mobile-nav-radar"
          className={`mobile-tab ${pathname === '/radar' ? 'active' : ''}`}
        >
          <Radar size={17} />
          <span>{t('navRadarShort')}</span>
        </a>
        <a
          href="/screener"
          id="mobile-nav-screener"
          className={`mobile-tab ${pathname === '/screener' ? 'active' : ''}`}
        >
          <Filter size={17} />
          <span>{t('navScreenerShort')}</span>
        </a>
        <a
          href="/portfolio"
          id="mobile-nav-portfolio"
          className={`mobile-tab ${pathname === '/portfolio' ? 'active' : ''}`}
        >
          <Briefcase size={17} />
          <span>{t('navPortfolioShort')}</span>
        </a>
        <a
          href="/watchlists"
          id="mobile-nav-watchlists"
          className={`mobile-tab ${pathname === '/watchlists' ? 'active' : ''}`}
        >
          <Bookmark size={17} />
          <span>{t('navWatchlistsShort')}</span>
        </a>
        {isManager ? (
          <a
            href="/manager"
            id="mobile-nav-manager"
            className={`mobile-tab ${pathname === '/manager' ? 'active' : ''}`}
          >
            <Users size={17} />
            <span>{t('navManagerShort')}</span>
          </a>
        ) : (
          <a
            href="/system"
            id="mobile-nav-system"
            className={`mobile-tab ${pathname === '/system' ? 'active' : ''}`}
          >
            <Activity size={17} />
            <span>{t('navSystemShort')}</span>
          </a>
        )}
      </nav>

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
