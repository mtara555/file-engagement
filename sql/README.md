# Dossier `sql/`

Règles de fonctionnement : **`docs/GOUVERNANCE_SQL.md`**. Un script = une exécution dans Supabase › SQL Editor, dans l'ordre des numéros.

## Migrations (`sql/migrations/`)

| N° | Fichier | Objet | Dépend de |
|---|---|---|---|
| 10 | `10_campagnes.sql` | Module Campagnes : tables, fonctions de base, RLS d'origine | module Budgets (profiles, magasins) |
| 11 | `11_images_articles.sql` | Images des articles (bucket public, droits d'écriture) | 10 |
| 12 | `12_regions_rayons.sql` | Régions et rayons (colonne `actif`) | 10 |
| 13 | `13_reouverture_motif.sql` | Réouverture d'un engagement avec motif | 10 |
| 14 | `14_transfert_budget.sql` | Transfert d'un engagement validé vers le module Budgets | 10 |
| 15 | `15_propager_images.sql` | Partage des images entre campagnes | 11 |
| 16 | `16_validations_rls.sql` | Validations et RLS du module Budgets (utilise des fonctions de l'ancien module) | module Budgets |
| 17 | `17_fournisseurs_articles.sql` | Fournisseur par article, transfert par fournisseur | 14 |
| 18 | `18_cycle_vie.sql` | Statuts soumis / rejeté, motifs, verrous serveur, journal enrichi | 10 à 17 |
| 19 | `19_rls_cycle_vie.sql` | Politiques RLS du cycle de vie | 18 |
| 20 | `20_fermeture_validation_directe.sql` | Le magasin ne valide plus seul ; transfert réservé aux validateurs | 19 |
| 21 | `21_rayon_campagne.sql` | Rayon porté par la campagne | 20 |
| 22 | `22_univers_articles.sql` | Univers des articles | 10 |
| 23 | `23_prix_vente_marges.sql` | PV, %MGE, PV PROMO, N %MGE | 10 |
| 24 | `24_acces_rayon_magasin.sql` | Accès par rayon et par magasin | 21 |
| 25 | `25_budget_campagne_magasin.sql` | Budget par campagne et par magasin | 24 |
| 26 | `26_roles_acheteur_expert_zone.sql` | Rôles acheteur de rayon / expert de zone ; zones | 25 |
| 27 | `27_role_expert_zone_table_roles.sql` | Rôle `expert_zone` dans la table de rôles de l'ancien module | 26 |
| 28 | `28_registre_migrations.sql` | Registre des migrations et fonction `etat_migrations()` | 26 |
| 29 | `29_protection_profils.sql` | Rayon, zone et rôle d'un compte non modifiables par son titulaire ; rôle non choisi à l'inscription | 28 |
| 30 | `30_journal_acces_legacy.sql` | Compteur d'accès au module Budgets (ancien) pour la période de double exploitation | 29 |

Prochaine migration : **31**. Modèle : `sql/migrations/_modele.sql`.

## Audit (`sql/audit/`)

- `90_audit_rls.sql` : contrôles en lecture seule ; la 1re ligne `RÉSUMÉ` donne le verdict **OK / ALERTE**, les alertes sont listées en premier. À lancer après chaque migration et chaque mois.

## Maintenance (`sql/maintenance/`) — données de test uniquement

| Fichier | Rôle |
|---|---|
| `91_apercu_donnees_test.sql` | Aperçu (lecture seule) de ce que contient la base |
| `92_reinitialisation_tests.sql` | Remise à zéro des engagements (niveau 1) ou des campagnes (niveau 2) — irréversible, confirmation `'OUI'` |
| `93_supprimer_transferts_test.sql` | Supprime les engagements Budget issus de transferts de test |
| `94_apercu_articles_catalogue.sql` | Aperçu des articles du catalogue créés par les transferts |
| `95_supprimer_articles_catalogue_test.sql` | Supprime ces articles — irréversible, confirmation `'OUI'` |
| `96_comptes_incomplets.sql` | Comptes sans rayon / zone / magasin (lecture seule) |
| `97_diagnostic_securite_comptes.sql` | Droits sur les comptes et l'ancien module (lecture seule) |
| `98_revue_comptes.sql` | Revue des comptes, rôles et périmètres (lecture seule) |
| `99_usage_budgets_legacy.sql` | Usage du module Budgets (ancien) par semaine et par page (lecture seule) |

## Base neuve : ordre d'exécution

`10` → `11` → `12` → `13` → `14` → `15` → `16` → `17` → … → `28`, puis `sql/audit/90_audit_rls.sql` (0 alerte attendue).
Sur une base **existante**, lancer d'abord `28` : son rapport indique quelles migrations sont déjà appliquées et lesquelles manquent.

> Historique : jusqu'à la version 2.20.0, les scripts étaient à la racine de `sql/` ; les anciennes entrées du `CHANGELOG.md` citent ces chemins. Les fichiers sont inchangés (numéros et noms identiques), seulement rangés dans `sql/migrations/`, `sql/audit/` et `sql/maintenance/`.
