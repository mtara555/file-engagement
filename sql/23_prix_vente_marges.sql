-- =====================================================================
-- Prix de vente et marges des articles de campagne (colonnes du modèle de maquette) :
--   PV              -> pv            prix de vente (DH)
--   %MGE            -> mge           marge en POURCENTAGE (35 = 35 %)
--   PV PROMO        -> pv_promo      prix de vente promotionnel (DH)
--   N %MGE S/PVP    -> mge_nette     marge nette sur PV en POURCENTAGE
-- Importés depuis le fichier modèle ou saisis à la main dans la fiche article ;
-- affichés sur les écrans (saisie magasin, consolidé, administration), dans les
-- exports Excel et dans le rapport PDF.
--
-- Prérequis : sql/10 à 22. Relançable. Non destructif. SAUVEGARDER avant.
-- À exécuter APRÈS le déploiement du frontend v2.17.0 (sans risque avant).
-- =====================================================================
alter table public.campagne_articles add column if not exists pv         numeric(12,4);
alter table public.campagne_articles add column if not exists mge        numeric(8,2);
alter table public.campagne_articles add column if not exists pv_promo   numeric(12,4);
alter table public.campagne_articles add column if not exists mge_nette  numeric(8,2);

-- CONTRÔLE : select cle, pa_ht, pv, mge, pv_promo, mge_nette from public.campagne_articles limit 20;
-- ANNULATION (facultatif) : alter table public.campagne_articles drop column pv, drop column mge, drop column pv_promo, drop column mge_nette;
