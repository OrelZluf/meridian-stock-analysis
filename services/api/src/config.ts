import path from 'node:path';
import type { MarketSession, SynthesisProviderConfig } from '@meridian/core';

export interface AppConfig {
  port: number;
  corsOrigin: string;
  marketDataProvider: 'simulated' | 'finnhub' | 'polygon';
  finnhubApiKey?: string;
  polygonApiKey?: string;
  sqlitePath: string;
  synthesis: SynthesisProviderConfig;
}

export function loadConfig(): AppConfig {
  const providerRaw = (process.env.MARKET_DATA_PROVIDER ?? 'simulated').toLowerCase();
  const marketDataProvider =
    providerRaw === 'finnhub' || providerRaw === 'polygon'
      ? providerRaw
      : 'simulated';

  const aiRaw = (process.env.AI_SYNTHESIS_PROVIDER ?? 'deterministic').toLowerCase();
  const aiProvider =
    aiRaw === 'openai' || aiRaw === 'gemini' ? aiRaw : 'deterministic';

  return {
    port: Number(process.env.PORT ?? 4000),
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    marketDataProvider,
    finnhubApiKey: process.env.FINNHUB_API_KEY || undefined,
    polygonApiKey: process.env.POLYGON_API_KEY || undefined,
    sqlitePath: path.resolve(
      process.cwd(),
      process.env.SQLITE_PATH ?? '../../data/meridian.sqlite'
    ),
    synthesis: {
      provider: aiProvider,
      openAiApiKey: process.env.OPENAI_API_KEY || undefined,
      openAiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      geminiApiKey: process.env.GEMINI_API_KEY || undefined,
      geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
      timeoutMs: 3000,
    },
  };
}

/**
 * Computes current US Eastern market trading session:
 * Pre-Market: 04:00 - 09:30 EST
 * Regular:    09:30 - 16:00 EST
 * After-Hours:16:00 - 20:00 EST
 * Closed:     20:00 - 04:00 EST or Weekend
 */
export function detectUsMarketSession(date = new Date()): MarketSession {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '10');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  if (weekday === 'Sat' || weekday === 'Sun') {
    return 'CLOSED';
  }

  const mins = hour * 60 + minute;
  if (mins >= 4 * 60 && mins < 9 * 60 + 30) return 'PRE_MARKET';
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return 'REGULAR';
  if (mins >= 16 * 60 && mins < 20 * 60) return 'AFTER_HOURS';
  return 'CLOSED';
}
