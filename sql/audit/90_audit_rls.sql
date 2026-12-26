-- =====================================================================
-- AUDIT DE SÉCURITÉ (RLS, verrous, fonctions, vues, comptes, migrations) — LECTURE SEULE
-- À lancer dans Supabase > SQL Editor : APRÈS CHAQUE migration et au moins une fois par mois.
-- Prérequis : sql/migrations/28 (registre des migrations). Ne modifie rien.
--
-- LECTURE : la 1re ligne (RÉSUMÉ) doit être « OK ». Toute ligne « ALERTE » est à traiter AVANT d'utiliser
-- l'application ; envoyez-la telle quelle pour analyse. « INFO » = information, sans action.
-- Mettre à jour les listes « attendues » ci-dessous quand une migration ajoute une table, une politique
-- ou un verrou (règle : voir docs/GOUVERNANCE_SQL.md).
-- =====================================================================
with
tables(t) as (values ('campagnes'), ('campagne_articles'), ('campagne_engagements'), ('campagne_lignes'),
                     ('campagne_journal'), ('campagne_budgets'), ('campagne_budget_liens'), ('schema_migrations')),
attendues(tbl, pol, cmd) as (values
  ('campagnes','camp_sel','SELECT'), ('campagnes','camp_ins','INSERT'), ('campagnes','camp_upd','UPDATE'), ('campagnes','camp_del','DELETE'),
  ('campagne_articles','art_sel','SELECT'), ('campagne_articles','art_wr','ALL'),
  ('campagne_engagements','eng_sel','SELECT'), ('campagne_engagements','eng_ins','INSERT'), ('campagne_engagements','eng_upd','UPDATE'), ('campagne_engagements','eng_del','DELETE'),
  ('campagne_lignes','lig_sel','SELECT'), ('campagne_lignes','lig_wr','ALL'),
  ('campagne_journal','jou_sel','SELECT'),
  ('campagne_budgets','bud_sel','SELECT'), ('campagne_budgets','bud_wr','ALL'),
  ('campagne_budget_liens','lien_sel','SELECT'),
  ('schema_migrations','mig_sel','SELECT')),
reel as (select tablename as tbl, policyname as pol, cmd, roles from pg_policies
          where schemaname = 'public' and (tablename like 'campagne%' or tablename = 'schema_migrations')),
trg_att(tbl, trg) as (values ('campagne_engagements','trg_engagement_verrou'), ('campagne_engagements','trg_engagement_journal'),
                             ('campagne_lignes','trg_ligne_verrou'), ('campagne_budgets','trg_budget_maj'), ('campagne_budgets','trg_budget_journal')),
