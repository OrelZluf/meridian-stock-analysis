import { expect, Page, test } from '@playwright/test';

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, `Mobile overflow at: ${label}`).toBeLessThanOrEqual(1);
}

test.describe('10 · Mobile Touch Dual-Vector Radar, Bottom Sheet Calibration & Risk Sheet (390x844, hasTouch)', () => {
  test('45. Mobile Radar: tap bottom nav Radar tab, verify Compact Cards, open Bottom Sheet Calibration & Full-Screen Explainability Sheet (ENG & HEB RTL)', async ({
    page,
  }) => {
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#mobile-nav-radar')).toBeVisible();
    await page.locator('#mobile-nav-radar').tap();
    await page.waitForURL(/\/radar/);

    await expect(page.locator('#market-breadth-banner')).toBeVisible();
    await expect(page.locator('#radar-cron-badge')).toBeVisible();
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 5\d\d/);
    await expect(page.locator('#radar-mobile-cards .radar-mobile-card').first()).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Radar initial');

    // Filter 500+ list on mobile & switch universe to NDX100 and back
    await page.locator('#radar-search-input').fill('COST');
    await expect(page.locator('#radar-mobile-cards .radar-mobile-card').first()).toContainText('COST');
    await page.locator('#radar-search-input').fill('');
    await page.selectOption('#radar-universe-select', 'NDX100');
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 1\d\d/);
    await assertNoHorizontalOverflow(page, 'Mobile Radar NDX100');
    await page.selectOption('#radar-universe-select', 'SP500_NDX100');
    await expect(page.locator('#radar-results-count')).toContainText(/Showing 50 of 5\d\d/);

    // Switch to Short Vector on touch screen
    await page.locator('#radar-tab-short').tap();
    await expect(page.locator('#radar-tab-short')).toHaveClass(/btn-active/);
    await page.locator('#radar-tab-long').tap();

    // Open Mobile Calibration Bottom Sheet, adjust preset, and tap Apply Filters
    await page.locator('#btn-mobile-open-calibration').tap();
    await expect(page.locator('#radar-mobile-calibration-sheet')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Calibration Bottom Sheet open');
    await page.locator('#mob-preset-momentum').tap();
    await expect(page.locator('#mob-weight-sum')).toHaveText('100%');
    await page.locator('#mob-preset-balanced').tap();
    await page.locator('#btn-mobile-apply-filters').tap();
    await expect(page.locator('#radar-mobile-calibration-sheet')).toBeHidden();

    // Tap first Compact Stock Card -> opens Full-Screen Explainability Sheet
    await page.locator('#radar-mobile-cards .radar-mobile-card').first().tap();
    await expect(page.locator('#radar-explainability-drawer')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Explainability Overview');

    await page.locator('#drawer-tab-chart').tap();
    await assertNoHorizontalOverflow(page, 'Mobile Explainability Chart');
    await page.locator('#drawer-tab-flow').tap();
    await assertNoHorizontalOverflow(page, 'Mobile Explainability Flow');
    await page.locator('#drawer-tab-risk').tap();
    await expect(page.locator('#risk-initial-stop-val')).toContainText('$');
    await assertNoHorizontalOverflow(page, 'Mobile Explainability Risk');

    await page.locator('#btn-close-radar-drawer').tap();
    await expect(page.locator('#radar-explainability-drawer')).toBeHidden();

    // Verify Hebrew RTL on Mobile Radar has 0px overflow & restore ENG
    await page.locator('#lang-btn-he').tap();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await assertNoHorizontalOverflow(page, 'Mobile Radar HEB RTL');
    await page.locator('#lang-btn-en').tap();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('46. Mobile Portfolio Risk & Premium Monitor: touch activate Premium, add Short position, verify Sector Risk & Notification Popover', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('#demo-email').fill('mob.radar@gmail.com');
    await page.locator('#demo-name').fill('Mobile Radar');
    await page.locator('#btn-demo-signin').tap();
    await page.waitForURL(/\/portfolio/);

    await expect(page.locator('#portfolio-premium-bar')).toBeVisible();
    await expect(page.locator('#btn-toggle-premium-tier')).toBeEnabled();
    await assertNoHorizontalOverflow(page, 'Mobile Portfolio initial');

    const tierText = await page.locator('#portfolio-tier-badge').textContent();
    if (!tierText?.includes('PREMIUM')) {
      await page.locator('#btn-toggle-premium-tier').tap();
      await expect(page.locator('#portfolio-tier-badge')).toContainText('PREMIUM');
    }

    // Add a SHORT MSFT position on mobile
    await page.selectOption('#pos-ticker-select', 'MSFT');
    await page.selectOption('#pos-vector-select', 'SHORT');
    await page.locator('#pos-shares').fill('5');
    await page.locator('#pos-avg-cost').fill('500');
    await page.locator('#btn-save-position').scrollIntoViewIfNeeded();
    await page.locator('#btn-save-position').tap();
    await expect(page.locator('#portfolio-risk-panel')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Portfolio with Short MSFT & Risk Panel');

    // Run Sweep & tap Notification Bell Popover
    await page.locator('#btn-run-monitor-sweep').scrollIntoViewIfNeeded();
    await page.locator('#btn-run-monitor-sweep').tap();
    await page.waitForTimeout(400);
    await page.locator('#alerts-bell-link').tap();
    await expect(page.locator('#notification-center-popover')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Notification Popover open');
    await page.locator('#alerts-bell-link').tap();

    // Cleanup
    const delBtn = page.getByRole('button', { name: 'Delete MSFT' });
    await delBtn.scrollIntoViewIfNeeded();
    await delBtn.tap();
    await page.locator('#btn-toggle-premium-tier').scrollIntoViewIfNeeded();
    await page.locator('#btn-toggle-premium-tier').tap();
    await page.locator('#topbar-logout-btn').tap();
  });
});
