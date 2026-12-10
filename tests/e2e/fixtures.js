/* Données simulées (base Supabase fictive) pour les tests de bout en bout */
const today = new Date();
const iso = d => d.toISOString().slice(0, 10);
const plus = n => iso(new Date(today.getTime() + n * 864e5));

function makeData(over = {}) {
  const magasins = [
    { id: 'm1', code: 'TNG08', nom: 'Marjane Tanger 08', region_id: 1, zone: 'Nord', actif: true },
    { id: 'm2', code: 'TNG09', nom: 'Marjane Tanger 09', region_id: 1, zone: 'Nord', actif: true },
    { id: 'm3', code: 'CAS01', nom: 'Marjane Casa 01', region_id: 2, zone: 'Centre', actif: true },
    { id: 'm4', code: 'CAS02', nom: 'Marjane Casa 02', region_id: 2, zone: 'Centre', actif: true }];
  const campagne = { id: 'c1', code: 'RDC2027', libelle: 'Campagne ESC 2027', statut: 'ouverte', rayon_id: 1, date_debut: plus(-30), date_fin: plus(30), created_at: '2026-11-01T00:00:00Z' };
  const arts = [0, 1, 2, 3, 4, 5].map(i => ({ id: 'a' + i, campagne_id: 'c1', cle: '36652578' + i, gencode: '36652578' + i, code_interne: 'CI' + i,
    designation: ['STYLO BILLE BLEU', 'STYLO BILLE NOIR', 'SET TRACAGE 4 PCS', 'CAHIER A4 96P', 'TROUSSE ECOLE', 'COLLE BATON'][i], ub: i < 3 ? 'TOTAL STYLO' : 'TOTAL PAPIER',
    colisage: 12 * (1 + i % 2), pa_ht: 5 + i, actif: true, ordre: i, rayon_id: 1, univers: i < 3 ? 'Univers bureau' : 'Salon et séjour', pv: 100 + i, mge: 30, pv_promo: i % 2 ? 90 + i : null, mge_nette: 20.5, image_url: i === 0 ? 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' : null, fournisseur_id: i < 2 ? 'f1' : null }));
  const engagements = [{ id: 'e1', campagne_id: 'c1', magasin_id: 'm1', statut: 'engage', engage_le: new Date().toISOString() },
    { id: 'e3', campagne_id: 'c1', magasin_id: 'm3', statut: 'engage', engage_le: new Date().toISOString() },
    { id: 'e4', campagne_id: 'c1', magasin_id: 'm4', statut: 'brouillon' }];
  const lignes = [['e1', 'a0', 3], ['e1', 'a2', 2], ['e3', 'a1', 5], ['e3', 'a4', 1], ['e4', 'a0', 2]].map(([e, a, c]) => ({ engagement_id: e, article_id: a, colis: c }));
  const fournisseurs = [{ id: 'f1', nom: 'BIC', code: 'F-BIC', actif: true }, { id: 'f2', nom: 'MAPED', code: 'F-MAPED', actif: true }, { id: 'fd', nom: 'A MODIFIER APRÈS', code: 'A-MODIFIER', actif: true }];
  const d = { fournisseurs, regions: [{ id: 1, nom: 'Tanger-Tétouan' }, { id: 2, nom: 'Casablanca-Settat' }], rayons: [{ id: 1, libelle: 'Papeterie' }, { id: 2, libelle: 'Jouets' }],
    magasins, campagnes: [campagne], campagne_budgets: [{ campagne_id: 'c1', magasin_id: 'm2', montant: 100 }, { campagne_id: 'c1', magasin_id: 'm3', montant: 5000 }], campagne_articles: arts, campagne_engagements: engagements, campagne_lignes: lignes,
    profiles: [], campagne_budget_liens: [], campagne_journal: [], rpc: {} };
  d.profiles = [{ id: 'u-admin', role: 'admin', nom: 'ADMIN', prenom: 'Test', magasin_id: null, magasin: null },
    { id: 'u-mag', role: 'magasin', nom: 'TARABET', prenom: 'Mohamed', magasin_id: 'm2', rayon_id: 1, magasin: { id: 'm2', nom: 'Marjane Tanger 09', code: 'TNG09' } },
    { id: 'u-dir', role: 'directeur', nom: 'DIR', prenom: 'Test', magasin_id: 'm2', magasin: { id: 'm2', nom: 'Marjane Tanger 09', code: 'TNG09' } },
    { id: 'u-ach', role: 'acheteur', nom: 'ACH', prenom: 'Test', magasin_id: null, magasin: null, rayon_id: 1 },
    { id: 'u-exp', role: 'expert_zone', nom: 'EXP', prenom: 'Zone', magasin_id: null, magasin: null, rayon_id: 1, zone: 'Nord' },
    { id: 'u-ctl', role: 'controleur', nom: 'CTL', prenom: 'Test', magasin_id: null, magasin: null }];
  Object.assign(d, over); derive(d); return d;
}
/* vues calculées à partir des tables */
function derive(d) {
  const A = Object.fromEntries(d.campagne_articles.map(a => [a.id, a])), E = Object.fromEntries(d.campagne_engagements.map(e => [e.id, e]));
  d.v_campagne_lignes = d.campagne_lignes.filter(l => l.colis > 0 && E[l.engagement_id]).map(l => { const e = E[l.engagement_id], a = A[l.article_id];
    return { campagne_id: e.campagne_id, magasin_id: e.magasin_id, statut_eng: e.statut, article_id: l.article_id, colis: l.colis, colisage: a.colisage, pa_ht: a.pa_ht, qte: l.colis * a.colisage, valeur: l.colis * a.colisage * a.pa_ht }; });
  d.v_campagne_suivi = d.campagnes.flatMap(c => d.magasins.map(m => { const e = d.campagne_engagements.find(x => x.campagne_id === c.id && x.magasin_id === m.id);
    const ls = d.v_campagne_lignes.filter(l => l.campagne_id === c.id && l.magasin_id === m.id);
    return { campagne_id: c.id, magasin_id: m.id, code: m.code, nom: m.nom, statut: e ? e.statut : 'non_commence', engage_le: e?.engage_le || null, updated_at: null, budget: (d.campagne_budgets.find(b => b.campagne_id === c.id && b.magasin_id === m.id) || {}).montant ?? null,
      nb_articles: d.campagne_articles.filter(a => a.campagne_id === c.id && a.actif).length, nb_saisis: ls.length, total_colis: ls.reduce((t, l) => t + l.colis, 0), valeur: ls.reduce((t, l) => t + l.valeur, 0) }; }));
}
module.exports = { makeData, derive, plus };
