-- ============================================================
-- Régions & rayons : activation + lien rayon <-> articles de campagne
-- À exécuter après 10_campagnes.sql et 11_images_articles.sql
-- ============================================================
alter table public.regions add column if not exists actif boolean not null default true;
alter table public.rayons  add column if not exists actif boolean not null default true;

-- Lien article de campagne -> rayon (type de rayons.id détecté automatiquement)
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.rayons'::regclass and a.attname = 'id';
  if not exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='campagne_articles' and column_name='rayon_id') then
    execute format('alter table public.campagne_articles add column rayon_id %s references public.rayons(id) on delete set null', t);
  end if;
end $$;

-- Seul l'admin peut créer / modifier ; la lecture reste ouverte aux utilisateurs connectés
drop policy if exists "regions_admin_write" on public.regions;
create policy "regions_admin_write" on public.regions for all to authenticated
  using (public.est_admin()) with check (public.est_admin());
drop policy if exists "rayons_admin_write" on public.rayons;
create policy "rayons_admin_write" on public.rayons for all to authenticated
  using (public.est_admin()) with check (public.est_admin());
