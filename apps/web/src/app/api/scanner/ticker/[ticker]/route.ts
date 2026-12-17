import type { ScannerHorizon, VectorType } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { evaluateSingleTickerLive } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

/**
 * Live single-ticker deep hydration for the Explainability Drawer when clicking any of the 500+ stocks.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ ticker: string }> }
) {
  try {
    const { ticker } = await context.params;
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const url = new URL(req.url);
    const vector: VectorType =
      (url.searchParams.get('vector') || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const hRaw = (url.searchParams.get('timeframe') || 'daily').toLowerCase();
    const horizon: ScannerHorizon =
      hRaw === 'weekly' || hRaw === 'monthly' ? hRaw : 'daily';

    const result = await evaluateSingleTickerLive(ticker, vector, userId, horizon);
    if (!result) {
      return jsonWithCompliance({ error: `Ticker ${ticker.toUpperCase()} not found.` }, 404);
    }
    return jsonWithCompliance({ result, liveHydrated: true });
  } catch (err) {
    console.error('[Meridian API] GET /api/scanner/ticker/[ticker] error:', err);
    return jsonWithCompliance({ error: 'Failed to hydrate ticker scan detail.' }, 500);
  }
}
