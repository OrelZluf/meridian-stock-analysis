import type { Watchlist } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  return jsonWithCompliance({ watchlists: engine.listWatchlists() });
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
  const created = engine.createWatchlist(
    body.name,
    body.category ?? 'Custom',
    Array.isArray(body.symbols) ? body.symbols : []
  );
  return jsonWithCompliance({ watchlist: created }, 201);
}
