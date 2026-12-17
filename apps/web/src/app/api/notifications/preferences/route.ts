import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getScannerStore, type UserEntitlement } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  const userId = session?.userId ?? 'guest';
  const store = getScannerStore();
  const entitlement = await store.getEntitlement(userId);
  return jsonWithCompliance({ entitlement });
}

export async function PUT(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as Partial<UserEntitlement>;
    const store = getScannerStore();
    const current = await store.getEntitlement(userId);

    // Feature gate: enabling background monitoring requires PREMIUM tier
    const requestedTier = body.subscriptionTier ?? current.subscriptionTier;
    if (body.monitoringEnabled === true && requestedTier !== 'PREMIUM') {
      return jsonWithCompliance(
        {
          error: 'Background monitoring and Push notifications require a Premium tier.',
          code: 'PREMIUM_REQUIRED',
          entitlement: current,
        },
        403
      );
    }

    const updated = await store.saveEntitlement(userId, body);
    return jsonWithCompliance({ entitlement: updated, saved: true });
  } catch (err) {
    console.error('[Meridian API] PUT /api/notifications/preferences error:', err);
    return jsonWithCompliance({ error: 'Failed to update notification preferences.' }, 500);
  }
}
