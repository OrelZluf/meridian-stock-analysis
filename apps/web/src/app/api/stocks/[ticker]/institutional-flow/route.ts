import { jsonWithCompliance } from '@/lib/serverEngine';
import { getInstitutionalFlowForTicker } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ ticker: string }> }
) {
  try {
    const { ticker } = await context.params;
    const url = new URL(req.url);
    const days = Number(url.searchParams.get('days') || '20');
    const data = await getInstitutionalFlowForTicker(ticker, Number.isFinite(days) ? days : 20);
    return jsonWithCompliance(data);
  } catch (err) {
    console.error('[Meridian API] GET /api/stocks/[ticker]/institutional-flow error:', err);
    return jsonWithCompliance({ error: 'Failed to compute institutional flow.' }, 500);
  }
}
