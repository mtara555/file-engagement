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

test('consolidé : l\'acheteur voit « Valider / Rejeter » sur un engagement soumis, filtre par statut (Phase 3)', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { campagne_engagements: [{ id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e4', article_id: 'a0', colis: 2 }] } });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr').first()).toBeVisible();
  await page.selectOption('#f-st', 'soumis'); await expect(page.locator('#b-suivi tr')).toHaveCount(1);
  await expect(page.locator('#b-suivi')).toContainText('Soumis');
  await expect(page.locator('#b-suivi button', { hasText: 'Valider' })).toBeVisible(); await expect(page.locator('#b-suivi button', { hasText: 'Rejeter' })).toBeVisible();
  await expect(page.locator('#b-suivi button', { hasText: 'Rouvrir' })).toHaveCount(0);
});

test('consolidé : l\'admin peut rouvrir un engagement soumis ou validé', async ({ page }) => {
  await setup(page, { role: 'admin', data: { campagne_engagements: [{ id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis' }, { id: 'e1', campagne_id: 'c1', magasin_id: 'm1', statut: 'engage', engage_le: new Date().toISOString() }], campagne_lignes: [] } });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr').first()).toBeVisible();
  await expect(page.locator('#b-suivi button', { hasText: 'Rouvrir' })).toHaveCount(2);
});

test('consolidé : filtre et colonne univers, graphique par univers (v2.15.0)', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html');
  await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await expect(page.locator('#f-univ')).toBeVisible();
  await expect(page.locator('#f-univ option')).toHaveText(['Tous les univers', 'Salon et séjour', 'Univers bureau']);
  await page.click('button[data-t="art"]');
  const total = await page.locator('#b-art tr').count();
  expect(total).toBeGreaterThan(0);
  await page.selectOption('#f-univ', 'Univers bureau');
  const rows = page.locator('#b-art tr'); const n = await rows.count();
  expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(total);
  for (let i = 0; i < n; i++) await expect(rows.nth(i)).toContainText('Univers bureau');
  await page.click('button[data-t="graph"]'); await expect(page.locator('#c-univ')).toBeVisible();
});
