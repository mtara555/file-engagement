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
  await expect(page.locator('#b-suivi button', { hasText: 'Rouvrir' })).toHaveCount(1);   // acheteur de rayon = administrateur de son rayon (v2.20.0)
});

test('consolidé : le contrôleur et le directeur voient le suivi sans aucune action (lecture seule)', async ({ page }) => {
  for (const role of ['controleur', 'directeur']) {
    await setup(page, { role, data: { campagne_engagements: [{ id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e4', article_id: 'a0', colis: 2 }] } });
    await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr').first()).toBeVisible();
    for (const b of ['Valider', 'Rejeter', 'Rouvrir']) await expect(page.locator('#b-suivi button', { hasText: b })).toHaveCount(0);
  }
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


const bud = (extra = []) => ({ campagne_budgets: [{ campagne_id: 'c1', magasin_id: 'm1', montant: 300 }, { campagne_id: 'c1', magasin_id: 'm3', montant: 5000 }, { campagne_id: 'c1', magasin_id: 'm4', montant: 1000 }, ...extra] });

test('budgets par magasin : colonnes, KPI et alerte de dépassement dans le consolidé (v2.19.0)', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: bud() }); await page.goto('/consolide.html');
  await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await expect(page.locator('th.bud-col').first()).toBeVisible();
  await expect(page.locator('#kpis')).toContainText('Budget total');
  await expect(page.locator('#kpis .kpi.alert')).toContainText('Dépassements de budget');
  await expect(page.locator('tr.row-over')).toHaveCount(1);                       // TNG08 : 348 DH engagés pour 300 DH de budget
  await expect(page.locator('tr.row-over')).toContainText('TNG08'); await expect(page.locator('tr.row-over')).toContainText('⚠');
});

test('budgets par magasin : l\'acheteur saisit, applique à tous, supprime, importe un fichier Excel (v2.19.0)', async ({ page }) => {
  const XLSX = require('xlsx');
  const { calls } = await setup(page, { role: 'acheteur', data: bud() }); await page.goto('/consolide.html');
  await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await page.click('#tab-bud'); await expect(page.locator('.bud-in')).toHaveCount(4);
  await expect(page.locator('.bud-in').nth(0)).toHaveValue('300'); await expect(page.locator('.bud-in').nth(1)).toHaveValue('');
  // même budget pour tous + enregistrement (upsert)
  await page.fill('#bud-all', '2500'); await page.click('text=Appliquer à tous'); await expect(page.locator('.bud-in').nth(1)).toHaveValue('2500');
  await page.click('text=Enregistrer les budgets');
  await expect.poll(() => (calls.find(c => c.method === 'POST' && c.table === 'campagne_budgets') || {}).body?.length).toBe(4);
  const up = calls.find(c => c.method === 'POST' && c.table === 'campagne_budgets').body;
  expect(up.every(r => r.campagne_id === 'c1' && r.montant === 2500)).toBeTruthy(); expect(calls.find(c => c.method === 'POST' && c.table === 'campagne_budgets').query).toContain('on_conflict=campagne_id');
  await expect(page.locator('.bud-in').nth(0)).toHaveValue('300');   // rechargement terminé (le mock conserve la première valeur) avant l'import
  // import Excel : codes de magasin (insensible à la casse), magasin inconnu signalé
  const ws = XLSX.utils.aoa_to_sheet([['CODE', 'MAGASIN', 'BUDGET (DH)'], ['TNG08', 'x', 7000], ['cas02', 'y', '8 000,50'], ['XXX99', 'z', 1]]), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Budgets');
  await page.setInputFiles('#bud-xl', { name: 'BUDGETS.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })) });
  await expect(page.locator('.bud-in').nth(0)).toHaveValue('7000'); await expect(page.locator('.bud-in').nth(3)).toHaveValue('8000.5');
  await expect(page.locator('#toast')).toContainText('inconnu');
});

test('budgets par magasin : vider un montant supprime le budget ; contrôleur et directeur : onglet absent (lecture seule)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin', data: bud() }); await page.goto('/consolide.html');
  await expect(page.locator('#b-suivi tr')).toHaveCount(4); await page.click('#tab-bud');
  await page.fill('.bud-in >> nth=0', ''); await page.click('text=Enregistrer les budgets');
  await expect.poll(() => calls.some(c => c.method === 'DELETE' && c.table === 'campagne_budgets')).toBeTruthy();
  const p2 = await page.context().newPage(); await setup(p2, { role: 'controleur', data: bud() }); await p2.goto('/consolide.html');
  await expect(p2.locator('#b-suivi tr')).toHaveCount(4); await expect(p2.locator('#tab-bud')).toBeHidden(); await expect(p2.locator('th.bud-col').first()).toBeVisible();
});
