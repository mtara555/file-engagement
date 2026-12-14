-- ============================================================
-- Réouverture d'un engagement avec MOTIF OBLIGATOIRE (journalisé)
-- À exécuter après 10_campagnes.sql. Ne modifie ni les triggers de
-- verrouillage, ni les politiques RLS : la fonction s'appuie dessus.
-- ============================================================
create or replace function public.rouvrir_engagement(p_id uuid, p_motif text)
returns void
language plpgsql security definer set search_path = public as $$
declare e public.campagne_engagements;
begin
  if not public.est_admin() then
    raise exception 'Réservé à l''administrateur';
  end if;
  if p_motif is null or length(trim(p_motif)) < 5 then
    raise exception 'Motif obligatoire (5 caractères minimum)';
  end if;
  select * into e from public.campagne_engagements where id = p_id;
  if not found then raise exception 'Engagement introuvable'; end if;
  if e.statut <> 'engage' then raise exception 'Seul un engagement validé peut être rouvert'; end if;

  -- Le trigger trg_engagement_verrou (admin) et trg_engagement_journal (ligne « reouverture ») s'appliquent normalement
  update public.campagne_engagements set statut = 'brouillon' where id = p_id;

  insert into public.campagne_journal(campagne_id, engagement_id, action, detail)
  values (e.campagne_id, p_id, 'motif_reouverture', trim(p_motif));
end $$;

revoke all on function public.rouvrir_engagement(uuid, text) from public, anon;
grant execute on function public.rouvrir_engagement(uuid, text) to authenticated;
