/* Recette automatisée par rôle (Phase 5) — décisions de la cellule des engagements :
   admin (directeur de filière / catégorie) · acheteur de rayon · expert de zone · contrôleur · directeur magasin · manager de rayon (compte magasin). */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');
const page_ = p => p.url().replace(/.*\//, '').split('?')[0].replace('.html', '');
const poser = async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(600); };

/* Page d'arrivée selon la page demandée : une page interdite renvoie vers la page autorisée du rôle */
const ACCES = {
  admin:       { campagnes: 'campagnes', images: 'images', consolide: 'consolide', 'dashboard-campagnes': 'dashboard-campagnes', engagement: 'engagement', referentiels: 'referentiels' },
  acheteur:    { campagnes: 'campagnes', images: 'engagement', consolide: 'consolide', 'dashboard-campagnes': 'dashboard-campagnes', engagement: 'engagement', referentiels: 'engagement' },
  expert_zone: { campagnes: 'campagnes', images: 'engagement', consolide: 'consolide', 'dashboard-campagnes': 'dashboard-campagnes', engagement: 'engagement', referentiels: 'engagement' },
  controleur:  { campagnes: 'consolide', images: 'consolide', consolide: 'consolide', 'dashboard-campagnes': 'dashboard-campagnes', engagement: 'consolide', referentiels: 'consolide' },
  directeur:   { campagnes: 'consolide', images: 'engagement', consolide: 'consolide', 'dashboard-campagnes': 'dashboard-campagnes', engagement: 'engagement', referentiels: 'engagement' },
  magasin:     { campagnes: 'engagement', images: 'engagement', consolide: 'engagement', 'dashboard-campagnes': 'engagement', engagement: 'engagement', referentiels: 'engagement' }
};
for (const [role, pages] of Object.entries(ACCES)) {
  test(`accès aux pages — ${role}`, async ({ page }) => {
    await setup(page, { role });
    for (const [demandee, arrivee] of Object.entries(pages)) {
      await page.goto('/' + demandee + '.html'); await poser(page);
      expect(page_(page), `${role} demande ${demandee}`).toBe(arrivee);
    }
  });
}

/* Menu visible selon le rôle */
const MENU = {
  admin:       { page: 'consolide',  voit: ['Mes engagements', 'Campagnes & articles', 'Images en lot', 'Régions & rayons', 'Consolidé & exports', 'Tableau de bord'], pas: [] },
  acheteur:    { page: 'consolide',  voit: ['Validation des engagements', 'Campagnes & articles', 'Consolidé & exports', 'Tableau de bord'], pas: ['Images en lot', 'Régions & rayons', 'Budgets (legacy)'] },
  expert_zone: { page: 'consolide',  voit: ['Validation des engagements', 'Campagnes & articles', 'Consolidé & exports', 'Tableau de bord'], pas: ['Images en lot', 'Régions & rayons', 'Budgets (legacy)'] },
  controleur:  { page: 'consolide',  voit: ['Consolidé & exports', 'Tableau de bord'], pas: ['Campagnes & articles', 'Images en lot', 'Mes engagements'] },
  directeur:   { page: 'consolide',  voit: ['Engagements du magasin', 'Consolidé & exports', 'Tableau de bord'], pas: ['Campagnes & articles', 'Images en lot', 'Budgets (legacy)'] },
  magasin:     { page: 'engagement', voit: ['Mes engagements'], pas: ['Campagnes & articles', 'Consolidé & exports', 'Tableau de bord', 'Images en lot'] }
};
for (const [role, m] of Object.entries(MENU)) {
  test(`menu — ${role}`, async ({ page }) => {
    await setup(page, { role }); await page.goto('/' + m.page + '.html'); await poser(page);
    for (const t of m.voit) await expect(page.locator('#topbar'), `${role} doit voir « ${t} »`).toContainText(t);
    for (const t of m.pas) await expect(page.locator('#topbar'), `${role} ne doit pas voir « ${t} »`).not.toContainText(t);
  });
}

/* Droits sur l'engagement d'un magasin (statut « soumis ») : qui peut valider, rejeter, rouvrir, modifier les quantités */
const SOUMIS_M2 = () => ({ campagne_engagements: [{ id: 'e9', campagne_id: 'c1', magasin_id: 'm2', statut: 'soumis', soumis_le: new Date().toISOString() }], campagne_lignes: [{ engagement_id: 'e9', article_id: 'a0', colis: 2 }] });
const DROITS = { admin: true, acheteur: true, expert_zone: true, directeur: false, magasin: false };   // true = administre l'engagement
for (const [role, gere] of Object.entries(DROITS)) {
  test(`droits sur un engagement soumis — ${role} : ${gere ? 'administre (valide, rejette, rouvre, modifie)' : 'consulte seulement'}`, async ({ page }) => {
    await setup(page, { role, data: SOUMIS_M2() });
    await page.goto('/engagement.html?camp=c1&mag=m2'); await expect(page.locator('input.q')).toHaveCount(6);
    for (const b of ['#b-approve', '#b-reject', '#b-reopen']) await (gere ? expect(page.locator(b)).toBeVisible() : expect(page.locator(b)).toBeHidden());
    await (gere ? expect(page.locator('input.q').first()).toBeEnabled() : expect(page.locator('input.q').first()).toBeDisabled());
  });
}

/* Périmètre des magasins : le sélecteur ne propose que les magasins du périmètre */
test('périmètre des magasins : acheteur = tous ; expert de zone Nord = magasins du Nord ; manager / directeur = le leur', async ({ browser }) => {
  const attendu = { acheteur: 4, expert_zone: 2 };
  for (const [role, n] of Object.entries(attendu)) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await setup(page, { role, data: SOUMIS_M2() }); await page.goto('/engagement.html'); await poser(page);
    await expect(page.locator('#s-mag option'), role).toHaveCount(n); await ctx.close();
  }
  for (const role of ['magasin', 'directeur']) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await setup(page, { role, data: SOUMIS_M2() }); await page.goto('/engagement.html'); await poser(page);
    await expect(page.locator('#s-mag'), `${role} : pas de choix de magasin`).toBeHidden(); await ctx.close();
  }
});

/* Budgets : qui peut les renseigner */
test('budgets : l\'onglet de saisie est réservé à l\'administrateur, l\'acheteur et l\'expert de zone', async ({ browser }) => {
  for (const [role, visible] of Object.entries({ admin: true, acheteur: true, expert_zone: true, controleur: false, directeur: false })) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await setup(page, { role }); await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr').first()).toBeVisible();
    await (visible ? expect(page.locator('#tab-bud'), role).toBeVisible() : expect(page.locator('#tab-bud'), role).toBeHidden()); await ctx.close();
  }
});
