import type { BacktestHorizonDays, ScannerUserConfig } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { runFullScannerBacktest } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseHorizons(raw: unknown): BacktestHorizonDays[] {
  if (Array.isArray(raw)) {
    const valid = raw
      .map((n) => Number(n))
      .filter((n): n is BacktestHorizonDays => n === 30 || n === 60 || n === 90);
    if (valid.length > 0) return Array.from(new Set(valid));
  }
  return [30, 60, 90];
}

export async function GET(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const url = new URL(req.url);
    const universe =
      (url.searchParams.get('universe') || 'SP500_NDX100').toUpperCase() === 'NDX100'
        ? 'NDX100'
        : 'SP500_NDX100';
    const horizonParam = url.searchParams.get('horizons');
    const horizons = horizonParam
      ? parseHorizons(horizonParam.split(',').map((s) => Number(s.trim())))
      : ([30, 60, 90] as BacktestHorizonDays[]);

    const result = await runFullScannerBacktest(userId, { universe, horizons });
    return jsonWithCompliance(result);
  } catch (err) {
    console.error('[Meridian API] GET /api/scanner/backtest error:', err);
    return jsonWithCompliance({ error: 'Failed to run scanner backtest.' }, 500);
  }
}

export async function POST(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const body = (await req.json().catch(() => ({}))) as {
      config?: Partial<ScannerUserConfig>;
      universe?: 'SP500_NDX100' | 'NDX100';
      horizons?: BacktestHorizonDays[];
    };

    const universe = body.universe === 'NDX100' ? 'NDX100' : 'SP500_NDX100';
    const horizons = parseHorizons(body.horizons);
    const result = await runFullScannerBacktest(userId, {
      configOverride: body.config,
      universe,
      horizons,
    });
    return jsonWithCompliance(result);
  } catch (err) {
    console.error('[Meridian API] POST /api/scanner/backtest error:', err);
    return jsonWithCompliance({ error: 'Failed to run custom scanner backtest.' }, 500);
  }
}
