import { expect, test } from '@playwright/test';

test.describe('07 · System Resilience & Full Mobile Responsive Matrix', () => {
  test('28. System Pipeline: telemetry KPIs, Immutable AI Audit Trail & Circuit Breaker failover modes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/system');

    await expect(page.getByText(/Immutable AI Synthesis Compliance Audit Trail/i)).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const auditRows = await page.locator('tbody tr').count();
    expect(auditRows).toBeGreaterThanOrEqual(5);

    // Test 1-second REST fallback banner
    await page.click('#btn-mode-rest');
    await expect(page.locator('#degraded-feed-banner')).toBeVisible();

    // Test 15-minute delayed fallback banner
    await page.click('#btn-mode-delayed');
    await expect(page.locator('#degraded-feed-banner')).toBeVisible();
    await expect(page.locator('#degraded-feed-banner')).toContainText('delay_seconds: 900');

    // Restore Live WS mode
    await page.click('#btn-mode-live');
    await expect(page.locator('#degraded-feed-banner')).toBeHidden();
  });

  test('29. Mobile (390x844) English LTR: zero horizontal overflow & zero runtime errors across all 7 pages', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.setViewportSize({ width: 390, height: 844 });
    const routes = [
      '/?symbol=NVDA',
      '/screener',
      '/portfolio',
      '/watchlists',
      '/system',
      '/login',
      '/manager',
    ];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('.mobile-bottom-nav')).toBeVisible();
      await expect(page.locator('#mobile-symbol-search')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow on ${route} (ENG)`).toBeLessThanOrEqual(1);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('30. Mobile (390x844) Hebrew RTL: zero horizontal overflow across all 7 pages & restores ENG cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?symbol=NVDA');
    await page.click('#lang-btn-he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    const routes = [
      '/?symbol=NVDA',
      '/screener',
      '/portfolio',
      '/watchlists',
      '/system',
      '/login',
      '/manager',
    ];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow on ${route} (HEB RTL)`).toBeLessThanOrEqual(1);
    }

    // Restore English LTR
    await page.click('#lang-btn-en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });
});
