-- =====================================================================
-- REVUE DES COMPTES — LECTURE SEULE, ne modifie rien.
-- À lire avec l'équipe : chaque compte, son rôle et son périmètre sont-ils ceux attendus ?
-- Surveiller : rôle admin / acheteur / expert_zone inconnu, rayon ou zone inattendus,
-- compte récent ou jamais connecté ayant un rôle élevé.
-- =====================================================================
select u.email, p.role, r.libelle as rayon, to_jsonb(p) ->> 'zone' as zone, m.code as magasin,
       p.actif, u.created_at::date as cree_le, p.updated_at::date as profil_modifie_le,
       u.last_sign_in_at::date as derniere_connexion
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.rayons   r on r.id::text = to_jsonb(p) ->> 'rayon_id'
  left join public.magasins m on m.id = p.magasin_id
 order by case p.role when 'admin' then 1 when 'acheteur' then 2 when 'expert_zone' then 3 when 'controleur' then 4 when 'directeur' then 5 else 6 end,
          u.email;
