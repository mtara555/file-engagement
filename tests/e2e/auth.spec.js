const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

test('non connecté : toute page du module redirige vers la connexion', async ({ page }) => {
  await setup(page, { role: null });
  for (const p of ['engagement.html', 'consolide.html', 'dashboard-campagnes.html']) {
    await page.goto('/' + p); await expect(page).toHaveURL(/index\.html$/);
  }
});

test('rôle magasin : accès à la saisie uniquement ; rôle global : redirigé vers le consolidé', async ({ page }) => {
  await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('#topbar')).toContainText('Mes engagements');
  await expect(page.locator('#topbar')).not.toContainText('Campagnes & articles');
  await expect(page.locator('#topbar')).not.toContainText('Images en lot');
  const p2 = await page.context().newPage(); await setup(p2, { role: 'controleur' });
  await p2.goto('/engagement.html'); await expect(p2).toHaveURL(/consolide\.html$/);
  await expect(p2.locator('#topbar')).toContainText('Tableau de bord');
  const p3 = await page.context().newPage(); await setup(p3, { role: 'directeur' });   // directeur : son magasin seulement, lecture seule
  await p3.goto('/engagement.html'); await expect(p3).toHaveURL(/engagement\.html$/);
  await expect(p3.locator('#topbar')).toContainText('Engagements du magasin'); await expect(p3.locator('#topbar')).toContainText('Tableau de bord');
  await expect(p3.locator('#topbar')).not.toContainText('Campagnes & articles');
});

test('le menu sépare Campagnes et Budgets (ancien) pour l\'admin', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html');
  await expect(page.locator('#topbar a', { hasText: 'Tableau de bord' })).toHaveAttribute('href', 'dashboard-campagnes.html');
  await expect(page.locator('#topbar a', { hasText: 'Budgets (ancien)' })).toHaveAttribute('href', 'dashboard.html');
});
