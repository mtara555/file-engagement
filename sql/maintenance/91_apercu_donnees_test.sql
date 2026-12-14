-- =====================================================================
-- APERÇU (LECTURE SEULE) — ce que contient la base avant une réinitialisation
-- À lancer AVANT sql/maintenance/92_reinitialisation_tests.sql. Ne modifie rien.
-- =====================================================================
select 'Campagnes'                                   as donnee, count(*) as nb from public.campagnes
union all select 'Articles de campagne',               count(*) from public.campagne_articles
union all select 'Engagements de campagne',            count(*) from public.campagne_engagements
union all select '  dont brouillon',                   count(*) from public.campagne_engagements where statut = 'brouillon'
union all select '  dont soumis',                      count(*) from public.campagne_engagements where statut = 'soumis'
union all select '  dont rejeté',                      count(*) from public.campagne_engagements where statut = 'rejete'
union all select '  dont validé (engage)',             count(*) from public.campagne_engagements where statut = 'engage'
union all select 'Lignes de saisie',                   count(*) from public.campagne_lignes
union all select 'Journal des campagnes',              count(*) from public.campagne_journal
union all select 'Transferts vers le Budget (liens)',  count(*) from public.campagne_budget_liens
union all select 'Engagements Budget créés par transfert (seront supprimés)',
                 count(*) from public.engagements where id in (select budget_engagement_id from public.campagne_budget_liens)
union all select 'Engagements Budget TOTAL (module Budgets)', count(*) from public.engagements
union all select 'Magasins (conservés)',               count(*) from public.magasins
union all select 'Profils utilisateurs (conservés)',   count(*) from public.profiles
union all select 'Rayons (conservés)',                 count(*) from public.rayons
union all select 'Fournisseurs (conservés)',           count(*) from public.fournisseurs;
-- Si « Engagements Budget TOTAL » est supérieur aux « créés par transfert », le module Budgets
-- contient d'autres données : elles ne seront PAS touchées par sql/92.
