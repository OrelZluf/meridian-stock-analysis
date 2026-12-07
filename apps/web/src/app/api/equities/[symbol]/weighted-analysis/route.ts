import type { AggregationMode, WeightedTargetParams } from '@meridian/core';
import { getWeightedAnalysisForEquity } from '@/lib/analystConfidenceDb';
import { getServerEngine, jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  const { symbol } = await context.params;
  const engine = getServerEngine();
  const equity = await engine.getEquityDetailAsync(symbol, false);

  if (!equity) {
    return jsonWithCompliance({ error: `Equity "${symbol}" not found.` }, 404);
  }

  const url = new URL(req.url);
  const windowDaysRaw = Number(url.searchParams.get('windowDays') ?? '180');
  const alphaRaw = Number(url.searchParams.get('alpha') ?? '2');
  const minForecastsRaw = Number(url.searchParams.get('minForecasts') ?? '0');
  const aggParam = url.searchParams.get('aggregation');
  const aggregation: AggregationMode = aggParam === 'median' ? 'median' : 'mean';
  const winsorizeOutliers = url.searchParams.get('winsorize') !== '0';
  const earningsStalenessPenalty = url.searchParams.get('earningsPenalty') !== '0';

  const params: WeightedTargetParams = {
    windowDays: Number.isFinite(windowDaysRaw) && windowDaysRaw > 0 ? windowDaysRaw : 180,
    alpha: Number.isFinite(alphaRaw) ? Math.max(0, Math.min(3, alphaRaw)) : 2.0,
    minForecasts: Number.isFinite(minForecastsRaw) && minForecastsRaw >= 0 ? minForecastsRaw : 0,
    aggregation,
    winsorizeOutliers,
    earningsStalenessPenalty,
  };

  const payload = await getWeightedAnalysisForEquity(equity, params, false);
  return jsonWithCompliance(payload);
}
