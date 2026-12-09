import { searchLiveTickers } from '@/lib/liveMarketData';
import { jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim();
  if (q.length < 1) {
    return jsonWithCompliance({ results: [] });
  }
  const results = await searchLiveTickers(q);
  return jsonWithCompliance({ results });
}
