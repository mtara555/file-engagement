-- =====================================================================
-- MODÈLE DE MIGRATION — copier ce fichier en NN_nom_court.sql (NN = numéro suivant, voir sql/README.md)
-- NE JAMAIS exécuter ce fichier tel quel.
--
-- <Objet en une phrase : ce que change cette migration et pourquoi (décision métier)>
--
-- Prérequis : sql/migrations/<NN-1> (et toute migration dont elle dépend).
-- Relançable (idempotente). SAUVEGARDER avant exécution. À exécuter APRÈS le déploiement du frontend
-- correspondant, sauf mention contraire.
-- =====================================================================

-- 1. Structure : toujours « if not exists » / « create or replace »
-- alter table public.<table> add column if not exists <colonne> <type>;
-- create or replace function public.<nom>(...) returns ... language ... security definer set search_path = public as $$ ... $$;

-- 2. Droits : toute nouvelle table a la RLS activée et ses politiques (cf. docs/RLS_AUDIT.md)
-- alter table public.<table> enable row level security;
-- drop policy if exists <nom> on public.<table>;
-- create policy <nom> on public.<table> for select to authenticated using (...);

-- 3. Mettre à jour sql/audit/90_audit_rls.sql (tables, politiques, verrous attendus) et docs/RLS_AUDIT.md

-- 4. Enregistrement dans le registre (OBLIGATOIRE, dernière instruction) :
-- select public.enregistrer_migration('NN', 'nom court');

-- CONTRÔLE : <requête de lecture seule qui prouve que la migration est appliquée>
-- ANNULATION : <comment revenir en arrière ; sinon « non annulable : sauvegarde obligatoire »>
