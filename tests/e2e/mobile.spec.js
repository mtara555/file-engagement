const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test('smartphone : saisie en fiches, sans débordement horizontal (v2.4)', async ({ page }) => {
  await setup(page, { role: 'magasin' }); await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  expect(await noOverflow(page)).toBeTruthy();
  expect(await page.locator('table.cards tbody tr').first().evaluate(e => getComputedStyle(e).display)).toBe('grid');
  expect(await page.locator('table.cards thead').evaluate(e => getComputedStyle(e).display)).toBe('none');
  const f = await page.locator('input.q').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)); expect(f).toBeGreaterThanOrEqual(16);
  await expect(page.locator('#b-save')).toBeVisible();
  if (process.env.SHOTS) { await page.locator('table.cards').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOTS + '/mobile-engagement.png' }); }
});

test('smartphone : consolidé et dashboard sans débordement', async ({ page }) => {
  await setup(page, { role: 'admin' });
  for (const p of ['consolide.html', 'dashboard-campagnes.html', 'images.html']) { await page.goto('/' + p); await page.waitForTimeout(400); expect(await noOverflow(page), p).toBeTruthy(); }
});

test('smartphone : PV et marges sur une ligne compacte, sans débordement ni décalage de la saisie (v2.17.0)', async ({ page }) => {
  await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  const compact = page.locator('td.pv-m').first();
  await expect(compact).toBeVisible(); await expect(compact).toContainText('PV 100,00'); await expect(compact).toContainText('%MGE 30,0 %');
  await expect(page.locator('input.q').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
});
