-- =====================================================================
-- RÔLES ET PÉRIMÈTRES (décisions de la cellule des engagements)
--
--  Directeur de filière, directeur catégorie ....... rôle `admin`      : tout
--  Acheteur de rayon ............................... rôle `acheteur`   : administre SON RAYON, tous les magasins
--  Expert de zone .................................. rôle `expert_zone`: administre SON RAYON dans SA ZONE
--                                                     (campagnes, articles, budgets, engagements des magasins de sa zone)
--  Directeur magasin ............................... rôle `directeur`  : consultation de SON MAGASIN (tous les rayons)
--  Manager de rayon ................................ rôle `consultation`: passation d'engagement, SON RAYON et SON MAGASIN
--  Contrôleur de gestion ........................... rôle `controleur` : lecture globale (inchangé)
--
--  « Administrer » = créer / modifier les campagnes et articles, fixer les budgets, saisir, valider, rejeter,
--  rouvrir et transférer les engagements, dans le périmètre (rayon, et zone pour l'expert).
--  Réservé à `admin` : utilisateurs, régions / rayons / magasins, images en lot, SUPPRESSION d'une campagne ou d'un engagement.
--  (Les campagnes ne sont pas limitées à une zone : un expert de zone administre les campagnes de son rayon ;
--   ses budgets et engagements ne concernent que les magasins de sa zone.)
--  Zones : Centre, Nord, Orient, Sud — à renseigner sur chaque magasin et chaque expert de zone.
--  Sans rayon renseigné, un acheteur / expert / manager ne voit AUCUNE campagne (sécurité par défaut).
--
-- Prérequis : sql/10 à 25. Relançable. SAUVEGARDER avant exécution.
-- À exécuter APRÈS le déploiement du frontend v2.20.0, puis renseigner zones et rayons (voir fin du script).
-- =====================================================================

-- 1. Zones (magasins et comptes) -----------------------------------------
alter table public.magasins add column if not exists zone text;
alter table public.profiles add column if not exists zone text;
alter table public.magasins drop constraint if exists magasins_zone_check;
alter table public.magasins add  constraint magasins_zone_check check (zone is null or zone in ('Centre','Nord','Orient','Sud'));
alter table public.profiles drop constraint if exists profiles_zone_check;
alter table public.profiles add  constraint profiles_zone_check check (zone is null or zone in ('Centre','Nord','Orient','Sud'));

-- 2. Nouveau rôle `expert_zone` : contrainte (ou type ENUM) de profiles.role ------
do $$
declare r record; kind text; typ text; roles text[];
begin
  select data_type, udt_name into kind, typ from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name = 'role';
  if kind = 'USER-DEFINED' then
    if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = typ and e.enumlabel = 'expert_zone') then
      raise exception 'profiles.role est un type ENUM (%). Exécutez d''abord, SEUL dans une requête : alter type public.% add value ''expert_zone''; puis relancez ce script.', typ, typ;
    end if;
  else
    for r in select conname from pg_constraint
              where conrelid = 'public.profiles'::regclass and contype = 'c'
                and pg_get_constraintdef(oid) ilike '%role%' and pg_get_constraintdef(oid) ilike '%admin%' loop   -- uniquement la liste des rôles
      execute format('alter table public.profiles drop constraint %I', r.conname);
    end loop;
    select array_agg(distinct x) into roles from (select role as x from public.profiles
           union select unnest(array['admin','controleur','directeur','acheteur','consultation','expert_zone'])) q where x is not null;
    execute format('alter table public.profiles add constraint profiles_role_check check (role in (%s))',
                   (select string_agg(quote_literal(v), ',') from unnest(roles) v));
  end if;
end $$;

-- 3. Fonctions d'accès -------------------------------------------------------
create or replace function public.est_lecteur_global() returns boolean      -- lecture de TOUT : admin, contrôleur
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','controleur'));
$$;
create or replace function public.est_gestionnaire() returns boolean        -- acheteur de rayon, expert de zone
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('acheteur','expert_zone'));
$$;
create or replace function public.est_admin_ou_gestionnaire() returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_admin() or public.est_gestionnaire();
$$;
create or replace function public.est_validateur() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','acheteur','expert_zone'));
$$;
create or replace function public.est_manager_rayon() returns boolean       -- compte magasin : ni global, ni gestionnaire, ni directeur
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role not in ('admin','controleur','acheteur','expert_zone','directeur'));
$$;
-- le rayon du gestionnaire est celui de la campagne
create or replace function public.peut_gerer_rayon(rid anyelement) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_admin() or exists (select 1 from public.profiles p
         where p.id = auth.uid() and p.role in ('acheteur','expert_zone') and p.rayon_id is not null and p.rayon_id = rid);
