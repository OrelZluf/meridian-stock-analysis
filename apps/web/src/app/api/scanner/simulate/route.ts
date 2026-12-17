import type { DailyScanResult, ScannerHorizon, ScannerUserConfig } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { executeDailyScanner } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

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

export async function POST(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const body = (await req.json().catch(() => ({}))) as {
      config?: Partial<ScannerUserConfig>;
      horizon?: ScannerHorizon;
    };

    const scan = await executeDailyScanner(userId, {
      overrideConfig: body.config,
      horizon: body.horizon ?? 'daily',
      forceRefresh: false,
      persist: false,
    });

    return jsonWithCompliance({
      simulated: true,
      ...scan,
      longResults: compactScanList(scan.longResults),
      shortResults: compactScanList(scan.shortResults),
      watchlistResults: compactScanList(scan.watchlistResults),
    });
  } catch (err) {
    console.error('[Meridian API] POST /api/scanner/simulate error:', err);
    return jsonWithCompliance({ error: 'Failed to run What-If scanner simulation.' }, 500);
  }
}
