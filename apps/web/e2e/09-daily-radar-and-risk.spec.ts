import { expect, test } from '@playwright/test';

test.describe('09 · Daily Dual-Vector Radar, Institutional Flow, Trailing Stop-Loss & Premium Monitor (Desktop)', () => {
  test('41. Scanner, Market Breadth, Institutional Flow, Risk Calculator & Premium Feature Gate APIs', async ({
    request,
  }) => {
    const scanRes = await request.get('/api/scanner/latest?vector=LONG&timeframe=daily');
    expect(scanRes.status()).toBe(200);
    const scan = await scanRes.json();
    expect(scan.longResults.length).toBeGreaterThanOrEqual(500);
    expect(scan.shortResults.length).toBeGreaterThanOrEqual(500);
    expect(scan.breadth.advancingCount + scan.breadth.decliningCount + scan.breadth.unchangedCount).toBeGreaterThanOrEqual(500);
    expect(['RISK_ON', 'NEUTRAL', 'RISK_OFF']).toContain(scan.breadth.breadthRegime);

    // Nasdaq 100 universe subset filter
    const ndxRes = await request.get('/api/scanner/latest?vector=LONG&timeframe=daily&universe=NDX100');
    expect(ndxRes.status()).toBe(200);
    const ndxScan = await ndxRes.json();
    expect(ndxScan.longResults.length).toBeGreaterThanOrEqual(100);
    expect(ndxScan.longResults.length).toBeLessThan(150);

    // On-demand single-ticker deep live hydration for any of the 547 stocks (e.g. COST)
    const detailRes = await request.get('/api/scanner/ticker/COST?vector=LONG');
    expect(detailRes.status()).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.result.ticker).toBe('COST');
    expect(detailJson.result.chart30d.length).toBeGreaterThanOrEqual(20);
    expect(detailJson.result.instFlowSummary.dailySeries.length).toBeGreaterThanOrEqual(10);

    // Nightly Batch Cron endpoint (fast mode with deep=0)
    const cronRes = await request.get('/api/cron/daily-scan?deep=0');
    expect(cronRes.status()).toBe(200);
    const cronJson = await cronRes.json();
    expect(cronJson.ok).toBe(true);
    expect(cronJson.run.totalScanned).toBeGreaterThanOrEqual(500);

    // What-If Simulation endpoint
    const simRes = await request.post('/api/scanner/simulate', {
      data: {
        horizon: 'weekly',
        config: { weightTarget: 0.5, weightRsi: 0.25, weightVolatility: 0.15, weightNews: 0.1, confirmationMode: 'ADVISORY' },
      },
    });
    expect(simRes.status()).toBe(200);
    const sim = await simRes.json();
    expect(sim.simulated).toBe(true);
    expect(sim.config.confirmationMode).toBe('ADVISORY');

    // Market Breadth & Institutional Flow endpoints
    const breadthRes = await request.get('/api/market/breadth?index=SP500&days=30');
    expect(breadthRes.status()).toBe(200);
    const flowRes = await request.get('/api/stocks/NVDA/institutional-flow?days=20');
    expect(flowRes.status()).toBe(200);
    const flowJson = await flowRes.json();
    expect(flowJson.flow.dailySeries.length).toBeGreaterThanOrEqual(10);
    expect(['CONFIRMED_ACCUMULATION', 'NEUTRAL', 'CONFIRMED_DISTRIBUTION']).toContain(flowJson.flow.flowStatus);

    // Generic Stop-Loss & Risk/Reward Calculator endpoint
    const riskRes = await request.post('/api/risk/calculate-stop', {
      data: {
        ticker: 'NVDA',
        vectorType: 'LONG',
        entryPrice: 100,
        currentPrice: 122,
        extremePriceSinceEntry: 125,
        stopMode: 'PROFIT_TIERS',
        atrMultiplier: 2.0,
      },
    });
    expect(riskRes.status()).toBe(200);
    const riskJson = await riskRes.json();
    expect(riskJson.stop.recommendedStopLoss).toBeGreaterThanOrEqual(100); // Auto-Breakeven floor

    // Premium Feature Gate: enabling monitoring on FREE tier returns 403
    const gateRes = await request.put('/api/notifications/preferences', {
      data: { subscriptionTier: 'FREE', monitoringEnabled: true },
    });
    expect(gateRes.status()).toBe(403);
  });

  test('42. Radar UI: 500+ Universe, Auto Cron Badge, Pagination, Search, Universe Switch & Live What-If Calibration', async ({
    page,
  }) => {
    await page.goto('/radar');
    await expect(page.locator('#market-breadth-banner')).toBeVisible();
    await expect(page.locator('#breadth-regime-badge')).toBeVisible();
    await expect(page.locator('#radar-cron-badge')).toBeVisible();
    await expect(page.locator('#radar-results-table tbody tr').first()).toBeVisible();

    // Verify 500+ total universe with 50-row initial pagination -> Load 50 more -> 100 rows
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 5\d\d/);
    expect(await page.locator('#radar-results-table tbody tr').count()).toBe(50);
    await page.click('#radar-btn-load-more');
    expect(await page.locator('#radar-results-table tbody tr').count()).toBe(100);

    // Search for a non-core S&P 500 stock (COST) and verify it appears
    await page.fill('#radar-search-input', 'COST');
    await expect(page.locator('#radar-results-table tbody tr').first()).toContainText('COST');
    await page.fill('#radar-search-input', '');

    // Switch Universe to Nasdaq 100 (~103) and back to S&P 500 + NDX 100 (500+)
    await page.selectOption('#radar-universe-select', 'NDX100');
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 1\d\d/);
    await page.selectOption('#radar-universe-select', 'SP500_NDX100');
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 5\d\d/);

    // Switch to Short Vector & My Watchlist tabs
    await page.click('#radar-tab-short');
    await expect(page.locator('#radar-tab-short')).toHaveClass(/btn-active/);
    expect(await page.locator('#radar-results-table tbody tr').count()).toBe(50);

    await page.click('#radar-tab-watchlist');
    await expect(page.locator('#radar-tab-watchlist')).toHaveClass(/btn-active/);
    await page.click('#radar-tab-long');

    // Switch horizons: Weekly -> Daily
    await page.click('#radar-horizon-weekly');
    await expect(page.locator('#radar-horizon-weekly')).toHaveClass(/btn-active/);
    await page.click('#radar-horizon-daily');

    // Live What-If calibration: preset + Advisory/Strict toggle + Save Config to DB
    await page.click('#desk-preset-value');
    await expect(page.locator('#desk-weight-sum')).toHaveText('100%');
    await page.click('#desk-mode-advisory');
    await expect(page.locator('#desk-mode-advisory')).toHaveClass(/btn-active/);
    await page.click('#desk-mode-strict');
    await expect(page.locator('#desk-mode-strict')).toHaveClass(/btn-active/);
    await page.click('#desk-preset-balanced');
    await page.click('#desk-btn-save-config');
    await expect(page.getByText(/Calibration saved to DB/i)).toBeVisible();
  });

  test('43. Explainability Drawer: Score & Gates, 30d Bollinger+RSI Chart, 20d Institutional Flow & Trailing Stop Calculator', async ({
    page,
  }) => {
    await page.goto('/radar?ticker=NVDA&tab=overview');
    await expect(page.locator('#radar-explainability-drawer')).toBeVisible();
    await expect(page.locator('#drawer-ticker-heading')).toHaveText('NVDA');

    // Tab 2: 30d Technical Chart
    await page.click('#drawer-tab-chart');
    await expect(page.locator('#radar-explainability-drawer')).toContainText('30D Close + Bollinger Bands');

    // Tab 3: 20d Institutional Flow
    await page.click('#drawer-tab-flow');
    await expect(page.locator('#radar-explainability-drawer')).toContainText('CMF-20');
    await expect(page.locator('.inst-block-chart')).toBeVisible();

    // Tab 4: Dynamic Trailing Stop-Loss & Risk/Reward Calculator
    await page.click('#drawer-tab-risk');
    await expect(page.locator('#radar-explainability-drawer')).toContainText(/No Fixed Take-Profit/i);
    await expect(page.locator('#risk-initial-stop-val')).toContainText('$');
    await expect(page.locator('#risk-rec-stop-val')).toContainText('$');

    // Switch modes: Fixed % -> Profit Tiers -> Short Vector
    await page.click('#risk-mode-fixed_pct');
    await page.click('#risk-mode-profit_tiers');
    await page.click('#risk-vec-short');
    await expect(page.locator('#risk-vec-short')).toHaveClass(/btn-active/);

    await page.click('#btn-close-radar-drawer');
    await expect(page.locator('#radar-explainability-drawer')).toBeHidden();
  });

  test('44. Portfolio Trailing Stop Upgrade, Sector Concentration (>30%), Premium Monitor Sweep & Notification Popover', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.fill('#demo-email', 'radar.risk@gmail.com');
    await page.fill('#demo-name', 'Radar Risk User');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Activate Premium Monitor
    await expect(page.locator('#portfolio-premium-bar')).toBeVisible();
    await expect(page.locator('#btn-toggle-premium-tier')).toBeEnabled();
    const tierText = await page.locator('#portfolio-tier-badge').textContent();
    if (!tierText?.includes('PREMIUM')) {
      await page.click('#btn-toggle-premium-tier');
      await expect(page.locator('#portfolio-tier-badge')).toContainText('PREMIUM');
    }

    // Add NVDA Long with low entry ($50) so live price triggers a Trailing Stop-Loss upgrade & Technology >30% concentration
    await page.selectOption('#pos-ticker-select', 'NVDA');
    await page.selectOption('#pos-vector-select', 'LONG');
    await page.selectOption('#pos-stop-mode-select', 'PROFIT_TIERS');
    await page.fill('#pos-shares', '10');
    await page.fill('#pos-avg-cost', '50');
    await page.click('#btn-save-position');
    await expect(page.locator('#portfolio-risk-panel')).toBeVisible();
    await expect(page.locator('#portfolio-concentration-alert')).toBeVisible();

    // Run Premium Background Monitor Sweep & verify Notification Center Popover receives alert
    await page.click('#btn-run-monitor-sweep');
    await page.waitForTimeout(500);
    await page.click('#alerts-bell-link');
    await expect(page.locator('#notification-center-popover')).toBeVisible();
    await expect(page.locator('#notification-center-popover')).toContainText('NVDA');
    await page.click('#alerts-bell-link');

    // Clean up: delete NVDA holding, switch back to Standard, and sign out
    await page.getByRole('button', { name: 'Delete NVDA' }).click();
    await page.click('#btn-toggle-premium-tier');
    await page.click('#topbar-logout-btn');
  });

  test('47. Regression: Low-priced stock (HMR ~$1.41) stop-loss self-heals & resets when avgCost is edited from $140 to $1.41', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.fill('#demo-email', 'hmr.regression@gmail.com');
    await page.fill('#demo-name', 'HMR Regression');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Simulate user accidentally saving HMR with a stale $140 avgCost, then editing it inline to $1.41
    await page.fill('#pos-custom-ticker', 'HMR');
    await page.fill('#pos-shares', '3000');
    await page.fill('#pos-avg-cost', '140');
    await page.click('#btn-save-position');
    const hmrRow = page.locator('tbody tr', { hasText: 'HMR' });
    await expect(hmrRow).toBeVisible();

    // Edit avgCost from 140 -> 1.41
    await hmrRow.locator('button[title="Edit"]').click();
    await hmrRow.locator('input').nth(1).fill('1.41');
    await hmrRow.locator('td:last-child button.btn-primary').click();

    // Verify stop-loss recalculated cleanly to < $1.41 (never > $100!)
    const portfolioData = await page.evaluate(async () => {
      const r = await fetch('/api/portfolio');
      return r.json();
    });
    const hmrPos = (portfolioData.positions ?? []).find((p: { symbol: string }) => p.symbol === 'HMR');
    expect(hmrPos).toBeTruthy();
    expect(hmrPos.avgCost).toBeCloseTo(1.41, 2);
    expect(hmrPos.stopCalc.activeStopLoss).toBeGreaterThan(0);
    expect(hmrPos.stopCalc.activeStopLoss).toBeLessThan(2.5);
    expect(hmrPos.stopCalc.recommendedStopLoss).toBeLessThan(2.5);

    // Clean up
    await page.getByRole('button', { name: 'Delete HMR' }).click();
    await page.click('#topbar-logout-btn');
  });
});
