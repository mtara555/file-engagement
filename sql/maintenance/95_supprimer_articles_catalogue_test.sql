-- =====================================================================
-- SUPPRESSION des articles du catalogue Budgets créés automatiquement par les transferts de
-- campagne de test — IRRÉVERSIBLE. SAUVEGARDE avant (export CSV de la table « articles »).
-- Mêmes conditions que sql/maintenance/94_apercu_articles_catalogue.sql (à lancer AVANT et à lire).
-- Garde-fous : confirmation 'OUI' + nombre attendu (= nb_a_supprimer affiché par sql/94) ;
-- si le nombre réel diffère, rien n'est supprimé. Une seule transaction : en cas d'erreur
-- (article encore référencé ailleurs), rien n'est supprimé.
-- =====================================================================
do $$
declare
  confirmation text := 'NON';   -- 'OUI' pour exécuter
  attendu      int  := 0;       -- nombre affiché par sql/94 (colonne nb_a_supprimer)
  n            int;
begin
  if confirmation <> 'OUI' then
    raise exception 'Annulé : mettez confirmation := ''OUI'' pour exécuter (rien n''a été supprimé).';
  end if;

  create temp table _cible on commit drop as
    select a.id from public.articles a
     where a.unite = 'PIECE' and a.famille_id is null and a.rayon_id is null and a.fournisseur_id is null
       and (a.code ~ '^[0-9]{6,14}$' or a.code like 'CI%')
       and not exists (select 1 from public.engagement_details x where x.article_id = a.id);
  select count(*) into n from _cible;
  if n <> attendu then
    raise exception 'Annulé : % article(s) correspondent, % attendu(s). Rien n''a été supprimé.', n, attendu;
  end if;

  delete from public.articles where id in (select id from _cible);
end $$;

-- CONTRÔLE : relancer sql/94 (nb_a_supprimer = 0) ; écran Catalogue > Articles : actualiser (↻).
