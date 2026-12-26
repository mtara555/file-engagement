# Changelog — File Engagement (module Campagnes)

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) · versionnage sémantique.

## [2.27.0] — 2026-12-26
### Étape 5 — dépréciation du module Budgets (C.1, C.2) — `sql/migrations/30_journal_acces_legacy.sql`
- **C.1** : bandeau « Module Budgets (ancien) — Pour les engagements campagne, utilisez Engagement / Consolidé » (liens directs) sur `dashboard.html`, `saisie.html`, `validation.html` ; entrée de menu renommée « Budgets (legacy) » (administrateur et contrôleur uniquement, comme avant). README et ARCHITECTURE : statut « legacy en cours de dépréciation ».
- **C.2** : `docs/DEPRECATION_BUDGETS.md` (calendrier **proposé**, à valider par le métier ; données conservées ; contacts et exceptions) ; compteur d'accès aux 3 pages legacy (`budgets_legacy_acces`, fonction `journaliser_acces_legacy`, lecture réservée à l'administrateur, au plus une trace par utilisateur, page et 12 h) ; `sql/maintenance/99_usage_budgets_legacy.sql` ; 2 contrôles ajoutés à l'audit 90.
- Aucun changement de redirection à la connexion, aucune fonction Budgets retirée. Cache `file-engagement-v32`, nouveau fichier `js/legacy.js` pré-caché.

## [2.26.0] — 2026-12-25
### Étape 4 — messages et droits alignés (B.2), filtres métier et exports (B.3)
- **B.2** : plus aucun message ne contredit la base (sql/18, 19, 26). « Seul l'administrateur peut le rouvrir » devient « vous pouvez le rouvrir » pour l'administrateur, l'acheteur et l'expert de zone, et indique à qui s'adresser pour les autres rôles ; campagne fermée, « rouvert par l'administrateur » et texte des budgets corrigés. Le droit de réouverture (`canReopen`), le menu Campagnes et les boutons Valider / Rejeter / Rouvrir étaient déjà alignés.
- **B.3** : raccourcis en 1 clic au-dessus du suivi (Tous, Soumis uniquement, Rejetés, Validés cette semaine) avec leur effectif ; nouveau statut de filtre « Validé ces 7 derniers jours » ; le dernier filtre est mémorisé par utilisateur pour l'administrateur, l'acheteur et l'expert de zone (navigateur local).
- **Exports** : l'Excel (feuille « Suivi magasins ») ajoute « Soumis le », « Motif de rejet » et « Motif de réouverture » ; le rapport PDF mentionne le motif des engagements rouverts puis revalidés.
- Aucune migration SQL. Cache `file-engagement-v31`.

## [2.25.0] — 2026-12-25
### Étape 3 — File « À valider » (B.1) et faux succès corrigés
- `consolide.html` / `js/consolide.js` : bloc « À valider (N) » en tête de page pour l'administrateur, l'acheteur et l'expert de zone : engagements soumis de **toutes** les campagnes de leur périmètre, du plus ancien au plus récent (magasin, campagne, date de soumission, colis, valeur, alerte budget), avec Voir / Valider / Rejeter (motif obligatoire). Contrôleur et directeur : bloc absent. Le périmètre reste imposé par la base (RLS sql/26).
- **Correctif** : « Valider », « Rejeter » et « Soumettre » affichaient un succès même quand aucune ligne n'était modifiée (engagement déjà traité par un autre utilisateur, droits ou campagne fermée). Ils signalent désormais l'échec, rechargent l'état réel et ne déclenchent plus de transfert Budget inutile.
- Aucune migration SQL. Cache `file-engagement-v30`.

