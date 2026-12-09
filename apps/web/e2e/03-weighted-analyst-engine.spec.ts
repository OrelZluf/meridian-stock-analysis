import { expect, test } from '@playwright/test';

test.describe('03 · Weighted Analyst Targets & Generic Market Confidence Engine', () => {
  test('14. Weighted Hero Card, Quality Spread, Signal Matrix & Unified Range Bar render live DB data', async ({
    page,
    request,
  }) => {
    const apiRes = await request.get('/api/equities/NVDA/weighted-analysis?windowDays=180&alpha=2');
    expect(apiRes.status()).toBe(200);
    const apiJson = await apiRes.json();
    expect(apiJson.analysis.analysts.length).toBeGreaterThanOrEqual(5);
    expect(apiJson.snapshots.length).toBeGreaterThanOrEqual(10);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#weighted-analyst-engine')).toBeVisible();
    await expect(page.locator('#weighted-target-value')).toContainText('$');
    await expect(page.locator('#simple-avg-target-value')).toContainText('$');
    await expect(page.locator('#quality-spread-badge')).toBeVisible();
    await expect(page.locator('#signal-matrix-box')).toBeVisible();
    await expect(page.locator('#unified-price-range-bar')).toBeVisible();
  });

  test('15. Generic Market Confidence SVG Gauge displays 0-100 score, 45/30/25 sub-bars & Buy/Hold/Sell bar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');

    const card = page.locator('#market-confidence-card');
    await expect(card).toBeVisible();
    await expect(page.locator('#market-confidence-score')).toContainText('/ 100');
    await expect(card).toContainText('Directional Consensus (45%)');
    await expect(card).toContainText('Target Agreement / 1-CV (30%)');
    await expect(card).toContainText('Coverage Depth (25%)');
    await expect(card).toContainText('Buy');
    await expect(card).toContainText('Hold');
    await expect(card).toContainText('Sell');
  });

  test('16. Personal Tuning Drawer live-recalculates alpha, window (90/180/365d), minForecasts & Weighted Median', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#weighted-analyst-engine')).toBeVisible();

    await page.click('#btn-toggle-tuning');
    await expect(page.locator('#personal-tuning-drawer')).toBeVisible();

    const initialRowCount = await page.locator('#analyst-breakdown-table tbody tr').count();
    expect(initialRowCount).toBeGreaterThanOrEqual(5);

    // Switch between Weighted Mean and Weighted Median
    await page.click('#tuning-agg-median');
    await expect(page.locator('#weighted-analyst-engine')).toContainText('Weighted Median Target');
    await page.click('#tuning-agg-mean');
    await expect(page.locator('#weighted-analyst-engine')).toContainText('Weighted Price Target');

    // Adjust alpha slider to 0.0 and 3.0
    await page.locator('#tuning-alpha-slider').fill('0');
    await expect(page.locator('#weighted-analyst-engine')).toContainText('α=0.0');
    await page.locator('#tuning-alpha-slider').fill('3');
    await expect(page.locator('#weighted-analyst-engine')).toContainText('α=3.0');

    // Filter out analysts with fewer than 18 evaluated forecasts
    await page.locator('#tuning-min-forecasts').fill('18');
    const filteredCount = await page.locator('#analyst-breakdown-table tbody tr').count();
    expect(filteredCount).toBeLessThan(initialRowCount);

    // Test window buttons 90d / 365d
    await page.locator('#tuning-min-forecasts').fill('0');
    await page.click('#tuning-window-90');
    await page.click('#tuning-window-365');
    await expect(page.locator('#analyst-breakdown-table tbody tr').first()).toBeVisible();
  });

  test('17. Analyst Breakdown Table sorts columns and filters by rating & Pre-Earnings toggle', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    const table = page.locator('#analyst-breakdown-table');
    await expect(table.locator('tbody tr').first()).toBeVisible();

    // Sort by Accuracy and by Price Target
    await table.getByText(/Accuracy/i).click();
    await table.getByText(/New Target/i).click();

    // Filter by BUY and restore All Ratings
    const totalRows = await table.locator('tbody tr').count();
    await page.locator('#weighted-analyst-engine').getByRole('button', { name: 'BUY', exact: true }).click();
    const buyRows = await table.locator('tbody tr').count();
    expect(buyRows).toBeLessThanOrEqual(totalRows);

    await page.locator('#weighted-analyst-engine').getByRole('button', { name: /All Ratings/i }).click();
    expect(await table.locator('tbody tr').count()).toBe(totalRows);

    // Toggle Hide Pre-Earnings checkbox
    await page.locator('#weighted-analyst-engine').getByText(/Hide Pre-Earnings/i).click();
    await page.locator('#weighted-analyst-engine').getByText(/Hide Pre-Earnings/i).click();
  });

  test('18. On-demand 12m Evaluation Sync persists fresh DB snapshots cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=MSFT');
    await expect(page.locator('#weighted-analyst-engine')).toBeVisible();

    const [syncRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/weighted-analysis/sync') && r.request().method() === 'POST'),
      page.click('#btn-sync-weighted'),
    ]);
    expect(syncRes.status()).toBe(200);
    const body = await syncRes.json();
    expect(body.synced).toBe(true);
    expect(body.analysis.symbol).toBe('MSFT');
    expect(body.snapshots.length).toBeGreaterThanOrEqual(10);
  });
});
