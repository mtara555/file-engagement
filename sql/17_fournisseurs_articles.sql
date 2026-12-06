-- ============================================================
-- Un engagement de campagne contient des articles de PLUSIEURS fournisseurs
-- → le transfert vers le module Budgets crée UN engagement Budget PAR FOURNISSEUR.
-- 1. campagne_articles.fournisseur_id  (fournisseur de l'article ; vide = « A MODIFIER APRÈS »)
-- 2. campagne_budget_liens : plusieurs liens par engagement de campagne (un par fournisseur)
-- 3. fonction transferer_engagement_budget réécrite (remplace celle du script 14)
-- À exécuter après 14. ⚠ Base en production : sauvegarder avant. Triggers / RLS existants inchangés.
-- ============================================================

-- 1 & 2. Colonnes (même type que fournisseurs.id)
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.fournisseurs'::regclass and a.attname = 'id';
  execute format('alter table public.campagne_articles add column if not exists fournisseur_id %s', t);
  execute format('alter table public.campagne_budget_liens add column if not exists fournisseur_id %s', t);
end $$;

-- liens déjà créés (un seul fournisseur : « A MODIFIER APRÈS ») : on renseigne le fournisseur réel de l'engagement Budget
update public.campagne_budget_liens l
   set fournisseur_id = (select e.fournisseur_id from public.engagements e where e.id = l.budget_engagement_id)
 where l.fournisseur_id is null;

alter table public.campagne_budget_liens drop constraint if exists campagne_budget_liens_pkey;
alter table public.campagne_budget_liens add primary key (engagement_id, budget_engagement_id);
create unique index if not exists campagne_budget_liens_fou on public.campagne_budget_liens (engagement_id, fournisseur_id);

-- 3. Transfert : un engagement Budget par fournisseur ; retourne le nombre d'engagements Budget créés / mis à jour
create or replace function public.transferer_engagement_budget(p_engagement_id uuid, p_rayon_id text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  e public.campagne_engagements; c public.campagnes;
  v_rayon public.rayons.id%type; v_def public.fournisseurs.id%type; v_eng public.engagements.id%type;
  g record; v_statut text; v_nb int; v_n int := 0;
begin
  select * into e from public.campagne_engagements where id = p_engagement_id;
  if not found then raise exception 'Engagement de campagne introuvable'; end if;
  if not (public.est_admin() or public.est_mon_magasin(e.magasin_id)) then raise exception 'Accès refusé'; end if;
  if e.statut <> 'engage' then raise exception 'L''engagement doit être validé avant le transfert'; end if;
  select * into c from public.campagnes where id = e.campagne_id;

  select id into v_rayon from public.rayons where id::text = p_rayon_id;
  if v_rayon is null then raise exception 'Rayon introuvable'; end if;

  select count(*) into v_nb from public.campagne_lignes l join public.campagne_articles a on a.id = l.article_id
   where l.engagement_id = e.id and l.colis > 0 and a.actif;
  if v_nb = 0 then raise exception 'Aucune quantité à transférer'; end if;

  -- fournisseur par défaut pour les articles sans fournisseur
  select id into v_def from public.fournisseurs where code = 'A-MODIFIER' limit 1;
  if v_def is null then
    insert into public.fournisseurs(nom, code, actif) values ('A MODIFIER APRÈS', 'A-MODIFIER', true) returning id into v_def;
  end if;

  -- articles de campagne absents du catalogue Budget
  insert into public.articles(code, designation, unite, prix_reference, actif)
  select distinct on (a.cle) a.cle, a.designation, 'PIECE', coalesce(a.pa_ht, 0), true
  from public.campagne_lignes l join public.campagne_articles a on a.id = l.article_id
  where l.engagement_id = e.id and l.colis > 0 and a.actif
    and not exists (select 1 from public.articles x where x.code = a.cle)
  order by a.cle;

  -- un engagement Budget par fournisseur
  for g in
    select coalesce(a.fournisseur_id, v_def) as fid
    from public.campagne_lignes l join public.campagne_articles a on a.id = l.article_id
    where l.engagement_id = e.id and l.colis > 0 and a.actif
    group by 1
  loop
    v_eng := null;
    select budget_engagement_id into v_eng from public.campagne_budget_liens where engagement_id = e.id and fournisseur_id = g.fid;
    if v_eng is not null then
      select statut into v_statut from public.engagements where id = v_eng;
      if found then
        if v_statut not in ('brouillon', 'en_attente') then
          raise exception 'Un engagement Budget de ce transfert est déjà traité (statut : %) : modification impossible', v_statut;
        end if;
        delete from public.engagement_details where engagement_id = v_eng;
        update public.engagements set rayon_id = v_rayon, updated_at = now() where id = v_eng;
      else
        v_eng := null;
      end if;
    end if;

    if v_eng is null then
      insert into public.engagements(magasin_id, fournisseur_id, rayon_id, date_engagement, commentaire, statut, created_by)
      values (e.magasin_id, g.fid, v_rayon, public.date_maroc(),
              'Campagne ' || c.code || ' — ' || c.libelle || ' (transfert automatique)', 'en_attente', auth.uid())
      returning id into v_eng;
      insert into public.validations(engagement_id, statut_avant, statut_apres, action, valideur_id, commentaire)
      values (v_eng, 'brouillon', 'en_attente', 'soumettre', auth.uid(), 'Transfert automatique depuis la campagne ' || c.code);
      delete from public.campagne_budget_liens where engagement_id = e.id and fournisseur_id = g.fid;
      insert into public.campagne_budget_liens(engagement_id, budget_engagement_id, fournisseur_id) values (e.id, v_eng, g.fid);
    end if;

    insert into public.engagement_details(engagement_id, article_id, quantite, prix_unitaire)
    select v_eng, x.id, l.colis * a.colisage, coalesce(a.pa_ht, 0)
    from public.campagne_lignes l
    join public.campagne_articles a on a.id = l.article_id
    join lateral (select id from public.articles where code = a.cle limit 1) x on true
    where l.engagement_id = e.id and l.colis > 0 and a.actif and coalesce(a.fournisseur_id, v_def) = g.fid;

    v_n := v_n + 1;
  end loop;

  return v_n::text;
end $$;

revoke all on function public.transferer_engagement_budget(uuid, text) from public, anon;
grant execute on function public.transferer_engagement_budget(uuid, text) to authenticated;

-- Vérification (lecture seule)
select column_name from information_schema.columns where table_schema = 'public' and table_name in ('campagne_articles', 'campagne_budget_liens') and column_name = 'fournisseur_id';
