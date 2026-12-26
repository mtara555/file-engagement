-- =====================================================================
-- USAGE DU MODULE BUDGETS (ANCIEN) — LECTURE SEULE, ne modifie rien. À lire chaque semaine pendant la double exploitation.
-- Alimenté par sql/migrations/30 (une trace par utilisateur, page et 12 h).
-- =====================================================================
-- 1. Par semaine et par page : accès et utilisateurs distincts (12 dernières semaines)
select date_trunc('week', vu_le)::date as semaine, page, count(*) as acces, count(distinct user_id) as utilisateurs
  from public.budgets_legacy_acces
 where vu_le > now() - interval '12 weeks'
 group by 1, 2 order by 1 desc, 2;

-- 2. Qui utilise encore le module (30 derniers jours) — à contacter avant la bascule en lecture seule
-- select u.email, a.role, a.page, count(*) as acces, max(a.vu_le)::date as dernier_acces
--   from public.budgets_legacy_acces a join auth.users u on u.id = a.user_id
--  where a.vu_le > now() - interval '30 days'
--  group by 1, 2, 3 order by acces desc;
-- (décommenter pour exécuter ; une seule requête à la fois dans le SQL Editor)
