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

test('transfert Budget : plusieurs engagements (un par fournisseur) annoncés à l\'acheteur qui valide', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { rpc: { transferer_engagement_budget: { body: '3' } }, campagne_engagements: [{ id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e4', article_id: 'a0', colis: 2 }] } });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html?camp=c1&mag=m4'); await expect(page.locator('input.q')).toHaveCount(6);
  await page.click('#b-approve');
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

test('campagne : le rayon est obligatoire, enregistré avec la campagne et repris par les articles sans rayon (une maquette = un rayon)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1);
  await expect(page.locator('#camp-body')).toContainText('Papeterie');
  await page.evaluate(() => openCamp('c1')); await expect(page.locator('#c-ray')).toHaveValue('1');
  await page.selectOption('#c-ray', ''); await page.evaluate(() => saveCamp());
  await expect(page.locator('#toast')).toContainText('Choisissez le rayon');
  expect(calls.some(c => c.method === 'PATCH' && c.table === 'campagnes')).toBeFalsy();
  await page.selectOption('#c-ray', '2'); await page.evaluate(() => saveCamp());
  await expect.poll(() => calls.find(c => c.method === 'PATCH' && c.table === 'campagnes')?.body.rayon_id).toBe('2');
  await expect.poll(() => calls.some(c => c.method === 'PATCH' && c.table === 'campagne_articles' && c.query.includes('rayon_id=is.null'))).toBeTruthy();
});

test('import d\'une maquette : l\'univers est obligatoire, appliqué aux articles, et prévient si des articles changent d\'univers (v2.15.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1'));
  await expect(page.locator('#art-body tr')).toHaveCount(6);
  await expect(page.locator('#univ-sum')).toContainText('2 univers');
  await page.selectOption('#f-univ', 'Salon et séjour'); await expect(page.locator('#art-body tr')).toHaveCount(3);
  await page.selectOption('#f-univ', '');
  const art = cle => ({ cle, gencode: cle, code_interne: 'CI' + cle, designation: 'ARTICLE ' + cle, dep: null, ub: 'UB1', etat: null, colisage: 6, pa_ht: 2, ordre: 1, fou_nom: null });
  const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  // 1) sans univers : refusé
  await page.evaluate(a => { pending = { sheet: 'RDC 2027', blocks: [], articles: [a] }; $('imp-univ').value = ''; confirmImport(); }, art('9990001'));
  await expect(page.locator('#toast')).toContainText('Indiquez l\'univers');
  expect(calls.some(c => c.method === 'POST' && c.table === 'campagne_articles')).toBeFalsy();
  // 2) avec univers : les articles portent l'univers
  await page.evaluate(a => { pending = { sheet: 'RDC 2027', blocks: [], articles: [a] }; $('imp-univ').value = 'Anniversaire'; confirmImport(); }, art('9990001'));
  await expect.poll(() => calls.find(c => c.method === 'POST' && c.table === 'campagne_articles')?.body?.[0]?.univers).toBe('Anniversaire');
  // 3) article déjà présent dans un autre univers : confirmation avant déplacement
  await page.evaluate(a => { pending = { sheet: 'RDC 2027', blocks: [], articles: [a] }; $('imp-univ').value = 'Anniversaire'; confirmImport(); }, art('366525780'));
  await expect.poll(() => dialogs.some(m => m.includes('déjà dans un autre univers') && m.includes('Anniversaire'))).toBeTruthy();
});

