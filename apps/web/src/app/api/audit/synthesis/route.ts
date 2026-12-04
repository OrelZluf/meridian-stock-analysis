import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = url.searchParams.get('symbol') || undefined;
  const engine = getServerEngine();
  return jsonWithCompliance({
    audits: engine.listSynthesisAudits(symbol),
  });
}
