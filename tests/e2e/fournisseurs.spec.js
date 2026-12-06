const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

test('articles de campagne : fournisseur affiché par article et attribution en masse aux articles filtrés (v2.10)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1'));
  await expect(page.locator('#art-body tr')).toHaveCount(6);
  await expect(page.locator('#art-card th', { hasText: 'Fournisseur' })).toBeVisible();
  await expect(page.locator('#art-body tr').first()).toContainText('BIC');
  await page.fill('#q', 'papier'); await expect(page.locator('#art-body tr')).toHaveCount(3);          // UB « TOTAL PAPIER »
  page.on('dialog', d => d.accept());
  await page.selectOption('#bulk-fou', 'f2'); await page.click('#b-fou');
  await expect.poll(() => calls.filter(c => c.method === 'PATCH' && c.table === 'campagne_articles').map(c => c.body)).toEqual([{ fournisseur_id: 'f2' }]);
  expect(decodeURIComponent(calls.find(c => c.method === 'PATCH').query)).toMatch(/id=in\.\(a3,a4,a5\)/);
});

test('fiche article : choix du fournisseur enregistré avec l\'article', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1')); await expect(page.locator('#art-body tr')).toHaveCount(6);
  await page.evaluate(() => openArt('a5')); await page.selectOption('#a-fou', 'f1'); await page.click('#m-art button:has-text("Enregistrer")');
  await expect.poll(() => calls.find(c => c.method === 'PATCH' && c.table === 'campagne_articles' && c.body.fournisseur_id)?.body.fournisseur_id).toBe('f1');
});

test('transfert Budget : plusieurs engagements (un par fournisseur) annoncés à l\'utilisateur', async ({ page }) => {
  await setup(page, { role: 'magasin', data: { rpc: { transferer_engagement_budget: { body: '3' } } } });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  await page.locator('input.q').first().fill('3'); await page.locator('input.q').first().press('Tab');
  await page.click('#b-valid'); await page.selectOption('#mr-sel', '1'); await page.click('#mr-ok');
  await expect(page.locator('#toast')).toContainText('3 engagements (un par fournisseur)');
});

test('colonne FOURNISSEUR optionnelle du fichier Excel : lue sans être envoyée à la base', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/campagnes.html');
  const r = await page.evaluate(async () => {
    const aoa = [[], ['GENCODE 2027', 'GENCODE 2026', 'CODE INTERNE 2026', 'DEP', 'LIBELLE ARTICLES', 'UB', 'COMMENTAIRE', 'ETAT', 'COLISAGE', 'PA HT', 'FOURNISSEUR'], ['123', null, 'C1', 'D', 'ARTICLE X', 'UB1', null, 'A', 6, 2.5, 'BIC']];
    const ws = XLSX.utils.aoa_to_sheet(aoa), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'RDC 2027');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }); const p = await parseRDC(new File([buf], 'x.xlsx')); return p.articles[0];
  });
  expect(r.fou_nom).toBe('BIC'); expect(r.designation).toBe('ARTICLE X');
});
