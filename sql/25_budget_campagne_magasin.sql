-- =====================================================================
-- BUDGET PAR CAMPAGNE ET PAR MAGASIN
-- Chaque campagne a son propre budget pour chaque magasin (montant en DH, comparé à la valeur
-- d'achat HT de l'engagement du magasin).
--  * Qui renseigne : l'administrateur et l'acheteur (est_validateur()).
--  * Dépassement : ALERTE visible (écran du magasin, consolidé, tableau de bord) mais la
--    soumission reste AUTORISÉE : aucun blocage côté base.
--  * Qui lit : lecteurs globaux ; directeur de CE magasin ; manager de rayon pour son magasin
--    et la campagne de son rayon.
--
-- Prérequis : sql/10 à 24. Relançable. Non destructif. SAUVEGARDER avant.
-- À exécuter APRÈS le déploiement du frontend v2.19.0 (sans risque avant).
-- =====================================================================
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = 'public.magasins'::regclass and a.attname = 'id';
  execute format($f$
    create table if not exists public.campagne_budgets (
      campagne_id uuid not null references public.campagnes(id) on delete cascade,
      magasin_id  %s   not null references public.magasins(id)  on delete cascade,
      montant     numeric(14,2) not null check (montant >= 0),
      updated_at  timestamptz default now(),
      updated_by  uuid,
      primary key (campagne_id, magasin_id)
    )$f$, t);
end $$;

-- horodatage + auteur
create or replace function public.trg_budget_maj() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists trg_budget_maj on public.campagne_budgets;
create trigger trg_budget_maj before insert or update on public.campagne_budgets
  for each row execute function public.trg_budget_maj();

-- traçabilité dans le journal des campagnes
create or replace function public.trg_budget_journal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.campagne_journal(campagne_id, action, detail) values (old.campagne_id, 'budget', coalesce((select code from public.magasins where id = old.magasin_id), old.magasin_id::text) || ' : ' || old.montant || ' -> supprimé');
    return null;
  elsif tg_op = 'INSERT' then
    insert into public.campagne_journal(campagne_id, action, detail) values (new.campagne_id, 'budget', coalesce((select code from public.magasins where id = new.magasin_id), new.magasin_id::text) || ' : ' || new.montant);
  elsif new.montant is distinct from old.montant then
    insert into public.campagne_journal(campagne_id, action, detail) values (new.campagne_id, 'budget', coalesce((select code from public.magasins where id = new.magasin_id), new.magasin_id::text) || ' : ' || old.montant || ' -> ' || new.montant);
  end if;
  return null;
end $$;
drop trigger if exists trg_budget_journal on public.campagne_budgets;
create trigger trg_budget_journal after insert or update or delete on public.campagne_budgets
  for each row execute function public.trg_budget_journal();

-- RLS
alter table public.campagne_budgets enable row level security;
drop policy if exists bud_sel on public.campagne_budgets;
create policy bud_sel on public.campagne_budgets for select to authenticated
  using (public.est_lecteur_global()
         or public.est_directeur_magasin(magasin_id)
         or (public.est_manager_rayon() and public.est_mon_magasin(magasin_id) and public.campagne_du_mon_rayon(campagne_id)));
drop policy if exists bud_wr on public.campagne_budgets;
create policy bud_wr on public.campagne_budgets for all to authenticated
  using (public.est_validateur()) with check (public.est_validateur());
grant select, insert, update, delete on public.campagne_budgets to authenticated;

-- Vue de suivi : colonne « budget » ajoutée (en dernier ; reste limitée au magasin du compte)
create or replace view public.v_campagne_suivi with (security_invoker = true) as
select c.id as campagne_id, m.id as magasin_id, m.code, m.nom,
       coalesce(e.statut, 'non_commence') as statut,
       e.engage_le, e.updated_at,
       (select count(*) from public.campagne_articles a where a.campagne_id = c.id and a.actif) as nb_articles,
       count(l.article_id) filter (where l.colis > 0 and a.actif)                              as nb_saisis,
       coalesce(sum(l.colis) filter (where a.actif), 0)                                        as total_colis,
       coalesce(sum(l.colis * a.colisage * coalesce(a.pa_ht,0)) filter (where a.actif), 0)     as valeur,
       b.montant                                                                               as budget
from public.campagnes c
cross join public.magasins m
left join public.campagne_engagements e on e.campagne_id = c.id and e.magasin_id = m.id
left join public.campagne_lignes l      on l.engagement_id = e.id
left join public.campagne_articles a    on a.id = l.article_id
left join public.campagne_budgets b     on b.campagne_id = c.id and b.magasin_id = m.id
where m.actif is not false
  and (public.est_lecteur_global() or public.est_mon_magasin(m.id))
group by c.id, m.id, m.code, m.nom, e.id, e.statut, e.engage_le, e.updated_at, b.montant;

-- CONTRÔLE : select c.code, m.code, b.montant from public.campagne_budgets b
--            join public.campagnes c on c.id = b.campagne_id join public.magasins m on m.id = b.magasin_id order by 1, 2;
-- ANNULATION (facultatif) : réexécuter la vue de sql/24 ; drop table public.campagne_budgets;
