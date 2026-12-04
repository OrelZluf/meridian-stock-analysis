import type { DataMode } from '@meridian/core';

export type CircuitState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

/**
 * Implements the Ingestion Failover & Delayed Data Fallback patterns
 * from Section 4 of the Technical Architecture Specification:
 * - Normal: live_ws (<1,500ms latency)
 * - Degraded (>1,500ms or WS drop): rest_fallback (1-second cadence)
 * - Catastrophic outage: delayed (15-minute delayed feed, delay_seconds = 900)
 */
export class IngestionCircuitBreaker {
  private mode: DataMode = 'live_ws';
  private state: CircuitState = 'CLOSED';
  private simulatedLatencyMs = 42;
  private manualOverride: DataMode | null = null;

  getMode(): DataMode {
    return this.manualOverride ?? this.mode;
  }

  getDelaySeconds(): number {
    return this.getMode() === 'delayed' ? 900 : 0;
  }

  getState(): CircuitState {
    const active = this.getMode();
    if (active === 'delayed') return 'OPEN';
    if (active === 'rest_fallback') return 'HALF_OPEN';
    return this.state;
  }

  getLatencyMs(): number {
    const active = this.getMode();
    if (active === 'delayed') return 1840;
    if (active === 'rest_fallback') return 620 + Math.round(Math.random() * 240);
    return Math.max(18, Math.round(this.simulatedLatencyMs + (Math.random() - 0.5) * 26));
  }

  recordIngestionLatency(latencyMs: number): void {
    if (this.manualOverride) return;
    this.simulatedLatencyMs = latencyMs;
    if (latencyMs > 1500) {
      this.mode = 'rest_fallback';
      this.state = 'HALF_OPEN';
    } else {
      this.mode = 'live_ws';
      this.state = 'CLOSED';
    }
  }

  setModeOverride(mode: DataMode): void {
    this.manualOverride = mode;
    this.mode = mode;
    if (mode === 'live_ws') {
      this.state = 'CLOSED';
      this.simulatedLatencyMs = 42;
    } else if (mode === 'rest_fallback') {
      this.state = 'HALF_OPEN';
      this.simulatedLatencyMs = 740;
    } else {
      this.state = 'OPEN';
      this.simulatedLatencyMs = 1850;
    }
  }
}