## [2.24.0] — 2026-12-21
### Étape 2 — protection des comptes (`sql/migrations/29_protection_profils.sql`)
- **Faille corrigée** : un utilisateur pouvait modifier son propre rayon ou sa propre zone (le trigger `trg_profiles_protect` ne couvrait que rôle, magasin et statut). Hors administrateur, `id`, rôle, magasin, rayon, zone et statut sont désormais immuables.
- **Faille corrigée** : le rôle demandé à l'inscription était repris tel quel (`handle_new_user`). Tout nouveau compte est créé `consultation` ; l'administrateur attribue ensuite le rôle. Le formulaire d'ajout d'utilisateur (`dashboard.html`) n'envoie plus le rôle.
- `sql/audit/90_audit_rls.sql` : 4 contrôles ajoutés (trigger de protection, rayon et zone protégés, rôle non repris à l'inscription, RLS désactivée sur le schéma public).
- `sql/maintenance/98_revue_comptes.sql` : revue des comptes et de leurs périmètres. Cache `file-engagement-v29`.

## [2.23.0] — 2026-12-21
### A.1 — Comptes au périmètre incomplet
- Toutes les pages du module Campagnes affichent un message clair quand le rayon, la zone ou le magasin manque sur le compte (au lieu d'un écran vide ou d'une erreur technique), avec un lien vers l'ancien module.
- Connexion : un compte incomplet arrive directement sur ce message.
- Expert de zone sans aucun magasin dans sa zone : message explicite.
- Contrôles en lecture seule : `sql/maintenance/96_comptes_incomplets.sql`, `sql/maintenance/97_diagnostic_securite_comptes.sql`.
- Checklist `docs/PARAMETRAGE_COMPTES.md`. Aucune migration. Cache `file-engagement-v28`.

## [2.22.0] — 2026-12-14
### Phase 5 de l'audit : tests, recette par rôle, tablette et mobile (PWA)
- **Recette par rôle automatisée** (`tests/e2e/roles.spec.js`, 19 tests) : pour les 6 rôles (admin, acheteur de rayon, expert de zone, contrôleur, directeur magasin, manager de rayon) : page d'arrivée selon la page demandée, menu visible, droits sur un engagement soumis (administrer ou consulter), périmètre des magasins, accès à la saisie des budgets.
- **Tablette** : deux nouveaux projets de test (portrait 712 px et paysage) sur les écrans de saisie, consolidé, budgets, administration des campagnes, tableau de bord et connexion : aucun débordement, fenêtres dans l'écran, zones tactiles. **Smartphone** : 4 tests supplémentaires (onglets d'univers défilants, budget, consolidé, administration, connexion en paysage). **PWA** (`pwa.spec.js`, 4 tests) : manifeste, icônes réelles, service worker, fichiers locaux référencés et pré-cachés.
- **Corrections issues de ces tests** :
  - zones tactiles trop petites (24 à 33 px) : minimum de 40 px (36 px dans les tableaux) sur les écrans tactiles uniquement ;
  - page de connexion inutilisable sur smartphone en paysage (impossible de faire défiler jusqu'au bouton) ;
  - manifeste : orientation libre (elle était verrouillée en portrait) ; raccourcis de l'application vers « Mes engagements » et « Consolidé » ;
  - service worker : `notifications.js` (pages de l'ancien module) n'était pas pré-caché ; cache `file-engagement-v27`.
- **Documentation** : `docs/CHECKLIST_NON_REGRESSION.md` entièrement réécrite (43 points classés par thème, avec le test automatique qui couvre chacun) ; fiche de recette **`docs/RECETTE_PHASE5.xlsx`** (comptes de test, 43 scénarios par rôle, 13 contrôles tablette et smartphone, 9 contrôles base et exports, synthèse avec verdict calculé) et `docs/RECETTE_PHASE5.md`.
- **Déjà présents dans la 2.21.0, sans entrée de journal** : garde-fou contre la boucle de redirections quand le profil d'un compte est introuvable ou illisible (message clair puis déconnexion, au lieu du clignotement) ; bouton « Détail » du tableau de bord de l'ancien module (en-tête de l'engagement et lignes d'articles).
- Tests : **90** tests automatisés (ordinateur 76, smartphone 6, tablette 4 + 4).

## [2.21.0] — 2026-12-13
### Phase 4 de l'audit : gouvernance SQL
- **Scripts rangés** (numéros et contenus inchangés) : `sql/migrations/` (10 à 28 + `_modele.sql`), `sql/audit/` (`90_audit_rls.sql`), `sql/maintenance/` (91 à 95, données de test). Les entrées antérieures de ce journal citent les anciens chemins (`sql/NN_…`). Index et ordre d'exécution : `sql/README.md`.
- **`sql/migrations/27_role_expert_zone_table_roles.sql`** : le rôle `expert_zone` est ajouté dans la table de rôles de l'ancien module (clé étrangère `profiles_role_fkey`), sans quoi l'enregistrement d'un compte « Expert de zone » était refusé. La ligne est copiée depuis le rôle le moins privilégié (« consultation »). Relançable.
- **`sql/migrations/28_registre_migrations.sql`** : table `schema_migrations` et fonction `etat_migrations()` : indique pour chaque migration « appliquée », « présumée », « MANQUANTE : à exécuter » ou « à appliquer », en comparant la base réelle aux migrations 10 à 28 ; enregistre ce qui est déjà appliqué. Les nouvelles migrations finissent par `select public.enregistrer_migration('NN', '…');`.
- **Audit réécrit** (`sql/audit/90_audit_rls.sql`) : un seul résultat, première ligne `SYNTHÈSE` (OK / ALERTE), puis **14 contrôles** (lecture seule) : RLS de chaque table de campagne, 17 politiques attendues, politiques inattendues ou ouvertes aux non-connectés, journal non modifiable par les clients, triggers de verrouillage et de journal, fonctions `SECURITY DEFINER` à `search_path` fixé, fonctions clés, vues `security_invoker`, droits Storage des images, comptes incomplets, magasins sans zone, migrations manquantes, liste des administrateurs. Chaque contrôle a été vérifié en provoquant l'écart correspondant sur une base de test.
- **Contrôle automatique** : `npm run check:sql` (`scripts/check-migrations.js`), exécuté avant les tests (`pretest`) et par le workflow *Tests* : numérotation sans trou ni doublon, en-tête « Prérequis », aucune remise à zéro de données dans une migration, chaque migration citée dans ce journal, aucun script SQL à la racine de `sql/`.
- **Règles** : `docs/GOUVERNANCE_SQL.md` (plus de modification de la base depuis le tableau de bord Supabase ; une modification = une migration numérotée + une entrée de journal ; audit après chaque migration et chaque mois ; procédure d'urgence ; retour arrière).
- Les en-têtes de `18_cycle_vie.sql` et `19_rls_cycle_vie.sql` reçoivent une ligne « Prérequis » (commentaire seulement, aucun changement fonctionnel). Les messages de l'application citent les nouveaux chemins. Cache `file-engagement-v26`.

## [2.20.0] — 2026-12-09
### Rôles et périmètres (décisions de la cellule des engagements)
| Rôle métier | Compte | Périmètre |
|---|---|---|
| Directeur de filière, directeur catégorie | `admin` | Tout |
| **Acheteur de rayon** | `acheteur` | **Administre son rayon**, tous les magasins |
| **Expert de zone** (nouveau) | `expert_zone` | **Administre son rayon dans sa zone** (Centre, Nord, Orient, Sud) |
| Directeur magasin | `directeur` | Consultation de son magasin (tous les rayons) |
| Manager de rayon | `consultation` | Passation d'engagement : son rayon et son magasin |
| Contrôleur de gestion | `controleur` | Lecture globale (inchangé) |
- « Administrer » = créer / modifier les campagnes et articles de son rayon, importer les maquettes, fixer les budgets, saisir, valider, rejeter, rouvrir et transférer les engagements (magasins de sa zone pour l'expert). Les experts voient et gèrent uniquement les magasins de leur zone.
- **Réservé à l'administrateur** : utilisateurs, régions / rayons / magasins, images en lot, **suppression d'une campagne ou d'un engagement** (une campagne s'applique à tous les magasins ; sa suppression efface leurs saisies).
- Un compte acheteur, expert ou manager **sans rayon** ne voit **aucune campagne** ; un expert **sans zone** ne voit aucun magasin ; un magasin **sans zone** est invisible pour les experts (sécurité par défaut).
- Les campagnes ne sont pas limitées à une zone : un expert de zone administre les campagnes de son rayon ; ses budgets et engagements ne concernent que les magasins de sa zone.
- Écran *Budgets (ancien) › Utilisateurs* : nouveaux libellés de rôles, champs **Rayon** (acheteur, expert, manager) et **Zone** (expert) ; écran *Magasins* : champ **Zone**.
- **`sql/26_roles_acheteur_expert_zone.sql`** (sauvegarde avant ; à exécuter **après** le déploiement, puis **renseigner zones et rayons**) : colonnes `magasins.zone` et `profiles.zone` (Centre / Nord / Orient / Sud), rôle `expert_zone`, fonctions d'accès, politiques RLS, verrous serveur, réouverture et transfert dans le périmètre, vue de suivi. Contrôles fournis en fin de script.
- Sécurité : un compte magasin ne peut toujours **pas valider lui-même** son engagement ; seuls l'admin, l'acheteur de rayon et l'expert de zone (dans leur périmètre) valident, rejettent et rouvrent.
- Tests : 55 tests automatisés (nouveaux : expert de zone, acheteur de rayon, suppression de campagne réservée à l'admin, lecture seule du contrôleur et du directeur).
- Cache `file-engagement-v25`.

## [2.19.0] — 2026-12-08
### Budget par campagne et par magasin
- **Chaque campagne a son propre budget pour chaque magasin** (montant en DH, comparé à la valeur d'achat HT de l'engagement du magasin).
- **Qui renseigne** : l'administrateur et l'acheteur, dans *Consolidé & exports › onglet « Budgets par magasin »* : saisie par magasin, « même budget pour tous », import et export Excel (colonnes CODE, MAGASIN, BUDGET (DH) ; magasin reconnu par son code ou son nom, magasins inconnus signalés). Un champ vidé supprime le budget. Chaque changement est tracé dans le journal de la campagne.
- **Dépassement = alerte, jamais un blocage** : la soumission reste autorisée.
  - Écran de saisie du magasin : barre « Budget · Engagé (%) · Reste » mise à jour en direct, en rouge avec « ⚠ Dépassement de N DH » ; une alerte supplémentaire s'affiche à la soumission (le magasin peut soumettre).
  - Consolidé : colonnes Budget et Reste, lignes en dépassement en rouge, KPI « Budget total » et « Dépassements de budget ».
  - Tableau de bord : mêmes KPI et colonnes par magasin.
  - Exports : suivi par magasin (Excel : Budget DH, Reste DH), engagement du magasin (ligne d'en-tête budget) et rapport PDF (colonnes Budget / Reste, KPI « Budget total / dépassements »).
- **Qui voit quoi** : lecteurs globaux ; directeur : le budget de son magasin ; manager de rayon : le budget de son magasin pour la campagne de son rayon.
- **`sql/25_budget_campagne_magasin.sql`** (sauvegarde avant ; à exécuter **après** le déploiement) : table `campagne_budgets`, droits (écriture admin + acheteur), journal, colonne `budget` dans `v_campagne_suivi`. Sans ce script, l'application fonctionne comme en 2.18.0 (aucun élément de budget affiché).
- Les budgets annuels du module Budgets (ancien) ne sont pas modifiés.
- Tests : 50 tests automatisés (nouveaux : barre de budget et alerte, soumission malgré le dépassement, budget non défini, consolidé, saisie / import Excel / suppression des budgets, tableau de bord). Cache `file-engagement-v24`.

## [2.18.0] — 2026-12-07
### Accès par rayon et par magasin ; volumes (12 univers, 500 articles par univers)
- **Manager de rayon** (compte magasin lié à un rayon) : ne voit et ne saisit que les campagnes de **son rayon**, pour **son magasin**. **Un compte magasin sans rayon ne voit aucune campagne** (message explicite à l'écran) : le rayon se renseigne dans *Budgets (ancien) › Utilisateurs › Modifier › Rayon*.
- **Directeur** : devient un compte de **magasin en lecture seule** : consulte les campagnes de **tous les rayons**, mais uniquement les données de **son magasin** (engagements, consolidé, tableau de bord). Plus aucun droit de saisie. Le directeur n'est plus un lecteur global.
- Acheteur, contrôleur, admin : inchangés (lecture globale ; l'acheteur valide / rejette ; l'admin gère tout).
- **`sql/24_acces_rayon_magasin.sql`** (sauvegarde avant ; à exécuter **après** le déploiement, puis **renseigner le rayon de chaque compte magasin**) : colonne `profiles.rayon_id`, fonctions d'accès, politiques RLS recréées, vue `v_campagne_suivi` limitée au magasin du compte. Contrôles fournis en fin de script (comptes sans rayon, directeurs sans magasin).
- **Volumes** : limites **12 univers par campagne** et **500 articles par univers** vérifiées à l'import et à la saisie d'un article ; **onglets par univers** sur l'écran de saisie (avancement n/total par onglet, un univers à la fois sur les grosses campagnes, 500 articles affichés en entier) ; consolidé jusqu'à 1000 lignes ; liste admin jusqu'à 600 lignes par univers.
- Tests : 44 tests automatisés (nouveaux : directeur en lecture seule, manager sans rayon, onglets / 12 univers / 500 articles, limites à l'import, rayon du compte). Cache `file-engagement-v23`.

## [2.17.0] — 2026-12-07
### PV, %MGE, PV PROMO, N %MGE S/PVP : stockés et affichés partout
- **Stockage** : 4 nouvelles colonnes sur les articles de campagne (`pv`, `mge`, `pv_promo`, `mge_nette`) — script `sql/23_prix_vente_marges.sql` (sauvegarde avant ; à exécuter **après** le déploiement). Les marges sont stockées en **pourcentage** (35 = 35 %).
- **Import du modèle** : les colonnes `PV`, `%MGE`, `PV PROMO`, `N %MGE S/PVP` sont lues (en-têtes reconnus sans tenir compte des espaces). Une cellule de marge en pourcentage Excel (0,35) ou saisie en nombre (35) est enregistrée dans les deux cas à 35 %. Un avertissement s'affiche si le script SQL n'est pas encore exécuté.
- **Saisie manuelle** : 4 champs supplémentaires dans la fiche article (ajout ou modification) de « Campagnes & articles ».
- **Affichage** : liste des articles de l'administration ; écran de saisie du magasin (4 colonnes sur ordinateur, **une ligne compacte « PV · %MGE · Promo · N %MGE » sur smartphone** sans toucher à la saisie) ; Consolidé (Totaux par article).
- **Documents** : export Excel du magasin, export Excel du consolidé (4 colonnes en plus) et **rapport PDF** (tableau « Top 20 articles par valeur » : PV, %MGE, PV promo, N %MGE).
- Les colonnes n'apparaissent que si la campagne contient au moins une de ces valeurs ; sans le script SQL, l'application fonctionne comme en 2.16.0.
- Tests : 39 tests automatisés (nouveaux : import, saisie manuelle, écran et export Excel du magasin, smartphone). Cache `file-engagement-v22`.

## [2.16.0] — 2026-12-07
### Import du modèle de maquette d'engagement (MODELE_IMPORTATION_ENGAGEMENT.xlsx)
- **Campagnes & articles** : l'import reconnaît le nouveau modèle, colonnes `UB | PHOTO | REF | GENCODE | DEP/BOMBE | FOURNISSEURS | DESIGNATION | PCB | PA HT | PV | %MGE | PV PROMO | N %MGE S/PVP` (détection par les en-têtes, quel que soit le nom de l'onglet). L'ancien format « RDC 2027 » reste accepté.
- Correspondances : REF → code interne ; GENCODE → clé de l'article (à défaut `CI` + REF) ; PCB → colisage (0 ou vide → 1) ; PA HT → prix d'achat (virgule décimale acceptée) ; DEP/BOMBE → DEP ; FOURNISSEURS → fournisseur (rattachement par le nom, comme avant) ; UB → sous-famille. Les lignes sans code et les lignes TOTAL sont ignorées ; un gencode en doublon est conservé.
- **Non importée** : PHOTO (les images se gèrent par « Images en lot » ou sont reprises d'une autre campagne). PV, %MGE, PV PROMO et N %MGE S/PVP sont importés à partir de la 2.17.0.
- Le fichier modèle est conservé dans `docs/MODELE_IMPORTATION_ENGAGEMENT.xlsx`. Aucun script SQL pour cette version.
- Tests : 36 tests automatisés (nouveau : import complet du modèle avec univers). Cache `file-engagement-v21`.

## [2.15.0] — 2026-12-07
### Univers : une campagne (un rayon, tous les magasins) contient plusieurs univers
- Exemple : « CAMPAGNE RDC AMEUBLEMENT 2027 » = rayon Ameublement, tous les magasins, avec les univers *Univers bureau*, *Chambre à coucher*, *Salon et séjour*, *Anniversaire*, *Autres*… Chaque univers est importé depuis **sa propre maquette Excel**.
- **Le magasin saisit tous les univers puis soumet la campagne entière d'un coup** : un seul statut par magasin et par campagne. Le circuit soumission / validation / rejet est inchangé.
- **Campagnes & articles** : l'import d'une maquette demande l'**univers** (obligatoire, suggestions des univers existants) ; filtre par univers, colonne Univers, récapitulatif « N univers : … » ; champ Univers dans la fiche article ; avertissement si des articles déjà présents dans un autre univers vont être déplacés.
- **Engagement (saisie magasin)** : articles regroupés par univers, avec une ligne de titre qui affiche l'avancement (articles saisis, colis, valeur) mise à jour en direct ; filtre par univers.
- **Consolidé** : filtre et colonne Univers (onglet « Totaux par article »), colonne UNIVERS dans l'export Excel, graphique « Valeur par univers » (remplace « Valeur par rayon », devenu inutile : une campagne = un rayon).
- **`sql/22_univers_articles.sql`** (sauvegarde avant ; à exécuter **après** le déploiement) : colonne `campagne_articles.univers` + index. Sans ce script, l'application fonctionne comme en 2.14.0 (champs univers masqués). Les articles existants restent « sans univers » jusqu'au prochain import de leur maquette.
- Hors périmètre de cette version : le rapport PDF n'est pas encore détaillé par univers.
- Tests : 35 tests automatisés (nouveaux : regroupement et avancement par univers, import avec univers obligatoire, filtre et graphique du consolidé). Cache `file-engagement-v20`.

## [2.14.0] — 2026-12-06
### Règle métier : une maquette d'engagement = un seul rayon → le rayon est porté par la campagne
- **Campagnes & articles** : nouveau champ **Rayon de la campagne** (obligatoire, colonne « Rayon » dans la liste). À l'enregistrement, les articles de la campagne **sans rayon** prennent celui de la campagne (les autres ne sont pas modifiés) ; l'import de la maquette Excel et les nouveaux articles reprennent le rayon de la campagne.
- **Validation** : le rayon n'est plus demandé à l'acheteur, il vient de la campagne et est transmis au Budget. Les **anciennes campagnes sans rayon** gardent le choix du rayon à la validation (repli).
- Écran Engagement : le rayon est affiché dans la liste des campagnes.
- **`sql/21_rayon_campagne.sql`** (sauvegarde avant ; à exécuter **après** le déploiement de cette version) : colonne `campagnes.rayon_id`, reprise automatique quand tous les articles actifs d'une campagne ont le même rayon, `transferer_engagement_budget` utilise le rayon de la campagne (le paramètre n'est plus qu'un repli ; appels à 2 arguments toujours acceptés). Sans ce script, l'application fonctionne comme en 2.13.0 (champ rayon masqué).
- Tests : 32 tests automatisés (nouveaux : rayon de la campagne sans redemande, repli campagne sans rayon, rayon obligatoire côté administration). Cache `file-engagement-v19`.

## [2.13.0] — 2026-12-06
### Audit du 06/12/2026 — Phase 3 (frontend : soumission, validation, rejet)
- **Circuit complet** : le magasin **soumet** son engagement (« 📨 Soumettre pour validation ») ; un **validateur** (acheteur / admin) le **valide** (choix du rayon puis transfert au Budget) ou le **rejette avec motif obligatoire** (≥ 5 car.) ; le magasin voit le motif, corrige et resoumet ; réouverture réservée à l'admin (motif obligatoire).
- `campagne-common.js` : statuts et badges centralisés (`STATUTS`, `statutBadge`), helpers `canSubmit` / `canValidate` / `canReopen`, `validerEngagement`, `rejeterEngagement`, `rouvrirEngagement` ; liste des rôles validateurs (`VALIDATEUR_ROLES`, alignée sur `est_validateur()`).
- `engagement.html` / `js/engagement.js` : badge de statut, boutons Soumettre / Valider / Rejeter, bandeaux (soumis, rejeté + motif, rouvert + motif), saisie verrouillée dès « soumis » ou « validé » (sauf admin), accès par lien `?camp=…&mag=…`.
- `consolide.html`, `dashboard-campagnes.html` : filtre par statut (soumis, rejeté…), KPI « À valider », graphiques à 5 statuts, actions Valider / Rejeter / Rouvrir par magasin selon le rôle. Directeur et contrôleur : lecture seule.
- Pages Budgets (`dashboard.html`, `saisie.html`, `validation.html`) : bandeau « Module legacy — utiliser de préférence le module Campagnes » (aucune autre modification).
- Service worker : cache `file-engagement-v18`.
- **`sql/20_fermeture_validation_directe.sql`** (à exécuter **après** le déploiement de cette version, **sauvegarde avant**) : le magasin ne peut plus passer brouillon → validé directement ; le transfert Budget (`transferer_engagement_budget`, seul le contrôle d'accès change par rapport à `sql/17`) devient réservé aux validateurs.
- Tests : 30 tests automatisés (nouveaux : soumission, rejet motivé, validation par l'acheteur, lecture seule directeur / contrôleur) ; fixture `soumis()` rendue indépendante de l'ordre d'exécution.

## [2.12.0] — 2026-12-06
### Audit du 06/12/2026 — Phase 2 (politiques RLS)
- Nouveau script `sql/19_rls_cycle_vie.sql` (**sauvegarde avant exécution**, relançable, après `18_cycle_vie.sql`) : politiques des tables `campagne_*` recréées de façon explicite.
- Seul changement fonctionnel : un **validateur** (`est_validateur()` : admin, acheteur ; directeur au choix) peut modifier un engagement au statut `soumis` ; les transitions exactes restent contrôlées par `trg_engagement_verrou`. Contrôleur et directeur restent en lecture seule ; un magasin ne voit et ne modifie que le sien.
- `campagne_journal` : droits d'écriture directs retirés (alimenté uniquement par les triggers).
- Contrôles fournis en fin de script (politiques réelles, politique SELECT du bucket `articles`). `docs/RLS_AUDIT.md` mis à jour.
- Frontend inchangé : l'écran de validation par l'acheteur arrive en Phase 3 (le transfert Budget sera alors ouvert au validateur).

## [2.11.0] — 2026-12-06
### Audit du 06/12/2026 — Phase 0 (nettoyage) et Phase 1 (cycle de vie)
- **Phase 0** : suppression du dossier imbriqué `file-engagement-v2.9.2/` (copie plus ancienne du projet, sans `17_fournisseurs_articles.sql`) ; `sw.js` et `manifest.json` vérifiés (tous les fichiers listés existent). Aucun fichier servi n'a changé : le cache reste `file-engagement-v17`.
- **Phase 1** — nouveau script `sql/18_cycle_vie.sql` (**sauvegarde avant exécution**, relançable, non destructif) :
  - statuts `brouillon → soumis → engage` et `soumis → rejete` ; colonnes `motif_rejet`, `motif_reouverture`, `soumis_le`, `soumis_par` ;
  - `trg_engagement_verrou` renforcé : transitions contrôlées par rôle (magasin : soumettre ; validateur : valider / rejeter un engagement soumis ; admin : tout), **motif obligatoire (≥ 5 car.)** pour rejeter et pour rouvrir, colonnes de traçabilité non modifiables directement ;
  - `trg_ligne_verrou` : saisie verrouillée en `soumis` et `engage` (non-admin), possible en `brouillon` et `rejete` ;
  - `campagne_journal` enrichi (`motif`, `old_statut`, `new_statut`) avec rattrapage de l'historique ; le motif de réouverture est désormais dans la **même ligne** `reouverture` (plus de ligne `motif_reouverture` séparée) ;
  - fonction `est_validateur()` (admin, acheteur ; directeur à confirmer) ; index sur `statut`, `campagne_id`, `magasin_id`, `article_id`, `engagement_id` (le couple `(campagne_id, magasin_id)` est déjà couvert par la contrainte unique) ;
  - compatibilité transitoire : le magasin peut encore passer `brouillon → engage` directement jusqu'au déploiement de la Phase 3.
- Les engagements existants (`brouillon`, `engage`) ne sont pas modifiés. Frontend inchangé (Phase 3). Les politiques RLS ne changent qu'en Phase 2 : un acheteur ne peut pas encore valider.

## [2.10.0] — 2026-12-06
### Un engagement de campagne = plusieurs fournisseurs → un engagement Budget par fournisseur
- Chaque **article de campagne a un fournisseur** (`campagne_articles.fournisseur_id`) : champ dans la fiche article, colonne dans la liste, **attribution en masse** aux articles affichés (filtre UB / recherche), et colonne optionnelle **FOURNISSEUR** dans le fichier Excel RDC 2027 (rapprochement par nom ou code ; fournisseurs inconnus signalés, jamais créés).
- À la validation, le transfert crée **un engagement Budget par fournisseur** (articles sans fournisseur → « A MODIFIER APRÈS »), le rayon choisi s'applique à tous ; le message indique le nombre d'engagements créés ; re-validation après réouverture : mise à jour tant qu'ils sont en brouillon / en attente.
- Script `sql/17_fournisseurs_articles.sql` (colonnes, liens multiples, fonction réécrite) — **sauvegarde avant exécution**. Sans lui, l'application fonctionne comme avant (les contrôles fournisseur restent masqués).
- 23 tests automatisés (4 nouveaux). Cache `file-engagement-v17`.
- Les 6 engagements déjà transférés restent inchangés (un seul fournisseur « A MODIFIER APRÈS »).

## [2.9.2] — 2026-12-06
### Correctif — validation des engagements (module Budgets)
- Si l'écriture du journal `validations` est refusée (politique RLS), le changement de statut de l'engagement est maintenant **annulé** au lieu de laisser un engagement validé sans trace (`validation.html`, `executeAction`).
- Nouveau script `sql/16_validations_rls.sql` : la table `validations` avait la RLS activée sans aucune politique (audit) → ajout des politiques de lecture et d'écriture (limitées aux engagements visibles par l'utilisateur) et réparation de ENG-2026-000001 resté « valide_directeur » sans journal.
- Cache `file-engagement-v16`.

## [2.9.1] — 2026-12-05
### Correctif — ancien dashboard (Budgets)
- Le bouton « 👁 Détail » de « Tous les Engagements » n'affichait qu'un message provisoire (« Module validation à venir en Phase 2 »). Il ouvre maintenant une fenêtre avec l'en-tête de l'engagement (n°, date, magasin, rayon, fournisseur, statut, montant, commentaire — dont l'origine « transfert automatique » depuis une campagne) et la **liste des articles** (code, désignation, quantité, prix, montant, total), plus un lien vers la validation. Seule modification de `dashboard.html`. Test automatisé ajouté (19 tests).
- Cache `file-engagement-v15`.

## [2.9.0] — 2026-12-05
### Phase 4 (partielle) — tests et documentation
- T4.3 : **18 tests automatisés de bout en bout** (Playwright, navigateur réel, API Supabase simulée) : redirections par rôle, sauvegarde automatique, verrouillage, validation + transfert Budget, réouverture avec motif, recherche, consolidé, rapport PDF, dashboard, smartphone. Exécution : `npm test` ; automatique sur chaque Pull Request (`.github/workflows/tests.yml`).
- T4.4 / T4.5 : `docs/ARCHITECTURE.md` (séparation Campagnes / Budgets, flux, base, sécurité) et `docs/CONTRIBUTING.md`.
- Non réalisé volontairement : T4.1 (Vite) et T4.2 (TypeScript), qui changeraient le mode de déploiement GitHub Pages.
- Corrections relevées par les tests visuels : filtres de la saisie sur 2 colonnes et libellés raccourcis sur smartphone ; rapport PDF avec 6 graphiques (ajout colis par région et top 10 articles).
- Cache `file-engagement-v14`.

## [2.8.0] — 2026-12-05
### Phase 3 — Améliorations métier & UX
- T3.1 : **sauvegarde automatique du brouillon** (15 s après la dernière saisie, et dès que l'onglet passe en arrière-plan), message « enregistré automatiquement à HH:MM », mise en pause en cas d'erreur ; l'envoi utilise un instantané des quantités (pas de perte de saisie pendant l'enregistrement) ; aucune sauvegarde auto sur un engagement validé / verrouillé.
- T3.4 : bouton « Supprimer les images de la campagne » (confirmation en tapant SUPPRIMER), option « aussi dans les autres campagnes » ; les fichiers du Storage sont conservés (images partagées).
- T3.5 : recherche plein texte multi-mots (ordre libre, sans accents ni casse) sur engagement, consolidé et articles ; nouveaux filtres « avec / sans image » et tris (désignation, valeur saisie, prix d'achat) sur la saisie.
- Déjà couverts : T3.2 (rapport PDF + tableau de bord Campagnes, v2.3 / v2.7), T3.3 (compression 700 px JPEG + vignettes à l'envoi, v2.0), T3.6 (menu « Tableau de bord » / « Budgets (ancien) », v2.3).
- Non réalisé : T3.7 (historique détaillé des quantités, optionnel).
- Cache `file-engagement-v13`.

## [2.7.0] — 2026-12-04
### Rapport PDF des engagements validés (page Consolidé)
- Bouton « 📄 Rapport PDF » : page de synthèse (statistiques clés + total par région + **total enseigne**), 4 graphiques (valeur par région, statut des magasins, top magasins, valeur par rayon), détail **par magasin groupé par région** avec total de chaque région et magasins sans engagement validé, total général, top 20 articles ; pagination et date de génération.
- Indépendant des filtres de la page (toutes régions, engagements validés uniquement) ; bibliothèques jsPDF + jspdf-autotable (CDN) ; aucun changement SQL.
- Cache `file-engagement-v12`.

## [2.6.0] — 2026-12-04
### Images partagées entre campagnes
- Envoi d'images en lot : chaque image liée est aussi copiée sur les articles de **mêmes codes** (clé, EAN ou code interne) des autres campagnes (uniquement ceux sans image, ou tous si « Remplacer les images existantes » est coché).
- Import d'articles : les nouveaux articles reprennent automatiquement l'image déjà envoyée pour le même code dans une autre campagne.
- Bouton « 🔁 Compléter depuis les autres campagnes » (page Images en lot) pour rattraper les campagnes existantes.
- Nouveau script `sql/15_propager_images.sql` (fonction `propager_images`, droits RLS de l'appelant). Sans lui, tout continue de fonctionner sans partage.
- Cache `file-engagement-v11`.

## [2.5.1] — 2026-12-04
### Correctif — liens des e-mails (confirmation, mot de passe oublié)
- Les liens redirigeaient vers `https://<compte>.github.io/` (404) au lieu de `https://<compte>.github.io/<dépôt>/`. `emailRedirectTo` ajouté à la création d'utilisateur (`dashboard.html`) et `redirectTo` corrigé (`index.html`, `dashboard.html`) : l'adresse est maintenant calculée depuis la page courante.
- **À faire côté Supabase** : Authentication > URL Configuration → Site URL = `https://<compte>.github.io/<dépôt>/` et ajout de cette adresse dans « Redirect URLs ».

## [2.5.0] — 2026-12-04
### Transfert automatique Campagne → Budgets
- À la validation d'un engagement de campagne, l'utilisateur **choisit un rayon** dans la liste, puis l'engagement est créé dans le module Budgets (table `engagements`) au statut `en_attente` (soumis pour validation), avec journal `validations`.
- Règles : fournisseur par défaut « A MODIFIER APRÈS » (code `A-MODIFIER`, à corriger ensuite) ; articles absents du catalogue Budget créés automatiquement (code = EAN/clé) ; quantité = colis × colisage ; prix = PA HT.
- Bouton « 📤 Transférer au Budget » si le transfert a échoué ou si le script SQL n'était pas encore installé ; re-validation après réouverture : mise à jour tant que l'engagement Budget est en brouillon / en attente.
- Nouveau script `sql/14_transfert_budget.sql` (table `campagne_budget_liens` + fonction `transferer_engagement_budget`) — sauvegarde de la base avant exécution ; triggers et RLS existants inchangés.
- Cache `file-engagement-v9`.

## [2.4.0] — 2026-12-04
### Affichage smartphone (module Campagnes)
- En-tête compact : marque + déconnexion, menu en une ligne défilante.
- Champs en 16 px (pas de zoom iOS), boutons et onglets plus grands, filtres pleine largeur.
- Saisie des engagements : chaque article s'affiche en **fiche** (photo, désignation, EAN, colisage, quantité, champ « colis » large) au lieu d'un tableau à 9 colonnes.
- Barre de totaux / actions compacte, collée en bas (zone de sécurité iPhone), toasts pleine largeur, KPI sur 2 colonnes, graphiques sans débordement.
- `theme-color` du navigateur ; cache `file-engagement-v8`.
- Inchangé : l'ancien `dashboard.html` (Budgets) reste la page d'accueil à l'ouverture (`index.html` non modifié) et n'est pas retouché.

## [2.3.0] — 2026-12-04
### Ajouté
- `dashboard-campagnes.html` + `js/dashboard-campagnes.js` : tableau de bord relié aux campagnes (vues `v_campagne_suivi`) — KPI (magasins engagés, taux d'engagement, brouillons, colis, valeur), statut des magasins, top 10 magasins par valeur, tableau comparatif de **toutes les campagnes**, détail par magasin. Accessible aux rôles admin, contrôleur, directeur, acheteur ; respecte le RLS.
- Menu : « Tableau de bord » pointe vers ce nouveau tableau ; l'ancien (Budgets) devient « Budgets (ancien) ». Bouton « 📈 Dashboard Campagnes » ajouté dans l'ancien `dashboard.html` (seule modification de ce fichier).
- Service worker : cache `file-engagement-v7`.

### Note
- `dashboard.html` reste le tableau de bord du module **Budgets** (tables `engagements`, `engagement_details`, `v_budget_magasin`) : il n'a aucun lien avec les tables `campagne_*`, ce qui explique qu'il ne reflétait pas les campagnes.

## [2.2.0] — 2026-12-04
### Phase 2 — Robustesse & qualité
- T2.1 : pastille « modifications non enregistrées » (engagement), avertissement à la fermeture de l'onglet et au changement de magasin / campagne.
- T2.2 : toasts avec icône et durée adaptée (erreurs 7 s) ; boutons « ⏳ … » anti double-clic (enregistrer, valider, rouvrir) ; état « Chargement… » du tableau.
- T2.3 : `humanError()` — messages clairs (réseau, session expirée, droits, doublon, script SQL manquant) sur toutes les pages ; bouton « Réessayer » si le chargement échoue ; alertes hors ligne / en ligne.
- T2.4 : `docs/RLS_AUDIT.md` (politiques documentées + points d'attention) et `sql/90_audit_rls.sql` (audit en lecture seule).
- T2.5 : réouverture avec motif obligatoire (≥ 5 car.) via `sql/13_reouverture_motif.sql` (fonction `rouvrir_engagement`, ligne `motif_reouverture` dans le journal). Sans le script, l'application propose l'ancien comportement avec avertissement.
- T2.6 : `docs/CHECKLIST_NON_REGRESSION.md` (à exécuter avant merge).
- Service worker : cache `file-engagement-v6`.

### SQL à exécuter (recette puis production)
1. `sql/13_reouverture_motif.sql`.
2. Correctif Storage (envoi d'images) :
   `create policy "articles_img_select" on storage.objects for select to authenticated using (bucket_id = 'articles');`
   (lecture seule sur un bucket déjà public ; écritures toujours réservées à l'admin).

### Inchangé (volontairement)
- Triggers de verrouillage et politiques RLS existants non modifiés.

## [2.1.0] — 2026-12-04
### Phase 0 — Préparation
- Ajout des icônes PWA manquantes `icon-192.png` et `icon-512.png` (référencées par `manifest.json`).
- Vérification de la configuration : `config.template.js` ne contient aucune clé ; `config.js` ne contient que la clé publiable `sb_publishable_…` (aucune clé `service_role`).

### Phase 1 — Stabilisation & dette technique
- T1.1 : JavaScript de `engagement.html` extrait vers `js/engagement.js`.
- T1.2 : JavaScript de `campagnes.html` extrait vers `js/campagnes.js`.
- T1.3 : JavaScript de `consolide.html` extrait vers `js/consolide.js`.
- T1.4 : JavaScript de `images.html` et `referentiels.html` extrait vers `js/images.js` et `js/referentiels.js`.
- T1.5 : dossier `js/` créé ; ordre de chargement uniforme (supabase-js → librairies → `config.js` → `campagne-common.js` → `js/<page>.js`).
- T1.6 : `resizeImg()` (dupliquée dans campagnes et images) et le raccourci `$` déplacés dans `campagne-common.js`.
- Service worker : cache `file-engagement-v5`, nouveaux fichiers ajoutés à la liste de pré-cache.

### Inchangé (volontairement)
- Aucune modification SQL, triggers (`trg_engagement_verrou`, `trg_ligne_verrou`) ni politiques RLS.
- Aucun changement fonctionnel : comportement identique à la 2.0.0.

## [2.0.0]
- Version initiale du module Campagnes (campagnes, engagement, consolidé, images, référentiels).
