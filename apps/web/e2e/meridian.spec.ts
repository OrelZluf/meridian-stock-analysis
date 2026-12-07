import { expect, test } from '@playwright/test';

test.describe('Meridian Stock Analysis Platform — Live Data, ENG/HEB & Mobile E2E', () => {
  test('1. Serverless API endpoints return live Yahoo Finance data and pass SLA', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.status).toBe('ok');
    expect(healthJson._disclaimer).toContain('Informational purposes only');

    const equities = await request.get('/api/equities');
    expect(equities.status()).toBe(200);
    const eqJson = await equities.json();
    expect(eqJson.count).toBeGreaterThanOrEqual(20);

    const nvda = await request.get('/api/equities/NVDA');
    expect(nvda.status()).toBe(200);
    const nvdaJson = await nvda.json();
    expect(nvdaJson.equity.symbol).toBe('NVDA');
    expect(nvdaJson.equity.tick.lastPrice).toBeGreaterThan(10);
    expect(nvdaJson.equity.consensus.targetMean).toBeGreaterThan(10);
    expect(nvdaJson.equity.candles['1D'].length).toBeGreaterThanOrEqual(30);
    expect(nvdaJson.equity.candles['1h'].length).toBeGreaterThanOrEqual(20);
    expect(nvdaJson.equity.candles['15m'].length).toBeGreaterThanOrEqual(20);

    const invalid = await request.get('/api/equities/INVALID_XYZ_999');
    expect(invalid.status()).toBe(404);

    const screener = await request.post('/api/screener', {
      data: { minSpreadPct: 10 },
    });
    expect(screener.status()).toBe(200);
    const scrJson = await screener.json();
    expect(scrJson.executionTimeMs).toBeLessThan(50);
    expect(Array.isArray(scrJson.results)).toBe(true);
  });

  test('2. Desktop Terminal loads live NVDA data, timeframes, overlays & 1m/5m cadence', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('INVALID')) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');

    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');
    await expect(page.locator('#live-spot-price')).toContainText('$');
    await expect(page.locator('#kpi-mean-spread')).toContainText('%');
    await expect(page.locator('#spread-gauge-bar')).toBeVisible();
    await expect(page.locator('#feed-status-indicator')).toContainText('1m');

    // Toggle 1m / 5m cadence
    await page.click('#cadence-5m');
    await expect(page.locator('#feed-status-indicator')).toContainText('5m');
    await page.click('#cadence-1m');
    await expect(page.locator('#feed-status-indicator')).toContainText('1m');

    // Switch chart timeframes and Bollinger overlay
    await page.click('#chart-tf-1h');
    await expect(page.locator('#chart-tf-1h')).toHaveClass(/btn-active/);
    await page.click('#chart-tf-15m');
    await expect(page.locator('#chart-tf-15m')).toHaveClass(/btn-active/);
    await page.click('#chart-tf-1D');

    const bbBtn = page.getByRole('button', { name: 'Bollinger (20,2)' });
    await bbBtn.click();
    await expect(bbBtn).toHaveClass(/selected/);

    // Verify '?' info button on Mean Target Spread card opens explanatory popover
    await page.click('#info-mean-target-spread');
    await expect(page.locator('#popover-mean-target-spread')).toBeVisible();
    await expect(page.locator('#popover-mean-target-spread')).toContainText('dollar gap per share');
    await page.keyboard.press('Escape');
    await expect(page.locator('#popover-mean-target-spread')).toBeHidden();

    expect(consoleErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test('3. Symbol search works via both clicking dropdown results (desktop & mobile) and pressing Enter (COIN)', async ({
    page,
  }) => {
    // Desktop: type stock name ("Tesla") and CLICK the dropdown result
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    const desktopSearch = page.locator('#global-symbol-search');
    await desktopSearch.click();
    await desktopSearch.fill('Tesla');
    const tslaOption = page.locator('.search-wrap .search-item[data-symbol="TSLA"]');
    await expect(tslaOption).toBeVisible();
    await tslaOption.click();
    await page.waitForURL(/symbol=TSLA/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('TSLA');

    // Mobile (390x844): type stock name ("Apple") and CLICK the dropdown result
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileSearch = page.locator('#mobile-symbol-search');
    await mobileSearch.click();
    await mobileSearch.fill('Apple');
    const aaplOption = page.locator('.mobile-search-bar .search-item[data-symbol="AAPL"]');
    await expect(aaplOption).toBeVisible();
    await aaplOption.click();
    await page.waitForURL(/symbol=AAPL/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('AAPL');

    // Desktop: custom live US ticker lookup via Enter (COIN)
    await page.setViewportSize({ width: 1280, height: 800 });
    await desktopSearch.click();
    await desktopSearch.fill('COIN');
    await desktopSearch.press('Enter');

    await page.waitForURL(/symbol=COIN/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('COIN');
    await expect(page.locator('#live-spot-price')).toContainText('$');
    await expect(page.getByText('Coinbase')).toBeVisible();
  });

  test('4. ENG <-> HEB switcher toggles RTL layout, Hebrew copy & persists across navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');

    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // Switch to Hebrew (HEB)
    await page.click('#lang-btn-he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.getByText('לוח פער מחיר מול יעד אנליסטים')).toBeVisible();
    await expect(page.locator('#nav-screener')).toContainText('סורק הזדמנויות');

    // Verify persistence across /screener
    await page.click('#nav-screener');
    await page.waitForURL(/\/screener/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'מנוע סריקה וגילוי הזדמנויות' })).toBeVisible();

    // Restore English
    await page.click('#lang-btn-en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('5. Opportunity Screener filters with sub-50ms SLA', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/screener');

    await expect(page.locator('tbody tr.clickable').first()).toBeVisible();
    await expect(page.locator('#screener-latency-badge')).toContainText('ms');
    const initialRows = await page.locator('tbody tr.clickable').count();
    expect(initialRows).toBeGreaterThanOrEqual(20);

    await page.click('#preset-deep-value');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBeLessThan(initialRows);
    const filteredRows = await page.locator('tbody tr.clickable').count();
    expect(filteredRows).toBeGreaterThan(0);

    await page.click('#btn-reset-screener');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBe(initialRows);
  });

  test('6. Watchlists & Smart Alerts CRUD persist to DB across reload', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/watchlists');

    await expect(page.getByRole('heading', { name: /Custom Watchlists/i })).toBeVisible();
    await expect(page.locator('#watchlist-db-badge')).toBeVisible();
    await expect(page.locator('#watchlist-db-badge')).toContainText(/SQLite|PostgreSQL/i);

    // Create & save a new watchlist with custom symbols
    const uniqueSuffix = String(Date.now()).slice(-4);
    const wlName = `PW List ${uniqueSuffix}`;
    await page.fill('#new-watchlist-name', wlName);
    await page.fill('#new-watchlist-symbols', 'NVDA, AAPL');
    await page.click('#btn-save-watchlist');

    await expect(page.locator('#watchlist-save-feedback')).toContainText(/Saved to database/i);
    await expect(page.getByRole('button', { name: new RegExp(wlName) })).toBeVisible();

    // Verify DB persistence across a full page reload
    await page.reload();
    await expect(page.getByRole('button', { name: new RegExp(wlName) })).toBeVisible();
    await page.getByRole('button', { name: new RegExp(wlName) }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    // Create a smart alert rule with a unique threshold
    const uniqueThresh = String(7000 + (Date.now() % 2000));
    await page.selectOption('#al-sym', 'NVDA');
    await page.selectOption('#al-type', 'price_above');
    await page.fill('#al-thresh', uniqueThresh);
    await page.click('#btn-arm-alert');
    await expect(page.getByText(uniqueThresh).first()).toBeVisible();

    // Clean up test entities via API so repeated runs stay idempotent
    const wls = await (await request.get('/api/watchlists')).json();
    for (const w of wls.watchlists ?? []) {
      if (String(w.name).startsWith('PW ')) {
        await request.delete(`/api/watchlists/${w.id}`);
      }
    }
    const als = await (await request.get('/api/alerts')).json();
    for (const r of als.rules ?? []) {
      if (r.threshold >= 7000) {
        await request.delete(`/api/alerts/${r.id}`);
      }
    }
  });

  test('7. System Pipeline & Circuit Breaker toggles 15m delayed failover & audit trail', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/system');

    await expect(page.getByText(/Immutable AI Synthesis Compliance Audit Trail/i)).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const auditRows = await page.locator('tbody tr').count();
    expect(auditRows).toBeGreaterThanOrEqual(5);

    await page.click('#btn-mode-delayed');
    await expect(page.locator('#degraded-feed-banner')).toBeVisible();
    await expect(page.locator('#degraded-feed-banner')).toContainText('delay_seconds: 900');

    await page.click('#btn-mode-live');
    await expect(page.locator('#degraded-feed-banner')).toBeHidden();
  });

  test('8. Mobile (390x844) layout has zero horizontal overflow across ENG, HEB RTL & all pages', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of ['/?symbol=NVDA', '/screener', '/portfolio', '/watchlists', '/system', '/login', '/manager']) {
      await page.goto(route);
      await expect(page.locator('.mobile-bottom-nav')).toBeVisible();
      await expect(page.locator('#mobile-symbol-search')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Unexpected horizontal overflow on ${route} (ENG)`).toBeLessThanOrEqual(1);
    }

    // Open and close mobile slide-over watchlist drawer
    await page.goto('/?symbol=NVDA');
    await page.click('#mobile-drawer-btn');
    await expect(page.locator('#mobile-watchlist-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-watchlist-drawer')).toBeHidden();

    // Check Hebrew RTL on mobile 390x844
    await page.click('#lang-btn-he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const rtlOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(rtlOverflow, 'Unexpected horizontal overflow on mobile HEB RTL').toBeLessThanOrEqual(1);

    // Restore ENG
    await page.click('#lang-btn-en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('9. Live analyst target stays consistent across batch refresh (never reverts to stale seed target)', async ({
    page,
    request,
  }) => {
    const [detailRes, listRes] = await Promise.all([
      request.get('/api/equities/GOOGL'),
      request.get('/api/equities?refresh=1'),
    ]);
    expect(detailRes.status()).toBe(200);
    expect(listRes.status()).toBe(200);

    const detailJson = await detailRes.json();
    const listJson = await listRes.json();
    const listGoogl = listJson.equities.find((e: { symbol: string }) => e.symbol === 'GOOGL');
    expect(listGoogl).toBeTruthy();

    // Batch list and detail endpoint must agree on live Wall Street Mean Target
    expect(Math.abs(detailJson.equity.consensus.targetMean - listGoogl.consensus.targetMean)).toBeLessThan(1);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=GOOGL');
    await expect(page.locator('#active-symbol-heading')).toHaveText('GOOGL');
    const meanTextBefore = await page.locator('.gauge-mean-label').textContent();

    // Trigger manual refresh (simulating 1m/2m scheduled refresh cycle)
    await page.click('#btn-refresh-live');
    await page.waitForTimeout(1200);
    const meanTextAfter = await page.locator('.gauge-mean-label').textContent();

    expect(meanTextAfter).toBe(meanTextBefore);
  });

  test('10. Login, Portfolio P/L persistence across reload, and Manager role restriction (orelz16@gmail.com only)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Sign in as a regular user via /login
    await page.goto('/login');
    await expect(page.locator('#btn-google-signin')).toBeVisible();
    await page.fill('#demo-email', 'investor.e2e@gmail.com');
    await page.fill('#demo-name', 'E2E Investor');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // 2. Add a stock position & verify live P/L + target projection + persistence across reload
    await page.selectOption('#pos-ticker-select', 'NVDA');
    await page.fill('#pos-shares', '12');
    await page.fill('#pos-avg-cost', '110');
    await page.fill('#pos-notes', 'E2E Core Long');
    await page.click('#btn-save-position');

    await expect(page.locator('#portfolio-save-feedback')).toContainText(/NVDA/);
    await expect(page.locator('#kpi-market-value')).not.toHaveText('$0.00');
    await expect(page.locator('.allocation-bar')).toBeVisible();

    await page.reload();
    await expect(page.locator('tbody tr').first()).toContainText('NVDA');

    // 3. Regular user MUST be blocked from Manager Console (403 API + Access Denied UI)
    await expect(page.locator('#nav-manager')).toBeHidden();
    const deniedStatus = await page.evaluate(async () => {
      const r = await fetch('/api/manager/overview');
      return r.status;
    });
    expect(deniedStatus).toBe(403);
    await page.goto('/manager');
    await expect(page.locator('#manager-access-denied')).toBeVisible();

    // 4. Sign out and sign in as the authorized manager (orelz16@gmail.com)
    await page.click('#topbar-logout-btn');
    await page.waitForURL(/\/login/);
    await page.fill('#demo-email', 'orelz16@gmail.com');
    await page.fill('#demo-name', 'Orel Manager');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // 5. Manager link appears and /manager shows all users & investor.e2e@gmail.com's NVDA holding
    await expect(page.locator('#nav-manager')).toBeVisible();
    await page.click('#nav-manager');
    await page.waitForURL(/\/manager/);

    await expect(page.locator('#mgr-stat-users')).toBeVisible();
    await expect(page.getByText('investor.e2e@gmail.com')).toBeVisible();
    await page.getByText('investor.e2e@gmail.com').click();
    await expect(page.locator('#manager-user-inspector')).toContainText('NVDA');
    await expect(page.locator('#btn-manager-export-csv')).toBeVisible();

    // Clean up test position under investor.e2e@gmail.com
    await page.click('#topbar-logout-btn');
    await page.waitForURL(/\/login/);
    await page.fill('#demo-email', 'investor.e2e@gmail.com');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);
    const delBtn = page.getByRole('button', { name: 'Delete NVDA' });
    if (await delBtn.isVisible()) {
      await delBtn.click();
    }
    await page.click('#topbar-logout-btn');
  });

  test('11. Weighted Analyst Price Targets, Market Confidence Gauge & Personal Tuning Drawer work end-to-end', async ({
    page,
    request,
  }) => {
    // 1. Verify API endpoint & DB tables directly
    const apiRes = await request.get('/api/equities/NVDA/weighted-analysis?windowDays=180&alpha=2');
    expect(apiRes.status()).toBe(200);
    const apiJson = await apiRes.json();
    expect(apiJson.analysis.analysts.length).toBeGreaterThanOrEqual(5);
    expect(apiJson.analysis.marketConfidence.score).toBeGreaterThan(0);
    expect(apiJson.analysis.marketConfidence.score).toBeLessThanOrEqual(100);
    expect(apiJson.snapshots.length).toBeGreaterThanOrEqual(10);

    // 2. Verify UI Hero Card, Gauge, Range Bar & Breakdown Table on Terminal
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#weighted-analyst-engine')).toBeVisible();
    await expect(page.locator('#weighted-target-value')).toContainText('$');
    await expect(page.locator('#simple-avg-target-value')).toContainText('$');
    await expect(page.locator('#quality-spread-badge')).toBeVisible();
    await expect(page.locator('#market-confidence-score')).toBeVisible();
    await expect(page.locator('#unified-price-range-bar')).toBeVisible();
    await expect(page.locator('#signal-matrix-box')).toBeVisible();
    await expect(page.locator('#analyst-breakdown-table tbody tr').first()).toBeVisible();

    // 3. Open Personal Tuning Drawer and adjust alpha, window, and Weighted Median live
    await page.click('#btn-toggle-tuning');
    await expect(page.locator('#personal-tuning-drawer')).toBeVisible();

    await page.click('#tuning-agg-median');
    await expect(page.locator('#weighted-target-value')).toContainText('$');

    await page.click('#tuning-window-90');
    await page.click('#tuning-window-180');
    await page.click('#tuning-agg-mean');

    // 4. Trigger 12m Evaluation Sync job
    await page.click('#btn-sync-weighted');
    await expect(page.locator('#weighted-target-value')).toContainText('$');
  });
});
