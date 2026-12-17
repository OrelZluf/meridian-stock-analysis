import { jsonWithCompliance } from '@/lib/serverEngine';
import { getScannerStore } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ ticker: string }> }
) {
  try {
    const { ticker } = await context.params;
    const sym = ticker.trim().toUpperCase();
    const store = getScannerStore();
    const history = await store.getTickerHistory(sym);
    return jsonWithCompliance({ ticker: sym, history });
  } catch (err) {
    console.error('[Meridian API] GET /api/scanner/history/[ticker] error:', err);
    return jsonWithCompliance({ error: 'Failed to fetch scanner ticker history.' }, 500);
  }
}