test('import du modèle MODELE_IMPORTATION_ENGAGEMENT.xlsx : colonnes UB/REF/GENCODE/DEP-BOMBE/FOURNISSEURS/DESIGNATION/PCB/PA HT (v2.16.0)', async ({ page }) => {
  const XLSX = require('xlsx');
  const aoa = [['UB', 'PHOTO', 'REF', 'GENCODE', 'DEP/BOMBE', 'FOURNISSEURS', 'DESIGNATION', 'PCB', 'PA HT', 'PV', '%MGE', 'PV PROMO', 'N %MGE S/PVP'],
    ['BUREAU', null, 'REF1', 3665257809991, 'dep1', 'BIC', 'BUREAU ANGLE', 6, '12,5', 99, 0.3, 89, 0.2],
    ['BUREAU', null, 'REF2', null, null, null, 'CHAISE SANS GENCODE', 2, 40, 120, 0.3, null, null],
    ['BUREAU', null, null, null, null, null, 'LIGNE SANS CODE', 1, 1, null, null, null, null],
    ['TOTAL', null, null, null, null, null, 'TOTAL BUREAU', null, null, null, null, null, null],
    ['SALON', null, 'REF3', 3665257809991, 'dep2', 'BIC', 'DOUBLON GENCODE', 0, null, 5, null, null, null]];
  const ws = XLSX.utils.aoa_to_sheet(aoa), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Feuil1');
  const buffer = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1'));
  page.on('dialog', d => d.accept());
  await page.setInputFiles('#xl', { name: 'MODELE_IMPORTATION_ENGAGEMENT.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
  await expect(page.locator('#imp-info')).toContainText('3 articles détectés');
  await page.fill('#imp-univ', 'Univers bureau'); await page.click('#imp-go');
  await expect.poll(() => calls.some(c => c.method === 'POST' && c.table === 'campagne_articles')).toBeTruthy();
  const rows = calls.find(c => c.method === 'POST' && c.table === 'campagne_articles').body;
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ cle: '3665257809991', gencode: '3665257809991', code_interne: 'REF1', designation: 'BUREAU ANGLE', dep: 'DEP1', ub: 'BUREAU', colisage: 6, pa_ht: 12.5, univers: 'Univers bureau', rayon_id: 1, pv: 99, mge: 30, pv_promo: 89, mge_nette: 20 });   // 0,3 -> 30 % ; 0,2 -> 20 %
  expect(rows[1]).toMatchObject({ cle: 'CIREF2', gencode: null, code_interne: 'REF2', colisage: 2, pa_ht: 40, pv: 120, mge: 30, pv_promo: null, mge_nette: null });
  expect(rows[2].cle).toMatch(/^3665257809991#/); expect(rows[2].colisage).toBe(1);   // doublon de gencode conservé, PCB 0 -> 1
  expect(rows.some(r => 'fou_nom' in r)).toBeFalsy();
});

test('fiche article : PV, %MGE, PV PROMO, N %MGE saisis à la main et enregistrés (v2.17.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1'));
  await expect(page.locator('#art-body tr').first()).toContainText('100,00');   // PV affiché dans la liste
  await page.evaluate(() => openArt('a0'));
  await expect(page.locator('#a-pv')).toHaveValue('100'); await expect(page.locator('#a-mge')).toHaveValue('30'); await expect(page.locator('#a-nmge')).toHaveValue('20.5');
  await page.fill('#a-pv', '149.9'); await page.fill('#a-mge', '32.5'); await page.fill('#a-pvp', '129.9'); await page.fill('#a-nmge', '18');
  await page.evaluate(() => saveArt());
  await expect.poll(() => calls.find(c => c.method === 'PATCH' && c.table === 'campagne_articles' && 'pv' in (c.body || {}))?.body).toMatchObject({ pv: 149.9, mge: 32.5, pv_promo: 129.9, mge_nette: 18 });
});

test('limites métier : 12 univers par campagne et 500 articles par univers (v2.18.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1'));
  page.on('dialog', d => d.accept());
  const art = i => ({ cle: 'N' + i, gencode: 'N' + i, code_interne: null, designation: 'NEW ' + i, dep: null, ub: null, etat: null, colisage: 1, pa_ht: 1, ordre: i, fou_nom: null });
  // 501 articles dans un univers : refusé
  await page.evaluate(a => { pending = { sheet: 'S', blocks: [], articles: a }; $('imp-univ').value = 'Univers X'; confirmImport(); }, Array.from({ length: 501 }, (_, i) => art(i)));
  await expect(page.locator('#toast')).toContainText('Maximum 500 articles par univers');
  // 500 articles : accepté
  await page.evaluate(a => { pending = { sheet: 'S', blocks: [], articles: a }; $('imp-univ').value = 'Univers X'; confirmImport(); }, Array.from({ length: 500 }, (_, i) => art(i)));
  await expect.poll(() => calls.filter(c => c.method === 'POST' && c.table === 'campagne_articles').length).toBeGreaterThan(0);
  // 13e univers : refusé (la campagne en compte déjà 2 : bureau, salon ; on simule 11 autres)
  await expect(page.locator('#toast')).toContainText('500 articles importés'); await page.waitForFunction(() => arts.length >= 500);
  await page.evaluate(() => { for (let i = 0; i < 10; i++) arts.push({ id: 'z' + i, cle: 'Z' + i, univers: 'Autre ' + i, actif: true }); });
  await page.evaluate(a => { pending = { sheet: 'S', blocks: [], articles: a }; $('imp-univ').value = 'Univers de trop'; confirmImport(); }, [art(9999)]);
  await expect(page.locator('#toast')).toContainText('Maximum 12 univers');
});

test('utilisateurs : rayon du compte (manager de rayon) enregistré avec le profil (v2.18.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin', data: { profiles: [{ id: 'u-admin', role: 'admin', nom: 'ADMIN', prenom: 'Test', email: 'a@t.ma', magasin_id: null, magasin: null, actif: true },
    { id: 'u-mag', role: 'consultation', nom: 'MGR', prenom: 'Rayon', email: 'm@t.ma', magasin_id: 'm2', rayon_id: null, actif: true }] } });
  await page.goto('/dashboard.html');
  await page.evaluate(() => loadUsers()); await expect.poll(() => page.evaluate(() => rayonOk && allUsers.length)).toBe(2);
  await page.evaluate(() => openModalUser('u-mag'));
  await expect(page.locator('#u-rayon-row')).toBeVisible();
  await expect(page.locator('#u-rayon option')).toHaveCount(3); await expect(page.locator('#u-rayon')).toContainText('Papeterie'); await expect(page.locator('#u-rayon')).toContainText('Jouets');
  await page.selectOption('#u-rayon', '2'); await page.evaluate(() => saveUser());
  await expect.poll(() => calls.find(c => c.method === 'PATCH' && c.table === 'profiles')?.body).toMatchObject({ role: 'consultation', magasin_id: 'm2', rayon_id: '2' });
});
