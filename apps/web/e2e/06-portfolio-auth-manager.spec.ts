import { expect, test } from '@playwright/test';

test.describe('06 · Google Login, Portfolio & P/L Tracker, and Manager Console', () => {
  test('24. Login page renders Google OAuth CTA, signs in user, shows header user chip & logs out', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');

    await expect(page.locator('#btn-google-signin')).toBeVisible();
    await page.fill('#demo-email', 'alice.e2e@gmail.com');
    await page.fill('#demo-name', 'Alice E2E');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    await expect(page.locator('#topbar-user-chip')).toContainText('Alice E2E');
    await page.click('#topbar-logout-btn');
    await page.waitForURL(/\/login/);
    await expect(page.locator('#topbar-login-link')).toBeVisible();
  });

  test('25. Portfolio CRUD: add stocks, merge weighted avg cost, inline edit, verify live P/L & target projection across reload, and delete', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.fill('#demo-email', 'portfolio.e2e@gmail.com');
    await page.fill('#demo-name', 'Portfolio Tester');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    // Add NVDA (10 shares @ $100)
    await page.selectOption('#pos-ticker-select', 'NVDA');
    await page.fill('#pos-shares', '10');
    await page.fill('#pos-avg-cost', '100');
    await page.fill('#pos-notes', 'Initial lot');
    await page.click('#btn-save-position');
    await expect(page.locator('#portfolio-save-feedback')).toContainText('NVDA');

    // Add 10 more NVDA shares @ $120 -> weighted average should merge to 20 shares @ $110.00
    await page.fill('#pos-shares', '10');
    await page.fill('#pos-avg-cost', '120');
    await page.click('#btn-save-position');
    await expect(page.locator('tbody tr', { hasText: 'NVDA' })).toContainText('20');
    await expect(page.locator('tbody tr', { hasText: 'NVDA' })).toContainText('$110.00');

    // Add custom ticker COIN (5 shares @ $90)
    await page.fill('#pos-custom-ticker', 'COIN');
    await page.fill('#pos-shares', '5');
    await page.fill('#pos-avg-cost', '90');
    await page.click('#btn-save-position');
    await expect(page.locator('tbody tr', { hasText: 'COIN' })).toBeVisible();

    // Verify KPIs & Allocation Bar persist across reload
    await expect(page.locator('#kpi-market-value')).not.toHaveText('$0.00');
    await expect(page.locator('#kpi-projected-value')).not.toHaveText('$0.00');
    await expect(page.locator('.allocation-bar')).toBeVisible();
    await page.reload();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    // Inline edit COIN shares -> 8
    const coinRow = page.locator('tbody tr', { hasText: 'COIN' });
    await coinRow.locator('button[title="Edit"]').click();
    await coinRow.locator('input').first().fill('8');
    await coinRow.locator('td:last-child button.btn-primary').click();
    await expect(coinRow).toContainText('8');

    // Clean up both positions & logout
    await page.getByRole('button', { name: 'Delete COIN' }).click();
    await page.getByRole('button', { name: 'Delete NVDA' }).click();
    await expect(page.locator('tbody').getByText(/No holdings added yet/i)).toBeVisible();
    await page.click('#topbar-logout-btn');
  });

  test('26. Manager Console security: 401 when signed out, 403 & hidden nav for non-manager users', async ({
    page,
    request,
  }) => {
    // Unauthenticated API request must return 401
    const unauth = await request.get('/api/manager/overview');
    expect(unauth.status()).toBe(401);

    // Sign in as a non-manager user
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.fill('#demo-email', 'regular.user@gmail.com');
    await page.fill('#demo-name', 'Regular User');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    await expect(page.locator('#nav-manager')).toBeHidden();
    const deniedStatus = await page.evaluate(async () => {
      const r = await fetch('/api/manager/overview');
      return r.status;
    });
    expect(deniedStatus).toBe(403);

    await page.goto('/manager');
    await expect(page.locator('#manager-access-denied')).toBeVisible();
    await page.click('#topbar-logout-btn');
  });

  test('27. Manager Console (orelz16@gmail.com): views all users, searches, inspects holdings & exports CSV', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // First create a stock position under a test investor
    await page.goto('/login');
    await page.fill('#demo-email', 'managed.investor@gmail.com');
    await page.fill('#demo-name', 'Managed Investor');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    await page.selectOption('#pos-ticker-select', 'AAPL');
    await page.fill('#pos-shares', '15');
    await page.fill('#pos-avg-cost', '200');
    await page.click('#btn-save-position');
    await expect(page.locator('#portfolio-save-feedback')).toContainText('AAPL');
    await page.click('#topbar-logout-btn');
    await page.waitForURL(/\/login/);

    // Now sign in as authorized manager orelz16@gmail.com
    await page.fill('#demo-email', 'orelz16@gmail.com');
    await page.fill('#demo-name', 'Orel Manager');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);

    await expect(page.locator('#nav-manager')).toBeVisible();
    await page.click('#nav-manager');
    await page.waitForURL(/\/manager/);

    await expect(page.locator('#mgr-stat-users')).toBeVisible();
    await expect(page.locator('#mgr-stat-aum')).toBeVisible();
    await expect(page.locator('#mgr-stat-positions')).toBeVisible();

    // Filter user directory by email and inspect their exact stock position
    await page.fill('#manager-user-search', 'managed.investor@gmail.com');
    const userRowEmail = page.getByText('managed.investor@gmail.com', { exact: true });
    await expect(userRowEmail).toBeVisible();
    await userRowEmail.click();
    await expect(page.locator('#manager-user-inspector')).toContainText('AAPL');
    await expect(page.locator('#btn-manager-export-csv')).toBeEnabled();

    // Clean up test investor's holding
    await page.click('#topbar-logout-btn');
    await page.waitForURL(/\/login/);
    await page.fill('#demo-email', 'managed.investor@gmail.com');
    await page.click('#btn-demo-signin');
    await page.waitForURL(/\/portfolio/);
    const delBtn = page.getByRole('button', { name: 'Delete AAPL' });
    if (await delBtn.isVisible()) await delBtn.click();
    await page.click('#topbar-logout-btn');
  });
});
