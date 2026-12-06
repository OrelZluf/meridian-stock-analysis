import type { AlertRule, AlertRuleType } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const engine = getServerEngine();
  const rules = await engine.listAlertRules();
  return jsonWithCompliance({
    rules,
    events: engine.listAlertEvents(),
    storage: engine.getStorageInfo(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    symbol?: string;
    ruleType?: AlertRuleType;
    threshold?: number;
    channels?: AlertRule['channels'];
  };
  if (!body.symbol || !body.ruleType) {
    return jsonWithCompliance({ error: 'symbol and ruleType are required.' }, 400);
  }
  const engine = getServerEngine();
  const rule = await engine.createAlertRule({
    symbol: body.symbol,
    ruleType: body.ruleType,
    threshold: Number(body.threshold ?? 0),
    channels: Array.isArray(body.channels) ? body.channels : ['websocket'],
  });
  return jsonWithCompliance({ rule }, 201);
}
