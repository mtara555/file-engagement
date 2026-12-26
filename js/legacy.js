/* Module Budgets (ancien) — compteur d'accès pour la période de double exploitation (docs/DEPRECATION_BUDGETS.md, C.2).
   Chargé par dashboard.html, saisie.html et validation.html (après leur script principal : `db` y est défini).
   Une trace par utilisateur, par page et par session de navigateur ; la base (sql/30) évite en plus les doublons sur 12 h.
   Silencieux par construction : aucune erreur ne doit jamais gêner la page. */
window.addEventListener('load', async () => {
  try {
    const page = (location.pathname.split('/').pop() || '').replace('.html', '');
    if (!['dashboard', 'saisie', 'validation'].includes(page) || typeof db === 'undefined') return;
    const cle = 'fe_legacy_' + page;
    if (sessionStorage.getItem(cle)) return;
    const { data } = await db.auth.getSession();
    if (!data || !data.session) return;
    sessionStorage.setItem(cle, '1');
    await db.rpc('journaliser_acces_legacy', { p_page: page });
  } catch (e) { /* sans incidence */ }
});
