-- ============================================================
-- Transfert d'un engagement de CAMPAGNE validé vers le module BUDGETS
-- (table engagements, statut « en_attente » = soumis pour validation)
-- À exécuter APRÈS 10 et 13. SAUVEGARDER la base avant (projet en production).
-- Ne modifie ni les triggers ni les politiques RLS existants.
-- Règles : article absent du catalogue Budget → créé (code = EAN/clé) ;
--          fournisseur = « A MODIFIER APRÈS » (code A-MODIFIER) ;
--          quantité = colis × colisage ; prix = PA HT ; rayon choisi par l'utilisateur.
-- ============================================================

-- 1. Table de liaison (évite de toucher campagne_engagements, verrouillé par trigger)
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.engagements'::regclass and a.attname = 'id';
  execute format($f$
    create table if not exists public.campagne_budget_liens (
      engagement_id        uuid primary key references public.campagne_engagements(id) on delete cascade,
      budget_engagement_id %s not null,
      created_at           timestamptz default now()
    )$f$, t);
end $$;

alter table public.campagne_budget_liens enable row level security;
drop policy if exists lien_sel on public.campagne_budget_liens;
create policy lien_sel on public.campagne_budget_liens for select to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id));
grant select on public.campagne_budget_liens to authenticated;   -- écriture : uniquement via la fonction

-- 2. Fonction de transfert
create or replace function public.transferer_engagement_budget(p_engagement_id uuid, p_rayon_id text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  e public.campagne_engagements; c public.campagnes;
  v_rayon public.rayons.id%type; v_fou public.fournisseurs.id%type; v_eng public.engagements.id%type;
  v_statut text; v_nb int;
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

  -- fournisseur par défaut
  select id into v_fou from public.fournisseurs where code = 'A-MODIFIER' limit 1;
  if v_fou is null then
    insert into public.fournisseurs(nom, code, actif) values ('A MODIFIER APRÈS', 'A-MODIFIER', true) returning id into v_fou;
  end if;

  -- articles de campagne absents du catalogue Budget
  insert into public.articles(code, designation, unite, prix_reference, actif)
  select distinct on (a.cle) a.cle, a.designation, 'PIECE', coalesce(a.pa_ht, 0), true
  from public.campagne_lignes l join public.campagne_articles a on a.id = l.article_id
  where l.engagement_id = e.id and l.colis > 0 and a.actif
    and not exists (select 1 from public.articles x where x.code = a.cle)
  order by a.cle;

  -- engagement Budget déjà créé ? (re-validation après réouverture)
  select budget_engagement_id into v_eng from public.campagne_budget_liens where engagement_id = e.id;
  if v_eng is not null then
    select statut into v_statut from public.engagements where id = v_eng;
    if found then
      if v_statut not in ('brouillon', 'en_attente') then
        raise exception 'L''engagement Budget est déjà traité (statut : %) : modification impossible', v_statut;
      end if;
      delete from public.engagement_details where engagement_id = v_eng;
      update public.engagements set rayon_id = v_rayon, updated_at = now() where id = v_eng;
    else
      v_eng := null;
    end if;
  end if;

  if v_eng is null then
    insert into public.engagements(magasin_id, fournisseur_id, rayon_id, date_engagement, commentaire, statut, created_by)
    values (e.magasin_id, v_fou, v_rayon, public.date_maroc(),
            'Campagne ' || c.code || ' — ' || c.libelle || ' (transfert automatique)', 'en_attente', auth.uid())
    returning id into v_eng;
    insert into public.validations(engagement_id, statut_avant, statut_apres, action, valideur_id, commentaire)
    values (v_eng, 'brouillon', 'en_attente', 'soumettre', auth.uid(), 'Transfert automatique depuis la campagne ' || c.code);
    insert into public.campagne_budget_liens(engagement_id, budget_engagement_id) values (e.id, v_eng)
      on conflict (engagement_id) do update set budget_engagement_id = excluded.budget_engagement_id;
  end if;

  insert into public.engagement_details(engagement_id, article_id, quantite, prix_unitaire)
  select v_eng, x.id, l.colis * a.colisage, coalesce(a.pa_ht, 0)
  from public.campagne_lignes l
  join public.campagne_articles a on a.id = l.article_id
  join lateral (select id from public.articles where code = a.cle limit 1) x on true
  where l.engagement_id = e.id and l.colis > 0 and a.actif;

  return v_eng::text;
end $$;

revoke all on function public.transferer_engagement_budget(uuid, text) from public, anon;
grant execute on function public.transferer_engagement_budget(uuid, text) to authenticated;

-- 3. DIAGNOSTIC (lecture seule) à lancer AVANT si doute : colonnes obligatoires des tables Budget
-- select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns
-- where table_schema='public' and table_name in ('articles','fournisseurs','engagements','engagement_details','validations')
-- order by table_name, ordinal_position;
