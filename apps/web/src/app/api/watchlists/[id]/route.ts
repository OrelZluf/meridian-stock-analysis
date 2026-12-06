import type { Watchlist } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const patch = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: Watchlist['category'];
    symbols?: string[];
  };
  const engine = getServerEngine();
  const updated = await engine.updateWatchlist(id, patch);
  if (!updated) {
    return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
  }
  return jsonWithCompliance({
    watchlist: updated,
    storage: engine.getStorageInfo(),
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const engine = getServerEngine();
  const ok = await engine.deleteWatchlist(id);
  if (!ok) {
    return jsonWithCompliance({ error: 'Watchlist not found.' }, 404);
  }
  return jsonWithCompliance({ deleted: true, id });
}
