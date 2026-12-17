import type { DailyScanResult, ScannerHorizon } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { executeDailyScanner } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Keeps full 30d chart + 20d institutional flow series on top 40 rows for instant drawer open,
 * while compacting rows 41..550 so the full 500+ stock payload stays light (<400KB).
 * Clicking any compact row seamlessly hydrates full 260d live detail via /api/scanner/ticker/[ticker].
 */
function compactScanList(rows: DailyScanResult[]): DailyScanResult[] {
  return rows.map((r, idx) =>
    idx < 40
      ? r
      : {
          ...r,
          chart30d: [],
          instFlowSummary: {
            ...r.instFlowSummary,
            dailySeries: r.instFlowSummary.dailySeries.slice(-5),
          },
        }
  );
}

export async function GET(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const url = new URL(req.url);
    const vector = (url.searchParams.get('vector') || 'ALL').toUpperCase();
    const horizonParam = (url.searchParams.get('timeframe') || 'daily').toLowerCase();
    const horizon: ScannerHorizon =
      horizonParam === 'weekly' || horizonParam === 'monthly' ? horizonParam : 'daily';
    const uniParam = (url.searchParams.get('universe') || '').toUpperCase();
    const universe =
      uniParam === 'NDX100' || uniParam === 'SP500' || uniParam === 'SP500_NDX100'
        ? (uniParam as 'SP500_NDX100' | 'SP500' | 'NDX100')
        : undefined;
    const sector = url.searchParams.get('sector') || '';
    const rec = (url.searchParams.get('recommendation') || '').toUpperCase();
    const forceRefresh = url.searchParams.get('refresh') === '1';

    const scan = await executeDailyScanner(userId, {
      horizon,
      universe,
      forceRefresh,
      persist: true,
    });

    const filterRows = (rows: DailyScanResult[]) => {
      let out = rows;
      if (sector) out = out.filter((r) => r.sector.toLowerCase() === sector.toLowerCase());
      if (rec && ['BUY', 'HOLD', 'SELL'].includes(rec)) {
        out = out.filter((r) => r.recommendation === rec);
      }
      return compactScanList(out);
    };

    const longResults = filterRows(scan.longResults);
    const shortResults = filterRows(scan.shortResults);
    const watchlistResults = filterRows(scan.watchlistResults);

    const results =
      vector === 'SHORT'
        ? shortResults
        : vector === 'WATCHLIST'
          ? watchlistResults
          : longResults;

    return jsonWithCompliance({
      ...scan,
      vector,
      horizon,
      results,
      longResults,
      shortResults,
      watchlistResults,
    });
  } catch (err) {
    console.error('[Meridian API] GET /api/scanner/latest error:', err);
    return jsonWithCompliance({ error: 'Failed to execute daily stock scan.' }, 500);
  }
}

export async function POST(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const body = (await req.json().catch(() => ({}))) as { horizon?: ScannerHorizon };
    const horizon: ScannerHorizon =
      body.horizon === 'weekly' || body.horizon === 'monthly' ? body.horizon : 'daily';

    const scan = await executeDailyScanner(userId, {
      horizon,
      forceRefresh: true,
      persist: true,
    });
    return jsonWithCompliance({
      triggered: true,
      ...scan,
      longResults: compactScanList(scan.longResults),
      shortResults: compactScanList(scan.shortResults),
      watchlistResults: compactScanList(scan.watchlistResults),
    });
  } catch (err) {
    console.error('[Meridian API] POST /api/scanner/latest error:', err);
    return jsonWithCompliance({ error: 'Failed to trigger on-demand scan.' }, 500);
  }
}
