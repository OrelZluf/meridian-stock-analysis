import type { StopMode, VectorType } from '@meridian/core';
import { jsonWithCompliance } from '@/lib/serverEngine';
import { calculateStopForSymbol } from '@/lib/scannerDb';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      ticker?: string;
      vectorType?: VectorType;
      entryPrice?: number;
      currentPrice?: number;
      extremePriceSinceEntry?: number;
      currentActiveStop?: number | null;
      stopMode?: StopMode;
      atrMultiplier?: number;
      fixedTrailPct?: number;
    };

    const ticker = (body.ticker || '').trim().toUpperCase();
    const entryPrice = Number(body.entryPrice);
    if (!/^[A-Z0-9.-]{1,10}$/.test(ticker)) {
      return jsonWithCompliance({ error: 'Valid ticker symbol is required.' }, 400);
    }
    if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
      return jsonWithCompliance({ error: 'Entry price must be a positive number.' }, 400);
    }

    const vectorType: VectorType = body.vectorType === 'SHORT' ? 'SHORT' : 'LONG';
    const stopMode: StopMode =
      body.stopMode === 'FIXED_PCT' || body.stopMode === 'PROFIT_TIERS' ? body.stopMode : 'ATR';

    const result = await calculateStopForSymbol({
      ticker,
      vectorType,
      entryPrice,
      currentPrice:
        typeof body.currentPrice === 'number' && body.currentPrice > 0
          ? body.currentPrice
          : undefined,
      extremePriceSinceEntry:
        typeof body.extremePriceSinceEntry === 'number' && body.extremePriceSinceEntry > 0
          ? body.extremePriceSinceEntry
          : undefined,
      currentActiveStop:
        typeof body.currentActiveStop === 'number' && body.currentActiveStop > 0
          ? body.currentActiveStop
          : null,
      stopMode,
      atrMultiplier:
        typeof body.atrMultiplier === 'number' && body.atrMultiplier > 0
          ? body.atrMultiplier
          : 2.0,
      fixedTrailPct:
        typeof body.fixedTrailPct === 'number' && body.fixedTrailPct > 0
          ? body.fixedTrailPct
          : 8.0,
    });

    return jsonWithCompliance(result);
  } catch (err) {
    console.error('[Meridian API] POST /api/risk/calculate-stop error:', err);
    return jsonWithCompliance({ error: 'Failed to calculate dynamic stop-loss.' }, 500);
  }
}
