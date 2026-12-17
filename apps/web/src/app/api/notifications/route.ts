import { getSessionFromRequest } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';
import { readPositionsFromCookie } from '@/lib/watchlistCookie';
import { enrichPortfolioWithRiskAndMonitor, getScannerStore } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const store = getScannerStore();
    const [notifications, entitlement] = await Promise.all([
      store.listNotifications(userId),
      store.getEntitlement(userId),
    ]);
    const unreadCount = notifications.filter((n) => !n.readAt).length;
    return jsonWithCompliance({
      notifications,
      unreadCount,
      entitlement,
    });
  } catch (err) {
    console.error('[Meridian API] GET /api/notifications error:', err);
    return jsonWithCompliance({ error: 'Failed to load notifications.' }, 500);
  }
}

export async function PATCH(req: Request) {
  try {
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const body = (await req.json().catch(() => ({}))) as { notificationId?: string };
    const store = getScannerStore();
    await store.markNotificationsRead(userId, body.notificationId);
    const notifications = await store.listNotifications(userId);
    return jsonWithCompliance({
      notifications,
      unreadCount: notifications.filter((n) => !n.readAt).length,
    });
  } catch (err) {
    console.error('[Meridian API] PATCH /api/notifications error:', err);
    return jsonWithCompliance({ error: 'Failed to mark notifications read.' }, 500);
  }
}

export async function POST(req: Request) {
  try {
    // Runs an immediate Background Monitoring Worker sweep for the user's open positions
    const session = getSessionFromRequest(req);
    const userId = session?.userId ?? 'guest';
    const repo = getUserPortfolioRepository();
    const storage = repo.getStorageInfo();
    const positions = !storage.persistent
      ? readPositionsFromCookie(req, userId) ?? (await repo.listPositions(userId))
      : await repo.listPositions(userId);

    const sweep = await enrichPortfolioWithRiskAndMonitor(userId, positions, {
      runMonitorSweep: true,
    });
    const store = getScannerStore();
    const notifications = await store.listNotifications(userId);

    return jsonWithCompliance({
      swept: true,
      positionsSampled: positions.length,
      generatedCount: sweep.generatedNotifications.length,
      generatedNotifications: sweep.generatedNotifications,
      notifications,
      unreadCount: notifications.filter((n) => !n.readAt).length,
      entitlement: sweep.entitlement,
    });
  } catch (err) {
    console.error('[Meridian API] POST /api/notifications sweep error:', err);
    return jsonWithCompliance({ error: 'Failed to execute portfolio monitoring sweep.' }, 500);
  }
}
