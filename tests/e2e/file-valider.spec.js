/* B.1 — File « À valider » du consolidé + faux succès (engagement déjà traité par un autre) */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');
const { derive } = require('./fixtures');

const engagements = (st3 = 'soumis', st4 = 'soumis') => [
  { id: 'e1', campagne_id: 'c1', magasin_id: 'm1', statut: 'engage', engage_le: new Date().toISOString() },
  { id: 'e3', campagne_id: 'c1', magasin_id: 'm3', statut: st3, soumis_le: '2026-12-10T09:00:00Z' },
  { id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: st4, soumis_le: '2026-12-08T09:00:00Z' }];
const ligne1 = '#b-valider tr:nth-child(1)', ligne2 = '#b-valider tr:nth-child(2)';

test('acheteur : la file liste les soumis, du plus ancien au plus récent, avec Voir / Valider / Rejeter', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { campagne_engagements: engagements() } });
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  await expect(page.locator('#b-valider tr')).toHaveCount(2);
  await expect(page.locator(ligne1)).toContainText('Casa 02');     // soumis le 08/12 : le plus ancien en tête
  await expect(page.locator(ligne2)).toContainText('Casa 01');
  await expect(page.locator(ligne1)).toContainText('RDC2027');
  await expect(page.locator(ligne1 + ' a')).toHaveAttribute('href', /engagement\.html\?camp=c1&mag=m4/);
  await expect(page.locator(ligne1 + ' button')).toHaveCount(2);
});

test('valider depuis la file : engagement validé, transfert Budget, file mise à jour', async ({ page }) => {
  const { calls } = await setup(page, { role: 'acheteur', data: { campagne_engagements: engagements() } });
  page.on('dialog', d => d.accept());
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  await page.click(ligne1 + ' button.green');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (1)');
  expect(calls.some(c => c.method === 'PATCH' && c.body?.statut === 'engage')).toBe(true);
  expect(calls.some(c => c.rpc === 'transferer_engagement_budget' && c.body.p_engagement_id === 'e4')).toBe(true);
});

test('rejeter depuis la file : motif obligatoire transmis avec l\'engagement', async ({ page }) => {
  const { calls } = await setup(page, { role: 'expert_zone', data: { campagne_engagements: engagements() } });
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('Quantités incohérentes avec le budget') : d.accept());
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  await page.click(ligne1 + ' button.red');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (1)');
  expect(calls.some(c => c.method === 'PATCH' && c.body?.statut === 'rejete' && c.body.motif_rejet === 'Quantités incohérentes avec le budget')).toBe(true);
});

test('faux succès corrigé : engagement déjà traité par un autre → erreur claire, aucun transfert Budget, file actualisée', async ({ page }) => {
  const { db, calls } = await setup(page, { role: 'acheteur', data: { campagne_engagements: engagements() } });
  page.on('dialog', d => d.accept());
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  db.campagne_engagements.find(e => e.id === 'e3').statut = 'engage'; derive(db);   // un collègue vient de valider Casa 01
  await page.click(ligne2 + ' button.green');
  await expect(page.locator('#toast')).toContainText('n\'est plus « soumis »');
  await expect(page.locator('#toast')).not.toContainText('Engagement validé');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (1)');
  expect(calls.some(c => c.rpc === 'transferer_engagement_budget')).toBe(false);
});

test('faux succès corrigé : rejet d\'un engagement déjà traité', async ({ page }) => {
  const { db } = await setup(page, { role: 'acheteur', data: { campagne_engagements: engagements() } });
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('Motif de rejet valable') : d.accept());
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  db.campagne_engagements.find(e => e.id === 'e3').statut = 'rejete'; derive(db);
  await page.click(ligne2 + ' button.red');
  await expect(page.locator('#toast')).toContainText('n\'est plus « soumis »');
  await expect(page.locator('#toast')).not.toContainText('Engagement rejeté');
});

test('aucun engagement soumis : message rassurant', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { campagne_engagements: engagements('engage', 'brouillon') } });
  await page.goto('/consolide.html');
  await expect(page.locator('#valider-titre')).toHaveText('À valider (0)');
  await expect(page.locator('#b-valider')).toContainText('Aucun engagement en attente');
});

for (const role of ['admin', 'acheteur', 'expert_zone'])
  test(`file « À valider » visible — ${role}`, async ({ page }) => {
    await setup(page, { role, data: { campagne_engagements: engagements() } });
    await page.goto('/consolide.html');
    await expect(page.locator('#p-valider')).toBeVisible();
    await expect(page.locator('#valider-titre')).toHaveText('À valider (2)');
  });

for (const role of ['controleur', 'directeur'])
  test(`file « À valider » absente — ${role} (lecture seule)`, async ({ page }) => {
    await setup(page, { role, data: { campagne_engagements: engagements() } });
    await page.goto('/consolide.html');
    await expect(page.locator('#kpis .kpi').first()).toBeVisible();
    await expect(page.locator('#p-valider')).toBeHidden();
    await expect(page.locator('#b-suivi button.green')).toHaveCount(0);
  });
