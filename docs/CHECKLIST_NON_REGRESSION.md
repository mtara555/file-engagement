# Checklist de non-régression

À parcourir **après chaque livraison** (déploiement du frontend, puis migrations SQL). La colonne *Couverture* indique le test automatique qui vérifie déjà le point à chaque Pull Request ; « manuel » signifie que seule la recette humaine le contrôle (fiche **`docs/RECETTE_PHASE5.xlsx`**).

Un test automatique vérifie l'écran avec des données simulées : il ne remplace ni l'audit de la base (`sql/audit/90_audit_rls.sql`) ni la recette sur de vrais comptes et de vrais appareils.

Résultat : ✅ conforme · ❌ anomalie (noter le n° dans le commentaire) · — non applicable

## A. Déploiement et PWA

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| DEP-01 | Page d'accueil après déploiement (Ctrl+Shift+R) | Connexion possible, version affichée, aucun clignotement | auth.spec.js | |
| DEP-02 | Manifeste et icônes | Installable ; icônes 192 et 512 réelles ; orientation libre ; raccourcis vers des pages existantes | pwa.spec.js | |
| DEP-03 | Service worker : fichiers pré-cachés | Tous les fichiers listés existent ; chaque page et script local est pré-caché ; version de cache incrémentée | pwa.spec.js | |
| DEP-04 | Installation sur tablette / smartphone | Icône sur l'écran d'accueil, plein écran, portrait et paysage | manuel (RECETTE_PHASE5 › Tablette_mobile T1, T2) | |
| DEP-05 | Hors ligne | Page déjà visitée ouverte depuis le cache ; message clair si l'enregistrement est impossible | manuel (T11) | |
| DEP-06 | Profil introuvable ou illisible | Message clair, déconnexion, aucune boucle de redirections | auth.spec.js | |

## B. Accès et rôles (matrice décidée par la cellule des engagements)

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| ACC-01 | Accès aux pages par rôle | Chaque rôle n'atteint que ses pages ; une page interdite renvoie vers la page autorisée | roles.spec.js (accès aux pages — 6 rôles) | |
| ACC-02 | Menu par rôle | admin : tout ; acheteur / expert : Validation, Campagnes, Consolidé, Tableau de bord ; contrôleur : Consolidé, Tableau de bord ; directeur : Engagements du magasin, Consolidé, Tableau de bord ; manager : Mes engagements | roles.spec.js (menu — 6 rôles) | |
| ACC-03 | Droits sur un engagement soumis | admin, acheteur, expert : valider, rejeter, rouvrir, modifier ; directeur et manager : consultation seule | roles.spec.js (droits sur un engagement soumis) | |
| ACC-04 | Périmètre des magasins | acheteur : tous ; expert de zone : magasins de sa zone ; manager et directeur : le leur, sans choix | roles.spec.js (périmètre des magasins) | |
| ACC-05 | Compte sans rayon / sans magasin | Aucune campagne et message explicite (sécurité par défaut) | engagement.spec.js (manager de rayon : sans rayon…) | |
| ACC-06 | Isolation côté base (RLS) | Un rôle ne lit ni n'écrit hors de son périmètre, même par appel direct de l'API | base : sql/audit/90 + 60 contrôles de droits (voir GOUVERNANCE_SQL) | |

## C. Cycle de vie des engagements

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| CYC-01 | Saisie et sauvegarde automatique | Pastille « non enregistré » puis enregistrement ; aucune perte | engagement.spec.js (saisie magasin…) | |
| CYC-02 | Soumission par le magasin | Statut « soumis », saisie verrouillée, le magasin ne peut pas valider lui-même | engagement.spec.js (soumission…) | |
| CYC-03 | Validation par l'acheteur / l'expert / l'admin | Statut « validé », transfert au Budget annoncé, aucun choix de rayon | engagement.spec.js (… le valide) | |
| CYC-04 | Rejet avec motif | Motif de 5 caractères minimum ; affiché au magasin ; resoumission possible | engagement.spec.js (rejet…) | |
| CYC-05 | Réouverture | Réservée aux administrateurs du périmètre ; motif obligatoire ; tracée dans le journal | engagement.spec.js / roles.spec.js | |
| CYC-06 | Verrous serveur | Aucune modification d'un engagement soumis ou validé par un compte magasin, même hors écran | base : tests de droits + audit (triggers actifs) | |

