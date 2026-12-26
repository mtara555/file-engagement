# Ouverture d'un compte — checklist

## Informations obligatoires selon le rôle
| Rôle (`profiles.role`) | Magasin | Rayon | Zone |
|---|---|---|---|
| `admin` | — | — | — |
| `controleur` | — | — | — |
| `acheteur` | — | oui | — |
| `expert_zone` | — | oui | oui (compte **et** magasins) |
| `directeur` | oui | — | — |
| `consultation` (manager de rayon) | oui | oui | — |

## Étapes
1. Créer l'utilisateur (Supabase › Authentication › Users).
2. Renseigner `profiles.role` (écran Utilisateurs de « Budgets (legacy) », réservé à l'administrateur).
3. Renseigner magasin / rayon / zone selon le tableau.
4. Expert de zone : vérifier que les magasins de la zone ont bien leur `zone`.
5. Se connecter avec le compte : les campagnes attendues sont visibles et aucun message rouge n'apparaît.
6. Contrôle global : exécuter `sql/maintenance/96_comptes_incomplets.sql` (résultat vide attendu).

## Si l'utilisateur voit « Aucune donnée à afficher »
Le message nomme l'information manquante. La compléter, puis demander à l'utilisateur de se reconnecter.
