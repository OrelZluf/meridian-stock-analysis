import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  const { symbol } = await context.params;
  const engine = getServerEngine();
  const detail = engine.getEquityDetail(symbol);
  if (!detail) {
    return jsonWithCompliance({ error: `Equity symbol ${symbol} not found.` }, 404);
  }
  return jsonWithCompliance({
    equity: detail,
    data_mode: detail.tick.dataMode,
    delay_seconds: detail.tick.delaySeconds,
  });
}
