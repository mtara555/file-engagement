const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

test('humanError : messages lisibles pour les erreurs courantes (T2.3)', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html');
  const r = await page.evaluate(() => [humanError({ message: 'new row violates row-level security policy' }), humanError(new TypeError('Failed to fetch')),
    humanError({ message: 'Campagne fermée ou hors période : saisie impossible' }), humanError({ code: '23505', message: 'dup' }), humanError({ code: 'PGRST301', message: 'JWT expired' })]);
  expect(r[0]).toMatch(/Accès refusé/); expect(r[1]).toMatch(/Connexion impossible/); expect(r[2]).toBe('Campagne fermée ou hors période : saisie impossible');
  expect(r[3]).toMatch(/doublon/); expect(r[4]).toMatch(/Session expirée/);
});

test('matchAll : recherche sans accents, casse ni ordre', async ({ page }) => {
  await setup(page, { role: 'admin' }); await page.goto('/consolide.html');
  const r = await page.evaluate(() => [matchAll('Stylo à bille bleu', 'BLEU stylo'), matchAll('Crème brûlée', 'creme brulee'), matchAll('Stylo bleu', 'stylo rouge'), matchAll('abc', '')]);
  expect(r).toEqual([true, true, false, true]);
});
