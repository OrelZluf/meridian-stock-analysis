import type { AlertRule, AlertRuleType } from '@meridian/core';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { buildAlertsCookieHeader, readAlertsFromCookie } from '@/lib/watchlistCookie';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();
  const cookieRules = !storage.persistent ? readAlertsFromCookie(req) : null;
  const rules = cookieRules ?? (await engine.listAlertRules());
  return jsonWithCompliance({
    rules,
    events: engine.listAlertEvents(),
    storage,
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
  const storage = engine.getStorageInfo();
  const rule = await engine.createAlertRule({
    symbol: body.symbol,
    ruleType: body.ruleType,
    threshold: Number(body.threshold ?? 0),
    channels: Array.isArray(body.channels) ? body.channels : ['websocket'],
  });

  if (!storage.persistent) {
    const prev = readAlertsFromCookie(req) ?? (await engine.listAlertRules()).filter((r) => r.id !== rule.id);
    const next = [rule, ...prev.filter((r) => r.id !== rule.id)];
    return jsonWithCompliance(
      { rule, rules: next, storage },
      201,
      { 'Set-Cookie': buildAlertsCookieHeader(next) }
    );
  }

  return jsonWithCompliance({ rule }, 201);
}
