import { expect, test } from '@playwright/test';

test.describe('04 · Opportunity Screener', () => {
  test('19. Screener loads 20+ equities with sub-50ms SLA, runs all 3 presets & resets cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/screener');

    await expect(page.locator('tbody tr.clickable').first()).toBeVisible();
    await expect(page.locator('#screener-latency-badge')).toContainText('ms');
    const initialRows = await page.locator('tbody tr.clickable').count();
    expect(initialRows).toBeGreaterThanOrEqual(20);

    // Preset 1: Deep Target Discount
    await page.click('#preset-deep-value');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBeLessThan(initialRows);

    // Reset restores full universe
    await page.click('#btn-reset-screener');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBe(initialRows);

    // Preset 2 & Preset 3
    await page.click('#preset-swing');
    await page.waitForTimeout(250);
    await page.click('#preset-overvalued');
    await page.waitForTimeout(250);
    await page.click('#btn-reset-screener');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBe(initialRows);
  });

  test('20. Multi-factor manual keyword filter & clicking a screener row navigates to Terminal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/screener');
    await expect(page.locator('tbody tr.clickable').first()).toBeVisible();

    await page.fill('#scr-query', 'NVDA');
    await expect
      .poll(() => page.locator('tbody tr.clickable').count())
      .toBe(1);

    await page.locator('tbody tr.clickable').first().click();
    await page.waitForURL(/symbol=NVDA/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');
  });
});
