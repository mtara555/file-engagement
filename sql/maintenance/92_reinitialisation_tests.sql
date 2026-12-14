-- =====================================================================
-- RÉINITIALISATION DES DONNÉES DE TEST — IRRÉVERSIBLE
-- À exécuter dans Supabase > SQL Editor. SAUVEGARDE OBLIGATOIRE avant
-- (export CSV des tables concernées ou sauvegarde du projet).
--
-- Deux réglages à modifier ci-dessous (lignes « niveau » et « confirmation ») :
--   niveau 1 : supprime les ENGAGEMENTS de campagne (saisies, lignes, journal,
--              liens de transfert) ET les engagements Budget créés par ces
--              transferts. Les campagnes et leurs articles (maquettes importées)
--              sont CONSERVÉS : on peut retester tout de suite.
--   niveau 2 : niveau 1 + suppression des CAMPAGNES et de leurs ARTICLES
--              (repartir de zéro : recréer la campagne et réimporter la maquette).
--   confirmation : mettre 'OUI' pour exécuter ; sinon le script s'arrête sans rien supprimer.
--
-- JAMAIS TOUCHÉS : utilisateurs et profils, magasins, régions, rayons,
-- fournisseurs, et les engagements du module Budgets qui ne viennent pas d'un
-- transfert de campagne. Tout est fait dans UNE transaction : en cas d'erreur,
-- rien n'est supprimé.
-- Images : les fichiers du bucket « articles » (Storage) ne sont pas supprimés
-- par ce script (voir la procédure fournie avec le script).
-- =====================================================================
do $$
declare
  niveau       int  := 1;       -- 1 ou 2
  confirmation text := 'NON';   -- 'OUI' pour exécuter
begin
  if confirmation <> 'OUI' then
    raise exception 'Réinitialisation annulée : mettez confirmation := ''OUI'' pour exécuter (rien n''a été supprimé).';
  end if;
  if niveau not in (1, 2) then
    raise exception 'niveau doit valoir 1 ou 2';
  end if;

  -- 1. Engagements Budget créés par les transferts de campagne (avant de supprimer les liens)
  delete from public.validations         where engagement_id in (select budget_engagement_id from public.campagne_budget_liens);
  delete from public.engagement_details  where engagement_id in (select budget_engagement_id from public.campagne_budget_liens);
  delete from public.engagements         where id            in (select budget_engagement_id from public.campagne_budget_liens);

  -- 2. Engagements de campagne
  delete from public.campagne_journal;
  delete from public.campagne_budget_liens;
  delete from public.campagne_lignes;
  delete from public.campagne_engagements;
  perform setval(pg_get_serial_sequence('public.campagne_journal', 'id'), 1, false);

  -- 3. Niveau 2 : campagnes et articles
  if niveau = 2 then
    delete from public.campagne_articles;
    delete from public.campagnes;
  end if;
end $$;

-- CONTRÔLE après exécution : relancer sql/maintenance/91_apercu_donnees_test.sql
-- (engagements, lignes, journal, liens à 0 ; campagnes et articles à 0 seulement au niveau 2).
