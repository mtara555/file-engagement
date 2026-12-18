# Recette Phase 5 — mode d'emploi

Support : **`docs/RECETTE_PHASE5.xlsx`** (à remplir) ; référentiel de non-régression : `docs/CHECKLIST_NON_REGRESSION.md`.

## Ce qui est automatisé (à chaque Pull Request)
90 tests de bout en bout sur données simulées : ordinateur (76), smartphone (6), tablette portrait (4) et paysage (4).
- `roles.spec.js` : pour chacun des 6 rôles, les pages accessibles, le menu, les droits sur un engagement soumis, le périmètre des magasins et l'accès aux budgets.
- `tablette.spec.js`, `mobile.spec.js` : aucun débordement horizontal, zones tactiles, fenêtres dans l'écran, onglets par univers, budget, connexion en paysage.
- `pwa.spec.js` : manifeste, icônes, service worker, fichiers pré-cachés.
- Côté base : `sql/audit/90_audit_rls.sql` et `select * from public.etat_migrations();` (lancés à la main).

## Ce que seule une personne peut vérifier (feuille Excel)
Le comportement sur **votre vraie base et vos vrais appareils** : visibilité réelle par compte, installation de la PWA sur tablette, clavier, réseau instable, rendu du rapport PDF, exports Excel ouverts dans Excel.

## Déroulé
1. Créer les comptes de test (feuille *Comptes*) : acheteur de rayon, expert de zone (Nord), contrôleur, directeur magasin, manager de rayon (avec et sans rayon).
2. Préparer la campagne de test (feuille *Lisez-moi*) : un rayon, 2 univers, des PV et marges, un budget de 100 DH pour un magasin.
3. Dérouler *Par_role* compte par compte, puis *Tablette_mobile* sur de vrais appareils, puis *Base_exports*.
4. Lire *Synthese* : verdict calculé (**BLOQUÉ** si au moins un KO, **EN COURS**, **RECETTE VALIDÉE**).
5. Nettoyer : supprimer les comptes de test et les données de test (`sql/maintenance/91` à `95`, avec sauvegarde).

## Règle de décision
Une seule anomalie KO sur *Par_role* bloque la mise en production du rôle concerné. Chaque KO est décrit dans la colonne Commentaire (écran, compte, capture), puis corrigé par une nouvelle version (code) ou une nouvelle migration (base), jamais par une modification manuelle.
