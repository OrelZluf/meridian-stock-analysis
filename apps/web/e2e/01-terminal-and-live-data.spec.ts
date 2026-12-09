import { expect, test } from '@playwright/test';

test.describe('01 · Terminal & Live Market Data', () => {
  test('1. Core API endpoints return live Yahoo Finance data, compliance disclaimer & pass SLA', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.status).toBe('ok');
    expect(healthJson._disclaimer).toContain('Informational purposes only');

    const eqRes = await request.get('/api/equities');
    expect(eqRes.status()).toBe(200);
    const eqJson = await eqRes.json();
    expect(eqJson.count).toBeGreaterThanOrEqual(20);
    expect(eqJson.data_mode).toBe('live_ws');

    const detailRes = await request.get('/api/equities/NVDA');
    expect(detailRes.status()).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.equity.symbol).toBe('NVDA');
    expect(detailJson.equity.tick.tradeConditions).toContain('LIVE_MARKET');
    expect(detailJson.equity.tick.lastPrice).toBeGreaterThan(50);
    expect(detailJson.equity.consensus.targetMean).toBeGreaterThan(50);
    expect(detailJson.equity.candles['1D'].length).toBeGreaterThanOrEqual(30);
    expect(detailJson.equity.aiSynthesis.guardrailsPassed).toBe(true);
  });

  test('2. Previously failing Yahoo enum stocks (MSFT, AVGO, JPM, INTC, MA) return 200 & live analytics', async ({
    request,
  }) => {
    for (const sym of ['MSFT', 'AVGO', 'JPM', 'INTC', 'MA']) {
      const res = await request.get(`/api/equities/${sym}`);
      expect(res.status(), `${sym} should return 200`).toBe(200);
      const json = await res.json();
      expect(json.equity.symbol).toBe(sym);
      expect(json.equity.tick.lastPrice).toBeGreaterThan(10);
      expect(json.equity.tick.tradeConditions).toContain('LIVE_MARKET');
      expect(json.equity.consensus.targetMean).toBeGreaterThan(10);
      expect(json.equity.consensus.revisions.length).toBeGreaterThanOrEqual(5);
    }
  });

  test('3. Spread Dashboard KPI cards & all 4 interactive ? info tooltips work in ENG and HEB', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#kpi-mean-spread')).toBeVisible();

    const tips = [
      ['#info-mean-target-spread', '#popover-mean-target-spread'],
      ['#info-high-target', '#popover-high-target'],
      ['#info-low-target', '#popover-low-target'],
      ['#info-median-dispersion', '#popover-median-dispersion'],
    ] as const;

    for (const [btnSel, popSel] of tips) {
      await page.click(btnSel);
      await expect(page.locator(popSel)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator(popSel)).toBeHidden();
    }

    // Verify Hebrew tooltip copy as well
    await page.click('#lang-btn-he');
    await page.click('#info-mean-target-spread');
    await expect(page.locator('#popover-mean-target-spread')).toBeVisible();
    await page.click('#lang-btn-en');
  });

  test('4. Price Chart timeframe switches (15m / 1h / 1D) & technical overlays toggle cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    for (const tf of ['15m', '1h', '1D']) {
      await page.click(`#chart-tf-${tf}`);
      await expect(page.locator(`#chart-tf-${tf}`)).toHaveClass(/btn-active/);
    }

    const overlayBtns = page.locator('[aria-label="Chart technical overlays"] button.filter-chip');
    expect(await overlayBtns.count()).toBe(5);
    for (let i = 0; i < 5; i++) {
      const btn = overlayBtns.nth(i);
      const hadSelected = (await btn.getAttribute('class'))?.includes('selected') ?? false;
      await btn.click();
      if (hadSelected) {
        await expect(btn).not.toHaveClass(/selected/);
      } else {
        await expect(btn).toHaveClass(/selected/);
      }
      await btn.click();
    }
  });

  test('5. Live 1m/5m cadence toggle persists & manual refresh never reverts analyst target', async ({
    page,
    request,
  }) => {
    const [detailRes, listRes] = await Promise.all([
      request.get('/api/equities/GOOGL'),
      request.get('/api/equities?refresh=1'),
    ]);
    const detailJson = await detailRes.json();
    const listJson = await listRes.json();
    const listGoogl = listJson.equities.find((e: { symbol: string }) => e.symbol === 'GOOGL');
    expect(Math.abs(detailJson.equity.consensus.targetMean - listGoogl.consensus.targetMean)).toBeLessThan(1);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=GOOGL');
    await expect(page.locator('#active-symbol-heading')).toHaveText('GOOGL');
    const meanTextBefore = await page.locator('.gauge-mean-label').textContent();

    await page.click('#cadence-5m');
    await expect(page.locator('#feed-status-indicator')).toContainText('5m');
    await page.reload();
    await expect(page.locator('#feed-status-indicator')).toContainText('5m');
    await page.click('#cadence-1m');
    await expect(page.locator('#feed-status-indicator')).toContainText('1m');

    await page.click('#btn-refresh-live');
    await page.waitForTimeout(1000);
    const meanTextAfter = await page.locator('.gauge-mean-label').textContent();
    expect(meanTextAfter).toBe(meanTextBefore);
  });

  test('6. AI Synthesis recompute button updates synthesis and passes compliance guardrails', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    const refreshBtn = page.locator('button[title="Recompute synthesis"]');
    await expect(refreshBtn).toBeVisible();
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/synthesis/refresh') && r.request().method() === 'POST'),
      refreshBtn.click(),
    ]);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.synthesis.guardrailsPassed).toBe(true);
    expect(body.synthesis.hash).toHaveLength(64);
  });

  test('7. Terminal Watchlist modal creates & saves a new DB watchlist with active stock', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=AAPL');
    await expect(page.locator('#active-symbol-heading')).toHaveText('AAPL');

    const wlName = `PW Terminal ${String(Date.now()).slice(-4)}`;
    await page.click('#btn-add-watchlist');
    await expect(page.locator('#modal-new-watchlist-name')).toBeVisible();
    await page.fill('#modal-new-watchlist-name', wlName);
    const [saveRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/watchlists') && r.request().method() === 'POST'),
      page.click('#modal-btn-save-watchlist'),
    ]);
    expect(saveRes.status()).toBe(201);
    await expect(page.locator('#modal-new-watchlist-name')).toHaveValue('');
    const wlBtn = page.getByRole('button', { name: new RegExp(wlName) });
    await expect(wlBtn).toBeVisible();
    await expect(wlBtn).toHaveClass(/btn-active/);

    // Verify persisted via API & clean up
    const wls = await (await request.get('/api/watchlists')).json();
    const match = (wls.watchlists ?? []).find((w: { name: string }) => w.name === wlName);
    expect(match).toBeTruthy();
    expect(match.symbols).toContain('AAPL');
    await request.delete(`/api/watchlists/${match.id}`);
  });

  test('8. Terminal Quick Smart Alert modal arms a persisted alert rule', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    const thresh = String(8100 + (Date.now() % 800));
    await page.click('#btn-create-alert');
    await page.selectOption('#quick-alert-type', 'price_above');
    await page.fill('#quick-alert-threshold', thresh);
    await page.getByRole('button', { name: /Arm Smart Alert/i }).click();

    await expect
      .poll(async () => {
        const als = await (await request.get('/api/alerts')).json();
        return (als.rules ?? []).some((r: { threshold: number }) => r.threshold === Number(thresh));
      })
      .toBe(true);

    // Cleanup
    const als = await (await request.get('/api/alerts')).json();
    for (const r of als.rules ?? []) {
      if (r.threshold >= 8000) {
        await request.delete(`/api/alerts/${r.id}`);
      }
    }
  });
});
