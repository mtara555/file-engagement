-- =====================================================================
-- REGISTRE DES MIGRATIONS (Phase 4 — gouvernance SQL)
-- Objectif : savoir à tout moment QUELS scripts de sql/migrations/ sont appliqués dans Supabase,
-- sans deviner l'ordre ni relire l'historique.
--
--  * table public.schema_migrations : une ligne par migration appliquée (lisible par l'admin seulement) ;
--  * fonction public.enregistrer_migration(version, nom) : appelée à la FIN de chaque nouvelle migration ;
--  * fonction public.etat_migrations() : compare la base réelle aux migrations 10 à 28 et indique
--    « appliquée », « présumée », « MANQUANTE : à exécuter » ou « à appliquer » ;
--  * rattrapage : les migrations déjà appliquées (détectées dans la base) sont enregistrées.
--
-- Prérequis : sql/migrations/10 à 26 (au moins). Relançable. Non destructif : ne modifie aucune donnée métier.
-- À exécuter dans Supabase > SQL Editor ; le RAPPORT s'affiche à la fin (colonne « etat »).
-- =====================================================================

create table if not exists public.schema_migrations (
  version       text primary key,
  nom           text not null,
  appliquee_le  timestamptz not null default now(),
  appliquee_par text not null default current_user,
  note          text
);
alter table public.schema_migrations enable row level security;
drop policy if exists mig_sel on public.schema_migrations;
create policy mig_sel on public.schema_migrations for select to authenticated using (public.est_admin());
revoke all on public.schema_migrations from anon, authenticated;
grant select on public.schema_migrations to authenticated;   -- lecture réservée à l'admin par la politique

-- À appeler en dernière ligne de chaque nouvelle migration :  select public.enregistrer_migration('29', 'nom court');
create or replace function public.enregistrer_migration(p_version text, p_nom text, p_note text default null)
returns void language sql as $$
  insert into public.schema_migrations(version, nom, note) values (p_version, p_nom, p_note) on conflict (version) do nothing;
$$;
revoke all on function public.enregistrer_migration(text, text, text) from public, anon, authenticated;

-- Détection de la migration 27 : le rôle expert_zone doit exister dans la table de rôles référencée par profiles.role
create or replace function public.migration_role_expert_zone_ok() returns boolean
language plpgsql stable as $$
declare reft regclass; keycol text; n int;
begin
  select k.confrelid::regclass, a.attname into reft, keycol
    from pg_constraint k join pg_attribute a on a.attrelid = k.confrelid and a.attnum = k.confkey[1]
   where k.conname = 'profiles_role_fkey' and k.conrelid = 'public.profiles'::regclass;
  if reft is null then return true; end if;   -- pas de table de rôles à renseigner
  execute format('select count(*) from %s where %I::text = %L', reft, keycol, 'expert_zone') into n;
  return n > 0;
end $$;
revoke all on function public.migration_role_expert_zone_ok() from public, anon, authenticated;

-- État réel des migrations, déduit des objets présents dans la base (colonnes, tables, fonctions)
create or replace function public.etat_migrations()
returns table (version text, nom text, etat text, enregistree boolean)
language sql stable as $$
  with m(version, nom, detecte) as (values
    ('10', 'campagnes : tables, fonctions de base',          to_regclass('public.campagnes') is not null),
    ('11', 'images des articles',                            exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagne_articles' and column_name = 'image_url')),
    ('12', 'régions et rayons (colonne actif)',              exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rayons' and column_name = 'actif')),
    ('13', 'réouverture avec motif',                         to_regprocedure('public.rouvrir_engagement(uuid,text)') is not null),
    ('14', 'transfert vers le Budget',                       to_regclass('public.campagne_budget_liens') is not null),
    ('15', 'partage des images entre campagnes',             exists (select 1 from pg_proc where proname = 'propager_images' and pronamespace = 'public'::regnamespace)),
    ('16', 'validations et RLS (pas d''objet propre)',       null::boolean),
    ('17', 'fournisseurs des articles',                      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagne_articles' and column_name = 'fournisseur_id')),
    ('18', 'cycle de vie des engagements',                   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagne_engagements' and column_name = 'motif_rejet')),
    ('19', 'RLS du cycle de vie (pas d''objet propre)',      null::boolean),
    ('20', 'fermeture de la validation directe',             exists (select 1 from pg_proc where proname = 'trg_engagement_verrou' and prosrc like '%new.statut = ''soumis''%')),
    ('21', 'rayon porté par la campagne',                    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagnes' and column_name = 'rayon_id')),
    ('22', 'univers des articles',                           exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagne_articles' and column_name = 'univers')),
    ('23', 'PV et marges',                                   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campagne_articles' and column_name = 'pv')),
    ('24', 'accès par rayon et par magasin',                 exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'rayon_id')),
    ('25', 'budget par campagne et par magasin',             to_regclass('public.campagne_budgets') is not null),
    ('26', 'rôles acheteur de rayon / expert de zone, zones', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'magasins' and column_name = 'zone')),
    ('27', 'rôle expert_zone dans la table de rôles',        public.migration_role_expert_zone_ok()),
    ('28', 'registre des migrations',                        true))
  select m.version, m.nom,
         case when m.detecte is true then 'appliquée'
              when m.detecte is null and exists (select 1 from m m2 where m2.version > m.version and m2.detecte is true) then 'présumée (une migration suivante est appliquée)'
              when m.detecte is null then 'à vérifier'
              when exists (select 1 from m m2 where m2.version > m.version and m2.detecte is true) then 'MANQUANTE : à exécuter'
              else 'à appliquer' end,
         exists (select 1 from public.schema_migrations s where s.version = m.version)
    from m order by m.version::int;
$$;
revoke all on function public.etat_migrations() from public, anon, authenticated;

-- Rattrapage : enregistre ce qui est déjà appliqué (ne touche pas aux migrations manquantes)
insert into public.schema_migrations(version, nom, note)
select e.version, e.nom, 'rattrapage automatique du ' || to_char(now(), 'DD/MM/YYYY') || ' (' || e.etat || ')'
  from public.etat_migrations() e
 where e.etat in ('appliquée', 'présumée (une migration suivante est appliquée)')
on conflict (version) do nothing;

-- RAPPORT : une ligne par migration. « MANQUANTE : à exécuter » = à lancer, dans l'ordre des numéros.
select version, nom, etat, enregistree from public.etat_migrations() order by version::int;

-- ANNULATION (facultative) : drop function public.etat_migrations(); drop function public.migration_role_expert_zone_ok();
--   drop function public.enregistrer_migration(text, text, text); drop table public.schema_migrations;
