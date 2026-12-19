import { test as base, expect } from '@playwright/test';

// Any console error or failed request fails the test, so a UI call the mock API does not answer is caught.
const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().includes('status of 404')) {
          problems.push(`console: ${message.text()}`);
        }
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('response', (response) => {
        // The 404 page test asks for a page that does not exist on purpose.
        if (response.status() >= 400 && !response.url().includes('/no-such-page/')) {
          problems.push(`${response.status()} ${response.url()}`);
        }
      });
      await use(problems);
      expect(problems, 'no console errors or failed requests').toEqual([]);
    },
    { auto: true },
  ],
});

const PAGES: [string, RegExp][] = [
  ['dashboard/', /Hello, Sam Sample/],
  ['dashboard/bets/', /All bets/],
  ['dashboard/bets/new/', /Add a bet/],
  ['dashboard/returns/', /Enter returns/],
  ['dashboard/leaderboard/', /Leaderboard/],
  ['dashboard/stats/', /Records/],
  ['dashboard/sheets/', /Bet sheets/],
  ['dashboard/sheets/1/', /sheet/i],
  ['dashboard/bets/1/', /Horses/],
  ['dashboard/rules/', /Rules/],
  ['dashboard/account/', /My account/],
];

test('opens signed in as a demo member, with the fictional-data banner on every page', async ({ page }) => {
  await page.goto('');
  await expect(page).toHaveURL(/\/RacingBettingSyndicate\/dashboard\/$/);
  for (const [path, heading] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('main')).toContainText(heading);
    await expect(page.getByText('Demo: data is fictional.')).toBeVisible();
  }
});

test('the sign-in page works and shows the banner', async ({ page }) => {
  await page.goto('dashboard/account/');
  await page.getByRole('button', { name: 'Sam Sample' }).or(page.getByText('SS').first()).first().click();
  await page.getByRole('menuitem', { name: /sign out/i }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Demo: data is fictional.')).toBeVisible();
});

test('a visitor enters a bet, sees it listed, and a reload starts the sample data again', async ({ page }) => {
  await page.goto('dashboard/bets/new/');
  await page.getByRole('textbox', { name: 'Time' }).fill('3:30');
  await page.getByRole('textbox', { name: 'Horse' }).fill('Synthetic Sprinter');
  await page.getByRole('textbox', { name: 'Stake per bet' }).fill('1.25');
  await page.getByRole('button', { name: 'Save bet' }).click();
  await expect(page.getByText('Saved: £1.25 Single for £1.25')).toBeVisible();

  // Client-side navigation keeps the in-memory data.
  await page.getByRole('navigation').getByRole('link', { name: 'All bets' }).click();
  await expect(page).toHaveURL(/\/dashboard\/bets\/$/);
  await expect(page.getByRole('row', { name: /Synthetic Sprinter/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'All bets' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Synthetic Sprinter/ })).toHaveCount(0);
});

test('a member declares a return and the leaderboard reflects it', async ({ page }) => {
  // Add a bet first, so there is one of the visitor's own bets waiting for a return.
  await page.goto('dashboard/bets/new/');
  await page.getByRole('textbox', { name: 'Time' }).fill('4:10');
  await page.getByRole('textbox', { name: 'Horse' }).fill('Returning Hero');
  await page.getByRole('textbox', { name: 'Stake per bet' }).fill('10');
  await page.getByRole('button', { name: 'Save bet' }).click();
  await expect(page.getByText(/Saved: £10(\.00)? Single for £10\.00/)).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Enter returns' }).click();
  const row = page
    .locator('div', { has: page.getByText('Returning Hero') })
    .filter({ has: page.getByLabel('Returned') })
    .last();
  await row.getByLabel('Returned').fill('25');
  await row.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row.getByText(/£15\.00/)).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page.getByRole('main')).toContainText('Sam Sample');
});

test('the best multiple on the stats page rounds like the backend does', async ({ page }) => {
  // £257.08 back on £8 is 32.13 (not 32.14, which scaling the float first would give).
  await page.goto('dashboard/bets/new/');
  await page.getByRole('textbox', { name: 'Time' }).fill('5:05');
  await page.getByRole('textbox', { name: 'Horse' }).fill('Rounding Regression');
  await page.getByRole('textbox', { name: 'Stake per bet' }).fill('8');
  await page.getByRole('button', { name: 'Save bet' }).click();
  await expect(page.getByText(/Saved: £8(\.00)? Single for £8\.00/)).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Enter returns' }).click();
  const row = page
    .locator('div', { has: page.getByText('Rounding Regression') })
    .filter({ has: page.getByLabel('Returned') })
    .last();
  await row.getByLabel('Returned').fill('257.08');
  await row.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row.getByText(/£249\.08/)).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByText('32.13× the stake')).toBeVisible();
});

test('the admin view shows the admin pages, read-only', async ({ page }) => {
  await page.goto('dashboard/');
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.goto('dashboard/admin/users/');
  await expect(page.getByRole('main')).toContainText('Demo Admin');
  await page.goto('dashboard/admin/competitions/1/');
  await expect(page.getByRole('main')).toContainText('Demo Festival');
  await page.goto('dashboard/admin/audit/');
  await expect(page.getByRole('main')).toContainText('Bet entered');
});

test('deep links to a bet load on a hard refresh, and an unknown page shows the 404 page', async ({ page }) => {
  await page.goto('dashboard/bets/5/');
  await expect(page.getByRole('main')).toContainText('Horses');
  const response = await page.goto('no-such-page/');
  expect(response?.status()).toBe(404);
  await expect(page.getByText("404: The page you are looking for isn't here")).toBeVisible();
});
