import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';
import { buildAlertsCookieHeader, readAlertsFromCookie } from '@/lib/watchlistCookie';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { enabled?: boolean };
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();

  if (!storage.persistent) {
    const base = readAlertsFromCookie(req) ?? (await engine.listAlertRules());
    const idx = base.findIndex((r) => r.id === id);
    if (idx === -1) {
      return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
    }
    const updated = { ...base[idx], enabled: Boolean(body.enabled) };
    const next = [...base];
    next[idx] = updated;
    await engine.toggleAlertRule(id, Boolean(body.enabled)).catch(() => {});
    return jsonWithCompliance(
      { rule: updated },
      200,
      { 'Set-Cookie': buildAlertsCookieHeader(next) }
    );
  }

  const updated = await engine.toggleAlertRule(id, Boolean(body.enabled));
  if (!updated) {
    return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
  }
  return jsonWithCompliance({ rule: updated });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const engine = getServerEngine();
  const storage = engine.getStorageInfo();

  if (!storage.persistent) {
    const base = readAlertsFromCookie(req) ?? (await engine.listAlertRules());
    const next = base.filter((r) => r.id !== id);
    if (next.length === base.length) {
      return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
    }
    await engine.deleteAlertRule(id).catch(() => {});
    return jsonWithCompliance(
      { deleted: true, id },
      200,
      { 'Set-Cookie': buildAlertsCookieHeader(next) }
    );
  }

  const ok = await engine.deleteAlertRule(id);
  if (!ok) {
    return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
  }
  return jsonWithCompliance({ deleted: true, id });
}
