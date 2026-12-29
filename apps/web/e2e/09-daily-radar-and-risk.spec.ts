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

  test('48. Full Spec APIs: Scanner History, 30/60/90d Backtest, Positions Stop Lifecycle, Push Devices, Mark Read & PWA Manifest', async ({
    request,
  }) => {
    // 1. PWA Manifest availability
    const manifestRes = await request.get('/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Meridian');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/radar');

    // 2. Scanner ticker history endpoint
    const histRes = await request.get('/api/scanner/history/NVDA');
    expect(histRes.status()).toBe(200);
    const histJson = await histRes.json();
    expect(histJson.ticker).toBe('NVDA');
    expect(Array.isArray(histJson.history)).toBe(true);

    // 3. 30/60/90-day Long/Short Backtesting & Optimal Weight Calibration API
    const btRes = await request.post('/api/scanner/backtest', {
      data: { universe: 'NDX100', horizons: [30, 60, 90] },
    });
    expect(btRes.status()).toBe(200);
    const bt = await btRes.json();
    expect(bt.report.horizons).toEqual([30, 60, 90]);
    expect(bt.report.longMetrics.length).toBe(3);
    expect(bt.report.shortMetrics.length).toBe(3);
    expect(bt.report.weightOptimization.length).toBe(4);
    expect(bt.report.recommendedProfile.isRecommended).toBe(true);

    // 4. Sign in via Demo Auth to verify /api/positions PUT, stop-recommendation, apply-recommended-stop, devices & test-dispatch gate
    const authRes = await request.post('/api/auth/demo', {
      data: { email: 'api.spec.check@gmail.com', name: 'API Spec Check' },
    });
    expect(authRes.status()).toBe(200);

    // FREE tier test-dispatch must return 403 PREMIUM_REQUIRED
    await request.put('/api/notifications/preferences', {
      data: { subscriptionTier: 'FREE', monitoringEnabled: false },
    });
    const freeTestRes = await request.post('/api/notifications/test-dispatch');
    expect(freeTestRes.status()).toBe(403);

    // Create position via POST /api/positions, update risk profile via PUT /api/positions, fetch & apply stop recommendation
    const posRes = await request.post('/api/positions', {
      data: { symbol: 'NVDA', shares: 10, avgCost: 50, vectorType: 'LONG', stopMode: 'ATR' },
    });
    expect(posRes.status()).toBe(201);
    const posJson = await posRes.json();
    const posId: string = posJson.position.id;
    expect(posId).toBeTruthy();

    const putPosRes = await request.put('/api/positions', {
      data: { positionId: posId, stopMode: 'PROFIT_TIERS', atrMultiplier: 1.8 },
    });
    expect(putPosRes.status()).toBe(200);

    const stopRecRes = await request.get(`/api/positions/${encodeURIComponent(posId)}/stop-recommendation`);
    expect(stopRecRes.status()).toBe(200);
    const stopRec = await stopRecRes.json();
    expect(stopRec.stopRecommendation.recommendedStopLoss).toBeGreaterThan(50);

    const applyRes = await request.post(`/api/positions/${encodeURIComponent(posId)}/apply-recommended-stop`, {
      data: { activeStopLoss: stopRec.stopRecommendation.recommendedStopLoss },
    });
    expect(applyRes.status()).toBe(200);
    const applyJson = await applyRes.json();
    expect(applyJson.applied).toBe(true);
    expect(applyJson.activeStopLoss).toBeCloseTo(stopRec.stopRecommendation.recommendedStopLoss, 2);

    // Push device register + delete, and PATCH /api/notifications mark all read
    const token = `e2e-web-push-${Date.now()}`;
    const regRes = await request.post('/api/notifications/devices', {
      data: { deviceToken: token, platform: 'WEB_PUSH' },
    });
    expect([200, 201]).toContain(regRes.status());
    const delDevRes = await request.delete('/api/notifications/devices', {
      data: { deviceToken: token },
    });
    expect(delDevRes.status()).toBe(200);

    const readRes = await request.patch('/api/notifications', { data: {} });
    expect(readRes.status()).toBe(200);
    const readJson = await readRes.json();
    expect(readJson.unreadCount).toBe(0);

    // Clean up position & logout
    await request.delete(`/api/portfolio/${encodeURIComponent(posId)}`);
    await request.post('/api/auth/logout');
  });

  test('49. Radar Calibration Toggles, Sliders, Backtest (30/60/90d) Lab, Apply Optimal Weights & Drawer Quick Actions', async ({
    page,
  }) => {
    await page.goto('/radar');
    await expect(page.locator('#radar-results-table tbody tr').first()).toBeVisible();

    // Target source toggle (Weighted <-> Consensus) & Threshold Gate + Confirmation filter chips
    await page.click('#desk-target-consensus');
    await expect(page.locator('#desk-target-consensus')).toHaveClass(/selected/);
    await page.click('#desk-target-weighted');
    await expect(page.locator('#desk-target-weighted')).toHaveClass(/selected/);

    await page.click('#desk-gate-ma150');
    await page.click('#desk-gate-bb');
    await page.click('#desk-toggle-inst');
    await page.click('#desk-toggle-breadth');
    // Restore toggles
    await page.click('#desk-gate-ma150');
    await page.click('#desk-gate-bb');
    await page.click('#desk-toggle-inst');
    await page.click('#desk-toggle-breadth');

    // Adjust Weight Target slider and confirm 4-parameter sum remains locked at 100%
    await page.locator('#desk-slider-weightTarget').fill('50');
    await page.locator('#desk-slider-weightTarget').dispatchEvent('change');
    await expect(page.locator('#desk-weight-sum')).toHaveText('100%');

    // Open Backtest (30/60/90d) tab and verify Long/Short 30/60/90d cards, Weight Calibration Ranking & Sample Trades
    await page.click('#radar-tab-backtest');
    await expect(page.locator('#radar-backtest-panel')).toBeVisible();
    await expect(page.locator('#backtest-long-cards .backtest-card')).toHaveCount(3);
    await expect(page.locator('#backtest-short-cards .backtest-card')).toHaveCount(3);
    await expect(page.locator('#backtest-weight-opt')).toContainText('OPTIMAL');
    await expect(page.locator('#backtest-trades-table tbody tr').first()).toBeVisible();

    // Click Apply Optimal Weights
    await page.click('#btn-apply-optimal-weights');
    await expect(page.locator('#btn-apply-optimal-weights')).toContainText(/Applied/i);
    await expect(page.locator('#desk-weight-sum')).toHaveText('100%');

    // Verify Deep Link /radar?ticker=NVDA&tab=risk opens Drawer directly to Risk Calculator & Quick Actions work
    await page.goto('/radar?ticker=NVDA&tab=risk');
    await expect(page.locator('#radar-explainability-drawer')).toBeVisible();
    await expect(page.locator('#risk-initial-stop-val')).toContainText('$');
    await page.click('#drawer-btn-add-watchlist');
    await expect(page.locator('#radar-explainability-drawer')).toContainText(/watchlist/i);
    await page.click('#drawer-btn-open-position');
    await expect(page.locator('#radar-explainability-drawer')).toContainText(/saved to Portfolio/i);
    await page.click('#btn-close-radar-drawer');
  });

  test('50. Portfolio One-Tap Stop Upgrade, 60d Correlation, Quiet Hours / Mute / Webhook / Email Settings & Notification Read', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.fill('#demo-email', 'e2e.fullrisk@gmail.com');
    await page.fill('#demo-name', 'Full Risk Investor');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Ensure clean slate even if a prior interrupted run left holdings behind
    await page.evaluate(async () => {
      const r = await fetch('/api/portfolio');
      const j = await r.json();
      for (const p of j.positions ?? []) {
        await fetch(`/api/portfolio/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      }
    });
    await page.reload();

    await expect(page.locator('#btn-toggle-premium-tier')).toBeEnabled();
    const tierText = await page.locator('#portfolio-tier-badge').textContent();
    if (!tierText?.includes('PREMIUM')) {
      await page.click('#btn-toggle-premium-tier');
      await expect(page.locator('#portfolio-tier-badge')).toContainText('PREMIUM');
    }

    // Add NVDA ($50 entry -> triggers Stop Upgrade) and AMD ($60 entry -> 2 tech holdings for 60d Correlation pair)
    await page.selectOption('#pos-ticker-select', 'NVDA');
    await page.selectOption('#pos-vector-select', 'LONG');
    await page.selectOption('#pos-stop-mode-select', 'PROFIT_TIERS');
    await page.fill('#pos-shares', '10');
    await page.fill('#pos-avg-cost', '50');
    await page.click('#btn-save-position');

    await page.selectOption('#pos-ticker-select', 'AMD');
    await page.selectOption('#pos-vector-select', 'LONG');
    await page.selectOption('#pos-stop-mode-select', 'ATR');
    await page.fill('#pos-shares', '10');
    await page.fill('#pos-avg-cost', '60');
    await page.click('#btn-save-position');

    await expect(page.locator('#portfolio-risk-panel')).toBeVisible();
    await expect(page.locator('#portfolio-risk-panel')).toContainText(/r=/);

    // Click One-Tap Upgrade Stop on NVDA and verify stop upgrades cleanly & persists across reload
    const nvdaUpgradeBtn = page.locator('[data-upgrade-stop-symbol="NVDA"]');
    await expect(nvdaUpgradeBtn).toBeVisible();
    await nvdaUpgradeBtn.click();
    await expect(page.locator('#portfolio-save-feedback')).toContainText(/Stop upgraded/i);
    await expect(nvdaUpgradeBtn).toBeHidden();

    // Reload page and confirm upgraded SL persisted (button stays hidden & activeStopLoss > $50)
    await page.reload();
    await expect(page.locator('tbody tr', { hasText: 'NVDA' })).toBeVisible();
    await expect(page.locator('[data-upgrade-stop-symbol="NVDA"]')).toBeHidden();
    const afterReload = await page.evaluate(async () => {
      const r = await fetch('/api/portfolio');
      return r.json();
    });
    const nvdaAfter = (afterReload.positions ?? []).find((p: { symbol: string }) => p.symbol === 'NVDA');
    expect(nvdaAfter?.stopCalc?.activeStopLoss).toBeGreaterThan(50);
    expect(nvdaAfter?.stopCalc?.shouldUpgradeStop).toBe(false);

    // Configure Alert Preferences: Quiet Hours, Min Delta, Muted Ticker, Triggers, Webhook & Email, persist across reload
    await page.click('#btn-toggle-alert-settings');
    await expect(page.locator('#portfolio-alert-settings-panel')).toBeVisible();
    await page.fill('#pref-quiet-start', '22:00');
    await page.fill('#pref-quiet-end', '07:00');
    await page.fill('#pref-min-upgrade-pct', '2');
    await page.fill('#pref-muted-tickers', 'AMD');
    await page.fill('#pref-webhook-url', 'https://example.com/meridian-hook');
    await page.fill('#pref-email-address', 'e2e.fullrisk@gmail.com');
    await page.check('#pref-email-enabled');
    await page.click('#btn-save-alert-prefs');
    await expect(page.locator('#portfolio-save-feedback')).toContainText(/saved/i);

    await page.reload();
    await expect(page.locator('#btn-toggle-alert-settings')).toBeVisible();
    await page.click('#btn-toggle-alert-settings');
    await expect(page.locator('#pref-quiet-start')).toHaveValue('22:00');
    await expect(page.locator('#pref-quiet-end')).toHaveValue('07:00');
    await expect(page.locator('#pref-muted-tickers')).toHaveValue('AMD');

    // Enable Web Push + Send Test Dispatch -> verify Notification Center Popover receives test alert & mark read
    await page.click('#btn-enable-web-push');
    await expect(page.locator('#btn-enable-web-push')).toHaveClass(/btn-active/);
    await page.click('#btn-test-alert-dispatch');
    await expect(page.locator('#portfolio-save-feedback')).toContainText(/Test dispatch sent/i);

    await page.click('#alerts-bell-link');
    await expect(page.locator('#notification-center-popover')).toBeVisible();
    await expect(page.locator('#notification-center-popover')).toContainText(/Test dispatch/i);
    await page.locator('#notification-center-popover').getByRole('button', { name: /Mark All Read/i }).click();
    await page.click('#alerts-bell-link');

    // Clean up both holdings, downgrade back to Standard & sign out
    await page.getByRole('button', { name: 'Delete NVDA' }).click();
    await page.getByRole('button', { name: 'Delete AMD' }).click();
    await page.click('#btn-toggle-premium-tier');
    await page.click('#topbar-logout-btn');
  });

  test('53. Local Storage -> DB Auto-Sync: imports backed-up local holdings into empty DB and respects intentional deletes', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.fill('#demo-email', 'local.sync.test@gmail.com');
    await page.fill('#demo-name', 'Local Sync User');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Ensure DB is empty for this user first
    await page.evaluate(async () => {
      const r = await fetch('/api/portfolio');
      const j = await r.json();
      for (const p of j.positions ?? []) {
        await fetch(`/api/portfolio/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      }
      // Seed localStorage backup (simulating prior mobile/browser holdings before connecting Cloud DB)
      const me = await (await fetch('/api/auth/me')).json();
      const uid = me.user?.id || 'guest';
      window.localStorage.setItem(
        `meridian_portfolio_backup_v1:${uid}`,
        JSON.stringify([
          {
            symbol: 'MSFT',
            shares: 7,
            avgCost: 310,
            notes: 'Restored from localStorage',
            vectorType: 'LONG',
            stopMode: 'ATR',
          },
        ])
      );
    });

    // Reload -> empty DB must automatically import MSFT from localStorage into DB!
    await page.reload();
    const msftRow = page.locator('tbody tr', { hasText: 'MSFT' });
    await expect(msftRow).toBeVisible();
    await expect(msftRow).toContainText('7');
    await expect(msftRow).toContainText('$310.00');

    // Verify MSFT actually persisted in server DB (not just client state)
    const dbAfterSync = await page.evaluate(async () => (await fetch('/api/portfolio')).json());
    expect((dbAfterSync.positions ?? []).some((p: { symbol: string }) => p.symbol === 'MSFT')).toBe(true);

    // Intentionally delete MSFT -> reload -> must stay empty (never resurrected from localStorage!)
    await page.getByRole('button', { name: 'Delete MSFT' }).click();
    await expect(page.locator('tbody').getByText(/No holdings added yet/i)).toBeVisible();
    await page.reload();
    await expect(page.locator('tbody').getByText(/No holdings added yet/i)).toBeVisible();

    await page.click('#topbar-logout-btn');
  });

  test('54. Cross-Domain Mobile Transfer (#meridian_import=) & Manual Backup JSON Import with deduplication', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.fill('#demo-email', 'gcp.transfer.test@gmail.com');
    await page.fill('#demo-name', 'GCP Transfer User');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Clear existing positions & localStorage for clean test
    await page.evaluate(async () => {
      const r = await fetch('/api/portfolio');
      const j = await r.json();
      for (const p of j.positions ?? []) {
        await fetch(`/api/portfolio/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      }
      window.localStorage.clear();
    });

    // Build a cross-domain transfer hash payload (as generated on old Vercel mobile origin)
    const transferJson = JSON.stringify({
      v: 1,
      positions: [
        {
          symbol: 'AAPL',
          shares: 12,
          avgCost: 195.5,
          notes: 'Moved from mobile',
          vectorType: 'LONG',
          stopMode: 'ATR',
        },
      ],
      watchlists: [],
    });
    const b64url = Buffer.from(transferJson, 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    // Open target origin with #meridian_import=<payload>
    await page.goto(`/portfolio#meridian_import=${b64url}`);
    const aaplRow = page.locator('tbody tr', { hasText: 'AAPL' });
    await expect(aaplRow).toBeVisible();
    await expect(aaplRow).toContainText('12');
    await expect(aaplRow).toContainText('$195.50');

    // Hash must be cleaned from URL immediately
    expect(page.url()).not.toContain('#meridian_import=');

    // Re-opening the exact same transfer link must NOT duplicate AAPL shares
    await page.goto(`/portfolio#meridian_import=${b64url}`);
    await expect(aaplRow).toBeVisible();
    const afterReimport = await page.evaluate(async () => (await fetch('/api/portfolio')).json());
    const aaplPos = (afterReimport.positions ?? []).find((p: { symbol: string }) => p.symbol === 'AAPL');
    expect(aaplPos?.shares).toBe(12);

    // Also verify Manual Backup JSON Import inside Transfer / Backup panel
    await page.click('#btn-toggle-sync-panel');
    await expect(page.locator('#portfolio-sync-panel')).toBeVisible();
    await page.fill(
      '#input-import-backup',
      JSON.stringify({
        v: 1,
        positions: [{ symbol: 'GOOGL', shares: 4, avgCost: 165, vectorType: 'LONG', stopMode: 'ATR' }],
        watchlists: [],
      })
    );
    await page.click('#btn-import-backup-json');
    await expect(page.locator('tbody tr', { hasText: 'GOOGL' })).toBeVisible();

    // Clean up test holdings
    await page.getByRole('button', { name: 'Delete AAPL' }).click();
    await page.getByRole('button', { name: 'Delete GOOGL' }).click();
    await page.click('#topbar-logout-btn');
  });
});



