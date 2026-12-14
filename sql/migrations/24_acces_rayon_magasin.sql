-- =====================================================================
-- ACCÈS PAR RAYON ET PAR MAGASIN (module Campagnes)
--
-- Règles métier :
--  * MANAGER DE RAYON (compte « magasin / consultation » lié à un rayon) :
--    ne voit et ne saisit QUE les campagnes de SON rayon, pour SON magasin.
--    Un compte magasin SANS rayon ne voit aucune campagne (sécurité par défaut) :
--    l'administrateur doit renseigner son rayon (Budgets (ancien) > Utilisateurs).
--  * DIRECTEUR (de magasin) : LECTURE SEULE ; consulte les campagnes de TOUS les rayons,
--    mais uniquement les données de SON magasin. (Il n'est plus un lecteur « global ».)
--  * ADMIN : tout. ACHETEUR : lecture globale + valide / rejette les engagements soumis.
--    CONTRÔLEUR : lecture globale seule.
--
-- Prérequis : sql/10 à 23. Relançable. SAUVEGARDER avant exécution.
-- À exécuter APRÈS le déploiement du frontend v2.18.0, puis RENSEIGNER LE RAYON de chaque
-- compte magasin (sinon ces comptes ne voient plus de campagne).
-- =====================================================================

-- 1. Rayon rattaché au compte (manager de rayon)
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.rayons'::regclass and a.attname = 'id';
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'profiles' and column_name = 'rayon_id') then
    execute format('alter table public.profiles add column rayon_id %s references public.rayons(id) on delete set null', t);
  end if;
end $$;

-- 2. Fonctions d'accès
-- Lecteurs globaux : le directeur n'en fait plus partie (limité à son magasin)
create or replace function public.est_lecteur_global() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin','controleur','acheteur'));
$$;

create or replace function public.est_directeur() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'directeur');
$$;

create or replace function public.est_directeur_magasin(mid anyelement) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'directeur' and magasin_id = mid);
$$;

-- Compte « magasin » (manager de rayon) : ni global, ni directeur
create or replace function public.est_manager_rayon() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role not in ('admin','controleur','acheteur','directeur'));
$$;

-- La campagne appartient au rayon du compte (rayon non renseigné = aucun accès)
create or replace function public.campagne_du_mon_rayon(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join public.campagnes c on c.id = cid
                 where p.id = auth.uid() and p.rayon_id is not null and c.rayon_id = p.rayon_id);
$$;

create or replace function public.peut_voir_campagne(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_lecteur_global() or public.est_directeur()
      or (public.est_manager_rayon() and public.campagne_du_mon_rayon(cid));
$$;

-- Saisie : manager de rayon, pour son magasin, sur une campagne de son rayon
create or replace function public.peut_saisir(mid anyelement, cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_manager_rayon() and public.est_mon_magasin(mid) and public.campagne_du_mon_rayon(cid);
$$;

-- 3. Politiques RLS (remplacent celles de sql/19)
drop policy if exists camp_sel on public.campagnes;
create policy camp_sel on public.campagnes for select to authenticated
  using (public.peut_voir_campagne(id));

drop policy if exists art_sel on public.campagne_articles;
create policy art_sel on public.campagne_articles for select to authenticated
  using ((actif or public.est_lecteur_global()) and public.peut_voir_campagne(campagne_id));

drop policy if exists eng_sel on public.campagne_engagements;
create policy eng_sel on public.campagne_engagements for select to authenticated
  using (public.est_lecteur_global()
         or public.est_directeur_magasin(magasin_id)
         or (public.est_manager_rayon() and public.est_mon_magasin(magasin_id) and public.campagne_du_mon_rayon(campagne_id)));

drop policy if exists eng_ins on public.campagne_engagements;
create policy eng_ins on public.campagne_engagements for insert to authenticated
  with check (public.est_admin() or public.peut_saisir(magasin_id, campagne_id));

drop policy if exists eng_upd on public.campagne_engagements;
create policy eng_upd on public.campagne_engagements for update to authenticated
  using (public.est_admin()
         or public.peut_saisir(magasin_id, campagne_id)
         or (public.est_validateur() and statut = 'soumis'))
  with check (public.est_admin()
         or public.peut_saisir(magasin_id, campagne_id)
         or public.est_validateur());

-- lignes : lecture = engagement visible (la RLS de campagne_engagements s'applique à la sous-requête)
drop policy if exists lig_sel on public.campagne_lignes;
create policy lig_sel on public.campagne_lignes for select to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id));

drop policy if exists lig_wr on public.campagne_lignes;
create policy lig_wr on public.campagne_lignes for all to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.peut_saisir(e.magasin_id, e.campagne_id))))
  with check (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.peut_saisir(e.magasin_id, e.campagne_id))));

-- 4. Vue de suivi : un compte magasin / directeur ne voit que SON magasin (sinon les autres
--    magasins apparaîtraient « non commencés » faute de droit de lecture sur leurs engagements)
create or replace view public.v_campagne_suivi with (security_invoker = true) as
select c.id as campagne_id, m.id as magasin_id, m.code, m.nom,
       coalesce(e.statut, 'non_commence') as statut,
       e.engage_le, e.updated_at,
       (select count(*) from public.campagne_articles a where a.campagne_id = c.id and a.actif) as nb_articles,
       count(l.article_id) filter (where l.colis > 0 and a.actif)                              as nb_saisis,
       coalesce(sum(l.colis) filter (where a.actif), 0)                                        as total_colis,
       coalesce(sum(l.colis * a.colisage * coalesce(a.pa_ht,0)) filter (where a.actif), 0)     as valeur
from public.campagnes c
cross join public.magasins m
left join public.campagne_engagements e on e.campagne_id = c.id and e.magasin_id = m.id
left join public.campagne_lignes l      on l.engagement_id = e.id
left join public.campagne_articles a    on a.id = l.article_id
where m.actif is not false
  and (public.est_lecteur_global() or public.est_mon_magasin(m.id))
group by c.id, m.id, m.code, m.nom, e.id, e.statut, e.engage_le, e.updated_at;

-- =====================================================================
-- APRÈS EXÉCUTION — À FAIRE
-- 1) Comptes magasin SANS rayon (ils ne voient aucune campagne tant que le rayon n'est pas renseigné) :
--    select u.email, p.role, m.nom as magasin
--    from public.profiles p join auth.users u on u.id = p.id left join public.magasins m on m.id = p.magasin_id
--    where p.role not in ('admin','controleur','acheteur','directeur') and p.rayon_id is null
--    order by m.nom, u.email;
--    -> renseigner le rayon : Budgets (ancien) > Utilisateurs > Modifier > « Rayon ».
-- 2) Directeurs sans magasin (ne verraient aucune donnée) :
--    select u.email from public.profiles p join auth.users u on u.id = p.id
--    where p.role = 'directeur' and p.magasin_id is null;
-- 3) Contrôle des politiques : sql/audit/90_audit_rls.sql
--
-- ANNULATION : réexécuter sql/migrations/19_rls_cycle_vie.sql, puis dans la fonction est_lecteur_global()
--   remettre ('admin','controleur','directeur','acheteur'), et ré-exécuter la vue v_campagne_suivi de sql/10.
-- =====================================================================
