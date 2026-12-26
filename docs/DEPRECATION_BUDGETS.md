# Plan de dépréciation du module Budgets (ancien)

**Statut : legacy, en cours de dépréciation** (depuis la version 2.27.0). Le module Campagnes (`engagement`, `consolide`, `dashboard-campagnes`) est le parcours cible pour les engagements commerciaux annuels. Le module Budgets (`dashboard`, `saisie`, `validation`) reste disponible et inchangé pendant la période de double exploitation.

> ⚠ **Les dates ci-dessous sont des propositions à valider par le métier** (acheteur, contrôle de gestion). Aucune n'est décidée tant que la colonne « Décision » n'est pas renseignée. S0 = date de mise en production de la 2.27.0.

## 1. Calendrier proposé
| Jalon | Proposition | Condition de passage | Décision (date, validé par) |
|---|---|---|---|
| **S0** — Signalétique | Mise en production 2.27.0 : bandeau « Module Budgets (ancien) » sur les 3 écrans, menu « Budgets (legacy) », compteur d'accès | — | |
| **Double exploitation** | S0 → S0 + 8 semaines | Suivi hebdomadaire de `sql/maintenance/99_usage_budgets_legacy.sql` | |
| **Lecture seule** | À S0 + 8 semaines | Aucun accès d'un autre profil que l'administrateur et le contrôleur pendant 4 semaines consécutives ; engagements en cours transférés ou clôturés | |
| **Retrait du menu et des redirections** | À lecture seule + 4 semaines | Aucune demande d'exception ouverte | |
| **Archivage** | Après le retrait | Export des tables Budgets validé par le contrôle de gestion | |

## 2. Ce qui est conservé
- **Toutes les données Budgets existantes** (engagements, détails, validations, articles) restent en base, y compris après la lecture seule : aucune suppression n'est prévue par ce plan.
- Les engagements Budget déjà créés par le transfert depuis les campagnes restent consultables.
- La fonction `transferer_engagement_budget` et ses tables **ne sont pas supprimées tant que le module Budgets est utilisé** (décision C.3 à prendre séparément : transfert automatique ou action séparée).
- Le module Campagnes ne dépend d'aucune page Budgets, sauf ce transfert.

## 3. Ce qui change pour chaque rôle
| Rôle | Aujourd'hui | Après la lecture seule | Après le retrait |
|---|---|---|---|
| Administrateur, contrôleur | Lien « Budgets (legacy) » dans le menu | Consultation seule | Accès par procédure d'exception |
| Acheteur, expert de zone, directeur, compte magasin | Pas de lien dans le menu ; la connexion peut encore les envoyer vers Budgets quand aucune campagne n'est ouverte | Consultation seule | Redirection vers le module Campagnes |

## 4. Suivi de la double exploitation
- Le compteur (`budgets_legacy_acces`, migration 30) enregistre au plus **un accès par utilisateur, par page et par 12 h**. Lecture : administrateur uniquement, via `sql/maintenance/99_usage_budgets_legacy.sql`.
- Revue hebdomadaire proposée : nombre d'accès et d'utilisateurs distincts par page ; liste des utilisateurs actifs à prévenir avant chaque jalon.
- Le compteur mesure les ouvertures de page, pas les actions effectuées.

## 5. Contacts et procédure d'exception
- Responsable métier (décision du calendrier) : **[à renseigner]**
- Contrôle de gestion : **[à renseigner]**
- Support applicatif : **[à renseigner]**
- Exception : un utilisateur qui a encore besoin d'une fonction Budgets le signale au support avec le besoin et la date de fin ; l'exception est tracée dans le tableau ci-dessous et revue à chaque jalon.

| Date | Demandeur | Besoin | Fin prévue | Décision |
|---|---|---|---|---|
| | | | | |

## 6. Validation et communication
- [ ] Calendrier validé par le métier (acheteur, contrôle de gestion) — date : …
- [ ] Dates communiquées aux utilisateurs (message, affichage) — date : …
- [ ] Contacts renseignés dans la section 5.
