'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { DataMode, SynthesisAuditRecord } from '@meridian/core';
import { api } from '@/lib/api';
import { useLiveFeed } from '@/components/LiveFeedProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { formatShortDate, formatTimestamp } from '@/lib/format';

export default function SystemAuditPage() {
  const { t } = useLanguage();
  const { telemetry, setSystemMode } = useLiveFeed();
  const [audits, setAudits] = useState<SynthesisAuditRecord[]>([]);
  const [switching, setSwitching] = useState(false);

  const loadAudits = useCallback(async () => {
    const res = await api.getSynthesisAudits();
    setAudits(res.audits);
  }, []);

  useEffect(() => {
    void loadAudits();
  }, [loadAudits]);

  const handleModeChange = async (mode: DataMode) => {
    setSwitching(true);
    try {
      await setSystemMode(mode);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="page-container">
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
          {t('systemTitle')}
        </h1>
        <p className="text-secondary" style={{ fontSize: 12 }}>
          {t('systemSub')}
        </p>
      </div>

      {/* Live SLA & Telemetry KPIs */}
      <section className="spread-kpi-strip" aria-label={t('systemTitle')}>
        <div className="spread-kpi-box">
          <div className="kpi-label">{t('slaLatency')}</div>
          <div
            className={`kpi-value mono ${
              (telemetry?.simulatedLatencyMs ?? 40) < 1000 ? 'text-up' : 'text-down'
            }`}
          >
            {telemetry?.simulatedLatencyMs ?? '—'} ms
          </div>
          <div className="kpi-sub">
            {t('circuitLabel')}:{' '}
            <span className="mono">{telemetry?.circuitBreakerState ?? 'CLOSED'}</span>
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('ticksProcessed')}</div>
          <div className="kpi-value mono">
            {(telemetry?.ticksProcessed ?? 0).toLocaleString()}
          </div>
          <div className="kpi-sub">
            <span className="mono">{telemetry?.alertsEvaluated ?? 0}</span> {t('alertChecks')} ·{' '}
            <span className="mono">{telemetry?.activeWsClients ?? 1}</span> {t('wsClients')}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('cacheHitRate')}</div>
          <div className="kpi-value mono text-info">
            {telemetry?.cacheStats.hitRatePct.toFixed(1) ?? '100.0'}%
          </div>
          <div className="kpi-sub mono">
            Quotes {telemetry?.cacheStats.quotesCached ?? 0} · Consensus{' '}
            {telemetry?.cacheStats.consensusCached ?? 0} · Fund{' '}
            {telemetry?.cacheStats.fundamentalsCached ?? 0}
          </div>
        </div>

        <div className="spread-kpi-box">
          <div className="kpi-label">{t('activeDataMode')}</div>
          <div
            className={`kpi-value mono ${
              telemetry?.dataMode === 'delayed'
                ? 'text-down'
                : telemetry?.dataMode === 'rest_fallback'
                  ? 'text-fair'
                  : 'text-up'
            }`}
          >
            {telemetry?.dataMode ?? 'live_ws'}
          </div>
          <div className="kpi-sub">
            <span className="mono">delay_seconds: {telemetry?.delaySeconds ?? 0}s</span> ·{' '}
            {t('uptime')} <span className="mono">{telemetry?.uptimeSeconds ?? 0}s</span>
          </div>
        </div>
      </section>

      {/* Interactive Circuit Breaker & Graceful Degradation Controls */}
      <section className="panel" aria-label={t('circuitBreakerTitle')}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{t('circuitBreakerTitle')}</h2>
            <div className="panel-subtitle">{t('circuitBreakerSub')}</div>
          </div>
          <span className="pill pill-neutral mono">
            {telemetry?.provider ?? 'Simulated Tier-1 Feed'}
          </span>
        </div>

        <div
          className="panel-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 12,
          }}
        >
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel-elevated)',
              border:
                telemetry?.dataMode === 'live_ws'
                  ? '1px solid rgba(16, 185, 129, 0.5)'
                  : '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ fontSize: 13 }}>{t('primaryWsCard')}</strong>
              <span className="pill pill-up mono">CLOSED</span>
            </div>
            <p className="text-secondary" style={{ fontSize: 11.5, marginBottom: 12 }}>
              {t('primaryWsDesc')}
            </p>
            <button
              type="button"
              id="btn-mode-live"
              disabled={switching || telemetry?.dataMode === 'live_ws'}
              className={`btn btn-sm ${telemetry?.dataMode === 'live_ws' ? 'btn-active' : ''}`}
              onClick={() => void handleModeChange('live_ws')}
            >
              {telemetry?.dataMode === 'live_ws' ? t('activeMode') : t('switchToLive')}
            </button>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel-elevated)',
              border:
                telemetry?.dataMode === 'rest_fallback'
                  ? '1px solid rgba(245, 158, 11, 0.55)'
                  : '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ fontSize: 13 }}>{t('restFallbackCard')}</strong>
              <span className="pill pill-fair mono">HALF_OPEN</span>
            </div>
            <p className="text-secondary" style={{ fontSize: 11.5, marginBottom: 12 }}>
              {t('restFallbackDesc')}
            </p>
            <button
              type="button"
              id="btn-mode-rest"
              disabled={switching || telemetry?.dataMode === 'rest_fallback'}
              className={`btn btn-sm ${telemetry?.dataMode === 'rest_fallback' ? 'btn-active' : ''}`}
              onClick={() => void handleModeChange('rest_fallback')}
            >
              {telemetry?.dataMode === 'rest_fallback' ? t('activeMode') : t('simulateRest')}
            </button>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel-elevated)',
              border:
                telemetry?.dataMode === 'delayed'
                  ? '1px solid rgba(239, 68, 68, 0.55)'
                  : '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ fontSize: 13 }}>{t('delayedCard')}</strong>
              <span className="pill pill-down mono">OPEN</span>
            </div>
            <p className="text-secondary" style={{ fontSize: 11.5, marginBottom: 12 }}>
              {t('delayedDescPrefix')}{' '}
              <code
                className="mono"
                style={{
                  fontSize: 10.5,
                  overflowWrap: 'anywhere',
                  background: 'var(--bg-input)',
                  padding: '1px 5px',
                  borderRadius: 3,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {`{"data_mode":"delayed","delay_seconds":900}`}
              </code>{' '}
              {t('delayedDescSuffix')}
            </p>
            <button
              type="button"
              id="btn-mode-delayed"
              disabled={switching || telemetry?.dataMode === 'delayed'}
              className={`btn btn-sm ${telemetry?.dataMode === 'delayed' ? 'btn-active' : ''}`}
              onClick={() => void handleModeChange('delayed')}
            >
              {telemetry?.dataMode === 'delayed' ? t('activeMode') : t('simulateDelayed')}
            </button>
          </div>
        </div>
      </section>

      {/* Immutable AI Synthesis Compliance Audit Log */}
      <section className="panel" aria-label={t('auditTrailTitle')}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{t('auditTrailTitle')}</h2>
            <div className="panel-subtitle">{t('auditTrailSub')}</div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadAudits()}>
            <RefreshCw size={12} /> {t('refreshLedger')}
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('colTimestamp')}</th>
                <th>{t('colSymbol')}</th>
                <th>{t('colHash')}</th>
                <th>{t('colProvider')}</th>
                <th>{t('colGuardrails')}</th>
                <th className="th-num">{t('colLatency')}</th>
                <th>{t('colOutputExcerpt')}</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="mono text-secondary" style={{ whiteSpace: 'nowrap' }}>
                    {formatShortDate(a.createdAt)} {formatTimestamp(a.createdAt)}
                  </td>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {a.symbol}
                  </td>
                  <td className="mono text-info" title={a.inputHash}>
                    {a.inputHash.slice(0, 16)}…
                  </td>
                  <td className="mono">
                    {a.provider}
                    {a.fallbackUsed && (
                      <span className="pill pill-fair" style={{ marginInlineStart: 6 }}>
                        fallback
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`pill ${a.guardrailsPassed ? 'pill-up' : 'pill-down'}`}>
                      <ShieldCheck size={11} />
                      {a.guardrailsPassed ? t('passed') : t('blocked')}
                    </span>
                  </td>
                  <td className="td-num mono">{a.latencyMs} ms</td>
                  <td className="text-secondary" style={{ maxWidth: 420, fontSize: 11.5 }}>
                    {a.outputPayload.combinedTakeaway}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
