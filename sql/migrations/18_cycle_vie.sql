-- =====================================================================
-- PHASE 1 (audit du 06/12/2026) — Cycle de vie des engagements de campagne
--   brouillon -> soumis -> engage (validé)
--                  |-> rejete -> (soumis | brouillon)
--   engage / soumis -> brouillon : réouverture ADMIN avec motif obligatoire
--
-- Prérequis : sql/migrations/10 à 17.
-- À exécuter dans Supabase > SQL Editor APRÈS 10 à 17. Relançable.
-- ⚠ SAUVEGARDER LA BASE AVANT EXÉCUTION (production).
-- Migration NON DESTRUCTIVE : les engagements 'brouillon' et 'engage'
-- existants ne sont pas modifiés. Les rôles et les politiques RLS ne
-- changent pas (Phase 2).
--
-- Compatibilité transitoire : tant que le frontend (Phase 3) n'est pas
-- déployé, le magasin peut encore passer brouillon -> engage directement
-- (comportement actuel). Cette porte sera fermée en Phase 3.
-- =====================================================================

-- 1. Colonnes de traçabilité -------------------------------------------
alter table public.campagne_engagements add column if not exists motif_rejet       text;
alter table public.campagne_engagements add column if not exists motif_reouverture text;
alter table public.campagne_engagements add column if not exists soumis_le         timestamptz;
alter table public.campagne_engagements add column if not exists soumis_par        uuid;

-- 2. Statuts autorisés : brouillon, soumis, engage, rejete -------------
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.campagne_engagements'::regclass
      and contype = 'c' and pg_get_constraintdef(oid) ilike '%statut%'
  loop
    execute format('alter table public.campagne_engagements drop constraint %I', r.conname);
  end loop;
  alter table public.campagne_engagements
    add constraint campagne_engagements_statut_check
    check (statut in ('brouillon','soumis','engage','rejete'));
end $$;

-- 3. Journal enrichi (motif, ancien / nouveau statut) -------------------
alter table public.campagne_journal add column if not exists motif      text;
alter table public.campagne_journal add column if not exists old_statut text;
alter table public.campagne_journal add column if not exists new_statut text;

-- Rattrapage de l'historique existant (lecture du champ detail « a -> b »)
update public.campagne_journal
   set old_statut = trim(split_part(detail, '->', 1)),
       new_statut = trim(split_part(detail, '->', 2))
 where old_statut is null and action in ('validation','reouverture') and detail like '%->%';
update public.campagne_journal set motif = detail
 where motif is null and action = 'motif_reouverture';

-- 4. Rôle « validateur » (valide / rejette les engagements soumis) -----
-- Rôles existants conservés. Le rôle directeur est à confirmer avec le métier :
-- pour l'autoriser, ajouter 'directeur' dans la liste ci-dessous.
create or replace function public.est_validateur() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin','acheteur'));
$$;

-- 5. Verrou serveur des engagements (dernière ligne de défense) ---------
create or replace function public.trg_engagement_verrou() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.est_admin() or auth.uid() is null;   -- auth.uid() null = SQL Editor / service
  v_valid boolean := (not (public.est_admin() or auth.uid() is null)) and public.est_validateur();
