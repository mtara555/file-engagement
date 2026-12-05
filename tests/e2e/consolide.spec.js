const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { setup } = require('./helpers');

test('consolidé : KPI, suivi par magasin, filtre région', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html');
  await expect(page.locator('#kpis')).toContainText('2 / 4'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await page.selectOption('#f-reg', '1'); await expect(page.locator('#b-suivi tr')).toHaveCount(2); await expect(page.locator('#kpis')).toContainText('1 / 2');
});

test('rapport PDF : téléchargement d\'un PDF multi-pages avec graphiques (T3.2)', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#b-pdf')]);
  expect(dl.suggestedFilename()).toMatch(/^Rapport_Engagements_RDC2027_\d{4}-\d{2}-\d{2}\.pdf$/);
  const f = await dl.path(), buf = fs.readFileSync(f); expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(buf.length).toBeGreaterThan(30000);                       // graphiques PNG embarqués
  expect((buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length).toBeGreaterThanOrEqual(4);
  if (process.env.KEEP_PDF) fs.copyFileSync(f, process.env.KEEP_PDF);
});

test('rapport PDF : message clair s\'il n\'y a aucun engagement validé', async ({ page }) => {
  await setup(page, { role: 'admin', data: { campagne_engagements: [], campagne_lignes: [] } }); await page.goto('/consolide.html');
  await page.click('#b-pdf'); await expect(page.locator('#toast')).toContainText('Aucun engagement validé');
});
