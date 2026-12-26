/* Étape 5 — C.1 / C.2 : signalétique du module Budgets (ancien) et compteur d'accès */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

const PAGES = [['dashboard', 'admin'], ['saisie', 'magasin'], ['validation', 'directeur']];
for (const [p, role] of PAGES)
  test(`C.1 — bandeau « Module Budgets (ancien) » sur ${p}.html`, async ({ page }) => {
    await setup(page, { role });
    await page.goto(`/${p}.html`);
    const b = page.locator('#legacy-banner');
    await expect(b).toBeVisible();
    await expect(b).toContainText('Module Budgets (ancien)');
    await expect(b).toContainText('Pour les engagements campagne, utilisez Engagement / Consolidé');
    await expect(b.locator('a[href="engagement.html"]')).toHaveText('Engagement');
    await expect(b.locator('a[href="consolide.html"]')).toHaveText('Consolidé');
  });

test('C.1 — menu : « Budgets (legacy) » pour l\'admin et le contrôleur, plus « ancien »', async ({ page }) => {
  for (const role of ['admin', 'controleur']) {
    await setup(page, { role }); await page.goto('/consolide.html');
    await expect(page.locator('#topbar a', { hasText: 'Budgets (legacy)' })).toHaveAttribute('href', 'dashboard.html');
    await expect(page.locator('#topbar a', { hasText: 'Budgets (ancien)' })).toHaveCount(0);
  }
});

test('C.2 — compteur : un accès journalisé par page et par session, sans doublon au rechargement', async ({ page }) => {
  const { calls } = await setup(page, { role: 'admin' });
  const n = () => calls.filter(c => c.rpc === 'journaliser_acces_legacy');
  await page.goto('/dashboard.html'); await expect.poll(() => n().length).toBe(1);
  expect(n()[0].body).toEqual({ p_page: 'dashboard' });
  await page.reload(); await page.waitForTimeout(800); expect(n().length).toBe(1);
  await page.goto('/validation.html'); await expect.poll(() => n().length).toBe(2);
  expect(n()[1].body).toEqual({ p_page: 'validation' });
});

test('C.2 — le compteur ne perturbe jamais la page (fonction absente en base : aucune erreur)', async ({ page }) => {
  const erreurs = []; page.on('pageerror', e => erreurs.push(e.message));
  await setup(page, { role: 'admin' });
  await page.route('**/rest/v1/rpc/journaliser_acces_legacy', r => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'function not found' }) }));
  await page.goto('/dashboard.html'); await page.waitForTimeout(800);
  await expect(page.locator('#legacy-banner')).toBeVisible();
  expect(erreurs).toEqual([]);
});

test('C.1 — les pages Campagnes ne portent pas le bandeau legacy', async ({ page }) => {
  await setup(page, { role: 'acheteur' }); await page.goto('/consolide.html');
  await expect(page.locator('#legacy-banner')).toHaveCount(0);
});
