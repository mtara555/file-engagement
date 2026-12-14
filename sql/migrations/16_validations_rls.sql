-- ============================================================
-- MODULE BUDGETS — politiques RLS manquantes sur public.validations
-- Constat (audit du 06/12/2026) : la table a la RLS activée mais AUCUNE politique,
-- donc toute écriture / lecture depuis l'application est refusée
-- (« new row violates row-level security policy for table "validations" »).
-- Les politiques s'appuient sur celles d'engagements : on ne voit / n'écrit que pour
-- les engagements visibles par l'utilisateur (eng_select) — rien de plus large.
-- ⚠ Base en production : sauvegarder avant. Réversible (voir bas de fichier).
-- ============================================================

-- 1. Lecture : historique des validations des engagements que l'utilisateur peut voir
drop policy if exists validations_select on public.validations;
create policy validations_select on public.validations for select to authenticated
  using (exists (select 1 from public.engagements e where e.id = validations.engagement_id));

-- 2. Écriture : le valideur est l'utilisateur connecté ; rôles de la chaîne de validation,
--    ou un magasin qui SOUMET son propre engagement (action « soumettre »)
drop policy if exists validations_insert on public.validations;
create policy validations_insert on public.validations for insert to authenticated
  with check (
    valideur_id = auth.uid()
    and exists (select 1 from public.engagements e where e.id = engagement_id)
    and (current_user_role() in ('admin', 'directeur', 'acheteur', 'controleur') or action = 'soumettre')
  );

-- 3. Réparation : ENG-2026-000001 a été passé à « valide_directeur » par la tentative échouée
--    (statut modifié, journal refusé). On le remet « en attente » pour le revalider proprement.
update public.engagements
   set statut = 'en_attente', updated_at = now()
 where numero = 'ENG-2026-000001' and statut = 'valide_directeur'
   and not exists (select 1 from public.validations v where v.engagement_id = engagements.id and v.action = 'valider_directeur');

-- Vérification (lecture seule)
select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'validations' order by cmd;
select numero, statut from public.engagements order by numero;

-- ANNULATION si besoin :
--   drop policy validations_select on public.validations;
--   drop policy validations_insert on public.validations;
