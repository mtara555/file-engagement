const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

test('dashboard campagnes : KPI et tableau comparatif reliés aux campagnes', async ({ page }) => {
  await setup(page, { role: 'controleur' }); await page.goto('/dashboard-campagnes.html');
  await expect(page.locator('#kpis')).toContainText('2 / 4'); await expect(page.locator('#kpis')).toContainText('50 %');
  await expect(page.locator('#b-camps')).toContainText('RDC2027'); await expect(page.locator('#b-mags tr')).toHaveCount(4);
  await page.selectOption('#f-st', 'brouillon'); await expect(page.locator('#b-mags tr')).toHaveCount(1);
});

test('dashboard campagnes : réservé aux rôles globaux', async ({ page }) => {
  await setup(page, { role: 'magasin' }); await page.goto('/dashboard-campagnes.html'); await expect(page).toHaveURL(/engagement\.html$/);
});
