/* A.1 — un compte au périmètre incomplet voit un message clair, jamais un écran vide */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

const mag = { id: 'm2', nom: 'Marjane Tanger 09', code: 'TNG09' };
const CAS = [
  ['acheteur sans rayon', 'acheteur', { rayon_id: null }, 'consolide', 'aucun rayon'],
  ['expert de zone sans zone', 'expert_zone', { rayon_id: 1, zone: null }, 'engagement', 'aucune zone'],
  ['manager sans rayon', 'magasin', { rayon_id: null, magasin_id: 'm2', magasin: mag }, 'engagement', 'aucun rayon'],
  ['manager sans magasin', 'magasin', { rayon_id: 1, magasin_id: null, magasin: null }, 'engagement', 'aucun magasin'],
  ['directeur sans magasin', 'directeur', { magasin_id: null, magasin: null }, 'dashboard-campagnes', 'aucun magasin']
];
for (const [nom, role, champs, page_, attendu] of CAS) {
  test(`périmètre incomplet — ${nom}`, async ({ page }) => {
    const erreurs = []; page.on('pageerror', e => erreurs.push(e.message));
    await setup(page, { role, data: { profiles: [{ id: 'u-x', role, nom: 'X', prenom: 'Test', ...champs }] } });
    await page.goto('/' + page_ + '.html');
    await expect(page.locator('#perimetre-incomplet')).toContainText(attendu);
    await expect(page.locator('#topbar')).toBeVisible();
    expect(erreurs).toEqual([]);
  });
}

test('expert de zone sans magasin dans sa zone : message clair', async ({ page }) => {
  await setup(page, { role: 'expert_zone', data: { profiles: [{ id: 'u-x', role: 'expert_zone', nom: 'X', rayon_id: 1, zone: 'Sud' }] } });
  await page.goto('/engagement.html');
  await expect(page.locator('#banner')).toContainText('Aucun magasin dans votre périmètre (zone Sud)');
});

test('compte complet : aucun message de périmètre', async ({ page }) => {
  await setup(page, { role: 'acheteur' });
  await page.goto('/consolide.html');
  await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  await expect(page.locator('#perimetre-incomplet')).toHaveCount(0);
});

test('connexion : un acheteur sans rayon arrive sur le message', async ({ page }) => {
  await setup(page, { role: 'acheteur', data: { campagnes: [], profiles: [{ id: 'u-x', role: 'acheteur', nom: 'X', rayon_id: null, magasin_id: null }] } });
  await page.goto('/index.html');
  await expect(page).toHaveURL(/engagement\.html/);
  await expect(page.locator('#perimetre-incomplet')).toContainText('aucun rayon');
});
