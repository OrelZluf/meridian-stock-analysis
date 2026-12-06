import type { ScreenerFilters } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const filters = ((await req.json().catch(() => ({}))) ?? {}) as ScreenerFilters;
  const engine = getServerEngine();
  const result = await engine.runScreenerAsync(filters);
  const telemetry = engine.getTelemetry();
  return jsonWithCompliance({
    ...result,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
}
