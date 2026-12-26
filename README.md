# File Engagement — Marjane (module Campagnes)

PWA statique (GitHub Pages) + Supabase. Montants en **DH**.

> **Base de données** : les scripts SQL sont dans `sql/migrations/` (à exécuter dans l'ordre), `sql/audit/` et `sql/maintenance/`. Index : `sql/README.md` ; règles : `docs/GOUVERNANCE_SQL.md`.

## Pages
| Page | Rôle | Usage |
|---|---|---|
| `campagnes.html` | admin | Campagnes, articles, import du modèle RDC 2027, images, rayon |
| `images.html` | admin | Import d'images en lot (nom de fichier = EAN ou code interne) |
| `referentiels.html` | admin | Régions et rayons (créer, modifier, désactiver) |
| `engagement.html` | magasin / admin | Saisie des colis, brouillon, validation, import/export Excel |
| `consolide.html` | admin, contrôleur, directeur, acheteur | Suivi, totaux, graphiques, filtres région/rayon, export |
| `dashboard.html`, `saisie.html`, `validation.html` | ancien module Budgets — **legacy, en cours de dépréciation** (plan : `docs/DEPRECATION_BUDGETS.md`) | fonctionnement inchangé, bandeau d'avertissement, menu « Budgets (legacy) » |

## Installation
1. Renseigner `config.js` (URL Supabase + clé publiable `sb_publishable_…`). Ne jamais mettre `service_role`.
2. Exécuter dans Supabase (SQL Editor), dans l'ordre : `sql/migrations/10_campagnes.sql`, `sql/migrations/11_images_articles.sql`, `sql/migrations/12_regions_rayons.sql`, `sql/migrations/13_reouverture_motif.sql`, `sql/migrations/14_transfert_budget.sql`, `sql/migrations/15_propager_images.sql`, `sql/migrations/16_validations_rls.sql` (module Budgets), `sql/migrations/17_fournisseurs_articles.sql`, `sql/migrations/18_cycle_vie.sql` (statuts soumis / rejeté, motifs), `sql/migrations/19_rls_cycle_vie.sql` (politiques RLS), puis **après déploiement du frontend v2.13.0** : `sql/migrations/20_fermeture_validation_directe.sql` (plus de validation directe par le magasin ; transfert Budget réservé aux validateurs), puis `sql/migrations/21_rayon_campagne.sql` (rayon porté par la campagne), puis `sql/migrations/22_univers_articles.sql` (univers d'une campagne : une maquette importée par univers), puis `sql/migrations/23_prix_vente_marges.sql` (PV, marges), puis `sql/migrations/24_acces_rayon_magasin.sql` (accès par rayon et par magasin : **renseigner ensuite le rayon de chaque compte magasin**), puis `sql/migrations/25_budget_campagne_magasin.sql` (budget par campagne et par magasin), puis `sql/migrations/26_roles_acheteur_expert_zone.sql` (rôles acheteur de rayon / expert de zone, zones : **renseigner ensuite les zones des magasins et les rayons / zones des comptes**). Outils de maintenance : `sql/maintenance/91_apercu_donnees_test.sql`, `sql/maintenance/92_reinitialisation_tests.sql`, `sql/maintenance/93_supprimer_transferts_test.sql` (réinitialisation des données de test). Audit en lecture seule : `sql/audit/90_audit_rls.sql`.
3. Compte magasin : Authentication > Users > Add user, puis rôle `consultation` + magasin (écran Utilisateurs du tableau de bord) ou `select public.lier_compte_magasin('email', 'CODE_MAGASIN');`.
4. GitHub Pages : Settings > Pages > Deploy from a branch (`main`, `/ (root)`). Pas de workflow, pas de secrets.

## Modèles Excel
- `modeles/MODELE_IMPORT_ENGAGEMENT.xlsx` : en-têtes GENCODE, CODE INTERNE, DESIGNATION, COLISAGE, PA HT (DH), **COLIS**.
- Le fichier RDC 2027 d'origine (un bloc COLIS par magasin) reste importable.

## Sécurité
RLS activée sur toutes les tables `campagne_*` ; verrouillage à la date de fin et après validation fait par triggers côté serveur ; vues en `security_invoker`.

## Structure du code
- `js/` : JavaScript propre à chaque page (`engagement.js`, `campagnes.js`, `consolide.js`, `images.js`, `referentiels.js`).
- `campagne-common.js` : outils partagés (auth, topbar, toast, `fetchAll`, import Excel, `resizeImg`, `$`).
- Ordre de chargement dans chaque page : supabase-js → librairies → `config.js` → `campagne-common.js` → `js/<page>.js`.
- Historique des changements : `CHANGELOG.md`.
- Documentation : `docs/RLS_AUDIT.md`, `docs/CHECKLIST_NON_REGRESSION.md`.
- Tests : `npm install && npx playwright install chromium && npm test` (voir `docs/CONTRIBUTING.md`) ; architecture : `docs/ARCHITECTURE.md`.
