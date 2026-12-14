# Checklist de non-régression — File Engagement (T2.6)

À exécuter **avant tout merge vers `main`**. Environnement de recette, un compte par rôle (admin, magasin, contrôleur/directeur). Console du navigateur ouverte (F12) : aucune erreur rouge attendue.

Version testée : ______  Testeur : ______  Date : ______

| # | Parcours | Résultat attendu | OK / KO | Remarque |
|---|---|---|---|---|
| 1 | Connexion + redirection par rôle | admin → accès complet ; magasin → « Mes engagements » ; global → Consolidé | | |
| 2 | Saisie magasin → brouillon → **soumission** → verrouillage | après soumission (et après validation), champs et boutons de saisie désactivés | | |
| 3 | Réouverture | seul l'admin voit « Rouvrir » ; **motif obligatoire (≥ 5 car.)** ; ligne `reouverture` avec le motif dans `campagne_journal` (colonne `motif`) | | |
| 4 | Import Excel : modèle standard | quantités appliquées, erreurs de lignes listées, rien d'enregistré avant « Enregistrer » | | |
| 5 | Import Excel : format RDC 2027 (fichier de référence) | colonne COLIS du magasin détectée / choisie, totaux identiques à la référence | | |
| 6 | Export Excel (engagement et consolidé) | fichiers ouverts sans erreur, montants cohérents | | |
| 7 | Consolidé : filtres région / rayon | totaux, graphiques et export suivent les filtres | | |
| 8 | Images : envoi unitaire + en lot, affichage | image visible dans engagement ; erreur claire si refus | | |
| 9 | Campagne fermée / hors période | non-admin : saisie bloquée (interface **et** serveur) ; admin : modification possible | | |
| 10 | Première connexion | changement de mot de passe forcé (8 car. min.) | | |
| 11 | Montants en DH, dates Maroc (fuseau Africa/Casablanca) | formats fr-FR, dates correctes autour de minuit | | |
| 12 | Déploiement statique GitHub Pages | toutes les pages chargent, `js/*.js` et icônes en 200, pas d'erreur de service worker | | |

## Contrôles propres à la Phase 2
| # | Contrôle | Résultat attendu | OK / KO |
|---|---|---|---|
| 13 | Modifier une quantité sans enregistrer | pastille « ● n modification(s) non enregistrée(s) » + bouton Enregistrer en surbrillance | |
| 14 | Fermer l'onglet / changer de campagne avec des modifications | avertissement du navigateur / confirmation | |
| 15 | Couper le réseau puis enregistrer | message « Connexion impossible… », saisie conservée à l'écran | |
| 16 | Double clic sur Enregistrer / Valider | une seule exécution, bouton « ⏳ … » pendant l'action | |

