import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const force = url.searchParams.get('refresh') === '1';
  const engine = getServerEngine();
  const items = await engine.listEquitiesAsync(force);
  const telemetry = engine.getTelemetry();
  return jsonWithCompliance({
    equities: items,
    count: items.length,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
}
