-- =====================================================================
-- PHASE 2 (audit du 06/12/2026) — Politiques RLS du module Campagnes
-- Prérequis : sql/migrations/18.
-- À exécuter APRÈS 18_cycle_vie.sql. Relançable. SAUVEGARDER avant.
--
-- Ce que fait ce script :
--  1. recrée les politiques des tables campagne_* de façon explicite,
--     avec un seul changement fonctionnel : les VALIDATEURS (est_validateur() :
--     admin, acheteur ; directeur selon décision) peuvent modifier un
--     engagement au statut 'soumis' (valider / rejeter). Les transitions
--     exactes restent contrôlées par trg_engagement_verrou (sql/18).
--  2. retire tout droit d'écriture direct sur campagne_journal
--     (alimenté uniquement par les triggers security definer).
--  Les rôles ne changent pas. Aucune donnée n'est modifiée.
--
-- Matrice (cf. rapport §6.3) :
--   campagnes            lecture : tout connecté          écriture : admin
--   campagne_articles    lecture : actif ou lecteur global écriture : admin
--   campagne_engagements lecture : lecteur global / mon magasin
--                        insert  : admin / mon magasin
--                        update  : admin / mon magasin / validateur (si soumis)
--                        delete  : admin
--   campagne_lignes      lecture : via l'engagement       écriture : admin / mon magasin
--   campagne_journal     lecture : lecteur global         écriture : aucune
--
-- Choix : la limitation « non validé / campagne ouverte » pour le magasin
-- reste portée par les TRIGGERS (messages d'erreur explicites côté écran),
-- pas par la politique. Ne jamais désactiver les triggers.
-- =====================================================================

alter table public.campagnes            enable row level security;
alter table public.campagne_articles    enable row level security;
alter table public.campagne_engagements enable row level security;
alter table public.campagne_lignes      enable row level security;
alter table public.campagne_journal     enable row level security;

-- campagnes ------------------------------------------------------------
drop policy if exists camp_sel on public.campagnes;
create policy camp_sel on public.campagnes for select to authenticated using (true);
drop policy if exists camp_adm on public.campagnes;
create policy camp_adm on public.campagnes for all to authenticated
  using (public.est_admin()) with check (public.est_admin());

-- campagne_articles ----------------------------------------------------
drop policy if exists art_sel on public.campagne_articles;
create policy art_sel on public.campagne_articles for select to authenticated
  using (actif or public.est_lecteur_global());
drop policy if exists art_adm on public.campagne_articles;
create policy art_adm on public.campagne_articles for all to authenticated
  using (public.est_admin()) with check (public.est_admin());

-- campagne_engagements -------------------------------------------------
drop policy if exists eng_sel on public.campagne_engagements;
create policy eng_sel on public.campagne_engagements for select to authenticated
  using (public.est_lecteur_global() or public.est_mon_magasin(magasin_id));

drop policy if exists eng_ins on public.campagne_engagements;
create policy eng_ins on public.campagne_engagements for insert to authenticated
  with check (public.est_admin() or public.est_mon_magasin(magasin_id));

drop policy if exists eng_upd on public.campagne_engagements;
create policy eng_upd on public.campagne_engagements for update to authenticated
  using (public.est_admin()
         or public.est_mon_magasin(magasin_id)
         or (public.est_validateur() and statut = 'soumis'))
  with check (public.est_admin()
         or public.est_mon_magasin(magasin_id)
         or public.est_validateur());

drop policy if exists eng_del on public.campagne_engagements;
create policy eng_del on public.campagne_engagements for delete to authenticated
  using (public.est_admin());

-- campagne_lignes (même règle que l'engagement parent ; validateurs : lecture seule)
drop policy if exists lig_sel on public.campagne_lignes;
create policy lig_sel on public.campagne_lignes for select to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_lecteur_global() or public.est_mon_magasin(e.magasin_id))));

drop policy if exists lig_wr on public.campagne_lignes;
create policy lig_wr on public.campagne_lignes for all to authenticated
  using (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.est_mon_magasin(e.magasin_id))))
  with check (exists (select 1 from public.campagne_engagements e where e.id = engagement_id
                 and (public.est_admin() or public.est_mon_magasin(e.magasin_id))));

-- campagne_journal : lecture seule pour les clients -----------------------
drop policy if exists jou_sel on public.campagne_journal;
create policy jou_sel on public.campagne_journal for select to authenticated
  using (public.est_lecteur_global());
revoke insert, update, delete, truncate on public.campagne_journal from authenticated, anon;

-- =====================================================================
-- CONTRÔLES (lecture seule) à lancer après exécution
-- 1) Politiques présentes — aucune autre politique d'écriture ne doit exister sur ces tables :
--    select tablename, policyname, cmd from pg_policies
--    where schemaname = 'public' and tablename like 'campagne%' order by 1, 3, 2;
--    Attendu : camp_sel, camp_adm, art_sel, art_adm, eng_sel/ins/upd/del, lig_sel, lig_wr, jou_sel.
--    Toute autre ligne = politique héritée à examiner (les politiques permissives s'additionnent).
-- 2) Storage images : select policyname, cmd from pg_policies where schemaname='storage' and tablename='objects';
--    une politique SELECT pour le bucket « articles » doit exister (cf. CHANGELOG 2.2.0).
-- 3) Puis lancer sql/audit/90_audit_rls.sql.
--
-- DIRECTEUR : pour l'autoriser à valider / rejeter, remplacer dans sql/18
-- (fonction est_validateur) ('admin','acheteur') par ('admin','acheteur','directeur')
-- et relancer uniquement cette fonction. Aucune politique à modifier.
--
-- ANNULATION : réexécuter le §5 « RLS » de sql/migrations/10_campagnes.sql (version d'origine
-- de eng_upd) et :  grant insert, update, delete on public.campagne_journal to authenticated;  (non recommandé)
-- =====================================================================