$$;
create or replace function public.peut_gerer_campagne(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_admin() or exists (select 1 from public.profiles p join public.campagnes c on c.id = cid
         where p.id = auth.uid() and p.role in ('acheteur','expert_zone') and p.rayon_id is not null and c.rayon_id = p.rayon_id);
$$;
-- magasin dans le périmètre : acheteur = tous les magasins ; expert de zone = magasins de SA zone
create or replace function public.peut_gerer(mid anyelement, cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_admin() or exists (
    select 1 from public.profiles p join public.campagnes c on c.id = cid
     where p.id = auth.uid() and p.role in ('acheteur','expert_zone') and p.rayon_id is not null and c.rayon_id = p.rayon_id
       and (p.role = 'acheteur'
            or (p.zone is not null and exists (select 1 from public.magasins m where m.id = mid and m.zone = p.zone))));
$$;
create or replace function public.peut_voir_campagne(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_lecteur_global() or public.est_directeur() or public.peut_gerer_campagne(cid)
      or (public.est_manager_rayon() and public.campagne_du_mon_rayon(cid));
$$;

-- 4. Politiques RLS ------------------------------------------------------------
drop policy if exists camp_sel on public.campagnes;
create policy camp_sel on public.campagnes for select to authenticated using (public.peut_voir_campagne(id));
drop policy if exists camp_adm on public.campagnes;
drop policy if exists camp_wr on public.campagnes;
drop policy if exists camp_ins on public.campagnes;
drop policy if exists camp_upd on public.campagnes;
drop policy if exists camp_del on public.campagnes;
create policy camp_ins on public.campagnes for insert to authenticated with check (public.peut_gerer_rayon(rayon_id));
create policy camp_upd on public.campagnes for update to authenticated using (public.peut_gerer_rayon(rayon_id)) with check (public.peut_gerer_rayon(rayon_id));
create policy camp_del on public.campagnes for delete to authenticated using (public.est_admin());   -- efface les engagements de tous les magasins : admin seul

drop policy if exists art_sel on public.campagne_articles;
create policy art_sel on public.campagne_articles for select to authenticated
  using ((actif or public.est_lecteur_global() or public.peut_gerer_campagne(campagne_id)) and public.peut_voir_campagne(campagne_id));
drop policy if exists art_adm on public.campagne_articles;
drop policy if exists art_wr on public.campagne_articles;
create policy art_wr on public.campagne_articles for all to authenticated
  using (public.peut_gerer_campagne(campagne_id)) with check (public.peut_gerer_campagne(campagne_id));

drop policy if exists eng_sel on public.campagne_engagements;
create policy eng_sel on public.campagne_engagements for select to authenticated
  using (public.est_lecteur_global() or public.est_directeur_magasin(magasin_id) or public.peut_gerer(magasin_id, campagne_id)
         or (public.est_manager_rayon() and public.est_mon_magasin(magasin_id) and public.campagne_du_mon_rayon(campagne_id)));
drop policy if exists eng_ins on public.campagne_engagements;
create policy eng_ins on public.campagne_engagements for insert to authenticated
  with check (public.peut_gerer(magasin_id, campagne_id) or public.peut_saisir(magasin_id, campagne_id));
drop policy if exists eng_upd on public.campagne_engagements;
create policy eng_upd on public.campagne_engagements for update to authenticated
  using (public.peut_gerer(magasin_id, campagne_id) or public.peut_saisir(magasin_id, campagne_id))
  with check (public.peut_gerer(magasin_id, campagne_id) or public.peut_saisir(magasin_id, campagne_id));
drop policy if exists eng_del on public.campagne_engagements;
create policy eng_del on public.campagne_engagements for delete to authenticated using (public.est_admin());

drop policy if exists lig_wr on public.campagne_lignes;
create policy lig_wr on public.campagne_lignes for all to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.peut_gerer(e.magasin_id, e.campagne_id) or public.peut_saisir(e.magasin_id, e.campagne_id))))
  with check (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.peut_gerer(e.magasin_id, e.campagne_id) or public.peut_saisir(e.magasin_id, e.campagne_id))));

drop policy if exists jou_sel on public.campagne_journal;
create policy jou_sel on public.campagne_journal for select to authenticated
  using (public.est_lecteur_global() or public.peut_gerer_campagne(campagne_id));

drop policy if exists bud_sel on public.campagne_budgets;
create policy bud_sel on public.campagne_budgets for select to authenticated
  using (public.est_lecteur_global() or public.est_directeur_magasin(magasin_id) or public.peut_gerer(magasin_id, campagne_id)
         or (public.est_manager_rayon() and public.est_mon_magasin(magasin_id) and public.campagne_du_mon_rayon(campagne_id)));
drop policy if exists bud_wr on public.campagne_budgets;
create policy bud_wr on public.campagne_budgets for all to authenticated
  using (public.peut_gerer(magasin_id, campagne_id)) with check (public.peut_gerer(magasin_id, campagne_id));

-- images d'articles : acheteur / expert comme l'admin (RLS des articles : leur rayon uniquement)
drop policy if exists "articles_img_insert" on storage.objects;
drop policy if exists "articles_img_update" on storage.objects;
drop policy if exists "articles_img_delete" on storage.objects;
create policy "articles_img_insert" on storage.objects for insert to authenticated with check (bucket_id = 'articles' and public.est_admin_ou_gestionnaire());
create policy "articles_img_update" on storage.objects for update to authenticated using (bucket_id = 'articles' and public.est_admin_ou_gestionnaire());
create policy "articles_img_delete" on storage.objects for delete to authenticated using (bucket_id = 'articles' and public.est_admin_ou_gestionnaire());

