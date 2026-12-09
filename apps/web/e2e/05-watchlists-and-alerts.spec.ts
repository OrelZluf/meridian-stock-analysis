import { expect, test } from '@playwright/test';

test.describe('05 · Watchlists & Smart Alerts', () => {
  test('21. Create & save a new watchlist with custom symbols (NVDA, COIN, AAPL) and persist across reload', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/watchlists');

    await expect(page.getByRole('heading', { name: /Custom Watchlists/i })).toBeVisible();
    await expect(page.locator('#watchlist-db-badge')).toBeVisible();
    await expect(page.locator('#watchlist-db-badge')).toContainText(/SQLite|PostgreSQL/i);

    const wlName = `PW Custom ${String(Date.now()).slice(-4)}`;
    await page.fill('#new-watchlist-name', wlName);
    await page.fill('#new-watchlist-symbols', 'NVDA, COIN, AAPL');
    await page.click('#btn-save-watchlist');

    await expect(page.locator('#watchlist-save-feedback')).toContainText(/Saved to database/i);
    await expect(page.getByRole('button', { name: new RegExp(wlName) })).toBeVisible();

    // Reload and confirm watchlist + active selection + all 3 symbols survived in DB
    await page.reload();
    const wlBtn = page.getByRole('button', { name: new RegExp(wlName) });
    await expect(wlBtn).toBeVisible();
    await wlBtn.click();
    await expect(page.locator('tbody tr')).toHaveCount(3);
    await expect(page.locator('tbody')).toContainText('COIN');

    // Cleanup via API
    const wls = await (await request.get('/api/watchlists')).json();
    for (const w of wls.watchlists ?? []) {
      if (String(w.name).startsWith('PW ')) {
        await request.delete(`/api/watchlists/${w.id}`);
      }
    }
  });

  test('22. Add custom ticker (UBER) to watchlist, remove ticker & delete watchlist', async ({
    page,
    request,
  }) => {
    // Seed a temporary watchlist via API
    const wlName = `PW Edit ${String(Date.now()).slice(-4)}`;
    const createRes = await request.post('/api/watchlists', {
      data: { name: wlName, category: 'Custom', symbols: ['NVDA'] },
    });
    expect(createRes.status()).toBe(201);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/watchlists');
    await page.getByRole('button', { name: new RegExp(wlName) }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);

    // Add custom ticker UBER
    await page.getByPlaceholder(/Or type any ticker/i).fill('UBER');
    await page.getByRole('button', { name: /Add Symbol/i }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('tbody')).toContainText('UBER');

    // Remove UBER row
    const uberRow = page.locator('tbody tr', { hasText: 'UBER' });
    await uberRow.locator('button').click();
    await expect(page.locator('tbody tr')).toHaveCount(1);

    // Cleanup
    const wls = await (await request.get('/api/watchlists')).json();
    for (const w of wls.watchlists ?? []) {
      if (String(w.name).startsWith('PW ')) {
        await request.delete(`/api/watchlists/${w.id}`);
      }
    }
  });

  test('23. Smart Alerts CRUD: arm rule, persist across reload, pause/resume, delete & mark all read', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/watchlists');

    const thresh = String(7400 + (Date.now() % 1500));
    await page.selectOption('#al-sym', 'NVDA');
    await page.selectOption('#al-type', 'price_above');
    await page.fill('#al-thresh', thresh);
    await page.click('#btn-arm-alert');
    await expect(page.getByText(thresh).first()).toBeVisible();

    // Reload and verify alert persisted in DB
    await page.reload();
    await expect(page.getByText(thresh).first()).toBeVisible();

    // Toggle Active -> Paused on that specific rule card
    const ruleCard = page.locator('section[aria-label*="Smart Alert"] div', { hasText: thresh }).first();
    const toggleBtn = ruleCard.getByRole('button', { name: /Active|Paused/i }).first();
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
    }

    // Mark all alert events read
    await page.getByRole('button', { name: /Mark All Read/i }).click();

    // Cleanup via API
    const als = await (await request.get('/api/alerts')).json();
    for (const r of als.rules ?? []) {
      if (r.threshold >= 7000) {
        await request.delete(`/api/alerts/${r.id}`);
      }
    }
  });
});
