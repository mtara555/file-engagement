# Gouvernance SQL (Phase 4 de l'audit)

Objectif : que l'état de la base Supabase soit **toujours explicable** par des fichiers versionnés dans Git, et jamais par des modifications faites « à la main ». Un incident de sécurité ou de perte de données vient presque toujours d'un changement que personne n'a écrit nulle part.

## 1. Les 5 règles

1. **On ne modifie plus la base depuis le tableau de bord Supabase** (Table Editor, éditeur de politiques, éditeur de fonctions). Seules exceptions : lecture, export CSV, gestion des utilisateurs (Authentication) et dépannage d'urgence (§5).
2. **Chaque changement de base = un nouveau fichier numéroté** dans `sql/migrations/` (`NN_nom_en_minuscules.sql`), jamais une retouche d'un fichier déjà exécuté.
3. **Chaque migration est annoncée dans `CHANGELOG.md`** (une ligne qui cite le fichier).
4. **Une migration ne détruit jamais de données métier** : pas de `truncate`, de `drop table` ni de `delete` sans `where`. Les remises à zéro vivent dans `sql/maintenance/` et exigent une confirmation écrite.
5. **L'audit `sql/audit/90_audit_rls.sql` est lancé après chaque migration** et au moins une fois par mois : la première ligne (`RÉSUMÉ`) doit afficher **OK, 0 alerte** ; les alertes éventuelles sont listées juste dessous.

## 2. Organisation du dossier `sql/`

| Dossier | Contenu | Quand l'utiliser |
|---|---|---|
| `sql/migrations/` | Migrations numérotées 10, 11, 12… (+ `_modele.sql`) | À exécuter **dans l'ordre**, une seule fois chacune |
| `sql/audit/` | `90_audit_rls.sql` : contrôle en lecture seule | Après chaque migration, puis chaque mois |
| `sql/maintenance/` | Aperçus et remises à zéro des données de test (91 à 95) | Uniquement pour préparer des tests, jamais pour corriger un incident de production |

L'index complet (objet de chaque script, dépendances) est dans `sql/README.md`.

## 3. Cycle d'une modification de la base

1. **Décrire le besoin** (décision métier, date) et choisir le numéro suivant (dernier numéro + 1).
2. **Écrire la migration** en copiant `sql/migrations/_modele.sql` : prérequis, instructions **relançables** (`if not exists`, `create or replace`, `drop policy if exists`), section CONTRÔLE, section ANNULATION, et en dernière ligne `select public.enregistrer_migration('NN', 'nom court');`.
3. **Tester** : sur une copie PostgreSQL (ou une base de test), exécuter la chaîne complète, puis une seconde fois (relançabilité), puis le script d'audit.
4. **Ajouter l'entrée dans `CHANGELOG.md`** et, si besoin, `docs/RLS_AUDIT.md` / `docs/ARCHITECTURE.md`.
5. **Pull Request** : le workflow *Tests* exécute `npm run check:sql` (numérotation, CHANGELOG, règles) puis les tests de bout en bout. Il doit être vert.
6. **Déployer le frontend** (merge, GitHub Pages) **avant** la migration : le frontend sait fonctionner sans la nouvelle colonne.
7. **Sauvegarder** la base (export CSV des tables touchées ; sauvegarde du projet si le plan le permet).
8. **Exécuter la migration** dans *SQL Editor* (traduction automatique du navigateur désactivée).
9. **Contrôler** : requête CONTRÔLE de la migration, puis `sql/audit/90_audit_rls.sql` (0 alerte) et `select * from public.etat_migrations();` (aucune ligne « MANQUANTE »).

## 4. Registre des migrations

La migration 28 crée `public.schema_migrations` (lisible par l'administrateur seulement) et deux fonctions :

- `select * from public.etat_migrations();` compare la base réelle aux migrations connues : **appliquée**, **présumée**, **MANQUANTE : à exécuter** ou **à appliquer**.
- `select public.enregistrer_migration('NN', 'nom');` est la dernière ligne de chaque nouvelle migration.

Une migration « MANQUANTE » signifie qu'un script plus récent est appliqué alors qu'elle ne l'est pas : à exécuter sans attendre, car les scripts suivants supposent qu'elle l'a été.

## 5. Dépannage d'urgence (production bloquée)

Une correction manuelle est tolérée **uniquement** si la production est bloquée et qu'aucune migration ne peut être livrée à temps. Dans ce cas :

1. noter l'instruction exacte exécutée (copie dans le ticket ou le message) ;
2. **le jour même**, écrire la migration qui reproduit cette correction et l'ajouter au dépôt (CHANGELOG compris) ;
3. relancer l'audit : un écart non régularisé apparaît en alerte.

## 6. Lire l'audit

| Alerte | Signification | Action |
|---|---|---|
| RLS désactivée / table absente | Table ouverte à tous les utilisateurs connectés, ou migration manquante | Migration corrective immédiate |
| Politique manquante / inattendue | Droits différents du modèle (les politiques permissives **s'additionnent**) | Supprimer ou recréer par migration |
| Politique ouverte aux non-connectés | Données lisibles sans compte | Urgence : corriger par migration le jour même |
| Journal modifiable | La traçabilité peut être falsifiée | Retirer le droit par migration |
| Trigger absent / désactivé | Les verrous métier (statuts, saisie après validation) ne protègent plus | Recréer le trigger par migration |
| Fonction sans `search_path` | Risque de détournement de fonction | Corriger par migration |
| Vue sans `security_invoker` | La RLS est contournée par la vue | Corriger par migration |
| Comptes incomplets / magasins sans zone | Des comptes ne voient rien | Compléter dans *Budgets (ancien) › Utilisateurs / Magasins* |
| Migrations manquantes | Base en retard sur le code | Exécuter les migrations indiquées, dans l'ordre |

## 7. Retour arrière

Chaque migration contient une section **ANNULATION**. Elle n'est utilisée qu'en dernier recours et **avant** que des données dépendent de la migration. En cas de doute : restaurer la sauvegarde faite à l'étape 7 du cycle.

## 8. Liste de contrôle d'une Pull Request qui contient une migration

- [ ] Fichier `sql/migrations/NN_nom.sql` avec numéro suivant, en-tête *Prérequis*, CONTRÔLE, ANNULATION
- [ ] Relançable (testé deux fois) ; aucune suppression de données métier
- [ ] Dernière ligne : `select public.enregistrer_migration('NN', '…');`
- [ ] Entrée dans `CHANGELOG.md` qui cite le fichier
- [ ] `docs/RLS_AUDIT.md` mis à jour si des droits changent ; audit `90` adapté si une politique, un trigger ou une vue est ajouté
- [ ] Workflow *Tests* vert (`check:sql` + tests de bout en bout)
