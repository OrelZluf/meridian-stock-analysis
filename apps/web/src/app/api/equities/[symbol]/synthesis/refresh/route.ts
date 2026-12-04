import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST(
  _req: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  const { symbol } = await context.params;
  const engine = getServerEngine();
  const synthesis = await engine.refreshSynthesis(symbol);
  if (!synthesis) {
    return jsonWithCompliance({ error: `Equity symbol ${symbol} not found.` }, 404);
  }
  return jsonWithCompliance({ synthesis });
}
