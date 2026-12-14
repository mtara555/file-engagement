-- =====================================================================
-- SUPPRESSION CIBLÉE des engagements Budget issus de transferts de campagnes de test
-- (campagnes supprimées : plus aucun lien campagne -> Budget). IRRÉVERSIBLE.
-- SAUVEGARDE avant (export CSV de la table « engagements »).
--
-- Cible UNIQUEMENT les engagements dont le commentaire est
--   « Campagne … (transfert automatique) »  et qui ne sont liés à aucune campagne existante.
-- Les autres engagements du module Budgets ne sont jamais touchés.
-- Garde-fous : confirmation 'OUI' + nombre attendu (si le nombre réel diffère, rien n'est supprimé).
-- Une seule transaction : en cas d'erreur, rien n'est supprimé.
-- =====================================================================
do $$
declare
  confirmation text := 'NON';   -- 'OUI' pour exécuter
  attendu      int  := 11;      -- nombre d'engagements que vous avez identifiés comme tests
  n            int;
begin
  if confirmation <> 'OUI' then
    raise exception 'Annulé : mettez confirmation := ''OUI'' pour exécuter (rien n''a été supprimé).';
  end if;

  create temp table _cible on commit drop as
    select id from public.engagements
     where commentaire like 'Campagne % (transfert automatique)'
       and id not in (select budget_engagement_id from public.campagne_budget_liens);
  select count(*) into n from _cible;
  if n <> attendu then
    raise exception 'Annulé : % engagement(s) correspondent, % attendu(s). Rien n''a été supprimé.', n, attendu;
  end if;

  delete from public.validations        where engagement_id in (select id from _cible);
  delete from public.engagement_details where engagement_id in (select id from _cible);
  delete from public.engagements        where id            in (select id from _cible);

  -- restes du journal des campagnes (campagnes déjà supprimées)
  delete from public.campagne_journal;
end $$;

-- CONTRÔLE : select numero, statut, commentaire from public.engagements order by numero;
-- NUMÉROTATION : pour voir si le compteur ENG-… est une séquence (elle continuerait à 000012) :
--   select sequencename, last_value from pg_sequences where schemaname = 'public';
