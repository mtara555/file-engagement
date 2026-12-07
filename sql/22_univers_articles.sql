-- =====================================================================
-- Univers d'une campagne : une campagne (un rayon, tous les magasins) contient
-- plusieurs « univers » (ex. Univers bureau, Chambre à coucher, Salon et séjour,
-- Anniversaire, Autres…), chacun importé depuis sa propre maquette Excel.
-- Le magasin saisit tous les univers puis soumet la campagne entière d'un coup
-- (un seul statut par magasin et par campagne : rien ne change pour le circuit
-- soumission / validation / rejet).
--
-- Prérequis : sql/10 à 21. Relançable. Non destructif. SAUVEGARDER avant.
-- À exécuter APRÈS le déploiement du frontend v2.15.0 (sans risque avant).
-- =====================================================================
alter table public.campagne_articles add column if not exists univers text;
create index if not exists idx_camp_art_univers on public.campagne_articles(campagne_id, univers);

-- Pas de reprise automatique : les articles existants restent « sans univers »
-- jusqu'à la prochaine importation de leur maquette (ou modification de l'article).

-- CONTRÔLE : select univers, count(*) from public.campagne_articles group by 1 order by 1;
-- ANNULATION : alter table public.campagne_articles drop column univers;  (facultatif)
