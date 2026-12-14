-- =====================================================================
-- PHASE 3 (audit du 06/12/2026) — Fermeture de la validation directe
-- ⚠ À EXÉCUTER UNIQUEMENT APRÈS le déploiement du frontend v2.13.0
--   (GitHub Pages à jour, Ctrl+Shift+R) : l'ancien écran faisait valider le
--   magasin lui-même ; ce script l'interdit côté serveur.
-- Prérequis : sql/10 à 19. Relançable. SAUVEGARDER avant.
--
-- 1. Un magasin ne peut plus passer brouillon -> engage : il SOUMET (soumis),
--    puis un validateur (acheteur / admin) valide ou rejette.
-- 2. Le transfert vers le module Budgets (transferer_engagement_budget, version
--    de sql/17 inchangée par ailleurs) est réservé aux validateurs, qui
--    choisissent le rayon à la validation.
-- Les engagements déjà validés / transférés ne sont pas touchés.
-- =====================================================================

-- 1. Verrou des engagements : plus de validation directe par le magasin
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
    if not ( (old.statut = 'brouillon' and new.statut = 'soumis')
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

-- 2. Transfert Budget : validateurs uniquement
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
  if not public.est_validateur() then raise exception 'Accès refusé : réservé aux validateurs'; end if;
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

-- ANNULATION : réexécuter sql/migrations/18_cycle_vie.sql (§5) et sql/migrations/17_fournisseurs_articles.sql (fonction de transfert).
