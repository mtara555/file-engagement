# Guide de contribution

## Règles obligatoires
- Travailler sur une **branche dédiée** (`feature/...`, `fix/...`), un commit clair par ticket, merge vers `main` après la checklist.
- Jamais de clé `service_role` dans le dépôt. Ne jamais désactiver ni affaiblir les triggers de verrouillage ni les politiques RLS.
- Toute évolution SQL : nouveau script numéroté dans `sql/`, test en recette, mention dans `CHANGELOG.md`, sauvegarde avant production.
- Rester compatible avec le déploiement statique GitHub Pages. Dates métier en Africa/Casablanca.
- À chaque livraison : incrémenter la version (`config.js`, `config.template.js`), le cache du service worker (`sw.js`) et le `CHANGELOG.md`.

## Tests automatisés
```bash
npm install
npx playwright install chromium    # une seule fois
npm test                           # lance 18 tests (bureau + smartphone)
```
Les tests ouvrent un vrai navigateur sur le site local avec une **base Supabase simulée** (`tests/e2e/fixtures.js`) : aucun accès à la production. Ils couvrent : redirections par rôle, saisie et sauvegarde automatique, verrouillage (validé / campagne fermée), validation + transfert Budget, réouverture avec motif, recherche, consolidé, rapport PDF, dashboard, affichage smartphone.
- Un nouveau comportement = un test dans `tests/e2e/`. Les données de test se surchargent avec `setup(page, { role, data })`.
- Sur GitHub, les tests s'exécutent automatiquement à chaque Pull Request (`.github/workflows/tests.yml`).
- La checklist manuelle `CHECKLIST_NON_REGRESSION.md` reste nécessaire avant production (vraie base, import Excel RDC 2027, images).

## Lancer en local
`node tests/server.js` (ou `npx serve .`) puis ouvrir `http://localhost:4173`.
