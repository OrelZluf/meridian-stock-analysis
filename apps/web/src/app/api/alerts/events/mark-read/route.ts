import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST() {
  const engine = getServerEngine();
  engine.markAllAlertsRead();
  return jsonWithCompliance({ ok: true });
}
