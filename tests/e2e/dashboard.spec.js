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

test('tableau de bord : budget total, dépassements et budget / reste par magasin (v2.19.0)', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { campagne_budgets: [{ campagne_id: 'c1', magasin_id: 'm1', montant: 300 }, { campagne_id: 'c1', magasin_id: 'm3', montant: 5000 }] } });
  await page.goto('/dashboard-campagnes.html');
  await expect(page.locator('#kpis')).toContainText('Budget total'); await expect(page.locator('#kpis')).toContainText('Dépassements de budget');
  await expect(page.locator('th.bud-col').first()).toBeVisible(); await expect(page.locator('#b-mags tr.row-over')).toHaveCount(1);
});
