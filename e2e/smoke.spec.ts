import { expect, test } from '@playwright/test';

test('app loads under /trka-reci/ and #app is visible', async ({ page }) => {
  const response = await page.goto('./');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr-Latn-RS');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.getByTestId('app-shell')).toBeVisible();
});

test('built assets are served with the /trka-reci/ prefix', async ({ page }) => {
  await page.goto('./');
  const scriptSrc = await page.locator('script[type="module"]').first().getAttribute('src');
  expect(scriptSrc).toMatch(/^\/trka-reci\/assets\//);
  const stylesheetHrefs = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((l) => l.getAttribute('href')));
  for (const href of stylesheetHrefs) {
    expect(href).toMatch(/^\/trka-reci\/assets\//);
  }
});
