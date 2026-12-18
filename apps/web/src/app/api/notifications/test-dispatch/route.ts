import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getScannerStore, sendTestAlertDispatch } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const store = getScannerStore();
    const current = await store.getEntitlement(userId);
    if (current.subscriptionTier !== 'PREMIUM') {
      return jsonWithCompliance(
        {
          error: 'External Webhook & Email alert dispatch requires a Premium tier.',
          code: 'PREMIUM_REQUIRED',
          entitlement: current,
        },
        403
      );
    }
    const result = await sendTestAlertDispatch(userId);
    return jsonWithCompliance({ ok: true, ...result });
  } catch (err) {
    console.error('[Meridian API] POST /api/notifications/test-dispatch error:', err);
    return jsonWithCompliance({ error: 'Failed to send test alert dispatch.' }, 500);
  }
}
