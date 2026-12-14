-- ============================================================
-- Images des articles (Supabase Storage) — à exécuter après 10_campagnes.sql
-- ============================================================
alter table public.campagne_articles add column if not exists image_url text;

-- Bucket public en lecture (les images ne sont pas sensibles)
insert into storage.buckets (id, name, public)
values ('articles', 'articles', true)
on conflict (id) do update set public = true;

-- Seul l'admin peut ajouter / modifier / supprimer des images
drop policy if exists "articles_img_insert" on storage.objects;
drop policy if exists "articles_img_update" on storage.objects;
drop policy if exists "articles_img_delete" on storage.objects;
create policy "articles_img_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'articles' and public.est_admin());
create policy "articles_img_update" on storage.objects for update to authenticated
  using (bucket_id = 'articles' and public.est_admin());
create policy "articles_img_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'articles' and public.est_admin());
