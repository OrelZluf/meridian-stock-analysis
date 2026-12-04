import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  return jsonWithCompliance({
    status: 'ok',
    service: '@meridian/web-api',
    telemetry: engine.getTelemetry(),
  });
}
