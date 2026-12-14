-- =====================================================================
-- Module CAMPAGNES — engagements d'achat par magasin
-- À exécuter dans Supabase > SQL Editor (une seule fois, relançable)
-- Prérequis : tables existantes profiles(id, role, magasin_id) et magasins(id, code, nom, actif)
-- =====================================================================

-- 0. Colonne "changer le mot de passe à la première connexion"
alter table public.profiles add column if not exists doit_changer_mdp boolean default false;

-- 1. Fonctions utilitaires (rôles)
create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.est_lecteur_global() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin','controleur','directeur','acheteur'));
$$;

create or replace function public.est_mon_magasin(mid anyelement) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and magasin_id = mid);
$$;

create or replace function public.date_maroc() returns date
language sql stable as $$ select (now() at time zone 'Africa/Casablanca')::date; $$;

-- 2. Tables
create table if not exists public.campagnes (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  libelle     text not null,
  date_debut  date,
  date_fin    date,
  statut      text not null default 'fermee' check (statut in ('ouverte','fermee','archivee')),
  created_at  timestamptz default now(),
  created_by  uuid default auth.uid(),
  check (date_fin is null or date_debut is null or date_fin >= date_debut)
);

create table if not exists public.campagne_articles (
  id            uuid primary key default gen_random_uuid(),
  campagne_id   uuid not null references public.campagnes(id) on delete cascade,
  cle           text not null,                 -- gencode, sinon code interne (clé d'import)
  gencode       text,
  gencode_2026  text,
  code_interne  text,
  designation   text not null,
  dep           text,
  ub            text,                          -- sous-famille (UB)
  etat          text,                          -- A / F / NOUVEAU
  colisage      integer not null default 1 check (colisage > 0),
  pa_ht         numeric(14,4),
  commentaire   text,
  actif         boolean not null default true,
  ordre         integer default 0,
  unique (campagne_id, cle)
);
create index if not exists idx_camp_art_campagne on public.campagne_articles(campagne_id);

-- magasin_id prend automatiquement le type de magasins.id (uuid, bigint, int…)
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.magasins'::regclass and a.attname = 'id';
  execute format($f$
    create table if not exists public.campagne_engagements (
      id           uuid primary key default gen_random_uuid(),
      campagne_id  uuid not null references public.campagnes(id) on delete cascade,
      magasin_id   %s not null references public.magasins(id),
      statut       text not null default 'brouillon' check (statut in ('brouillon','engage')),
      engage_le    timestamptz,
      engage_par   uuid,
      created_at   timestamptz default now(),
      updated_at   timestamptz default now(),
      unique (campagne_id, magasin_id)
    )$f$, t);
end $$;

create table if not exists public.campagne_lignes (
  engagement_id uuid not null references public.campagne_engagements(id) on delete cascade,
  article_id    uuid not null references public.campagne_articles(id) on delete cascade,
  colis         integer not null default 0 check (colis >= 0 and colis <= 1000000),
  updated_at    timestamptz default now(),
  primary key (engagement_id, article_id)
);

create table if not exists public.campagne_journal (
  id          bigserial primary key,
  campagne_id uuid,
  engagement_id uuid,
  user_id     uuid default auth.uid(),
  action      text,
  detail      text,
  created_at  timestamptz default now()
);

-- 3. Verrouillage serveur (impossible à contourner depuis le navigateur)
create or replace function public.campagne_ouverte(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.campagnes c
    where c.id = cid and c.statut = 'ouverte'
      and (c.date_debut is null or public.date_maroc() >= c.date_debut)
      and (c.date_fin   is null or public.date_maroc() <= c.date_fin));
$$;

create or replace function public.trg_engagement_verrou() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.est_admin() or auth.uid() is null then
    if tg_op = 'UPDATE' then
      new.updated_at := now();
      if new.statut = 'engage' and old.statut <> 'engage' then new.engage_le := now(); new.engage_par := auth.uid(); end if;
      if new.statut = 'brouillon' then new.engage_le := null; new.engage_par := null; end if;
    end if;
    return new;
  end if;
  if not public.campagne_ouverte(new.campagne_id) then
    raise exception 'Campagne fermée ou hors période : saisie impossible';
  end if;
  if tg_op = 'INSERT' then
    new.statut := 'brouillon'; new.engage_le := null;
  else
    if old.statut = 'engage' then raise exception 'Engagement déjà validé : seul l''administrateur peut le rouvrir'; end if;
    if new.campagne_id <> old.campagne_id or new.magasin_id <> old.magasin_id then raise exception 'Modification interdite'; end if;
    new.updated_at := now();
    if new.statut = 'engage' then new.engage_le := now(); new.engage_par := auth.uid(); end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_engagement_verrou on public.campagne_engagements;
create trigger trg_engagement_verrou before insert or update on public.campagne_engagements
  for each row execute function public.trg_engagement_verrou();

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

-- 4. Journal des changements de statut
create or replace function public.trg_engagement_journal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.campagne_journal(campagne_id, engagement_id, action, detail) values (new.campagne_id, new.id, 'creation', new.statut);
  elsif new.statut is distinct from old.statut then
    insert into public.campagne_journal(campagne_id, engagement_id, action, detail)
    values (new.campagne_id, new.id, case when new.statut='engage' then 'validation' else 'reouverture' end, old.statut || ' -> ' || new.statut);
  end if;
  return null;
end $$;
drop trigger if exists trg_engagement_journal on public.campagne_engagements;
create trigger trg_engagement_journal after insert or update on public.campagne_engagements
  for each row execute function public.trg_engagement_journal();

-- 5. RLS
alter table public.campagnes            enable row level security;
alter table public.campagne_articles    enable row level security;
alter table public.campagne_engagements enable row level security;
alter table public.campagne_lignes      enable row level security;
alter table public.campagne_journal     enable row level security;

drop policy if exists camp_sel on public.campagnes;
create policy camp_sel on public.campagnes for select to authenticated using (true);
drop policy if exists camp_adm on public.campagnes;
create policy camp_adm on public.campagnes for all to authenticated using (public.est_admin()) with check (public.est_admin());

drop policy if exists art_sel on public.campagne_articles;
create policy art_sel on public.campagne_articles for select to authenticated using (actif or public.est_lecteur_global());
drop policy if exists art_adm on public.campagne_articles;
create policy art_adm on public.campagne_articles for all to authenticated using (public.est_admin()) with check (public.est_admin());

drop policy if exists eng_sel on public.campagne_engagements;
create policy eng_sel on public.campagne_engagements for select to authenticated
  using (public.est_lecteur_global() or public.est_mon_magasin(magasin_id));
drop policy if exists eng_ins on public.campagne_engagements;
create policy eng_ins on public.campagne_engagements for insert to authenticated
  with check (public.est_admin() or public.est_mon_magasin(magasin_id));
drop policy if exists eng_upd on public.campagne_engagements;
create policy eng_upd on public.campagne_engagements for update to authenticated
  using (public.est_admin() or public.est_mon_magasin(magasin_id))
  with check (public.est_admin() or public.est_mon_magasin(magasin_id));
drop policy if exists eng_del on public.campagne_engagements;
create policy eng_del on public.campagne_engagements for delete to authenticated using (public.est_admin());

drop policy if exists lig_sel on public.campagne_lignes;
create policy lig_sel on public.campagne_lignes for select to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_lecteur_global() or public.est_mon_magasin(e.magasin_id))));
drop policy if exists lig_wr on public.campagne_lignes;
create policy lig_wr on public.campagne_lignes for all to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.est_mon_magasin(e.magasin_id))))
  with check (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.est_mon_magasin(e.magasin_id))));

