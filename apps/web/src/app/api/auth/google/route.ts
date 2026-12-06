import crypto from 'node:crypto';
import {
  buildOAuthStateCookie,
  getRequestOrigin,
  isGoogleOAuthConfigured,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const origin = getRequestOrigin(req);
  if (!isGoogleOAuthConfigured()) {
    return Response.redirect(`${origin}/login?error=google_not_configured`, 302);
  }

  const reqUrl = new URL(req.url);
  const nextPath = reqUrl.searchParams.get('next') || '/portfolio';
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/portfolio';

  const nonce = crypto.randomBytes(16).toString('hex');
  const statePayload = Buffer.from(JSON.stringify({ nonce, next: safeNext })).toString('base64url');
  const redirectUri = `${origin}/api/auth/google/callback`;

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state: statePayload,
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl,
      'Set-Cookie': buildOAuthStateCookie(statePayload),
      'Cache-Control': 'no-store',
    },
  });
}
