/* Phase 5 — tablette (portrait 712 px et paysage) : aucune page ne déborde, zones tactiles >= 36 px, fenêtres dans l'écran. */
const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const trop_petits = page => page.evaluate(() => {
  const vis = e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  return [...document.querySelectorAll('button, select, .utab, input.q, input.bud-in')].filter(vis)
    .filter(e => e.getBoundingClientRect().height < 36).map(e => (e.id || e.className || e.tagName) + ' : ' + (e.textContent || '').trim().slice(0, 20) + ' (' + Math.round(e.getBoundingClientRect().height) + ' px)');
});
const arts = []; ['Univers bureau', 'Salon et séjour', 'Anniversaire'].forEach((u, k) => { for (let i = 0; i < 4; i++) arts.push({ id: 'g' + k + i, campagne_id: 'c1', cle: 'K' + k + i, gencode: 'K' + k + i, code_interne: 'C', designation: 'ARTICLE À LA DÉSIGNATION ASSEZ LONGUE ' + k + '-' + i, ub: 'UB', colisage: 6, pa_ht: 2, actif: true, ordre: arts.length, rayon_id: 1, univers: u, pv: 10, mge: 30, pv_promo: 9, mge_nette: 20 }); });
const vide = { campagne_articles: arts, campagne_engagements: [], campagne_lignes: [] };

test('tablette : saisie du magasin — onglets par univers, budget et alerte, sans débordement, zones tactiles', async ({ page }) => {
  const { calls } = await setup(page, { role: 'magasin', data: vide });   // budget de la campagne pour ce magasin : 100 DH
  page.on('dialog', d => d.accept());
  await page.goto('/engagement.html'); await expect(page.locator('input.q')).toHaveCount(12);
  await expect(page.locator('.utab')).toHaveCount(4); await expect(page.locator('#bud-bar')).toContainText('100,00 DH');
  expect(await noOverflow(page)).toBeTruthy();
  expect(await trop_petits(page), 'zones tactiles trop petites').toEqual([]);
  await page.click('.utab:has-text("Anniversaire")'); await expect(page.locator('input.q')).toHaveCount(4);
  await page.locator('input.q').first().fill('50'); await page.locator('input.q').first().press('Tab');
  await expect(page.locator('#bud-bar')).toHaveClass(/over/); await expect(page.locator('#bud-bar')).toContainText('Dépassement');
  expect(await noOverflow(page)).toBeTruthy();
  await page.click('#b-valid'); await expect.poll(() => calls.some(c => c.method === 'PATCH' && c.table === 'campagne_engagements' && c.body.statut === 'soumis')).toBeTruthy();
});

test('tablette : consolidé (acheteur) — suivi, graphiques et budgets sans débordement', async ({ page }) => {
  await setup(page, { role: 'acheteur' }); await page.goto('/consolide.html'); await expect(page.locator('#b-suivi tr')).toHaveCount(4);
  expect(await noOverflow(page)).toBeTruthy(); expect(await trop_petits(page), 'zones tactiles').toEqual([]);
  await page.click('button[data-t="art"]'); expect(await noOverflow(page)).toBeTruthy();
  await page.click('button[data-t="graph"]'); await expect(page.locator('#c-univ')).toBeVisible(); expect(await noOverflow(page)).toBeTruthy();
  await page.click('#tab-bud'); await expect(page.locator('.bud-in')).toHaveCount(4); expect(await noOverflow(page)).toBeTruthy();
  expect(await trop_petits(page), 'zones tactiles (budgets)').toEqual([]);
});

test('tablette : administration des campagnes (acheteur) — liste, fiche article et import dans l\'écran', async ({ page }) => {
  await setup(page, { role: 'acheteur' }); await page.goto('/campagnes.html'); await expect(page.locator('#camp-body tr')).toHaveCount(1);
  await page.evaluate(() => selCamp('c1')); await expect(page.locator('#art-body tr')).toHaveCount(6);
  expect(await noOverflow(page)).toBeTruthy(); expect(await trop_petits(page), 'zones tactiles').toEqual([]);
  for (const ouvrir of ["openArt('a0')", "openCamp('c1')", "$('m-imp').classList.add('on')"]) {
    await page.evaluate(ouvrir);
    const m = await page.evaluate(() => { const bg = document.querySelector('.modal-bg.on'), b = bg.querySelector('.modal').getBoundingClientRect(); return { haut: Math.round(b.top), bas: Math.round(b.bottom), h: innerHeight, gauche: Math.round(b.left), droite: Math.round(b.right), w: innerWidth }; });
    expect(m.haut).toBeGreaterThanOrEqual(0); expect(m.bas).toBeLessThanOrEqual(m.h); expect(m.gauche).toBeGreaterThanOrEqual(0); expect(m.droite).toBeLessThanOrEqual(m.w);
    await page.evaluate(() => document.querySelectorAll('.modal-bg.on').forEach(e => e.classList.remove('on')));
  }
});

test('tablette : tableau de bord et connexion sans débordement', async ({ page }) => {
  await setup(page, { role: 'acheteur' }); await page.goto('/dashboard-campagnes.html'); await expect(page.locator('#kpis')).toBeVisible();
  expect(await noOverflow(page)).toBeTruthy();
  const p2 = await (await page.context().browser().newContext()).newPage(); await p2.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await p2.goto('/index.html'); await expect(p2.locator('#btn-login')).toBeVisible();
  await p2.mouse.wheel(400, 0); await p2.waitForTimeout(150); expect(await p2.evaluate(() => scrollX), 'la page de connexion ne défile pas latéralement').toBe(0);
});
