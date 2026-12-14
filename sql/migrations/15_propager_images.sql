-- ============================================================
-- Partage des images d'articles entre campagnes (même EAN / code interne)
-- À exécuter après 10. Fonction « security invoker » : les droits RLS de
-- l'appelant s'appliquent (seul l'administrateur peut modifier les articles).
-- Correspondance : même clé, OU même gencode, OU même code interne.
--   p_sens = 'depuis' : la campagne p_campagne_id REÇOIT les images des autres campagnes
--   p_sens = 'vers'   : les images de p_campagne_id sont COPIÉES vers les autres campagnes
--   p_remplacer = false : ne remplit que les articles sans image
-- Retourne le nombre d'articles mis à jour.
-- ============================================================
create or replace function public.propager_images(p_campagne_id uuid, p_sens text default 'depuis', p_remplacer boolean default false)
returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer := 0;
begin
  if p_sens = 'depuis' then
    update public.campagne_articles a set image_url = s.image_url
    from (select distinct on (t.id) t.id, b.image_url
          from public.campagne_articles t
          join public.campagne_articles b on b.campagne_id <> t.campagne_id and b.image_url is not null
            and (b.cle = t.cle or (t.gencode is not null and b.gencode = t.gencode)
                 or (t.code_interne is not null and b.code_interne = t.code_interne))
          where t.campagne_id = p_campagne_id and (p_remplacer or t.image_url is null)
          order by t.id, b.image_url) s
    where a.id = s.id;
  elsif p_sens = 'vers' then
    update public.campagne_articles a set image_url = s.image_url
    from (select distinct on (t.id) t.id, b.image_url
          from public.campagne_articles t
          join public.campagne_articles b on b.campagne_id = p_campagne_id and b.image_url is not null
            and (b.cle = t.cle or (t.gencode is not null and b.gencode = t.gencode)
                 or (t.code_interne is not null and b.code_interne = t.code_interne))
          where t.campagne_id <> p_campagne_id and (p_remplacer or t.image_url is null)
          order by t.id, b.id) s
    where a.id = s.id;
  else
    raise exception 'p_sens doit valoir depuis ou vers';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.propager_images(uuid, text, boolean) from public, anon;
grant execute on function public.propager_images(uuid, text, boolean) to authenticated;