-- 5. Verrous serveur : un gestionnaire agit comme un admin DANS son périmètre (la RLS le limite) ---------
create or replace function public.trg_engagement_verrou() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.est_admin_ou_gestionnaire() or auth.uid() is null;   -- auth.uid() null = SQL Editor ; gestionnaire = acheteur / expert de zone (la RLS limite déjà à leur périmètre)
  v_valid boolean := false;   -- validation / rejet : couverts par le profil gestionnaire (admin-like) dans son périmètre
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
    if not ( (old.statut = 'brouillon' and new.statut = 'soumis')   -- le magasin soumet ; seul un validateur valide (sql/20)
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

create or replace function public.trg_ligne_verrou() returns trigger
language plpgsql security definer set search_path = public as $$
declare eng public.campagne_engagements; eid uuid;
begin
  eid := coalesce(new.engagement_id, old.engagement_id);
  if public.est_admin_ou_gestionnaire() or auth.uid() is null then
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

create or replace function public.rouvrir_engagement(p_id uuid, p_motif text)
returns void
language plpgsql security definer set search_path = public as $$
declare e public.campagne_engagements;
begin
  if p_motif is null or length(trim(p_motif)) < 5 then raise exception 'Motif obligatoire (5 caractères minimum)'; end if;
  select * into e from public.campagne_engagements where id = p_id;
  if not found then raise exception 'Engagement introuvable'; end if;
  if not public.peut_gerer(e.magasin_id, e.campagne_id) then raise exception 'Accès refusé : engagement hors de votre périmètre (rayon / zone)'; end if;
  if e.statut not in ('engage','soumis') then raise exception 'Seul un engagement soumis ou validé peut être rouvert'; end if;
  update public.campagne_engagements
     set statut = 'brouillon', motif_reouverture = trim(p_motif)
   where id = p_id;
end $$;
revoke all on function public.rouvrir_engagement(uuid, text) from public, anon;
grant execute on function public.rouvrir_engagement(uuid, text) to authenticated;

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
  if not public.peut_gerer(e.magasin_id, e.campagne_id) then raise exception 'Accès refusé : engagement hors de votre périmètre (rayon / zone)'; end if;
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

-- 6. Vue de suivi : limitée au périmètre du compte (budget inclus) ---------------
create or replace view public.v_campagne_suivi with (security_invoker = true) as
select c.id as campagne_id, m.id as magasin_id, m.code, m.nom,
       coalesce(e.statut, 'non_commence') as statut,
       e.engage_le, e.updated_at,
       (select count(*) from public.campagne_articles a where a.campagne_id = c.id and a.actif) as nb_articles,
       count(l.article_id) filter (where l.colis > 0 and a.actif)                              as nb_saisis,
       coalesce(sum(l.colis) filter (where a.actif), 0)                                        as total_colis,
       coalesce(sum(l.colis * a.colisage * coalesce(a.pa_ht,0)) filter (where a.actif), 0)     as valeur,
       b.montant                                                                               as budget
from public.campagnes c
cross join public.magasins m
left join public.campagne_engagements e on e.campagne_id = c.id and e.magasin_id = m.id
left join public.campagne_lignes l      on l.engagement_id = e.id
left join public.campagne_articles a    on a.id = l.article_id
left join public.campagne_budgets b     on b.campagne_id = c.id and b.magasin_id = m.id
where m.actif is not false
  and (public.est_lecteur_global() or public.est_mon_magasin(m.id) or public.peut_gerer(m.id, c.id))
group by c.id, m.id, m.code, m.nom, e.id, e.statut, e.engage_le, e.updated_at, b.montant;

-- =====================================================================
-- APRÈS EXÉCUTION — À FAIRE (sinon ces comptes ne voient rien)
-- 1) Zones des magasins : Budgets (ancien) > Magasins > Modifier > « Zone » (Centre, Nord, Orient, Sud)
--    ou en SQL :  update public.magasins set zone = 'Nord' where code in ('TNG08','TNG09');
-- 2) Comptes : Budgets (ancien) > Utilisateurs > Modifier :
--      acheteur de rayon -> rôle « Acheteur de rayon » + Rayon
--      expert de zone    -> rôle « Expert de zone » + Rayon + Zone
--      manager de rayon  -> rôle « Manager de rayon » + Rayon + Magasin
--      directeur magasin -> rôle « Directeur magasin » + Magasin
-- 3) Contrôles :
--    select u.email, p.role, p.rayon_id, p.zone from public.profiles p join auth.users u on u.id = p.id
--     where (p.role in ('acheteur','expert_zone') and p.rayon_id is null)
--        or (p.role = 'expert_zone' and p.zone is null)
--        or (p.role in ('directeur','consultation') and p.magasin_id is null);
--    select code, nom from public.magasins where zone is null;      -- magasins sans zone : invisibles pour les experts de zone
--
-- ANNULATION : réexécuter sql/24 (politiques et fonctions d'accès), sql/25 (budgets, vue) et sql/19 / 18 / 21 pour les fonctions modifiées.
-- =====================================================================