r as (
  -- 1. RLS activée sur chaque table
  select 'RLS activée : ' || t as controle,
         case when c.oid is not null and c.relrowsecurity then 'OK' else 'ALERTE' end as statut,
         case when c.oid is null then 'table absente' when c.relrowsecurity then 'RLS active' else 'RLS DÉSACTIVÉE : toutes les lignes seraient lisibles' end as detail
    from tables left join pg_class c on c.oid = to_regclass('public.' || t)
  union all
  -- 2. politiques attendues présentes
  select 'Politique ' || a.tbl || '.' || a.pol, case when r.pol is null then 'ALERTE' else 'OK' end,
         case when r.pol is null then 'MANQUANTE (' || a.cmd || ')' else a.cmd end
    from attendues a left join reel r on r.tbl = a.tbl and r.pol = a.pol and r.cmd = a.cmd
  union all
  -- 3. aucune politique inattendue (les politiques permissives s'additionnent : une de trop = des droits en trop)
  select 'Politique inattendue ' || r.tbl || '.' || r.pol, 'ALERTE', 'absente de la liste attendue : à examiner (' || r.cmd || ')'
    from reel r where not exists (select 1 from attendues a where a.tbl = r.tbl and a.pol = r.pol)
  union all
  -- 4. aucune politique ouverte aux visiteurs non connectés
  select 'Politique ouverte aux non-connectés ' || r.tbl || '.' || r.pol, 'ALERTE', 'applicable au rôle public / anon'
    from reel r where r.roles && array['public', 'anon']::name[]
  union all
  -- 5. le journal et le registre ne sont jamais modifiables par un compte connecté
  select 'Droits d''écriture : ' || t.t, case when exists (select 1 from information_schema.role_table_grants g
                       where g.table_schema = 'public' and g.table_name = t.t and g.grantee in ('authenticated', 'anon')
                         and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')) then 'ALERTE' else 'OK' end,
         'campagne_journal et schema_migrations : lecture seule pour les comptes connectés'
    from (values ('campagne_journal'), ('schema_migrations')) t(t)
  union all
  -- 6. verrous serveur (triggers) présents et actifs
  select 'Trigger ' || a.tbl || '.' || a.trg, case when t.tgenabled = 'O' then 'OK' else 'ALERTE' end,
         case when t.tgname is null then 'MANQUANT' when t.tgenabled = 'O' then 'actif' else 'DÉSACTIVÉ' end
    from trg_att a left join (select tg.tgname, tg.tgenabled, c.relname from pg_trigger tg join pg_class c on c.oid = tg.tgrelid where not tg.tgisinternal) t
      on t.relname = a.tbl and t.tgname = a.trg
  union all
  -- 7. fonctions de sécurité : SECURITY DEFINER + search_path fixé
  select 'Fonction ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         case when p.prosecdef and exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cf where cf like 'search_path=%') then 'OK' else 'ALERTE' end,
         case when not p.prosecdef then 'pas SECURITY DEFINER' when not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cf where cf like 'search_path=%') then 'search_path non fixé' else 'security definer + search_path' end
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname ~ '^(est_|peut_|campagne_du_|campagne_ouverte|trg_engagement|trg_ligne|trg_budget|rouvrir_engagement|transferer_engagement)'
  union all
  -- 8. vues : security_invoker obligatoire (sinon la RLS serait contournée)
  select 'Vue ' || c.relname, case when 'security_invoker=true' = any (coalesce(c.reloptions, '{}'::text[])) then 'OK' else 'ALERTE' end,
         case when 'security_invoker=true' = any (coalesce(c.reloptions, '{}'::text[])) then 'security_invoker' else 'SANS security_invoker : contourne la RLS' end
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and c.relname like 'v_campagne%'
  union all
  -- 9. politiques du stockage des images (écriture réservée)
  select 'Politique storage ' || a.pol, case when p.policyname is null then 'ALERTE' else 'OK' end, case when p.policyname is null then 'MANQUANTE' else p.cmd end
    from (values ('articles_img_insert'), ('articles_img_update'), ('articles_img_delete')) a(pol)
    left join pg_policies p on p.schemaname = 'storage' and p.tablename = 'objects' and p.policyname = a.pol
  union all
  -- 10. comptes incomplets (ils ne verraient aucune donnée)
  select 'Comptes sans rayon / zone / magasin', case when count(*) = 0 then 'OK' else 'ALERTE' end,
         case when count(*) = 0 then 'aucun' else string_agg(x.email || ' (' || x.role || ')', ', ') end
    from (select u.email, p.role from public.profiles p join auth.users u on u.id = p.id
           where (p.role in ('acheteur', 'expert_zone', 'consultation') and (to_jsonb(p) ->> 'rayon_id') is null)
              or (p.role = 'expert_zone' and (to_jsonb(p) ->> 'zone') is null)
              or (p.role in ('directeur', 'consultation') and p.magasin_id is null)) x
  union all
  select 'Magasins actifs sans zone', case when count(*) = 0 then 'OK' else 'ALERTE' end,
         case when count(*) = 0 then 'aucun' else string_agg(m.code, ', ') end
    from public.magasins m where m.actif is not false and (to_jsonb(m) ->> 'zone') is null
  union all
  -- 11. migrations : aucune migration manquante
  select 'Registre des migrations', case when count(*) filter (where e.etat like 'MANQUANTE%') = 0 then 'OK' else 'ALERTE' end,
         case when count(*) filter (where e.etat like 'MANQUANTE%') = 0 then count(*) filter (where e.enregistree) || ' / ' || count(*) || ' enregistrées'
              else 'à exécuter : ' || string_agg(e.version, ', ') filter (where e.etat like 'MANQUANTE%') end
    from public.etat_migrations() e
  union all
  -- 12. information : comptes administrateurs
  select 'Comptes administrateurs', 'INFO', coalesce(string_agg(u.email, ', '), 'aucun')
    from public.profiles p join auth.users u on u.id = p.id where p.role = 'admin'
  union all
  -- 13. comptes (sql/29) : un utilisateur ne peut modifier ni son rôle, ni son rayon, ni sa zone ; l'inscription ne choisit pas le rôle
  select 'Comptes : trigger trg_profiles_protect',
         case when exists (select 1 from pg_trigger t where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_protect'
                             and not t.tgisinternal and t.tgenabled = 'O' and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16) then 'OK' else 'ALERTE' end,
         'BEFORE UPDATE actif attendu'
  union all
  select 'Comptes : rayon et zone protégés',
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'trg_profiles_protect'
                             and p.prosrc like '%rayon_id%' and p.prosrc like '%zone%') then 'OK' else 'ALERTE' end,
         'un compte ne doit pas pouvoir changer son rayon ni sa zone'
  union all
  select 'Comptes : rôle imposé à l''inscription',
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'handle_new_user'
                             and p.prosrc like '%raw_user_meta_data->>''role''%') then 'ALERTE' else 'OK' end,
         'handle_new_user ne doit pas reprendre le rôle demandé par le visiteur'
  union all
  -- 14. journal d'accès legacy (sql/30) : écriture uniquement par la fonction, lecture réservée à l'administrateur
  select 'Legacy : journal sans écriture directe',
         case when to_regclass('public.budgets_legacy_acces') is null then 'ALERTE'
              when has_table_privilege('authenticated', 'public.budgets_legacy_acces', 'INSERT') or has_table_privilege('anon', 'public.budgets_legacy_acces', 'SELECT') then 'ALERTE' else 'OK' end,
         'migration 30 appliquée ; ni insertion directe ni lecture anonyme'
  union all
  select 'Legacy : fonction journaliser_acces_legacy',
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'journaliser_acces_legacy' and p.prosecdef)
               and not has_function_privilege('anon', 'public.journaliser_acces_legacy(text)', 'EXECUTE') then 'OK' else 'ALERTE' end,
         'security definer, non appelable sans connexion'
  union all
  select 'RLS désactivée : ' || c.relname, 'ALERTE', 'table du schéma public sans RLS'
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
)
select controle, statut, detail
  from (select 'RÉSUMÉ' as controle,
               case when count(*) filter (where statut = 'ALERTE') = 0 then 'OK' else 'ALERTE' end as statut,
               count(*) filter (where statut = 'ALERTE') || ' alerte(s) sur ' || count(*) || ' contrôles' as detail, 0 as ordre from r
        union all
        select controle, statut, detail, case statut when 'ALERTE' then 1 when 'INFO' then 2 else 3 end from r) z
 order by ordre, controle;
