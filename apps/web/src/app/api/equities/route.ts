import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  const items = engine.listEquities();
  const telemetry = engine.getTelemetry();
  return jsonWithCompliance({
    equities: items,
    count: items.length,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
}
