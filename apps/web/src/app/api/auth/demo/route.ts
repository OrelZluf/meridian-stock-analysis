import {
  buildSessionCookie,
  createSessionToken,
  isGoogleOAuthConfigured,
} from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';

export const dynamic = 'force-dynamic';

/**
 * Local / Preview sign-in endpoint that ONLY operates when Google OAuth credentials
 * (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET) are NOT yet configured.
 * Once Google OAuth is configured in production, this endpoint returns 403 Forbidden.
 */
export async function POST(req: Request) {
  if (isGoogleOAuthConfigured()) {
    return jsonWithCompliance(
      { error: 'Demo sign-in is disabled when Google OAuth is configured.' },
      403
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
  };
  const email = (body.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonWithCompliance({ error: 'Valid email address is required.' }, 400);
  }

  const name = (body.name || '').trim() || email.split('@')[0];
  const repo = getUserPortfolioRepository();
  const user = await repo.upsertUser({
    email,
    name,
    avatarUrl: null,
    provider: 'demo',
  });

  const token = createSessionToken(user);
  return jsonWithCompliance(
    { user },
    200,
    { 'Set-Cookie': buildSessionCookie(token) }
  );
}