## Contrôles propres à la Phase 3 (cycle de vie)
| # | Contrôle | Résultat attendu | OK / KO |
|---|---|---|---|
| 17 | Magasin : « Soumettre pour validation » | badge « Soumis », saisie verrouillée, bandeau « en attente de validation » | |
| 18 | Acheteur : ouvrir l'engagement soumis (Consolidé → Voir) | quantités en lecture seule ; boutons Valider / Rejeter visibles | |
| 19 | Acheteur : Rejeter avec motif trop court (< 5 car.) | refus ; avec motif valable : statut « Rejeté » | |
| 20 | Magasin : engagement rejeté | motif visible, saisie possible, resoumission possible | |
| 21 | Acheteur : Valider (rayon choisi) | statut « Validé », transfert Budget (message du nombre d'engagements) — après `sql/20` | |
| 22 | Directeur / contrôleur | redirigés vers le Consolidé, aucun bouton d'action | |
| 23 | Magasin : tentative de validation directe via l'API | refusée par le serveur (après `sql/20`) | |
| 24 | Pages Budgets (ancien) | bandeau « Module legacy » affiché, fonctionnement inchangé | |
| 25 | Admin : Campagnes → Modifier | champ « Rayon de la campagne » obligatoire ; enregistrement refusé sans rayon | |
| 26 | Acheteur : valider un engagement d'une campagne avec rayon | aucune fenêtre de choix de rayon ; l'engagement Budget créé porte le rayon de la campagne (après `sql/21`) | |
| 27 | Campagne ancienne sans rayon | liste : badge « à définir » ; à la validation, le choix du rayon est demandé | |
| 28 | Admin : importer une maquette Excel | l'univers est obligatoire (ex. Univers bureau) ; les articles importés portent cet univers | |
| 29 | Admin : réimporter un article déjà présent dans un autre univers | message de confirmation avant déplacement | |
| 30 | Magasin : écran de saisie | articles regroupés par univers, avancement par univers, filtre par univers ; une seule soumission pour toute la campagne | |
| 32 | Admin : importer `docs/MODELE_IMPORTATION_ENGAGEMENT.xlsx` rempli | articles créés avec REF, GENCODE, DEP, fournisseur, PCB, PA HT, UB et l'univers saisi ; lignes TOTAL ignorées | |
| 33 | Import du modèle avec PV / %MGE / PV PROMO / N %MGE (après `sql/23`) | valeurs visibles dans la liste admin ; marges en % (0,35 devient 35 %) | |
| 34 | Fiche article (ajout / modification) | 4 champs PV, %MGE, PV PROMO, N %MGE enregistrés | |
| 35 | Écran magasin, consolidé, exports Excel, rapport PDF | PV et marges présents partout ; smartphone : ligne compacte sans décalage de la saisie | |
| 36 | Compte magasin AVEC rayon | ne voit que la campagne de son rayon ; saisie et soumission normales | |
| 37 | Compte magasin SANS rayon | message « aucun rayon », aucune campagne | |
| 38 | Directeur | voit les campagnes de tous les rayons, données de son magasin seul ; aucun bouton de saisie, d'enregistrement ni de soumission | |
| 39 | Manager d'un autre rayon / d'un autre magasin | ne voit pas l'engagement ; impossible d'en créer un sur une autre campagne (testé côté base) | |
| 40 | Import d'une maquette | refusé au-delà de 500 articles dans un univers ou de 12 univers dans la campagne | |
| 41 | Écran de saisie d'une grosse campagne | onglets par univers, 500 articles affichés en entier | |
| 42 | Acheteur / admin : Consolidé › « Budgets par magasin » | saisie, « même budget pour tous », import / export Excel, enregistrement ; montant vidé = budget supprimé | |
| 43 | Magasin : écran de saisie | barre budget / engagé / reste ; en dépassement : rouge + alerte, **la soumission reste possible** | |
| 44 | Consolidé, tableau de bord, exports Excel et PDF | colonnes Budget / Reste, KPI « Budget total » et « Dépassements », lignes en dépassement en rouge | |
| 45 | Manager / directeur | ne voit que le budget de son magasin (manager : campagne de son rayon) ; ne peut pas le modifier | |
| 46 | Acheteur de rayon | voit et administre les campagnes de son rayon (rayon imposé, non modifiable), tous les magasins ; ne supprime ni campagne ni engagement | |
| 47 | Expert de zone | voit uniquement les magasins de sa zone ; valide / rejette / rouvre / fixe les budgets dans sa zone ; rien hors zone | |
| 48 | Directeur magasin | consulte toutes les campagnes, données de son magasin seul, aucune action | |
| 49 | Manager de rayon | saisit et soumet pour son rayon et son magasin ; ne peut pas valider lui-même | |
| 50 | Comptes sans rayon / expert sans zone / magasin sans zone | aucune donnée visible (message explicite) | |
| 51 | Audit `sql/audit/90_audit_rls.sql` (après chaque migration, puis chaque mois) | ligne RÉSUMÉ = OK, 0 alerte | |
| 52 | `select * from public.etat_migrations();` | aucune ligne « MANQUANTE » ni « à appliquer » | |
| 53 | Pull Request contenant une migration | workflow Tests vert (`check:sql` + tests de bout en bout) | |
| 51 | Gouvernance SQL : `sql/audit/90_audit_rls.sql` | première ligne `SYNTHÈSE | OK` (0 alerte) ; toute alerte est corrigée par une migration, pas dans le tableau de bord | |
| 52 | Registre : `select * from public.etat_migrations();` | aucune ligne « MANQUANTE : à exécuter » | |
| 53 | Pull Request avec une migration | `npm run check:sql` vert (numérotation, en-tête, CHANGELOG, aucune remise à zéro) | |
| 31 | Consolidé | filtre et colonne Univers, graphique « Valeur par univers », colonne UNIVERS dans l'export Excel | |

## Sécurité (à vérifier à chaque livraison SQL)
- `sql/audit/90_audit_rls.sql` : RLS active sur toutes les tables `campagne_*`, triggers `trg_engagement_verrou` / `trg_ligne_verrou` présents et actifs.
- Test négatif : un compte magasin ne peut ni rouvrir, ni modifier un engagement validé, ni écrire dans une campagne fermée (essayer aussi directement via l'API).
- Aucune clé `service_role` dans le dépôt.
