const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');
const { plus } = require('./fixtures');
const qty = (page, i) => page.locator('input.q').nth(i);

test('saisie magasin : pastille « non enregistré » puis sauvegarde automatique du brouillon (T2.1 / T3.1)', async ({ page }) => {
  await page.clock.install();
  const { calls } = await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  await qty(page, 1).fill('4'); await qty(page, 1).press('Tab');
  await expect(page.locator('#dirty')).toBeVisible(); await expect(page.locator('#dirty')).toContainText('1 modification');
  await page.clock.runFor(16000);
  await expect(page.locator('#autosave')).toContainText('automatiquement');
  await expect(page.locator('#dirty')).toBeHidden();
  const up = calls.find(c => c.table === 'campagne_lignes' && c.method === 'POST');
  expect(up.body).toEqual([{ engagement_id: 'new-campagne_engagements', article_id: 'a1', colis: 4 }]);
  expect(calls.some(c => c.table === 'campagne_engagements' && c.method === 'POST')).toBeTruthy();
});

test('engagement validé : saisie verrouillée pour le magasin, aucune sauvegarde auto', async ({ page }) => {
  const { calls } = await setup(page, { role: 'magasin', data: { campagne_engagements: [{ id: 'e2', campagne_id: 'c1', magasin_id: 'm2', statut: 'engage', engage_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e2', article_id: 'a0', colis: 2 }] } });
  await page.goto('/engagement.html'); await expect(page.locator('#banner')).toContainText('Engagement validé');
  await expect(qty(page, 0)).toBeDisabled(); await expect(page.locator('#b-reopen')).toBeHidden();
  expect(calls.filter(c => c.method !== 'GET' && c.table)).toHaveLength(0);
});

test('campagne fermée : saisie bloquée pour un non-admin', async ({ page }) => {
  await setup(page, { role: 'magasin', data: { campagnes: [{ id: 'c1', code: 'RDC2027', libelle: 'Campagne ESC 2027', statut: 'ouverte', date_debut: plus(-60), date_fin: plus(-5), created_at: '2026-11-01T00:00:00Z' }] } });
  await page.goto('/engagement.html'); await expect(page.locator('input.q').first()).toBeDisabled();
});

/* fabrique : chaque test part de données neuves (les PATCH simulés modifient les objets en place) */
const soumis = () => ({ campagne_engagements: [{ id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e4', article_id: 'a0', colis: 2 }] });

test('soumission : le magasin soumet son engagement (statut « soumis »), sans choix de rayon ni transfert Budget (Phase 3)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'magasin' });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  await expect(page.locator('#b-approve')).toBeHidden(); await expect(page.locator('#b-reject')).toBeHidden();
  await qty(page, 0).fill('3'); await qty(page, 0).press('Tab');
  await page.click('#b-valid');
  await expect.poll(() => calls.some(c => c.method === 'PATCH' && c.table === 'campagne_engagements' && c.body.statut === 'soumis')).toBeTruthy();
  expect(calls.some(c => c.body?.statut === 'engage')).toBeFalsy();
  expect(calls.some(c => c.rpc === 'transferer_engagement_budget')).toBeFalsy();
  await expect(page.locator('#banner')).toContainText('en attente de validation'); await expect(qty(page, 0)).toBeDisabled();
  await expect(page.locator('#st-badge')).toContainText('Soumis');
});

test('engagement soumis : saisie verrouillée pour le magasin, ni soumission ni validation proposées', async ({ page }) => {
  await setup(page, { role: 'magasin', data: { campagne_engagements: [{ id: 'e2', campagne_id: 'c1', magasin_id: 'm2', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e2', article_id: 'a0', colis: 2 }] } });
  await page.goto('/engagement.html'); await expect(page.locator('#banner')).toContainText('en attente de validation');
  await expect(qty(page, 0)).toBeDisabled(); await expect(page.locator('#b-valid')).toBeHidden(); await expect(page.locator('#b-approve')).toBeHidden(); await expect(page.locator('#b-reopen')).toBeHidden();
});

test('engagement rejeté : motif affiché, saisie rouverte, le magasin peut resoumettre', async ({ page }) => {
  const { calls } = await setup(page, { role: 'magasin', data: { campagne_engagements: [{ id: 'e2', campagne_id: 'c1', magasin_id: 'm2', statut: 'rejete', motif_rejet: 'Quantités trop élevées' }], campagne_lignes: [{ engagement_id: 'e2', article_id: 'a0', colis: 2 }] } });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html'); await expect(page.locator('#banner')).toContainText('Quantités trop élevées');
  await expect(qty(page, 0)).toBeEnabled(); await expect(page.locator('#b-valid')).toBeVisible();
  await page.click('#b-valid');
  await expect.poll(() => calls.some(c => c.method === 'PATCH' && c.table === 'campagne_engagements' && c.body.statut === 'soumis')).toBeTruthy();
});

test('acheteur de rayon (administrateur de son rayon) : consulte un engagement soumis, peut le rouvrir, le valide (rayon de la campagne, sans le redemander, puis transfert Budget)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'acheteur', data: { ...soumis(), rpc: { transferer_engagement_budget: { body: 'budget-1' } } } });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html?camp=c1&mag=m4'); await expect(page.locator('input.q')).toHaveCount(6);
  await expect(page.locator('#banner')).toContainText('à valider ou à rejeter');
  await expect(page.locator('#b-reopen')).toBeVisible();   // acheteur de rayon = administrateur de son rayon (v2.20.0)
  await expect(page.locator('#s-camp option:checked')).toContainText('rayon Papeterie');
  await page.click('#b-approve');
  await expect.poll(() => calls.find(c => c.rpc === 'transferer_engagement_budget')?.body).toEqual({ p_engagement_id: 'e4', p_rayon_id: '1' });
  await expect(page.locator('#mr-sel')).toHaveCount(0);   // le rayon n'est pas redemandé
  expect(calls.some(c => c.method === 'PATCH' && c.table === 'campagne_engagements' && c.body.statut === 'engage')).toBeTruthy();
});

test('acheteur : le rejet exige un motif (5 caractères), puis est transmis avec l\'engagement', async ({ page }) => {
  const { calls } = await setup(page, { role: 'acheteur', data: soumis() });
  let reponse = 'abc'; page.on('dialog', d => d.type() === 'prompt' ? d.accept(reponse) : d.accept());
  await page.goto('/engagement.html?camp=c1&mag=m4'); await expect(page.locator('input.q')).toHaveCount(6);
  await page.click('#b-reject'); await expect(page.locator('#toast')).toContainText('Motif obligatoire');
  expect(calls.some(c => c.method === 'PATCH')).toBeFalsy();
  reponse = 'Prix à revoir avec le fournisseur'; await page.click('#b-reject');
  await expect.poll(() => calls.find(c => c.method === 'PATCH' && c.table === 'campagne_engagements')?.body).toEqual({ statut: 'rejete', motif_rejet: 'Prix à revoir avec le fournisseur' });
});

test('campagne ancienne sans rayon : le rayon est demandé à la validation (repli)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'acheteur', data: { ...soumis(), campagnes: [{ id: 'c1', code: 'RDC2027', libelle: 'Campagne ESC 2027', statut: 'ouverte', date_debut: plus(-30), date_fin: plus(30), created_at: '2026-11-01T00:00:00Z' }], rpc: { transferer_engagement_budget: { body: 'budget-1' } } } });
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html?camp=c1&mag=m4'); await expect(page.locator('input.q')).toHaveCount(6);
  await page.click('#b-approve'); await page.selectOption('#mr-sel', '2'); await page.click('#mr-ok');
  await expect.poll(() => calls.find(c => c.rpc === 'transferer_engagement_budget')?.body).toEqual({ p_engagement_id: 'e4', p_rayon_id: '2' });
});

test('contrôleur : pas d\'écran de validation (redirigé vers le consolidé, lecture seule)', async ({ page }) => {
  await setup(page, { role: 'controleur', data: soumis() });
  await page.goto('/engagement.html'); await expect(page).toHaveURL(/consolide\.html/);
  await expect(page.locator('#b-suivi tr').first()).toBeVisible();
  await expect(page.locator('#b-suivi button')).toHaveCount(0); await expect(page.locator('#b-suivi a')).toHaveCount(0);
});

test('directeur : consulte les engagements de SON magasin, en lecture seule (aucune saisie, aucun bouton d\'action)', async ({ page }) => {
  await setup(page, { role: 'directeur', data: soumis() });
  await page.goto('/engagement.html'); await expect(page).toHaveURL(/engagement\.html/);
  await expect(page.locator('input.q').first()).toBeDisabled();
  for (const b of ['#b-save', '#b-valid', '#b-approve', '#b-reject', '#b-reopen']) await expect(page.locator(b)).toBeHidden();
  await expect(page.locator('#banner')).toContainText('Consultation (directeur)');
  await expect(page.locator('#s-mag')).toBeHidden();   // pas de choix de magasin : le sien uniquement
});

test('manager de rayon : sans rayon ou sans campagne de son rayon, message clair (accès refusé par défaut)', async ({ page }) => {
  const mag = rayon_id => ({ id: 'u-mag', role: 'magasin', nom: 'TARABET', prenom: 'Mohamed', magasin_id: 'm2', rayon_id, magasin: { id: 'm2', nom: 'Marjane Tanger 09', code: 'TNG09' } });
  await setup(page, { role: 'magasin', data: { campagnes: [], profiles: [mag(null)] } });
  await page.goto('/engagement.html'); await expect(page.locator('#banner')).toContainText('aucun rayon');
  await setup(page, { role: 'magasin', data: { campagnes: [], profiles: [mag(2)] } });
  await page.goto('/engagement.html'); await expect(page.locator('#banner')).toContainText('pour votre rayon');
});

test('grosse campagne : onglets par univers, un univers à la fois, 500 articles affichés en entier (12 univers max)', async ({ page }) => {
  const arts = []; const noms = Array.from({ length: 12 }, (_, i) => 'Univers ' + (i + 1));
  noms.forEach((u, k) => { for (let i = 0; i < (k === 0 ? 500 : 20); i++) arts.push({ id: 'g' + k + '_' + i, campagne_id: 'c1', cle: 'K' + k + '_' + i, gencode: 'K' + k + '_' + i, code_interne: 'C', designation: 'ART ' + k + '-' + i, ub: 'UB', colisage: 6, pa_ht: 2, actif: true, ordre: arts.length, rayon_id: 1, univers: u }); });
  await setup(page, { role: 'magasin', data: { campagne_articles: arts, campagne_engagements: [], campagne_lignes: [] } });
  await page.goto('/engagement.html');
  await expect(page.locator('.utab')).toHaveCount(13);                       // Tous + 12 univers
  await expect(page.locator('.utab.on')).toContainText('Univers 1');        // > 300 articles : premier univers par défaut
  await expect(page.locator('input.q')).toHaveCount(500);                    // 500 articles affichés en entier, sans « 300 premières lignes »
  await expect(page.locator('#body')).not.toContainText('premières lignes');
  await page.click('.utab:has-text("Univers 12")'); await expect(page.locator('input.q')).toHaveCount(20);
  await page.click('.utab:has-text("Tous")'); await expect(page.locator('#body')).toContainText('300 premières lignes');
});

test('réouverture : réservée à l\'admin, motif obligatoire transmis au serveur (T2.5)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('erreur de saisie magasin') : d.accept());
  await page.goto('/engagement.html'); await page.selectOption('#s-mag', 'm1');
  await expect(page.locator('#b-reopen')).toBeVisible(); await page.click('#b-reopen');
  await expect.poll(() => calls.find(c => c.rpc === 'rouvrir_engagement')?.body).toEqual({ p_id: 'e1', p_motif: 'erreur de saisie magasin' });
});

test('recherche plein texte multi-mots et filtres (T3.5)', async ({ page }) => {
  await setup(page, { role: 'magasin' }); await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  await page.fill('#q', 'bleu stylo'); await expect(page.locator('input.q')).toHaveCount(1);
  await page.fill('#q', 'ÉCOLE trousse'); await expect(page.locator('input.q')).toHaveCount(1);
  await page.fill('#q', ''); await page.selectOption('#f-img', '1'); await expect(page.locator('input.q')).toHaveCount(1);
  await page.selectOption('#f-img', '0'); await expect(page.locator('input.q')).toHaveCount(5);
});

test('univers : les articles sont regroupés par univers, avec avancement par univers et filtre (v2.15.0)', async ({ page }) => {
  await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  const heads = page.locator('tr.univ-h');
  await expect(heads).toHaveCount(2);
  await expect(heads.nth(0)).toContainText('Univers bureau'); await expect(heads.nth(0)).toContainText('0 / 3 saisis');
  await expect(heads.nth(1)).toContainText('Salon et séjour');
  await qty(page, 0).fill('2'); await qty(page, 0).dispatchEvent('change');
  await expect(heads.nth(0)).toContainText('1 / 3 saisis'); await expect(heads.nth(0)).toContainText('2 colis');
  await expect(heads.nth(1)).toContainText('0 / 3 saisis');
  await page.click('.utab:has-text("Salon et séjour")');
  await expect(page.locator('tr.univ-h')).toHaveCount(1); await expect(page.locator('input.q')).toHaveCount(3);
});

test('PV, %MGE, PV PROMO, N %MGE : affichés sur l\'écran de saisie et dans l\'export Excel (v2.17.0)', async ({ page }) => {
  await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  const heads = page.locator('thead th');
  await expect(heads.filter({ hasText: 'PV (DH)' })).toBeVisible(); await expect(heads.filter({ hasText: '%MGE' }).first()).toBeVisible();
  const row = page.locator('#body tr', { has: page.locator('input.q') }).first();
  await expect(row).toContainText('100,00'); await expect(row).toContainText('30,0 %'); await expect(row).toContainText('20,5 %');
  const row1 = page.locator('#body tr', { has: page.locator('input.q') }).nth(1);
  await expect(row1).toContainText('91,00');   // PV PROMO de l'article n°2
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export / modèle Excel")')]);
  expect(dl.suggestedFilename()).toMatch(/^ENGAGEMENT_RDC2027_.*\.xlsx$/);
  const XLSX = require('xlsx'), fs = require('fs'), wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets.Engagement, { header: 1 });
  const h = aoa.find(r => r && r.includes('PA HT (DH)'));
  expect(h).toEqual(expect.arrayContaining(['PV (DH)', '%MGE', 'PV PROMO (DH)', 'N %MGE S/PVP']));
  const d = aoa[aoa.indexOf(h) + 1]; expect(d[h.indexOf('PV (DH)')]).toBe(100); expect(d[h.indexOf('%MGE')]).toBe(30);
});

test('budget par campagne et magasin : barre budget / engagé / reste, alerte de dépassement visible, soumission autorisée (v2.19.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'magasin' });   // magasin m2, budget de la campagne : 100 DH
  const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  const bar = page.locator('#bud-bar');
  await expect(bar).toContainText('Budget de la campagne'); await expect(bar).toContainText('100,00 DH'); await expect(bar).toContainText('Reste'); await expect(bar).not.toHaveClass(/over/);
  await qty(page, 0).fill('50'); await qty(page, 0).press('Tab');
  await expect(bar).toHaveClass(/over/); await expect(bar).toContainText('Dépassement'); await expect(bar).toContainText('vous pouvez tout de même soumettre');
  await page.click('#b-valid');
  await expect.poll(() => calls.some(c => c.method === 'PATCH' && c.table === 'campagne_engagements' && c.body.statut === 'soumis')).toBeTruthy();   // soumission autorisée
  expect(dialogs.some(m => m.includes('DÉPASSEMENT DE BUDGET') && m.includes('100,00'))).toBeTruthy();                                         // mais alerte affichée
});

test('budget non défini pour le magasin : information discrète, aucune alerte', async ({ page }) => {
  await setup(page, { role: 'magasin', data: { campagne_budgets: [] } });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  await expect(page.locator('#bud-bar')).toContainText('non défini'); await expect(page.locator('#bud-bar')).not.toHaveClass(/over/);
  await qty(page, 0).fill('50'); await qty(page, 0).press('Tab'); await expect(page.locator('#bud-bar')).not.toHaveClass(/over/);
});

test('expert de zone : ne voit que les magasins de SA zone et valide / rejette dans son périmètre (v2.20.0)', async ({ page }) => {
  const { calls } = await setup(page, { role: 'expert_zone', data: soumis() });   // zone Nord : m1, m2 ; m4 (Centre) hors périmètre
  await page.goto('/engagement.html'); await expect(page).toHaveURL(/engagement\.html/);
  await expect(page.locator('#s-mag option')).toHaveText(['Marjane Tanger 08', 'Marjane Tanger 09']);   // zone Nord uniquement
  await expect(page.locator('#topbar')).toContainText('Campagnes & articles'); await expect(page.locator('#topbar')).toContainText('Consolidé');
  await expect(page.locator('#topbar')).not.toContainText('Images en lot'); await expect(page.locator('#topbar')).not.toContainText('Régions & rayons');
});

test('acheteur de rayon : administre les campagnes de SON rayon (rayon imposé, pas de suppression de campagne)', async ({ page }) => {
  await setup(page, { role: 'acheteur' });
  await page.goto('/campagnes.html'); await expect(page).toHaveURL(/campagnes\.html/);
  await expect(page.locator('#camp-body tr')).toHaveCount(1);
  await expect(page.locator('#camp-body button[title*="Supprimer"]')).toHaveCount(0);            // suppression : administrateur seulement
  await page.evaluate(() => openCamp()); await expect(page.locator('#c-ray')).toBeDisabled(); await expect(page.locator('#c-ray')).toHaveValue('1');   // son rayon, non modifiable
});

test('administrateur : peut supprimer une campagne, choisit librement le rayon', async ({ page }) => {
  await setup(page, { role: 'admin' });
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1);
  await expect(page.locator('#camp-body button[title*="Supprimer"]')).toHaveCount(1);
  await page.evaluate(() => openCamp()); await expect(page.locator('#c-ray')).toBeEnabled();
});

test('manager de rayon, directeur et contrôleur : pas d\'administration des campagnes', async ({ page }) => {
  for (const role of ['magasin', 'directeur', 'controleur']) {
    await setup(page, { role }); await page.goto('/campagnes.html'); await expect(page).not.toHaveURL(/campagnes\.html/);
  }
});
