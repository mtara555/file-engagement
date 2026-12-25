-- =====================================================================
-- COMPTES INCOMPLETS (A.1) — LECTURE SEULE, ne modifie rien.
-- Une ligne par compte qui ne verra aucune donnée dans le module Campagnes.
-- Résultat vide = tous les comptes sont correctement paramétrés.
-- =====================================================================
with c as (
  select u.email, p.role, p.id as profil_id,
         to_jsonb(p) ->> 'magasin_id' as magasin_id,
         to_jsonb(p) ->> 'rayon_id'   as rayon_id,
         to_jsonb(p) ->> 'zone'       as zone,
         coalesce(p.role, '') not in ('admin','controleur','acheteur','expert_zone','directeur') as manager
    from auth.users u
    left join public.profiles p on p.id = u.id
),
d as (
  select email, role,
         case when profil_id is null then 'profil absent'
              else concat_ws(', ',
                case when (manager or role in ('acheteur','expert_zone')) and rayon_id is null then 'rayon' end,
                case when role = 'expert_zone' and zone is null then 'zone' end,
                case when (manager or role = 'directeur') and magasin_id is null then 'magasin' end,
                case when role = 'expert_zone' and zone is not null and not exists (
                       select 1 from public.magasins m
                        where m.actif is not false and to_jsonb(m) ->> 'zone' = c.zone) then 'aucun magasin actif dans sa zone' end)
         end as manque
    from c
)
select email, role, manque from d where manque <> '' order by role, email;
