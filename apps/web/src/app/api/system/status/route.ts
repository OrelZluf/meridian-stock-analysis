import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  return jsonWithCompliance({ telemetry: engine.getTelemetry() });
}
