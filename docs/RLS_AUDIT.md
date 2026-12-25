# Audit et documentation des politiques RLS — module Campagnes (T2.4)

Source : scripts `sql/10`, `11`, `12`, `13`, `18`, `19` (cycle de vie brouillon / soumis / engagé / rejeté ; fonction `est_validateur()`). **Cet état documente les scripts ; l'état réel de la base doit être confirmé avec `sql/audit/90_audit_rls.sql`** (écarts à reporter dans le « document d'écart » de la Phase 0.2).

Fonctions de rôle (toutes `security definer`, `search_path = public`) : `est_admin()` (profil.role = admin), `est_lecteur_global()` (admin, contrôleur, directeur, acheteur), `est_mon_magasin(id)` (profil.magasin_id = id).

## Politiques par table
| Table | Lecture (select) | Écriture |
|---|---|---|
| `campagnes` | lecteurs globaux (admin, acheteur, contrôleur), directeur, ou manager dont le rayon = rayon de la campagne (sql/24) | admin (insert/update/delete) |
| `campagne_articles` | articles actifs ; tous si lecteur global ; limités aux campagnes visibles | admin |
| `campagne_engagements` | lecteur global ; directeur de CE magasin ; manager (son magasin + campagne de son rayon) | insert : admin ou manager (son magasin, son rayon) · update : admin, manager, ou validateur (statut `soumis`) · delete : admin |
| `campagne_lignes` | via l'engagement visible | admin ou manager de l'engagement (son magasin, son rayon) |
| `campagne_journal` | lecteur global | **aucune politique d'écriture et droits INSERT/UPDATE/DELETE retirés** (sql/19) : alimenté uniquement par les triggers |
| `regions`, `rayons` | à confirmer (table antérieure aux scripts) | admin |
| `storage.objects` (bucket `articles`) | bucket public (+ politique `articles_img_select` à ajouter, cf. CHANGELOG 2.2.0) | admin (insert/update/delete) |
| vues `v_campagne_*` | `security_invoker` : respectent le RLS de l'utilisateur | — |

## Verrouillage serveur (triggers — ne jamais affaiblir)
- `trg_engagement_verrou` : non-admin → refus si campagne fermée / hors période (date Maroc), si engagement déjà validé, ou si changement de campagne/magasin. Admin : horodate validation et efface `engage_le` à la réouverture.
- `trg_ligne_verrou` : non-admin → refus si engagement validé, campagne fermée, ou article inactif / hors campagne.
- `trg_engagement_journal` : journalise création, validation, réouverture.

## Points d'attention relevés
1. **Storage : pas de politique SELECT** pour `authenticated` alors que le code envoie avec `upsert: true` → échec « new row violates row-level security policy » à l'envoi d'images. Correctif : voir CHANGELOG 2.2.0.
2. *(Traité par sql/29 et contrôlé par l'audit 90.)* **`profiles`** n'est pas défini dans ces scripts : toute la sécurité repose sur `profiles.role`. Vérifier (requête 2 de `sql/audit/90_audit_rls.sql`) qu'**aucune politique ne permet à un utilisateur de modifier son propre `role` ou `magasin_id`**.
3. Les politiques `eng_upd` / `lig_wr` autorisent l'écriture au magasin concerné au niveau RLS ; la limitation « campagne ouverte / non validé » est assurée **uniquement par les triggers** → leur présence est critique (requête 3).
4. `regions` / `rayons` : confirmer qu'une politique de lecture existe pour les utilisateurs connectés.
5. Les acheteurs / directeurs / contrôleurs voient tous les magasins (lecture seule) — conforme au besoin « Consolidé ».

## Règle de gouvernance
Toute modification de politique ou de trigger : test en recette → revue → script versionné dans `sql/` → mention au CHANGELOG. Les politiques doivent rester **au moins aussi restrictives** qu'aujourd'hui.

| `campagne_budgets` | lecteurs globaux ; directeur de CE magasin ; manager (son magasin + campagne de son rayon) | admin et acheteur (`est_validateur()`) |

**Vue `v_campagne_suivi`** : limitée au magasin du compte (hors lecteurs globaux). Le directeur n'est plus un lecteur global depuis sql/24.

**Contrôle automatique** : `sql/audit/90_audit_rls.sql` vérifie ces politiques (17 attendues, dont `schema_migrations.mig_sel`), l'absence de politique inattendue ou ouverte aux non-connectés, les triggers, les fonctions `SECURITY DEFINER`, les vues et les droits Storage. Règles de fonctionnement : `docs/GOUVERNANCE_SQL.md`.

**Depuis sql/26** : campagnes / articles en écriture : admin, acheteur et expert de zone pour leur rayon (suppression d'une campagne : admin seul) ; engagements, lignes et budgets : admin, acheteur (tous magasins de son rayon), expert de zone (magasins de sa zone) ; suppression d'un engagement : admin seul ; `rouvrir_engagement` et `transferer_engagement_budget` vérifient le périmètre (`peut_gerer`).
