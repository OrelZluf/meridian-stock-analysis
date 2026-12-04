import type { DataMode } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { mode?: DataMode };
  const mode = body.mode;
  if (mode !== 'live_ws' && mode !== 'rest_fallback' && mode !== 'delayed') {
    return jsonWithCompliance(
      { error: 'Invalid mode. Expected live_ws, rest_fallback, or delayed.' },
      400
    );
  }
  const engine = getServerEngine();
  const telemetry = engine.setDataMode(mode);
  return jsonWithCompliance({
    telemetry,
    data_mode: telemetry.dataMode,
    delay_seconds: telemetry.delaySeconds,
  });
}
