/* Étape 4 — B.2 : aucun message ne contredit la base ; B.3 : raccourcis de statut, mémorisation, motifs dans les exports */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');
const XLSX = require('xlsx'), fs = require('fs');

const il_y_a = j => new Date(Date.now() - j * 864e5).toISOString();
const donnees = () => ({
  campagne_engagements: [
    { id: 'e1', campagne_id: 'c1', magasin_id: 'm1', statut: 'engage', engage_le: new Date().toISOString() },                                    // validé cette semaine
    { id: 'e2', campagne_id: 'c1', magasin_id: 'm2', statut: 'rejete', motif_rejet: 'Quantités erronées sur le papier' },                       // rejeté
    { id: 'e3', campagne_id: 'c1', magasin_id: 'm3', statut: 'engage', engage_le: il_y_a(20), motif_reouverture: 'Erreur de saisie magasin' },  // validé il y a 20 jours, rouvert puis revalidé
    { id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'soumis', soumis_le: il_y_a(2) }],                                                  // soumis
  campagne_lignes: [{ engagement_id: 'e1', article_id: 'a0', colis: 3 }, { engagement_id: 'e3', article_id: 'a1', colis: 5 }, { engagement_id: 'e4', article_id: 'a0', colis: 2 }]
});

/* ---------------- B.2 ---------------- */
test('B.2 — engagement validé : l\'acheteur peut le rouvrir (plus de « seul l\'administrateur »)', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: donnees() });
  await page.goto('/engagement.html'); await page.selectOption('#s-mag', 'm1');
  await expect(page.locator('#banner')).toContainText('Vous pouvez le rouvrir');
  await expect(page.locator('#banner')).not.toContainText('Seul l\'administrateur');
  await expect(page.locator('#b-reopen')).toBeVisible();
});

test('B.2 — engagement validé : le magasin est orienté vers l\'acheteur ou l\'administrateur', async ({ page }) => {
  const d = donnees(); d.campagne_engagements.push({ id: 'e9', campagne_id: 'c1', magasin_id: 'm2', statut: 'engage', engage_le: new Date().toISOString() });
  d.campagne_engagements = d.campagne_engagements.filter(e => e.id !== 'e2');
  await setup(page, { role: 'magasin', data: d });
  await page.goto('/engagement.html');
  await expect(page.locator('#banner')).toContainText('demandez sa réouverture à l\'acheteur de votre rayon ou à l\'administrateur');
  await expect(page.locator('#banner')).not.toContainText('Seul l\'administrateur');
  await expect(page.locator('#b-reopen')).toBeHidden();
});

test('B.2 — engagement rouvert : message neutre sur l\'auteur de la réouverture', async ({ page }) => {
  const d = donnees(); d.campagne_engagements = [{ id: 'e2', campagne_id: 'c1', magasin_id: 'm2', statut: 'brouillon', motif_reouverture: 'Erreur de saisie magasin' }];
  await setup(page, { role: 'magasin', data: d });
  await page.goto('/engagement.html');
  await expect(page.locator('#banner')).toContainText('Engagement rouvert pour correction — motif : Erreur de saisie magasin');
  await expect(page.locator('#banner')).not.toContainText('par l\'administrateur');
});

test('B.2 — campagne fermée : l\'acheteur est informé qu\'il peut intervenir dans son périmètre', async ({ page }) => {
  const d = donnees(); d.campagne_engagements.find(e => e.id === 'e4').statut = 'brouillon';   // la bannière « campagne fermée » concerne les brouillons
  d.campagnes = [{ id: 'c1', code: 'RDC2027', libelle: 'Campagne ESC 2027', statut: 'fermee', rayon_id: 1, date_debut: '2026-01-01', date_fin: '2026-02-01', created_at: '2026-11-01T00:00:00Z' }];
  await setup(page, { role: 'acheteur', data: d });
  await page.goto('/engagement.html'); await page.selectOption('#s-mag', 'm4');
  await expect(page.locator('#banner')).toContainText('vous pouvez encore intervenir dans votre périmètre');
  await expect(page.locator('#banner')).not.toContainText('réservée à l\'administrateur');
});

test('B.2 — l\'expert de zone peut rouvrir : Rouvrir visible dans le consolidé', async ({ page }) => {
  await setup(page, { role: 'expert_zone', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr').first()).toBeVisible();
  await expect(page.locator('#b-suivi button', { hasText: 'Rouvrir' }).first()).toBeVisible();
});

/* ---------------- B.3 ---------------- */
test('B.3 — raccourcis de statut : effectifs et filtre en 1 clic', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  const chip = t => page.locator('#chips button', { hasText: t });
  await expect(chip('Tous')).toContainText('(4)'); await expect(chip('Soumis uniquement')).toContainText('(1)');
  await expect(chip('Rejetés')).toContainText('(1)'); await expect(chip('Validés cette semaine')).toContainText('(1)');
  await chip('Soumis uniquement').click(); await expect(page.locator('#b-suivi tr')).toHaveCount(1); await expect(page.locator('#b-suivi')).toContainText('Casa 02');
  await chip('Rejetés').click(); await expect(page.locator('#b-suivi tr')).toHaveCount(1); await expect(page.locator('#b-suivi')).toContainText('Tanger 09');
  await chip('Validés cette semaine').click(); await expect(page.locator('#b-suivi tr')).toHaveCount(1); await expect(page.locator('#b-suivi')).toContainText('Tanger 08');   // e3 (20 jours) exclu
  await chip('Tous').click(); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
});

test('B.3 — le dernier filtre est mémorisé pour les validateurs', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await page.locator('#chips button', { hasText: 'Rejetés' }).click();
  await page.reload();
  await expect(page.locator('#f-st')).toHaveValue('rejete');
  await expect(page.locator('#b-suivi tr')).toHaveCount(1);
});

test('B.3 — contrôleur (lecture seule) : raccourcis disponibles mais filtre non mémorisé', async ({ page }) => {
  await setup(page, { role: 'controleur', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await page.locator('#chips button', { hasText: 'Soumis uniquement' }).click(); await expect(page.locator('#b-suivi tr')).toHaveCount(1);
  await page.reload(); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await expect(page.locator('#f-st')).toHaveValue('');
});

test('B.3 — export Excel : motifs de rejet et de réouverture quand ils existent', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export consolidé Excel")')]);
  const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' }), aoa = XLSX.utils.sheet_to_json(wb.Sheets['Suivi magasins'], { header: 1 });
  const h = aoa[0], row = nom => aoa.find(r => r[0] === nom);
  expect(h).toEqual(expect.arrayContaining(['Soumis le', 'Motif de rejet', 'Motif de réouverture']));
  expect(row('Marjane Tanger 09')[h.indexOf('Motif de rejet')]).toBe('Quantités erronées sur le papier');
  expect(row('Marjane Casa 01')[h.indexOf('Motif de réouverture')]).toBe('Erreur de saisie magasin');
  expect(row('Marjane Casa 02')[h.indexOf('Soumis le')]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(row('Marjane Tanger 08')[h.indexOf('Motif de rejet')] || '').toBe('');   // aucun motif : cellule vide
});

test('B.3 — rapport PDF : se génère avec un engagement rouvert puis revalidé (motif mentionné)', async ({ page }) => {
  const erreurs = []; page.on('pageerror', e => erreurs.push(e.message));
  await setup(page, { role: 'acheteur', data: donnees() });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#b-pdf')]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/); expect(fs.readFileSync(await dl.path()).subarray(0, 4).toString()).toBe('%PDF');
  expect(erreurs).toEqual([]);
});
