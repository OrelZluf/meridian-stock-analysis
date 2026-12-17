import type { ScannerHorizon, ScannerUserConfig } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { executeDailyScanner } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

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
    });
  } catch (err) {
    console.error('[Meridian API] POST /api/scanner/simulate error:', err);
    return jsonWithCompliance({ error: 'Failed to run What-If scanner simulation.' }, 500);
  }
}
