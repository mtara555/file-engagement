-- =====================================================================
-- Règle métier : une maquette d'engagement importée concerne UN SEUL RAYON.
-- => le rayon est porté par la CAMPAGNE (une campagne = une maquette = un rayon),
--    choisi une fois par l'administrateur, et non plus demandé à chaque validation.
--
-- Prérequis : sql/10 à 20. Relançable. SAUVEGARDER avant exécution.
-- À exécuter APRÈS le déploiement du frontend v2.14.0 (sans risque avant :
-- l'ancien écran envoie toujours le rayon, qui reste accepté pour les
-- campagnes sans rayon).
--
-- 1. campagnes.rayon_id (même type que rayons.id)
-- 2. reprise automatique : si tous les articles actifs d'une campagne ont le
--    même rayon, ce rayon devient celui de la campagne (sinon : à choisir
--    dans « Campagnes & articles », bouton Modifier)
-- 3. transferer_engagement_budget : utilise le rayon de la campagne ; le
--    paramètre p_rayon_id n'est plus qu'un repli pour les campagnes sans rayon
-- =====================================================================

-- 1. Colonne rayon de la campagne
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.rayons'::regclass and a.attname = 'id';
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'campagnes' and column_name = 'rayon_id') then
    execute format('alter table public.campagnes add column rayon_id %s references public.rayons(id) on delete set null', t);
  end if;
end $$;
create index if not exists idx_campagnes_rayon on public.campagnes(rayon_id);

-- 2. Reprise de l'existant (uniquement si le rayon est sans ambiguïté)
update public.campagnes c
   set rayon_id = (select a.rayon_id from public.campagne_articles a
                    where a.campagne_id = c.id and a.actif and a.rayon_id is not null limit 1)
 where c.rayon_id is null
   and (select count(distinct a.rayon_id) from public.campagne_articles a
         where a.campagne_id = c.id and a.actif and a.rayon_id is not null) = 1;

-- 3. Transfert Budget : le rayon vient de la campagne
create or replace function public.transferer_engagement_budget(p_engagement_id uuid, p_rayon_id text default null)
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

  -- rayon : celui de la campagne ; repli (campagnes anciennes) : celui passé en paramètre
  if c.rayon_id is not null then
    v_rayon := c.rayon_id;
  else
    if p_rayon_id is null or p_rayon_id = '' then
      raise exception 'Aucun rayon défini pour la campagne % : renseignez-le dans « Campagnes & articles »', c.code;
    end if;
    select id into v_rayon from public.rayons where id::text = p_rayon_id;
  end if;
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

-- CONTRÔLES (lecture seule) :
--   select code, rayon_id from public.campagnes order by created_at desc;      -- rayon_id renseigné ?
--   select count(*) from public.campagnes where rayon_id is null;               -- à renseigner à la main
-- ANNULATION : réexécuter sql/migrations/20_fermeture_validation_directe.sql (§2) ;
--   alter table public.campagnes drop column rayon_id;   (facultatif)
