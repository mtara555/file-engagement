-- =====================================================================
-- APERÇU (LECTURE SEULE) — articles du catalogue Budgets créés automatiquement par les
-- transferts de campagne (écran Budgets (ancien) > Catalogue > Articles).
-- Un article est marqué « A SUPPRIMER » s'il remplit TOUTES ces conditions :
--   - unité = PIECE, sans famille, sans rayon, sans fournisseur  (créé par le transfert)
--   - code = gencode (6 à 14 chiffres) ou « CI… »                (clé d'article de campagne)
--   - utilisé dans AUCUN engagement Budget
-- Tous les autres restent « CONSERVÉ » (ex. articles complétés à la main, ou utilisés).
-- Ne modifie rien. Vérifiez la colonne nb_a_supprimer avant de lancer sql/95.
-- =====================================================================
select count(*) filter (where d.decision = 'A SUPPRIMER') over () as nb_a_supprimer,
       count(*) over ()                                            as nb_total,
       d.decision, d.code, d.designation, d.prix_reference, d.nb_engagements
from (
  select a.code, a.designation, a.prix_reference,
         (select count(*) from public.engagement_details x where x.article_id = a.id) as nb_engagements,
         case when a.unite = 'PIECE' and a.famille_id is null and a.rayon_id is null and a.fournisseur_id is null
                   and (a.code ~ '^[0-9]{6,14}$' or a.code like 'CI%')
                   and not exists (select 1 from public.engagement_details x where x.article_id = a.id)
              then 'A SUPPRIMER' else 'CONSERVÉ' end as decision
  from public.articles a
) d
order by d.decision desc, d.code;
