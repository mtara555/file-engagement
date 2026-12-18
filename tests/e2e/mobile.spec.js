const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test('smartphone : saisie en fiches, sans débordement horizontal (v2.4)', async ({ page }) => {
  await setup(page, { role: 'magasin' }); await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  expect(await noOverflow(page)).toBeTruthy();
  expect(await page.locator('table.cards tbody tr').first().evaluate(e => getComputedStyle(e).display)).toBe('grid');
  expect(await page.locator('table.cards thead').evaluate(e => getComputedStyle(e).display)).toBe('none');
  const f = await page.locator('input.q').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)); expect(f).toBeGreaterThanOrEqual(16);
  await expect(page.locator('#b-save')).toBeVisible();
  if (process.env.SHOTS) { await page.locator('table.cards').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOTS + '/mobile-engagement.png' }); }
});

test('smartphone : consolidé et dashboard sans débordement', async ({ page }) => {
  await setup(page, { role: 'admin' });
  for (const p of ['consolide.html', 'dashboard-campagnes.html', 'images.html']) { await page.goto('/' + p); await page.waitForTimeout(400); expect(await noOverflow(page), p).toBeTruthy(); }
});

test('smartphone : PV et marges sur une ligne compacte, sans débordement ni décalage de la saisie (v2.17.0)', async ({ page }) => {
  await setup(page, { role: 'magasin' });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(6);
  const compact = page.locator('td.pv-m').first();
  await expect(compact).toBeVisible(); await expect(compact).toContainText('PV 100,00'); await expect(compact).toContainText('%MGE 30,0 %');
  await expect(page.locator('input.q').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
});

/* ---- Phase 5 : smartphone, nouveaux écrans (univers, budget, administration, consolidé) ---- */
const arts3 = []; ['Univers bureau', 'Salon et séjour', 'Anniversaire', 'Chambre à coucher', 'Autres'].forEach((u, k) => { for (let i = 0; i < 3; i++) arts3.push({ id: 'g' + k + i, campagne_id: 'c1', cle: 'K' + k + i, gencode: 'K' + k + i, code_interne: 'C', designation: 'ARTICLE ' + k + '-' + i, ub: 'UB', colisage: 6, pa_ht: 2, actif: true, ordre: arts3.length, rayon_id: 1, univers: u, pv: 10, mge: 30, pv_promo: 9, mge_nette: 20 }); });

test('smartphone : onglets par univers défilants, barre de budget, soumission — sans débordement', async ({ page }) => {
  await setup(page, { role: 'magasin', data: { campagne_articles: arts3, campagne_engagements: [], campagne_lignes: [] } });
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(15);
  await expect(page.locator('.utab')).toHaveCount(6); expect(await noOverflow(page)).toBeTruthy();
  expect(await page.locator('#univ-tabs').evaluate(e => getComputedStyle(e).overflowX)).toBe('auto');   // les onglets défilent au doigt, la page ne déborde pas
  await expect(page.locator('#bud-bar')).toBeVisible(); expect(await page.locator('#bud-bar').evaluate(e => e.getBoundingClientRect().right <= innerWidth)).toBeTruthy();
  await page.click('.utab:has-text("Autres")'); await expect(page.locator('input.q')).toHaveCount(3);
  await page.locator('input.q').first().fill('50'); await page.locator('input.q').first().press('Tab');
  await expect(page.locator('#bud-bar')).toHaveClass(/over/); expect(await noOverflow(page)).toBeTruthy();
  await expect(page.locator('#b-valid')).toBeVisible();
});

test('smartphone : consolidé et budgets (acheteur), administration des campagnes — sans débordement', async ({ page }) => {
  await setup(page, { role: 'acheteur' });
  await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4); expect(await noOverflow(page)).toBeTruthy();
  await page.click('#tab-bud'); await expect(page.locator('.bud-in')).toHaveCount(4); expect(await noOverflow(page)).toBeTruthy();
  await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1); await page.evaluate(() => selCamp('c1')); expect(await noOverflow(page)).toBeTruthy();
  await page.evaluate(() => openArt('a0'));
  expect(await page.evaluate(() => { const b = document.querySelector('.modal-bg.on .modal').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; })).toBeTruthy();
});

test('smartphone en paysage : la page de connexion défile au doigt, le bouton « Se connecter » reste accessible', async ({ page }) => {
  await page.setViewportSize({ width: 851, height: 393 });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/index.html'); await expect(page.locator('#btn-login')).toBeAttached();
  await page.mouse.move(400, 200); await page.mouse.wheel(0, 400); await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY), 'défilement vertical possible').toBeGreaterThan(0);
  await page.mouse.wheel(400, 0); await page.waitForTimeout(150); expect(await page.evaluate(() => scrollX), 'pas de défilement latéral').toBe(0);
  const b = await page.locator('#btn-login').boundingBox(); expect(b.y + b.height).toBeLessThanOrEqual(393);
});
