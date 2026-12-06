# Checklist de non-régression — File Engagement (T2.6)

À exécuter **avant tout merge vers `main`**. Environnement de recette, un compte par rôle (admin, magasin, contrôleur/directeur). Console du navigateur ouverte (F12) : aucune erreur rouge attendue.

Version testée : ______  Testeur : ______  Date : ______

| # | Parcours | Résultat attendu | OK / KO | Remarque |
|---|---|---|---|---|
| 1 | Connexion + redirection par rôle | admin → accès complet ; magasin → « Mes engagements » ; global → Consolidé | | |
| 2 | Saisie magasin → brouillon → validation → verrouillage | après validation, champs et boutons désactivés | | |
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

## Sécurité (à vérifier à chaque livraison SQL)
- `sql/90_audit_rls.sql` : RLS active sur toutes les tables `campagne_*`, triggers `trg_engagement_verrou` / `trg_ligne_verrou` présents et actifs.
- Test négatif : un compte magasin ne peut ni rouvrir, ni modifier un engagement validé, ni écrire dans une campagne fermée (essayer aussi directement via l'API).
- Aucune clé `service_role` dans le dépôt.