begin
  ------------------------------------------------------------------ INSERT
  if tg_op = 'INSERT' then
    if not v_admin then
      if not public.campagne_ouverte(new.campagne_id) then
        raise exception 'Campagne fermée ou hors période : saisie impossible';
      end if;
      new.statut := 'brouillon';
      new.engage_le := null; new.engage_par := null;
      new.soumis_le := null; new.soumis_par := null;
      new.motif_rejet := null; new.motif_reouverture := null;
    end if;
    return new;
  end if;

  ------------------------------------------------------------------ UPDATE
  if not v_admin and (new.campagne_id <> old.campagne_id or new.magasin_id <> old.magasin_id) then
    raise exception 'Modification interdite';
  end if;
  new.updated_at := now();

  -- Hors admin : les colonnes de traçabilité ne sont jamais écrites directement
  if not v_admin then
    new.engage_le := old.engage_le;   new.engage_par := old.engage_par;
    new.soumis_le := old.soumis_le;   new.soumis_par := old.soumis_par;
    new.motif_reouverture := old.motif_reouverture;
    if not (v_valid and old.statut = 'soumis' and new.statut = 'rejete') then
      new.motif_rejet := old.motif_rejet;
    end if;
  end if;

  -- Statut inchangé
  if new.statut = old.statut then
    if v_valid then
      raise exception 'Seules la validation et le rejet d''un engagement soumis sont autorisés';
    elsif not v_admin then
      if old.statut = 'engage' then raise exception 'Engagement déjà validé : seul l''administrateur peut le rouvrir'; end if;
      if old.statut = 'soumis' then raise exception 'Engagement soumis : en attente de validation, modification impossible'; end if;
      if not public.campagne_ouverte(new.campagne_id) then raise exception 'Campagne fermée ou hors période : saisie impossible'; end if;
    end if;
    if new.statut = 'brouillon' then new.engage_le := null; new.engage_par := null; end if;
    return new;
  end if;

  -- Changement de statut : transitions autorisées
  if v_admin then
    if new.statut = 'rejete' and old.statut <> 'soumis' then
      raise exception 'Seul un engagement soumis peut être rejeté';
    end if;
  elsif v_valid then
    if not (old.statut = 'soumis' and new.statut in ('engage','rejete')) then
      raise exception 'Transition non autorisée (% -> %) : un validateur traite uniquement les engagements soumis', old.statut, new.statut;
    end if;
  else  -- magasin
    if old.statut = 'engage' then raise exception 'Engagement déjà validé : seul l''administrateur peut le rouvrir'; end if;
    if not public.campagne_ouverte(new.campagne_id) then raise exception 'Campagne fermée ou hors période : saisie impossible'; end if;
    if not ( (old.statut = 'brouillon' and new.statut in ('soumis','engage'))   -- 'engage' direct : transitoire, fermé en Phase 3
          or (old.statut = 'rejete'    and new.statut in ('soumis','brouillon')) ) then
      raise exception 'Transition non autorisée (% -> %)', old.statut, new.statut;
    end if;
  end if;

  -- Motifs obligatoires (tous rôles, admin compris)
  if new.statut = 'rejete' and length(trim(coalesce(new.motif_rejet, ''))) < 5 then
    raise exception 'Motif de rejet obligatoire (5 caractères minimum)';
  end if;
  if new.statut = 'brouillon' and old.statut in ('engage','soumis')
     and length(trim(coalesce(new.motif_reouverture, ''))) < 5 then
    raise exception 'Motif de réouverture obligatoire (5 caractères minimum)';
  end if;

  -- Effets de la transition
  if new.statut = 'soumis' then
    new.soumis_le := now(); new.soumis_par := auth.uid();
    new.motif_rejet := null; new.motif_reouverture := null;
    new.engage_le := null; new.engage_par := null;
  elsif new.statut = 'engage' then
    new.engage_le := now(); new.engage_par := auth.uid(); new.motif_rejet := null;
  elsif new.statut = 'brouillon' then
    new.engage_le := null; new.engage_par := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_engagement_verrou on public.campagne_engagements;
create trigger trg_engagement_verrou before insert or update on public.campagne_engagements
  for each row execute function public.trg_engagement_verrou();

-- 6. Verrou des lignes : saisie possible uniquement en brouillon / rejete (non-admin)
create or replace function public.trg_ligne_verrou() returns trigger
language plpgsql security definer set search_path = public as $$
declare eng public.campagne_engagements; eid uuid;
begin
  eid := coalesce(new.engagement_id, old.engagement_id);
  if public.est_admin() or auth.uid() is null then
    if tg_op <> 'DELETE' then new.updated_at := now(); return new; end if; return old;
  end if;
  select * into eng from public.campagne_engagements where id = eid;
  if eng.statut = 'engage' then raise exception 'Engagement validé : saisie verrouillée'; end if;
  if eng.statut = 'soumis' then raise exception 'Engagement soumis : en attente de validation, saisie verrouillée'; end if;
  if not public.campagne_ouverte(eng.campagne_id) then raise exception 'Campagne fermée ou hors période'; end if;
  if tg_op <> 'DELETE' then
    if not exists (select 1 from public.campagne_articles a
                   where a.id = new.article_id and a.campagne_id = eng.campagne_id and a.actif) then
      raise exception 'Article inactif ou hors campagne';
    end if;
    new.updated_at := now();
    return new;
  end if;
  return old;
