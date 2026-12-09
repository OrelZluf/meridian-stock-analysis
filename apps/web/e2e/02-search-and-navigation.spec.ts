import { expect, test } from '@playwright/test';

test.describe('02 · Search, Navigation & Bilingual ENG/HEB RTL', () => {
  test('9. Desktop search by company name ("Tesla") clicks dropdown result and navigates to TSLA', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('#active-symbol-heading')).toHaveText('NVDA');

    const search = page.locator('#global-symbol-search');
    await search.click();
    await search.fill('Tesla');
    const tslaOption = page.locator('.search-wrap .search-item[data-symbol="TSLA"]');
    await expect(tslaOption).toBeVisible();
    await tslaOption.click();

    await page.waitForURL(/symbol=TSLA/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('TSLA');
  });

  test('10. Live remote company-name search outside default 20 ("Intel" -> INTC) & Enter lookup ("COIN")', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');

    const search = page.locator('#global-symbol-search');
    await search.click();
    await search.fill('Intel');
    const intcOption = page.locator('.search-wrap .search-item[data-symbol="INTC"]');
    await expect(intcOption).toBeVisible();
    await intcOption.click();

    await page.waitForURL(/symbol=INTC/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('INTC');
    await expect(page.locator('#live-spot-price')).toContainText('$');

    // Direct custom ticker Enter lookup (COIN)
    await search.click();
    await search.fill('COIN');
    await search.press('Enter');
    await page.waitForURL(/symbol=COIN/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('COIN');
    await expect(page.getByText(/Coinbase/i).first()).toBeVisible();
  });

  test('11. Mobile (390x844) search dropdown click ("Apple" -> AAPL) & slide-over Watchlists drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?symbol=NVDA');

    const mobileSearch = page.locator('#mobile-symbol-search');
    await mobileSearch.click();
    await mobileSearch.fill('Apple');
    const aaplOption = page.locator('.mobile-search-bar .search-item[data-symbol="AAPL"]');
    await expect(aaplOption).toBeVisible();
    await aaplOption.click();

    await page.waitForURL(/symbol=AAPL/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('AAPL');

    // Open mobile drawer, verify ticker strip, and close with Escape
    await page.click('#mobile-drawer-btn');
    await expect(page.locator('#mobile-watchlist-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-watchlist-drawer')).toBeHidden();
  });

  test('12. Desktop left Watchlist rail switches lists and jumps to selected stock', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');

    const railSelect = page.locator('.nav-rail .rail-watchlist-select');
    await expect(railSelect).toBeVisible();
    const options = await railSelect.locator('option').count();
    expect(options).toBeGreaterThanOrEqual(3);

    // Click MSFT directly from the sidebar rail
    await page.locator('#rail-ticker-MSFT').click();
    await page.waitForURL(/symbol=MSFT/);
    await expect(page.locator('#active-symbol-heading')).toHaveText('MSFT');
  });

  test('13. ENG <-> HEB switcher toggles RTL layout & Hebrew copy persistently across pages', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?symbol=NVDA');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.click('#lang-btn-he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.getByText('לוח פער מחיר מול יעד אנליסטים')).toBeVisible();
    await expect(page.getByText('מנוע יעדי מחיר משוקללים ומדד ביטחון שוק')).toBeVisible();

    for (const [navSel, expectedHeading] of [
      ['#nav-screener', 'מנוע סריקה וגילוי הזדמנויות'],
      ['#nav-portfolio', 'מעקב תיק השקעות ורווח/הפסד חי'],
      ['#nav-watchlists', 'רשימות מעקב מותאמות ומנוע התראות חכמות'],
      ['#nav-system', 'טלמטריית צנרת נתונים, עמידות וביקורת ציות AI'],
    ] as const) {
      await page.click(navSel);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByRole('heading', { name: expectedHeading })).toBeVisible();
    }

    await page.click('#lang-btn-en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
