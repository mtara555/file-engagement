-- =====================================================================
-- COMPTEUR D'ACCÈS AU MODULE BUDGETS (ANCIEN) — période de double exploitation (rapport d'audit C.2 / docs/DEPRECATION_BUDGETS.md)
--
-- Chaque ouverture de dashboard / saisie / validation par un utilisateur connecté laisse UNE trace (au plus une par
-- utilisateur et par page toutes les 12 h) : de quoi décider du passage en lecture seule puis du retrait sur des chiffres.
-- Aucune donnée métier n'est touchée. Écriture uniquement par la fonction ; lecture réservée à l'administrateur.
--
-- Prérequis : sql/migrations/29. Relançable. SAUVEGARDER avant exécution.
-- À exécuter AVANT ou APRÈS le déploiement 2.27.0 (le frontend ignore l'absence de la fonction).
-- =====================================================================

create table if not exists public.budgets_legacy_acces (
  id      bigint generated always as identity primary key,
  user_id uuid        not null,
  role    text,
  page    text        not null check (page in ('dashboard', 'saisie', 'validation')),
  vu_le   timestamptz not null default now()
);
create index if not exists budgets_legacy_acces_vu_le_idx  on public.budgets_legacy_acces (vu_le);
create index if not exists budgets_legacy_acces_user_idx   on public.budgets_legacy_acces (user_id, page, vu_le desc);

alter table public.budgets_legacy_acces enable row level security;
drop policy if exists legacy_acces_admin on public.budgets_legacy_acces;
create policy legacy_acces_admin on public.budgets_legacy_acces for select to authenticated using (public.est_admin());
revoke all on public.budgets_legacy_acces from anon, authenticated;
grant select on public.budgets_legacy_acces to authenticated;   -- la politique ci-dessus réserve la lecture à l'administrateur ; aucune écriture directe

create or replace function public.journaliser_acces_legacy(p_page text) returns void
language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  if auth.uid() is null or p_page is null or p_page not in ('dashboard', 'saisie', 'validation') then return; end if;
  if exists (select 1 from public.budgets_legacy_acces
              where user_id = auth.uid() and page = p_page and vu_le > now() - interval '12 hours') then return; end if;
  select role into v_role from public.profiles where id = auth.uid();
  insert into public.budgets_legacy_acces (user_id, role, page) values (auth.uid(), v_role, p_page);
end $$;
revoke all on function public.journaliser_acces_legacy(text) from public, anon;
grant execute on function public.journaliser_acces_legacy(text) to authenticated;

select public.enregistrer_migration('30', 'journal d''accès au module Budgets (ancien)');

-- CONTRÔLE (lecture seule) : sql/maintenance/99_usage_budgets_legacy.sql, puis sql/audit/90_audit_rls.sql (0 alerte).
-- ANNULATION : drop function public.journaliser_acces_legacy(text); drop table public.budgets_legacy_acces;
--   (aucune autre table ni vue n'en dépend ; le frontend ignore l'absence de la fonction).
