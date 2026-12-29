import type { AlertRule, Watchlist } from '@meridian/core';
import type { PortfolioPosition } from './auth';

export const WATCHLIST_COOKIE_NAME = 'meridian_watchlists_v1';
export const ALERTS_COOKIE_NAME = 'meridian_alerts_v1';
export const POSITIONS_COOKIE_NAME = 'meridian_positions_v1';

interface CompactWatchlist {
  id: string;
  name: string;
  category: Watchlist['category'];
  symbols: string[];
  createdAt?: string;
  updatedAt?: string;
}

function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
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

export function readWatchlistsFromCookie(req: Request): Watchlist[] | null {
  try {
    const cookies = parseCookieHeader(req.headers.get('cookie'));
    const raw = cookies[WATCHLIST_COOKIE_NAME];
    if (!raw) return null;
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const now = new Date().toISOString();
    return parsed
      .filter((item): item is CompactWatchlist => Boolean(item && typeof item === 'object' && 'id' in item && 'name' in item))
      .map((item) => ({
        id: String(item.id),
        name: String(item.name),
        category: (item.category || 'Custom') as Watchlist['category'],
        symbols: Array.isArray(item.symbols)
          ? item.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
          : [],
        createdAt: item.createdAt ? String(item.createdAt) : now,
        updatedAt: item.updatedAt ? String(item.updatedAt) : now,
      }));
  } catch {
    return null;
  }
}

export function buildWatchlistsCookieHeader(watchlists: Watchlist[]): string {
  const compact: CompactWatchlist[] = watchlists.slice(0, 25).map((w) => ({
    id: w.id,
    name: w.name,
    category: w.category,
    symbols: w.symbols.slice(0, 40),
  }));
  const encoded = encodeURIComponent(JSON.stringify(compact));
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${WATCHLIST_COOKIE_NAME}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function clearWatchlistsCookieHeader(): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${WATCHLIST_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export function readAlertsFromCookie(req: Request): AlertRule[] | null {
  try {
    const cookies = parseCookieHeader(req.headers.get('cookie'));
    const raw = cookies[ALERTS_COOKIE_NAME];
    if (!raw) return null;
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed as AlertRule[];
  } catch {
    return null;
  }
}

export function buildAlertsCookieHeader(rules: AlertRule[]): string {
  const encoded = encodeURIComponent(JSON.stringify(rules.slice(0, 25)));
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${ALERTS_COOKIE_NAME}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function readPositionsFromCookie(req: Request, userId: string): PortfolioPosition[] | null {
  try {
    const cookies = parseCookieHeader(req.headers.get('cookie'));
    const raw = cookies[POSITIONS_COOKIE_NAME];
    if (!raw) return null;
    const parsed = JSON.parse(decodeURIComponent(raw)) as unknown;
    if (!Array.isArray(parsed)) return null;
    const now = new Date().toISOString();
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const vtRaw = item.vt ?? item.vectorType;
        const smRaw = item.sm ?? item.stopMode;
        const asRaw = item.as !== undefined ? item.as : item.activeStopLoss;
        const exRaw = item.ex !== undefined ? item.ex : item.extremePriceSinceEntry;
        const amRaw = item.am !== undefined ? item.am : item.atrMultiplier;
        const fpRaw = item.fp !== undefined ? item.fp : item.fixedTrailPct;

        const pos: PortfolioPosition = {
          id: String(item.id || `pos-${Math.random().toString(36).slice(2, 10)}`),
          userId: String(item.userId || userId),
          symbol: String(item.symbol || '').trim().toUpperCase(),
          shares: Number(item.shares || 0),
          avgCost: Number(item.avgCost || 0),
          notes: String(item.notes || ''),
          createdAt: String(item.createdAt || now),
          updatedAt: String(item.updatedAt || now),
        };
        if (vtRaw === 'SHORT' || vtRaw === 'LONG') pos.vectorType = vtRaw;
        if (smRaw === 'ATR' || smRaw === 'FIXED_PCT' || smRaw === 'PROFIT_TIERS') {
          pos.stopMode = smRaw;
        }
        if (asRaw === null) {
          pos.activeStopLoss = null;
        } else if (typeof asRaw === 'number' && Number.isFinite(asRaw) && asRaw > 0) {
          pos.activeStopLoss = Number(asRaw.toFixed(2));
        }
        if (typeof exRaw === 'number' && Number.isFinite(exRaw) && exRaw > 0) {
          pos.extremePriceSinceEntry = Number(exRaw.toFixed(2));
        }
        if (typeof amRaw === 'number' && Number.isFinite(amRaw) && amRaw >= 0.5) {
          pos.atrMultiplier = amRaw;
        }
        if (typeof fpRaw === 'number' && Number.isFinite(fpRaw) && fpRaw >= 1) {
          pos.fixedTrailPct = fpRaw;
        }
        return pos;
      })
      .filter((p) => p.symbol && p.shares > 0 && p.userId === userId);
  } catch {
    return null;
  }
}

export function buildPositionsCookieHeader(positions: PortfolioPosition[]): string {
  const compact = positions.slice(0, 30).map((p) => {
    const out: Record<string, unknown> = {
      id: p.id,
      userId: p.userId,
      symbol: p.symbol,
      shares: p.shares,
      avgCost: p.avgCost,
      notes: p.notes.slice(0, 80),
    };
    if (p.vectorType) out.vt = p.vectorType;
    if (p.stopMode) out.sm = p.stopMode;
    if (p.activeStopLoss === null) {
      out.as = null;
    } else if (typeof p.activeStopLoss === 'number' && Number.isFinite(p.activeStopLoss) && p.activeStopLoss > 0) {
      out.as = Number(p.activeStopLoss.toFixed(2));
    }
    if (typeof p.extremePriceSinceEntry === 'number' && Number.isFinite(p.extremePriceSinceEntry) && p.extremePriceSinceEntry > 0) {
      out.ex = Number(p.extremePriceSinceEntry.toFixed(2));
    }
    if (typeof p.atrMultiplier === 'number' && Number.isFinite(p.atrMultiplier)) {
      out.am = p.atrMultiplier;
    }
    if (typeof p.fixedTrailPct === 'number' && Number.isFinite(p.fixedTrailPct)) {
      out.fp = p.fixedTrailPct;
    }
    return out;
  });
  const encoded = encodeURIComponent(JSON.stringify(compact));
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${POSITIONS_COOKIE_NAME}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function clearPositionsCookieHeader(): string {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${POSITIONS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}
