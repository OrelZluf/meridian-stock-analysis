import crypto from 'node:crypto';

export const MANAGER_EMAIL = 'orelz16@gmail.com';
export const SESSION_COOKIE_NAME = 'meridian_session';
export const OAUTH_STATE_COOKIE_NAME = 'meridian_oauth_state';

export type UserRole = 'manager' | 'user';
export type AuthProvider = 'google' | 'demo';

export interface AppUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: AuthProvider;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string;
}

export interface PortfolioPosition {
  id: string;
  userId: string;
  symbol: string;
  shares: number;
  avgCost: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  vectorType?: 'LONG' | 'SHORT';
  extremePriceSinceEntry?: number;
  activeStopLoss?: number | null;
  stopMode?: 'ATR' | 'FIXED_PCT' | 'PROFIT_TIERS';
  atrMultiplier?: number;
  fixedTrailPct?: number;
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: AuthProvider;
  role: UserRole;
  exp: number;
}

export function isManagerEmail(email: string): boolean {
  return email.trim().toLowerCase() === MANAGER_EMAIL;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    'meridian-dev-session-secret-change-in-prod-v1'
  );
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signPayload(encodedPayload: string): string {
  const hmac = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest();
  return base64UrlEncode(hmac);
}

export function createSessionToken(user: {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: AuthProvider;
  role: UserRole;
}): string {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    role: isManagerEmail(user.email) ? 'manager' : 'user',
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30, // 30 days
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = signPayload(encoded);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(base64UrlDecode(encoded)) as SessionPayload;
    if (!parsed.userId || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    parsed.role = isManagerEmail(parsed.email) ? 'manager' : 'user';
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const map: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

export function getSessionFromRequest(req: Request): SessionPayload | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return null;
  return verifySessionToken(decodeURIComponent(raw));
}

export function buildSessionCookie(token: string): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax${secure}`;
}

export function buildOAuthStateCookie(state: string): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(state)}; Path=/; HttpOnly; Max-Age=600; SameSite=Lax${secure}`;
}

export function clearOAuthStateCookie(): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${OAUTH_STATE_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax${secure}`;
}

export function getRequestOrigin(req: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  }
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const url = new URL(req.url);
  return url.origin;
}
