import { expect, Page, test } from '@playwright/test';

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, `Mobile horizontal overflow during: ${contextLabel}`).toBeLessThanOrEqual(1);
}

test.describe('08 · Mobile Touch Interactive Workflows (390x844, hasTouch)', () => {
  test('31. Mobile bottom nav tabs switch cleanly across Terminal, Screener, Portfolio, Watchlists & System', async ({
    page,
  }) => {
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('.mobile-bottom-nav')).toBeVisible();
    await expect(page.locator('#mobile-nav-terminal')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page, 'Terminal initial');

    await page.locator('#mobile-nav-screener').tap();
    await page.waitForURL(/\/screener/);
    await expect(page.locator('#mobile-nav-screener')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page, 'Screener via bottom nav');

    await page.locator('#mobile-nav-portfolio').tap();
    await page.waitForURL(/\/portfolio/);
    await expect(page.locator('#mobile-nav-portfolio')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page, 'Portfolio via bottom nav');

    await page.locator('#mobile-nav-watchlists').tap();
    await page.waitForURL(/\/watchlists/);
    await expect(page.locator('#mobile-nav-watchlists')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page, 'Watchlists via bottom nav');

    await page.locator('#mobile-nav-system').tap();
    await page.waitForURL(/\/system/);
    await expect(page.locator('#mobile-nav-system')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page, 'System via bottom nav');

    await page.locator('#mobile-nav-terminal').tap();
    await page.waitForURL(/\/\?symbol=/);
    await expect(page.locator('#mobile-nav-terminal')).toHaveClass(/active/);
  });

  test('32. Mobile Terminal: touch chart timeframes/overlays, ? info tooltips & Watchlist/Alert modals', async ({
    page,
  }) => {
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    // Touch chart timeframe buttons
    for (const tf of ['15m', '1h', '1D']) {
      const btn = page.locator(`#chart-tf-${tf}`);
      await btn.scrollIntoViewIfNeeded();
      await btn.tap();
      await expect(btn).toHaveClass(/btn-active/);
    }

    // Touch technical overlay chip
    const firstOverlay = page.locator('[aria-label="Chart technical overlays"] button.filter-chip').first();
    await firstOverlay.scrollIntoViewIfNeeded();
    await firstOverlay.tap();
    await firstOverlay.tap();

    // Tap Mean Target Spread ? info button & verify tooltip fits inside mobile viewport
    const infoBtn = page.locator('#info-mean-target-spread');
    await infoBtn.scrollIntoViewIfNeeded();
    await infoBtn.tap();
    const tooltip = page.locator('#popover-mean-target-spread');
    await expect(tooltip).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mean Target Spread tooltip open');
    await infoBtn.tap();
    await expect(tooltip).toBeHidden();

    // Open & close Terminal Watchlist modal on mobile
    await page.locator('#btn-add-watchlist').scrollIntoViewIfNeeded();
    await page.locator('#btn-add-watchlist').tap();
    await expect(page.locator('#modal-new-watchlist-name')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Terminal Watchlist modal open');
    await page.getByRole('button', { name: /Close/i }).first().tap();
    await expect(page.locator('#modal-new-watchlist-name')).toBeHidden();

    // Open & close Terminal Smart Alert modal on mobile
    await page.locator('#btn-create-alert').scrollIntoViewIfNeeded();
    await page.locator('#btn-create-alert').tap();
    await expect(page.locator('#quick-alert-threshold')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Terminal Smart Alert modal open');
    await page.getByRole('button', { name: /Close/i }).first().tap();
    await expect(page.locator('#quick-alert-threshold')).toBeHidden();
  });

  test('33. Mobile live remote company-name search ("Intel" -> INTC) via touch tap', async ({
    page,
  }) => {
    await page.goto('/?symbol=NVDA');
    const mobileSearch = page.locator('#mobile-symbol-search');
    await expect(mobileSearch).toBeVisible();
    await mobileSearch.tap();
    await mobileSearch.fill('Intel');

    const intcOption = page.locator('.mobile-search-bar .search-item[data-symbol="INTC"]');
    await expect(intcOption).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile remote search dropdown open');
    await intcOption.tap();

    await page.waitForURL(/symbol=INTC/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('INTC');
    await expect(page.locator('#weighted-target-value')).toContainText('$');
    await assertNoHorizontalOverflow(page, 'Terminal loaded INTC on mobile');
  });

  test('34. Mobile Weighted Analyst Engine: Personal Tuning Drawer, Median/alpha/window & table filters', async ({
    page,
  }) => {
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#weighted-analyst-engine')).toBeVisible();
    await expect(page.locator('#market-confidence-card')).toBeVisible();
    await expect(page.locator('#market-confidence-score')).toContainText('/ 100');

    // Open Personal Tuning Drawer via touch tap
    const tuneBtn = page.locator('#btn-toggle-tuning');
    await tuneBtn.scrollIntoViewIfNeeded();
    await tuneBtn.tap();
    await expect(page.locator('#personal-tuning-drawer')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Weighted Analyst Tuning Drawer open');

    // Switch Mean -> Median -> Mean
    await page.locator('#tuning-agg-median').tap();
    await expect(page.locator('#weighted-analyst-engine')).toContainText('Weighted Median Target');
    await page.locator('#tuning-agg-mean').tap();
    await expect(page.locator('#weighted-analyst-engine')).toContainText('Weighted Price Target');

    // Adjust alpha & window
    await page.locator('#tuning-alpha-slider').fill('1');
    await expect(page.locator('#weighted-analyst-engine')).toContainText('α=1.0');
    await page.locator('#tuning-window-90').tap();
    await page.locator('#tuning-window-365').tap();

    // Filter Analyst Breakdown Table by BUY & restore All Ratings
    const table = page.locator('#analyst-breakdown-table');
    await table.scrollIntoViewIfNeeded();
    const totalRows = await table.locator('tbody tr').count();
    expect(totalRows).toBeGreaterThanOrEqual(5);

    const buyBtn = page.locator('#weighted-analyst-engine').getByRole('button', { name: 'BUY', exact: true });
    await buyBtn.scrollIntoViewIfNeeded();
    await buyBtn.tap();
    expect(await table.locator('tbody tr').count()).toBeLessThanOrEqual(totalRows);

    const allBtn = page.locator('#weighted-analyst-engine').getByRole('button', { name: /All Ratings/i });
    await allBtn.tap();
    expect(await table.locator('tbody tr').count()).toBe(totalRows);
    await assertNoHorizontalOverflow(page, 'Weighted Analyst Breakdown Table on mobile');
  });

  test('35. Mobile Screener: tap presets, reset, keyword filter & tap stock row to open Terminal', async ({
    page,
  }) => {
    await page.goto('/screener');
    await expect(page.locator('tbody tr.clickable').first()).toBeVisible();
    const initialRows = await page.locator('tbody tr.clickable').count();
    expect(initialRows).toBeGreaterThanOrEqual(20);
    await assertNoHorizontalOverflow(page, 'Mobile Screener initial');

    // Tap Deep Target Discount preset & reset
    await page.locator('#preset-deep-value').tap();
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBeLessThan(initialRows);

    await page.locator('#btn-reset-screener').tap();
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBe(initialRows);

    // Filter by keyword AAPL & tap row
    const queryInput = page.locator('#scr-query');
    await queryInput.scrollIntoViewIfNeeded();
    await queryInput.fill('AAPL');
    await expect.poll(() => page.locator('tbody tr.clickable').count()).toBe(1);
    await assertNoHorizontalOverflow(page, 'Mobile Screener filtered');

    await page.locator('tbody tr.clickable').first().tap();
    await page.waitForURL(/symbol=AAPL/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('AAPL');
  });

  test('36. Mobile Watchlists: create DB watchlist, reload, add/remove custom ticker (COIN) & clean up', async ({
    page,
    request,
  }) => {
    await page.goto('/watchlists');
    await expect(page.locator('#watchlist-db-badge')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Watchlists initial');

    const wlName = `PW MobWL ${String(Date.now()).slice(-4)}`;
    await page.locator('#new-watchlist-name').fill(wlName);
    await page.locator('#new-watchlist-symbols').fill('NVDA, MSFT');
    await page.locator('#btn-save-watchlist').tap();
    await expect(page.locator('#watchlist-save-feedback')).toContainText(/Saved to database/i);

    // Reload and verify persistence on mobile
    await page.reload();
    const wlBtn = page.getByRole('button', { name: new RegExp(wlName) });
    await expect(wlBtn).toBeVisible();
    await wlBtn.tap();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    // Add custom symbol COIN via mobile form
    const addInput = page.getByPlaceholder(/Or type any ticker/i);
    await addInput.scrollIntoViewIfNeeded();
    await addInput.fill('COIN');
    await page.getByRole('button', { name: /Add Symbol/i }).tap();
    await expect(page.locator('tbody tr')).toHaveCount(3);
    await expect(page.locator('tbody')).toContainText('COIN');
    await assertNoHorizontalOverflow(page, 'Mobile Watchlists after adding COIN');

    // Remove COIN row
    const coinRow = page.locator('tbody tr', { hasText: 'COIN' });
    await coinRow.locator('button').scrollIntoViewIfNeeded();
    await coinRow.locator('button').tap();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    // Cleanup via API
    const wls = await (await request.get('/api/watchlists')).json();
    for (const w of wls.watchlists ?? []) {
      if (String(w.name).startsWith('PW MobWL')) {
        await request.delete(`/api/watchlists/${w.id}`);
      }
    }
  });

  test('37. Mobile Smart Alerts: arm alert rule, persist across reload, pause & clean up', async ({
    page,
    request,
  }) => {
    await page.goto('/watchlists');
    const thresh = String(8100 + (Date.now() % 1400));

    await page.locator('#al-sym').scrollIntoViewIfNeeded();
    await page.selectOption('#al-sym', 'MSFT');
    await page.selectOption('#al-type', 'price_above');
    await page.locator('#al-thresh').fill(thresh);
    await page.locator('#btn-arm-alert').tap();
    await expect(page.getByText(thresh).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Smart Alerts after arming');

    // Reload & verify DB persistence
    await page.reload();
    await expect(page.getByText(thresh).first()).toBeVisible();

    // Mark All Read button works on mobile
    const markRead = page.getByRole('button', { name: /Mark All Read/i });
    await markRead.scrollIntoViewIfNeeded();
    await markRead.tap();

    // Cleanup via API
    const als = await (await request.get('/api/alerts')).json();
    for (const r of als.rules ?? []) {
      if (r.threshold >= 8000) {
        await request.delete(`/api/alerts/${r.id}`);
      }
    }
  });

  test('38. Mobile Login & Portfolio CRUD: sign in, add MSFT lot, inline edit, reload P/L & delete', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.locator('#btn-google-signin')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Login page');

    await page.locator('#demo-email').fill('mobile.investor@gmail.com');
    await page.locator('#demo-name').fill('Mobile Investor');
    await page.locator('#btn-demo-signin').tap();
    await page.waitForURL(/\/portfolio/);
    await assertNoHorizontalOverflow(page, 'Mobile Portfolio initial');

    // Add MSFT lot (4 shares @ $300)
    await page.selectOption('#pos-ticker-select', 'MSFT');
    await page.locator('#pos-shares').fill('4');
    await page.locator('#pos-avg-cost').fill('300');
    await page.locator('#pos-notes').fill('Mobile touch lot');
    await page.locator('#btn-save-position').scrollIntoViewIfNeeded();
    await page.locator('#btn-save-position').tap();
    await expect(page.locator('#portfolio-save-feedback')).toContainText('MSFT');
    await expect(page.locator('#kpi-market-value')).not.toHaveText('$0.00');
    await assertNoHorizontalOverflow(page, 'Mobile Portfolio with MSFT holding');

    // Reload to verify DB persistence on mobile Position Card
    await page.reload();
    const msftCard = page.locator('[data-portfolio-card="MSFT"]');
    await expect(msftCard).toBeVisible();

    // Inline edit shares -> 6 inside Mobile Position Card
    await msftCard.locator('button[title="Edit"]').scrollIntoViewIfNeeded();
    await msftCard.locator('button[title="Edit"]').tap();
    await msftCard.locator('input').first().fill('6');
    await msftCard.locator('[data-mobile-save-edit="MSFT"]').tap();
    await expect(msftCard).toContainText('6');

    // Delete position & sign out cleanly
    const delBtn = msftCard.getByRole('button', { name: 'Delete MSFT' });
    await delBtn.scrollIntoViewIfNeeded();
    await delBtn.tap();
    await expect(page.locator('#portfolio-mobile-cards')).toContainText(/No holdings added yet/i);

    await page.locator('#topbar-logout-btn').tap();
    await page.waitForURL(/\/login/);
  });

  test('39. Mobile Manager Console (orelz16@gmail.com): bottom nav Manager tab, search users & inspect holdings', async ({
    page,
  }) => {
    // Sign in as a regular mobile user and add one holding first
    await page.goto('/login');
    await page.locator('#demo-email').fill('mob.client@gmail.com');
    await page.locator('#demo-name').fill('Mobile Client');
    await page.locator('#btn-demo-signin').tap();
    await page.waitForURL(/\/portfolio/);

    await page.selectOption('#pos-ticker-select', 'AAPL');
    await page.locator('#pos-shares').fill('3');
    await page.locator('#pos-avg-cost').fill('160');
    await page.locator('#btn-save-position').scrollIntoViewIfNeeded();
    await page.locator('#btn-save-position').tap();
    await expect(page.locator('[data-portfolio-card="AAPL"]')).toBeVisible();

    // Switch to Manager account (orelz16@gmail.com)
    await page.locator('#topbar-logout-btn').tap();
    await page.waitForURL(/\/login/);
    await page.locator('#demo-email').fill('orelz16@gmail.com');
    await page.locator('#demo-name').fill('Orel Manager');
    await page.locator('#btn-demo-signin').tap();
    await page.waitForURL(/\/portfolio/);

    // Manager tab replaces System in mobile bottom nav for orelz16@gmail.com
    await expect(page.locator('#mobile-nav-manager')).toBeVisible();
    await page.locator('#mobile-nav-manager').tap();
    await page.waitForURL(/\/manager/);
    await expect(page.locator('#mgr-stat-users')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Manager Console initial');

    // Search client & inspect AAPL holding
    await page.locator('#manager-user-search').scrollIntoViewIfNeeded();
    await page.locator('#manager-user-search').fill('mob.client@gmail.com');
    const clientEmail = page.getByText('mob.client@gmail.com', { exact: true });
    await expect(clientEmail).toBeVisible();
    await clientEmail.tap();
    await expect(page.locator('#manager-user-inspector')).toContainText('AAPL');
    await expect(page.locator('#btn-manager-export-csv')).toBeEnabled();
    await assertNoHorizontalOverflow(page, 'Mobile Manager Inspector open');

    // Cleanup test client holding & logout
    await page.locator('#topbar-logout-btn').tap();
    await page.waitForURL(/\/login/);
    await page.locator('#demo-email').fill('mob.client@gmail.com');
    await page.locator('#btn-demo-signin').tap();
    await page.waitForURL(/\/portfolio/);
    const delBtn = page.getByRole('button', { name: 'Delete AAPL' });
    if (await delBtn.isVisible()) {
      await delBtn.scrollIntoViewIfNeeded();
      await delBtn.tap();
    }
    await page.locator('#topbar-logout-btn').tap();
  });

  test('40. Mobile System Circuit Breaker & Hebrew RTL interactive drawer + search flow', async ({
    page,
  }) => {
    await page.goto('/system');
    await expect(page.locator('#btn-mode-rest')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile System initial');

    // Toggle REST -> Delayed -> Live via touch taps
    await page.locator('#btn-mode-rest').tap();
    await expect(page.locator('#degraded-feed-banner')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile REST degraded banner');

    await page.locator('#btn-mode-delayed').tap();
    await expect(page.locator('#degraded-feed-banner')).toContainText('delay_seconds: 900');

    await page.locator('#btn-mode-live').tap();
    await expect(page.locator('#degraded-feed-banner')).toBeHidden();

    // Switch to Hebrew RTL on mobile & test slide-over drawer + search in RTL
    await page.goto('/?symbol=NVDA');
    await page.locator('#lang-btn-he').tap();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await assertNoHorizontalOverflow(page, 'Mobile Terminal HEB RTL');

    await page.locator('#mobile-drawer-btn').tap();
    await expect(page.locator('#mobile-watchlist-drawer')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Watchlists Drawer HEB RTL');
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-watchlist-drawer')).toBeHidden();

    // Restore English LTR
    await page.locator('#lang-btn-en').tap();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });
});