end $$;
drop trigger if exists trg_ligne_verrou on public.campagne_lignes;
create trigger trg_ligne_verrou before insert or update or delete on public.campagne_lignes
  for each row execute function public.trg_ligne_verrou();

-- 7. Journal des changements de statut (avec motif) ---------------------
create or replace function public.trg_engagement_journal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.campagne_journal(campagne_id, engagement_id, action, detail, new_statut)
    values (new.campagne_id, new.id, 'creation', new.statut, new.statut);
  elsif new.statut is distinct from old.statut then
    insert into public.campagne_journal(campagne_id, engagement_id, action, detail, old_statut, new_statut, motif)
    values (new.campagne_id, new.id,
            case new.statut when 'soumis' then 'soumission'
                            when 'engage' then 'validation'
                            when 'rejete' then 'rejet'
                            else case when old.statut = 'rejete' then 'reprise' else 'reouverture' end end,
            old.statut || ' -> ' || new.statut, old.statut, new.statut,
            case new.statut when 'rejete' then new.motif_rejet
                            when 'brouillon' then new.motif_reouverture end);
  end if;
  return null;
end $$;
drop trigger if exists trg_engagement_journal on public.campagne_engagements;
create trigger trg_engagement_journal after insert or update on public.campagne_engagements
  for each row execute function public.trg_engagement_journal();

-- 8. Réouverture admin : le motif est stocké sur l'engagement ET dans la ligne de journal
create or replace function public.rouvrir_engagement(p_id uuid, p_motif text)
returns void
language plpgsql security definer set search_path = public as $$
declare e public.campagne_engagements;
begin
  if not public.est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  if p_motif is null or length(trim(p_motif)) < 5 then raise exception 'Motif obligatoire (5 caractères minimum)'; end if;
  select * into e from public.campagne_engagements where id = p_id;
  if not found then raise exception 'Engagement introuvable'; end if;
  if e.statut not in ('engage','soumis') then raise exception 'Seul un engagement soumis ou validé peut être rouvert'; end if;
  update public.campagne_engagements
     set statut = 'brouillon', motif_reouverture = trim(p_motif)
   where id = p_id;
end $$;
revoke all on function public.rouvrir_engagement(uuid, text) from public, anon;
grant execute on function public.rouvrir_engagement(uuid, text) to authenticated;

-- 9. Index (filtrages fréquents) ---------------------------------------
-- (campagne_id, magasin_id) est déjà couvert par la contrainte unique de 10_campagnes.sql
create index if not exists idx_camp_eng_statut   on public.campagne_engagements(statut);
create index if not exists idx_camp_eng_campagne on public.campagne_engagements(campagne_id);
create index if not exists idx_camp_eng_magasin  on public.campagne_engagements(magasin_id);
create index if not exists idx_camp_lig_article  on public.campagne_lignes(article_id);
create index if not exists idx_camp_jou_eng      on public.campagne_journal(engagement_id);

-- =====================================================================
-- VÉRIFICATIONS APRÈS EXÉCUTION (lecture seule)
-- select statut, count(*) from public.campagne_engagements group by 1;          -- inchangé : brouillon / engage
-- select tgname, tgenabled from pg_trigger where tgname like 'trg_engagement%' or tgname = 'trg_ligne_verrou';  -- 'O'
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'campagne_engagements_statut_check';
--
-- ANNULATION (si besoin, avant tout usage de 'soumis' / 'rejete') :
--   réexécuter sql/migrations/10_campagnes.sql (§3 et §4) et sql/migrations/13_reouverture_motif.sql, puis :
--   alter table public.campagne_engagements drop constraint campagne_engagements_statut_check;
--   alter table public.campagne_engagements add constraint campagne_engagements_statut_check
--     check (statut in ('brouillon','engage'));
-- =====================================================================
