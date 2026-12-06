import type { Watchlist } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  const watchlists = await engine.listWatchlists();
  return jsonWithCompliance({
    watchlists,
    storage: engine.getStorageInfo(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: Watchlist['category'];
    symbols?: string[];
  };
  if (!body.name || !body.name.trim()) {
    return jsonWithCompliance({ error: 'Watchlist name is required.' }, 400);
  }
  const engine = getServerEngine();
  const created = await engine.createWatchlist(
    body.name,
    body.category ?? 'Custom',
    Array.isArray(body.symbols) ? body.symbols : []
  );
  return jsonWithCompliance(
    {
      watchlist: created,
      storage: engine.getStorageInfo(),
    },
    201
  );
}
