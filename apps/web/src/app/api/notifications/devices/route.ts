import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getScannerStore, type UserDeviceToken } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as {
      platform?: UserDeviceToken['platform'];
      deviceToken?: string;
    };
    const platform: UserDeviceToken['platform'] =
      body.platform === 'IOS_APNS' || body.platform === 'ANDROID_FCM'
        ? body.platform
        : 'WEB_PUSH';
    const token = (body.deviceToken || '').trim();
    if (!token) {
      return jsonWithCompliance({ error: 'deviceToken is required.' }, 400);
    }

    const store = getScannerStore();
    const registered = await store.registerDeviceToken(userId, platform, token);
    return jsonWithCompliance({ registered, ok: true }, 201);
  } catch (err) {
    console.error('[Meridian API] POST /api/notifications/devices error:', err);
    return jsonWithCompliance({ error: 'Failed to register push device token.' }, 500);
  }
}

export async function DELETE(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as {
      tokenId?: string;
      deviceToken?: string;
    };
    const target = (body.tokenId || body.deviceToken || '').trim();
    if (!target) {
      return jsonWithCompliance({ error: 'tokenId or deviceToken is required.' }, 400);
    }
    const store = getScannerStore();
    await store.removeDeviceToken(userId, target);
    return jsonWithCompliance({ deleted: true });
  } catch (err) {
    console.error('[Meridian API] DELETE /api/notifications/devices error:', err);
    return jsonWithCompliance({ error: 'Failed to remove device token.' }, 500);
  }
}
