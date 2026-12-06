import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  const { symbol } = await context.params;
  const url = new URL(req.url);
  const force = url.searchParams.get('refresh') === '1';
  const engine = getServerEngine();
  const detail = await engine.getEquityDetailAsync(symbol, force);
  if (!detail) {
    return jsonWithCompliance({ error: `Equity symbol ${symbol} not found.` }, 404);
  }
  return jsonWithCompliance({
    equity: detail,
    data_mode: detail.tick.dataMode,
    delay_seconds: detail.tick.delaySeconds,
  });
}
