import { jsonWithCompliance } from '@/lib/serverEngine';
import { runNightlyBatchCron } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const authHeader = req.headers.get('authorization') || '';
  return authHeader === `Bearer ${secret}`;
}

/**
 * Scheduled Nightly Batch Cron (Vercel Cron: "30 21 * * 1-5" -> 23:30 IL / 00:30 IL summer).
 * Scans the full 547-stock S&P 500 + Nasdaq 100 universe and persists results into PostgreSQL / SQLite.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return jsonWithCompliance({ error: 'Unauthorized cron invocation.' }, 401);
  }
  try {
    const url = new URL(req.url);
    const deepParam = Number(url.searchParams.get('deep') || '45');
    const deepConsensusLimit = Number.isFinite(deepParam)
      ? Math.max(0, Math.min(120, deepParam))
      : 45;

    const scan = await runNightlyBatchCron({ deepConsensusLimit });
    return jsonWithCompliance({
      ok: true,
      cron: true,
      schedule: scan.cronSchedule,
      run: scan.run,
      liveQuotesCount: scan.liveQuotesCount,
      breadthRegime: scan.breadth.breadthRegime,
      storage: scan.storage,
    });
  } catch (err) {
    console.error('[Meridian Cron] GET /api/cron/daily-scan failed:', err);
    return jsonWithCompliance({ error: 'Nightly batch scan failed.' }, 500);
  }
}

/**
 * Manual on-demand trigger from the Radar UI ("Run Full 500+ Batch Scan").
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { deepConsensusLimit?: number };
    const deepConsensusLimit =
      typeof body.deepConsensusLimit === 'number' && Number.isFinite(body.deepConsensusLimit)
        ? Math.max(0, Math.min(80, body.deepConsensusLimit))
        : 30;

    const scan = await runNightlyBatchCron({ deepConsensusLimit });
    return jsonWithCompliance({
      ok: true,
      manualTrigger: true,
      schedule: scan.cronSchedule,
      run: scan.run,
      liveQuotesCount: scan.liveQuotesCount,
      breadthRegime: scan.breadth.breadthRegime,
      storage: scan.storage,
    });
  } catch (err) {
    console.error('[Meridian Cron] POST /api/cron/daily-scan failed:', err);
    return jsonWithCompliance({ error: 'Manual batch scan failed.' }, 500);
  }
}
