import {
  getSessionFromRequest,
  isGoogleOAuthConfigured,
  isManagerEmail,
} from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  const repo = getUserPortfolioRepository();
  const storage = repo.getStorageInfo();

  if (!session) {
    return jsonWithCompliance({
      user: null,
      googleConfigured: isGoogleOAuthConfigured(),
      storage,
    });
  }

  // Ensure user record exists in DB even on a fresh serverless instance
  let user = await repo.getUserByEmail(session.email);
  if (!user) {
    user = await repo.upsertUser({
      email: session.email,
      name: session.name,
      avatarUrl: session.avatarUrl,
      provider: session.provider,
    });
  }

  return jsonWithCompliance({
    user: {
      ...user,
      role: isManagerEmail(user.email) ? 'manager' : 'user',
    },
    googleConfigured: isGoogleOAuthConfigured(),
    storage,
  });
}
