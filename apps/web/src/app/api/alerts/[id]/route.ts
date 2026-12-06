import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { enabled?: boolean };
  const engine = getServerEngine();
  const updated = await engine.toggleAlertRule(id, Boolean(body.enabled));
  if (!updated) {
    return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
  }
  return jsonWithCompliance({ rule: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const engine = getServerEngine();
  const ok = await engine.deleteAlertRule(id);
  if (!ok) {
    return jsonWithCompliance({ error: 'Alert rule not found.' }, 404);
  }
  return jsonWithCompliance({ deleted: true, id });
}
