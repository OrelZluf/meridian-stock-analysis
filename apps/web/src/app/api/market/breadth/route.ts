import { jsonWithCompliance } from '@/lib/serverEngine';
import { getMarketBreadthSnapshot } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const idxRaw = (url.searchParams.get('index') || 'COMBINED').toUpperCase();
    const index = idxRaw === 'SP500' || idxRaw === 'NDX100' ? idxRaw : 'COMBINED';
    const days = Number(url.searchParams.get('days') || '30');
    const breadth = await getMarketBreadthSnapshot(index, Number.isFinite(days) ? days : 30);
    return jsonWithCompliance({ breadth });
  } catch (err) {
    console.error('[Meridian API] GET /api/market/breadth error:', err);
    return jsonWithCompliance({ error: 'Failed to compute market breadth.' }, 500);
  }
}
