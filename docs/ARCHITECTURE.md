# Architecture technique — File Engagement (T4.4 / T4.5)

Application **statique** (HTML + JavaScript, sans build) publiée sur GitHub Pages ; données et authentification : **Supabase** (PostgreSQL + RLS + Storage). Aucune clé secrète dans le dépôt : `config.js` ne contient que la clé publiable.

## Deux modules indépendants
| | **Campagnes** (récent) | **Budgets** (ancien) |
|---|---|---|
| Pages | `engagement`, `campagnes`, `consolide`, `images`, `referentiels`, `dashboard-campagnes` | `dashboard` (page d'accueil après connexion), `saisie`, `validation`, `profil` |
| Code | `js/*.js`, `campagne-common.js`, `campagne.css` | JavaScript intégré aux pages HTML |
| Tables | `campagnes`, `campagne_articles`, `campagne_engagements`, `campagne_lignes`, `campagne_journal`, `campagne_budget_liens` ; vues `v_campagne_suivi`, `v_campagne_lignes` | `engagements`, `engagement_details`, `validations`, `articles`, `fournisseurs`, `v_budget_magasin` |
| Partagé | `profiles`, `magasins`, `regions`, `rayons`, authentification | |

**Statut du module Budgets : legacy, en cours de dépréciation** (2.27.0). Il reste actif et inchangé pendant la double exploitation ; un bandeau renvoie vers Engagement / Consolidé, son lien de menu est « Budgets (legacy) » (administrateur et contrôleur) et son usage est compté (`budgets_legacy_acces`, migration 30). Calendrier, données conservées et procédure d'exception : `docs/DEPRECATION_BUDGETS.md`.

**Seul pont entre les deux** : la fonction SQL `transferer_engagement_budget` (scripts 14 puis 17), appelée à la validation d'un engagement de campagne. Elle crée **un engagement Budget par fournisseur** (`campagne_articles.fournisseur_id`, vide = « A MODIFIER APRÈS »), liés par `campagne_budget_liens`. Aucune autre dépendance : le module Campagnes ne lit ni n'écrit les tables Budgets autrement.

## Fichiers du module Campagnes
- `campagne-common.js` : client Supabase (`db`), authentification et menu (`requireAuth`, `renderTopbar`), utilitaires (`toast`, `humanError`, `withBusy`, `fetchAll`, `matchAll`, `resizeImg`), actions partagées (réouverture avec motif, choix du rayon, transfert Budget, partage des images).
- `js/<page>.js` : logique d'une page ; `js/rapport-pdf.js` : rapport PDF (jsPDF) de la page Consolidé.
- Ordre de chargement dans chaque page : supabase-js → librairies (Chart.js, xlsx, jsPDF) → `config.js` → `campagne-common.js` → `js/<page>.js`.
- `sw.js` : service worker (cache `file-engagement-vN`, à incrémenter à chaque livraison) ; `manifest.json` : PWA.

## Rôles et sécurité
`profiles.role` et `profiles.rayon_id` (sql/24) :
| Rôle | Campagnes visibles | Données visibles | Droits |
|---|---|---|---|
| `admin` (directeur de filière / catégorie) | toutes | tous les magasins | tout |
| `acheteur` (acheteur de rayon) | celles de **son rayon** | tous les magasins | **administre son rayon** : campagnes, articles, budgets, saisie, validation / rejet / réouverture / transfert |
| `expert_zone` | celles de **son rayon** | magasins de **sa zone** (Centre, Nord, Orient, Sud) | idem, limité aux magasins de sa zone |
| `controleur` | toutes | tous les magasins | lecture seule |
| `directeur` (directeur magasin) | toutes | **son magasin** | lecture seule |
| `consultation` (manager de rayon) | celles de **son rayon** | son magasin | saisie, enregistrement, soumission |
Sans rayon (acheteur, expert, manager) ou sans zone (expert) : **aucune donnée**. Suppression d'une campagne ou d'un engagement, utilisateurs, référentiels, images en lot : **admin seul**.
La sécurité réelle est côté base : RLS + triggers de verrouillage (`trg_engagement_verrou`, `trg_ligne_verrou`, **à ne jamais affaiblir**) ; le frontend ne fait que masquer.

## Base de données — scripts dans `sql/` (ordre d'exécution)
`10_campagnes` → `11_images_articles` → `12_regions_rayons` → `13_reouverture_motif` → `14_transfert_budget` → `15_propager_images` → `16_validations_rls` (module Budgets) → `17_fournisseurs_articles` → `18` à `24` (cycle de vie, RLS, rayon et univers des campagnes, PV et marges, accès par rayon / magasin) ; `90_audit_rls` = audit en lecture seule. Toujours : sauvegarde, test en recette, puis production.

## Flux principaux
1. L'admin crée une campagne et importe les articles (modèle Excel RDC 2027) → `campagne_articles`.
2. Le magasin saisit des colis (sauvegarde auto du brouillon) puis **valide** : l'engagement passe à `engage` (verrouillé) puis est transféré au module Budgets (statut « en attente »).
3. Les rôles globaux suivent l'avancement (`dashboard-campagnes`, `consolide`) et exportent (Excel, PDF).
4. Seul l'admin peut rouvrir un engagement, avec motif journalisé.

## Dates et formats
Fuseau métier **Africa/Casablanca** (`date_maroc()` côté SQL) ; montants en DH, format `fr-FR`.

## Évolution (Phase 4)
Le déploiement reste statique. Un build Vite / TypeScript (T4.1, T4.2) n'est pas en place : il imposerait un workflow de déploiement GitHub Actions. À décider séparément ; les tests (`tests/`) protègent la migration.