drop policy if exists jou_sel on public.campagne_journal;
create policy jou_sel on public.campagne_journal for select to authenticated using (public.est_lecteur_global());

-- 6. Vues de reporting (respectent le RLS de l'utilisateur)
create or replace view public.v_campagne_lignes with (security_invoker = true) as
select e.campagne_id, e.magasin_id, e.statut as statut_eng, l.article_id, l.colis,
       a.colisage, a.pa_ht,
       l.colis * a.colisage                              as qte,
       l.colis * a.colisage * coalesce(a.pa_ht, 0)       as valeur
from public.campagne_lignes l
join public.campagne_engagements e on e.id = l.engagement_id
join public.campagne_articles a    on a.id = l.article_id
where l.colis > 0 and a.actif;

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
group by c.id, m.id, m.code, m.nom, e.id, e.statut, e.engage_le, e.updated_at;

grant select on public.v_campagne_lignes, public.v_campagne_suivi to authenticated;

-- 7. Aide : lier un compte (créé dans Authentication > Users) à un magasin
create or replace function public.lier_compte_magasin(p_email text, p_code_magasin text, p_forcer_mdp boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; mid_txt text;
begin
  if auth.uid() is not null and not public.est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then return 'Utilisateur introuvable dans Authentication'; end if;
  update public.profiles
     set magasin_id = (select id from public.magasins where code = p_code_magasin),
         doit_changer_mdp = p_forcer_mdp
   where id = uid;
  if not found then return 'Profil introuvable : vérifiez la table profiles'; end if;
  return 'OK';
end $$;
-- Exemple : select public.lier_compte_magasin('tanger.medina@exemple.ma', 'TM');