## D. Campagnes, maquettes, univers, prix

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| CMP-01 | Création de campagne | Admin : rayon libre ; acheteur / expert : rayon imposé ; suppression : admin seul | engagement.spec.js (acheteur de rayon… / administrateur…) | |
| CMP-02 | Import du modèle MODELE_IMPORTATION_ENGAGEMENT.xlsx | REF, GENCODE, DEP, fournisseur, PCB, PA HT, PV, %MGE, PV PROMO, N %MGE lus ; lignes TOTAL ignorées | fournisseurs.spec.js (import du modèle…) | |
| CMP-03 | Univers obligatoire à l'import | Refus sans univers ; confirmation si un article change d'univers | fournisseurs.spec.js (import d'une maquette…) | |
| CMP-04 | Limites 12 univers / 500 articles par univers | Refus avec message à l'import et à l'ajout d'un article | fournisseurs.spec.js (limites métier…) | |
| CMP-05 | PV et marges | Affichés (écran, consolidé, exports, PDF) ; marge 0,35 enregistrée comme 35 % | engagement.spec.js / fournisseurs.spec.js | |
| CMP-06 | Saisie par univers | Onglets, avancement n/total, 500 articles affichés en entier, un univers à la fois | engagement.spec.js (grosse campagne…) | |

## E. Budgets par campagne et par magasin

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| BUD-01 | Saisie des budgets | Admin, acheteur, expert (sa zone) : saisie, « même budget pour tous », import / export Excel, suppression par champ vidé | consolide.spec.js (budgets par magasin…) | |
| BUD-02 | Alerte de dépassement | Barre rouge et alerte à la soumission ; la soumission reste possible | engagement.spec.js / tablette.spec.js / mobile.spec.js | |
| BUD-03 | Budget non défini | Information discrète, aucune alerte | engagement.spec.js (budget non défini…) | |
| BUD-04 | Visibilité | Directeur et manager : budget de leur magasin, lecture seule ; onglet de saisie absent pour contrôleur et directeur | roles.spec.js (budgets : l'onglet de saisie…) | |

## F. Consolidé, tableau de bord, exports

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| CON-01 | Consolidé | Suivi, filtres (région, statut, univers), KPI, colonnes Budget et Reste, lignes en dépassement en rouge | consolide.spec.js | |
| CON-02 | Tableau de bord | KPI, graphiques, budget total et dépassements | dashboard.spec.js | |
| CON-03 | Export Excel du consolidé et du magasin | Colonnes UNIVERS, PV, marges, Budget, Reste ; ligne de budget en en-tête | consolide.spec.js / engagement.spec.js | |
| CON-04 | Rapport PDF | Téléchargé ; colonnes PV, marges, Budget et Reste lisibles (rendu à contrôler à l'œil) | consolide.spec.js (téléchargement) + manuel (RECETTE_PHASE5 G2) | |

## G. Tablette et smartphone

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| MOB-01 | Aucun débordement horizontal | Écrans de saisie, consolidé, budgets, administration, tableau de bord, connexion | mobile.spec.js / tablette.spec.js (portrait et paysage) | |
| MOB-02 | Zones tactiles | Boutons, onglets, menus et champs d'au moins 36 à 40 px sur écran tactile | tablette.spec.js | |
| MOB-03 | Fenêtres (fiche article, campagne, import) | Entièrement dans l'écran, défilement interne | tablette.spec.js / mobile.spec.js | |
| MOB-04 | Connexion en paysage sur smartphone | La page défile au doigt ; le bouton « Se connecter » reste atteignable | mobile.spec.js (en paysage) | |

## H. Base de données et gouvernance

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| BDD-01 | Audit sql/audit/90_audit_rls.sql | RÉSUMÉ = OK, 0 alerte (à lancer après chaque migration et chaque mois) | manuel (RECETTE_PHASE5 S1) | |
| BDD-02 | Registre select * from public.etat_migrations() | Aucune migration « MANQUANTE » ni « à appliquer » | manuel (S2) | |
| BDD-03 | Pull Request contenant une migration | Workflow Tests vert : contrôle de gouvernance SQL puis tests de bout en bout | npm run check:sql + npm test | |
| BDD-04 | Sauvegarde avant migration | Export CSV des tables touchées réalisé | manuel (S3) | |

## I. Ancien module Budgets (legacy)

| N° | Contrôle | Résultat attendu | Couverture | ✅ / ❌ |
|---|---|---|---|---|
| LEG-01 | Bandeau « Module Budgets (ancien) » | Affiché sur les trois écrans Budgets, avec liens Engagement / Consolidé ; fonctionnement inchangé ; menu « Budgets (legacy) » réservé à l'administrateur et au contrôleur | legacy.spec.js / auth.spec.js | |
| LEG-02 | Bouton « Détail » du tableau de bord Budgets | Ouvre l'en-tête et les lignes d'articles de l'engagement | budget-detail.spec.js | |
| LEG-03 | Utilisateurs : rôle, rayon, zone, magasin | Rôles proposés dont Expert de zone ; rayon et zone enregistrés ; avertissement pour un compte magasin sans rayon | fournisseurs.spec.js (utilisateurs : rayon du compte…) | |

---
43 points de contrôle. Dernière réécriture complète : version 2.22.0 (Phase 5 de l'audit).
