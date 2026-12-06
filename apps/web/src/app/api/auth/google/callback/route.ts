import {
  buildSessionCookie,
  clearOAuthStateCookie,
  createSessionToken,
  getRequestOrigin,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  parseCookies,
} from '@/lib/auth';
import { getUserPortfolioRepository } from '@/lib/userPortfolioDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const origin = getRequestOrigin(req);
  if (!isGoogleOAuthConfigured()) {
    return Response.redirect(`${origin}/login?error=google_not_configured`, 302);
  }

  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const errParam = url.searchParams.get('error');

  if (errParam || !code || !state) {
    return Response.redirect(`${origin}/login?error=${encodeURIComponent(errParam || 'missing_code')}`, 302);
  }

  const cookies = parseCookies(req.headers.get('cookie'));
  const savedState = cookies[OAUTH_STATE_COOKIE_NAME]
    ? decodeURIComponent(cookies[OAUTH_STATE_COOKIE_NAME])
    : null;

  if (!savedState || savedState !== state) {
    return Response.redirect(`${origin}/login?error=invalid_state`, 302);
  }

  let nextPath = '/portfolio';
  try {
    const decoded = JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as {
      next?: string;
    };
    if (decoded.next && decoded.next.startsWith('/') && !decoded.next.startsWith('//')) {
      nextPath = decoded.next;
    }
  } catch {
    // Keep default /portfolio
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return Response.redirect(`${origin}/login?error=token_exchange_failed`, 302);
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return Response.redirect(`${origin}/login?error=missing_access_token`, 302);
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      return Response.redirect(`${origin}/login?error=userinfo_failed`, 302);
    }

    const profile = (await profileRes.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!profile.email) {
      return Response.redirect(`${origin}/login?error=email_missing`, 302);
    }

    const repo = getUserPortfolioRepository();
    const user = await repo.upsertUser({
      email: profile.email,
      name: profile.name || profile.email.split('@')[0],
      avatarUrl: profile.picture ?? null,
      provider: 'google',
    });

    const token = createSessionToken(user);
    const headers = new Headers({
      Location: `${origin}${nextPath}`,
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', buildSessionCookie(token));
    headers.append('Set-Cookie', clearOAuthStateCookie());

    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error('[Meridian] Google OAuth callback error:', err);
    return Response.redirect(`${origin}/login?error=oauth_exception`, 302);
  }
}
