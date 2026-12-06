'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Database,
  Download,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import { api, type ManagerOverviewResponse, type ManagerUserEntry } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { translateTrend } from '@/lib/i18n';
import { formatPrice, formatSignedDollar, formatSignedPct, formatTimestamp } from '@/lib/format';

function formatCurrency(val: number): string {
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ManagerPage() {
  const { locale, t } = useLanguage();
  const { user, isManager, authLoading } = useAuth();

  const [data, setData] = useState<ManagerOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getManagerOverview();
      setData(res);
      if (res.users.length > 0 && !selectedUserId) {
        setSelectedUserId(res.users[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load manager overview');
    } finally {
      setLoading(false);
    }
  }, [selectedUserId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !isManager) {
      setLoading(false);
      return;
    }
    void loadOverview();
  }, [authLoading, user, isManager, loadOverview]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.positions.some((p) => p.symbol.toLowerCase().includes(q))
    );
  }, [data, userSearch]);

  const selectedUser: ManagerUserEntry | null = useMemo(() => {
    if (!data) return null;
    return (
      filteredUsers.find((u) => u.id === selectedUserId) ??
      filteredUsers[0] ??
      null
    );
  }, [data, filteredUsers, selectedUserId]);

  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'Email',
      'Name',
      'Role',
      'Provider',
      'LastLogin',
      'HoldingsCount',
      'MarketValueUSD',
      'UnrealizedPL_USD',
      'UnrealizedPL_Pct',
      'SymbolsHeld',
    ];
    const rows = data.users.map((u) => [
      u.email,
      u.name,
      u.role,
      u.provider,
      u.lastLoginAt,
      String(u.holdingsCount),
      u.totalMarketValue.toFixed(2),
      u.totalUnrealizedPl.toFixed(2),
      u.totalUnrealizedPlPct.toFixed(2),
      u.positions.map((p) => `${p.symbol}:${p.shares}`).join(' | '),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-manager-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="page-container">
        <div className="panel" style={{ padding: 36, textAlign: 'center' }}>
          Loading...
        </div>
      </div>
    );
  }

  if (!user || !isManager) {
    return (
      <div className="page-container">
        <div className="login-shell">
          <section className="panel" id="manager-access-denied">
            <div className="panel-body" style={{ textAlign: 'center', padding: 28 }}>
              <Lock size={28} className="text-down" style={{ marginBottom: 10 }} />
              <h1 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
                {t('managerAccessDeniedTitle')}
              </h1>
              <p className="text-secondary" style={{ fontSize: 12.5, marginBottom: 16 }}>
                {t('managerAccessDeniedBody')}
              </p>
              {user && (
                <div className="mono text-muted" style={{ fontSize: 11.5, marginBottom: 14 }}>
                  {t('signedInAs')}: {user.email}
                </div>
              )}
              <a href="/login?next=/manager" className="btn btn-primary">
                <LogIn size={14} /> {t('signIn')}
              </a>
            </div>
          </section>
        </div>
      </div>
    );
  }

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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {t('managerTitle')}
            </h1>
            <span className="pill pill-info">
              <Shield size={11} /> {user.email}
            </span>
          </div>
          <p className="text-secondary" style={{ fontSize: 12 }}>
            {t('managerSub')}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {data?.storage && (
            <span
              className={`pill ${data.storage.persistent ? 'pill-up' : 'pill-fair'}`}
              style={{ gap: 5 }}
            >
              <Database size={12} />
              <span>{data.storage.label}</span>
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            <span>{t('refreshNow')}</span>
          </button>
          <button
            type="button"
            id="btn-manager-export-csv"
            className="btn btn-sm btn-primary"
            onClick={handleExportCsv}
            disabled={!data}
          >
            <Download size={12} />
            <span>{t('exportCsvBtn')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          className="panel"
          style={{
            padding: 14,
            borderColor: 'rgba(239,68,68,0.4)',
            color: 'var(--signal-down-text)',
            fontSize: 12.5,
          }}
        >
          {errorMsg}
        </div>
      )}

      {data && (
        <>
          {/* 4 Executive KPI Cards */}
          <div className="spread-kpi-strip">
            <div className="spread-kpi-box">
              <div className="kpi-label">{t('statTotalUsers')}</div>
              <div id="mgr-stat-users" className="kpi-value mono">
                {data.stats.totalUsers}
              </div>
              <div className="kpi-sub mono">
                {data.stats.activeLast24h} {t('statActive24h')}
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label">{t('statTrackedAum')}</div>
              <div id="mgr-stat-aum" className="kpi-value mono">
                {formatCurrency(data.stats.totalTrackedAum)}
              </div>
              <div
                className={`kpi-sub mono ${
                  data.stats.totalUnrealizedPl >= 0 ? 'text-up' : 'text-down'
                }`}
              >
                {t('statCombinedPl')}: {formatSignedDollar(data.stats.totalUnrealizedPl)} (
                {formatSignedPct(data.stats.totalUnrealizedPlPct, 1)})
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label">{t('statOpenPositions')}</div>
              <div id="mgr-stat-positions" className="kpi-value mono">
                {data.stats.totalPositions}
              </div>
              <div className="kpi-sub mono">
                {data.stats.uniqueSymbolsHeld} {t('statUniqueTickers')}
              </div>
            </div>

            <div className="spread-kpi-box">
              <div className="kpi-label">{t('statProjectedAum')}</div>
              <div className="kpi-value mono text-info">
                {formatCurrency(data.stats.totalProjectedAum)}
              </div>
              <div className="kpi-sub mono">
                {data.stats.totalUserWatchlists} {t('statUserWatchlists')}
              </div>
            </div>
          </div>

          {/* Registered Users Directory & Inspector */}
          <section className="panel" aria-label={t('usersDirectoryTitle')}>
            <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={14} className="text-info" />
                  <span>
                    {t('usersDirectoryTitle')} ({filteredUsers.length})
                  </span>
                </h2>
                <div className="panel-subtitle">{t('clickUserHint')}</div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '0 8px',
                  height: 30,
                }}
              >
                <Search size={13} className="text-muted" />
                <input
                  id="manager-user-search"
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t('searchUsersPh')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    width: 210,
                  }}
                />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('colUser')}</th>
                    <th>{t('colRole')}</th>
                    <th>{t('colLastLogin')}</th>
                    <th className="th-num">{t('colHoldings')}</th>
                    <th className="th-num">{t('colPortfolioVal')}</th>
                    <th className="th-num">{t('colUserPl')}</th>
                    <th className="th-num">{t('colWatchlistsCount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const isSelected = selectedUser?.id === u.id;
                    const tone = u.totalUnrealizedPl >= 0 ? 'text-up' : 'text-down';
                    return (
                      <tr
                        key={u.id}
                        className="clickable"
                        onClick={() => setSelectedUserId(u.id)}
                        style={
                          isSelected
                            ? { background: 'rgba(56, 189, 248, 0.08)' }
                            : undefined
                        }
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="user-avatar-dot">
                              {u.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={u.avatarUrl} alt={u.name} referrerPolicy="no-referrer" />
                              ) : (
                                u.name.slice(0, 1).toUpperCase()
                              )}
                            </span>
                            <div>
                              <div style={{ fontWeight: 650 }}>{u.name}</div>
                              <div className="mono text-muted" style={{ fontSize: 11 }}>
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`pill ${u.role === 'manager' ? 'pill-info' : 'pill-neutral'}`}>
                            {u.role === 'manager' ? t('managerRoleBadge') : t('userRoleBadge')} ·{' '}
                            {u.provider.toUpperCase()}
                          </span>
                        </td>
                        <td className="mono text-secondary" style={{ fontSize: 11.5 }}>
                          {formatTimestamp(u.lastLoginAt)}
                        </td>
                        <td className="td-num mono">{u.holdingsCount}</td>
                        <td className="td-num mono" style={{ fontWeight: 700 }}>
                          {formatCurrency(u.totalMarketValue)}
                        </td>
                        <td className={`td-num mono ${tone}`} style={{ fontWeight: 650 }}>
                          {formatSignedDollar(u.totalUnrealizedPl)} (
                          {formatSignedPct(u.totalUnrealizedPlPct, 1)})
                        </td>
                        <td className="td-num mono">{u.watchlistsCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Selected User Deep Stock & Watchlist Inspector */}
            {selectedUser && (
              <div className="manager-detail-box" id="manager-user-inspector">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>
                    {t('inspectUserTitle')}{' '}
                    <span className="text-info">{selectedUser.name}</span>{' '}
                    <span className="mono text-muted">({selectedUser.email})</span>
                  </strong>
                  <span className="mono text-secondary" style={{ fontSize: 11.5 }}>
                    {t('projectedAtTarget')}:{' '}
                    <strong className="text-info">
                      {formatCurrency(selectedUser.projectedValueAtTarget)}
                    </strong>
                  </span>
                </div>

                {selectedUser.positions.length === 0 ? (
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    {t('noUserPositions')}
                  </div>
                ) : (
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
                          <th className="th-num">{t('colMeanTarget')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedUser.positions.map((pos) => (
                          <tr
                            key={pos.id}
                            className="clickable"
                            onClick={() =>
                              window.location.assign(`/?symbol=${encodeURIComponent(pos.symbol)}`)
                            }
                          >
                            <td>
                              <span className="mono" style={{ fontWeight: 700 }}>
                                {pos.symbol}
                              </span>{' '}
                              <span className="text-muted" style={{ fontSize: 11 }}>
                                {pos.name}
                              </span>
                            </td>
                            <td className="td-num mono">{pos.shares}</td>
                            <td className="td-num mono">{formatPrice(pos.avgCost)}</td>
                            <td className="td-num mono">{formatPrice(pos.livePrice)}</td>
                            <td className="td-num mono" style={{ fontWeight: 700 }}>
                              {formatCurrency(pos.marketValue)}
                            </td>
                            <td
                              className={`td-num mono ${
                                pos.unrealizedPl >= 0 ? 'text-up' : 'text-down'
                              }`}
                            >
                              {formatSignedDollar(pos.unrealizedPl)} (
                              {formatSignedPct(pos.unrealizedPlPct, 1)})
                            </td>
                            <td className="td-num mono text-info">
                              {formatPrice(pos.targetMean)} ({formatSignedPct(pos.meanSpreadPct, 1)})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div>
                  <div
                    className="text-secondary"
                    style={{ fontSize: 11.5, fontWeight: 650, marginBottom: 6 }}
                  >
                    {t('colWatchlistsCount')} ({selectedUser.watchlists.length})
                  </div>
                  {selectedUser.watchlists.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {t('noUserWatchlists')}
                    </div>
                  ) : (
                    <div className="chip-row">
                      {selectedUser.watchlists.map((wl) => (
                        <span key={wl.watchlistId} className="pill pill-neutral">
                          <strong>{wl.name}:</strong>{' '}
                          <span className="mono">{wl.symbols.join(', ')}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Most Held & Watched Stocks Across Users */}
          <section className="panel" aria-label={t('topStocksTitle')}>
            <div className="panel-header">
              <h2 className="panel-title">
                {t('topStocksTitle')} ({data.topStocks.length})
              </h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('colSymbol')}</th>
                    <th className="th-num">{t('colLiveSpot')}</th>
                    <th className="th-num">{t('colMeanSpread')}</th>
                    <th>{t('colTrend')}</th>
                    <th className="th-num">{t('colHolders')}</th>
                    <th className="th-num">{t('colWatchers')}</th>
                    <th className="th-num">{t('colTotalShares')}</th>
                    <th className="th-num">{t('colCombinedValue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topStocks.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 20 }} className="text-muted">
                        —
                      </td>
                    </tr>
                  ) : (
                    data.topStocks.map((st) => (
                      <tr
                        key={st.symbol}
                        className="clickable"
                        onClick={() =>
                          window.location.assign(`/?symbol=${encodeURIComponent(st.symbol)}`)
                        }
                      >
                        <td>
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {st.symbol}
                          </span>{' '}
                          <span className="text-muted" style={{ fontSize: 11 }}>
                            {st.name}
                          </span>
                        </td>
                        <td className="td-num mono">{formatPrice(st.livePrice)}</td>
                        <td
                          className={`td-num mono ${
                            st.meanSpreadPct >= 5
                              ? 'text-up'
                              : st.meanSpreadPct <= -5
                                ? 'text-down'
                                : 'text-fair'
                          }`}
                        >
                          {formatSignedPct(st.meanSpreadPct, 1)}
                        </td>
                        <td>
                          <span
                            className={`pill ${
                              st.trend === 'Bullish'
                                ? 'pill-up'
                                : st.trend === 'Bearish'
                                  ? 'pill-down'
                                  : 'pill-fair'
                            }`}
                          >
                            {translateTrend(
                              st.trend as 'Bullish' | 'Bearish' | 'Consolidating',
                              locale
                            )}
                          </span>
                        </td>
                        <td className="td-num mono" style={{ fontWeight: 700 }}>
                          {st.holdersCount}
                        </td>
                        <td className="td-num mono">{st.watchersCount}</td>
                        <td className="td-num mono">{st.totalShares}</td>
                        <td className="td-num mono" style={{ fontWeight: 700 }}>
                          {formatCurrency(st.combinedMarketValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
