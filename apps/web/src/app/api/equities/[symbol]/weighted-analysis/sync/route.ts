import { getWeightedAnalysisForEquity } from '@/lib/analystConfidenceDb';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST(
  _req: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  const { symbol } = await context.params;
  const engine = getServerEngine();
  const equity = await engine.getEquityDetailAsync(symbol, true);

  if (!equity) {
    return jsonWithCompliance({ error: `Equity "${symbol}" not found.` }, 404);
  }

  const payload = await getWeightedAnalysisForEquity(equity, undefined, true);
  return jsonWithCompliance({
    synced: true,
    ...payload,
  });
}
