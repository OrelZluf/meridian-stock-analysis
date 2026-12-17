import type { ScannerUserConfig } from '@meridian/core';
import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getScannerStore } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'default';
  const store = getScannerStore();
  const config = await store.getConfig(userId);
  return jsonWithCompliance({ config, storage: store.getStorageInfo() });
}

export async function PUT(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'default';
    const body = (await req.json().catch(() => ({}))) as Partial<ScannerUserConfig>;
    const store = getScannerStore();
    const config = await store.saveConfig(userId, body);
    return jsonWithCompliance({ config, saved: true, storage: store.getStorageInfo() });
  } catch (err) {
    console.error('[Meridian API] PUT /api/scanner/config error:', err);
    return jsonWithCompliance({ error: 'Failed to update scanner config.' }, 500);
  }
}
