const { test, expect } = require('@playwright/test');
const { setup } = require('./helpers');

test('ancien dashboard : le bouton Détail affiche l\'engagement et ses lignes (plus de message « à venir »)', async ({ page }) => {
  await setup(page, { role: 'admin', data: {
    v_engagements: [{ id: 'b1', numero: 'ENG-2026-000001', date_engagement: '2026-12-05', magasin_nom: 'Marjane Tanger 08', rayon_nom: 'Ameublement', fournisseur_nom: 'A MODIFIER APRÈS', montant_total: 1000, statut: 'en_attente', commentaire: 'Campagne RDC2027 (transfert automatique)', created_at: '2026-12-05T10:00:00Z' }],
    engagement_details: [{ engagement_id: 'b1', quantite: 12, prix_unitaire: 5.5, article: { code: '3665257807443', designation: 'STYLO BILLE', unite: 'PIECE' } }] } });
  let dialog = null; page.on('dialog', d => { dialog = d.message(); d.dismiss(); });
  await page.goto('/dashboard.html');
  await page.locator('button', { hasText: /Engagements/ }).first().click().catch(() => { });
  const btn = page.locator('button', { hasText: 'Détail' }).first();
  await btn.waitFor({ state: 'attached' }); await btn.evaluate(b => b.click());
  await expect(page.locator('#modal-eng-detail')).toContainText('ENG-2026-000001');
  await expect(page.locator('#modal-eng-detail')).toContainText('STYLO BILLE'); await expect(page.locator('#modal-eng-detail')).toContainText('66');
  expect(dialog).toBeNull();
});
