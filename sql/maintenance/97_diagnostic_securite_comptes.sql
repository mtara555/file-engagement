-- =====================================================================
-- DIAGNOSTIC SÉCURITÉ DES COMPTES — LECTURE SEULE, ne modifie rien.
-- Complète 90_audit_rls.sql, qui ne contrôle pas les tables de l'ancien
-- module (profiles, magasins, rayons…). Exporter le résultat (CSV).
-- =====================================================================
select '1. RLS désactivée' as section, c.relname as objet, 'table lisible / modifiable sans politique' as detail
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') and not c.relrowsecurity
union all
select '2. Politique ' || cmd, tablename || '.' || policyname,
       'rôles=' || array_to_string(roles, ',') || ' | using=' || coalesce(qual, '—') || ' | check=' || coalesce(with_check, '—')
  from pg_policies
 where schemaname = 'public' and tablename in ('profiles','magasins','rayons','regions','roles')
union all
select '3. Colonne de profiles modifiable', col,
       'authenticated a le droit UPDATE (à croiser avec les politiques UPDATE)'
  from unnest(array['role','magasin_id','rayon_id','zone','actif']) col
 where exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = col)
   and has_column_privilege('authenticated', 'public.profiles', col, 'UPDATE')
union all
select '4. Trigger sur ' || n.nspname || '.' || c.relname, t.tgname, pg_get_functiondef(t.tgfoid)
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where not t.tgisinternal
   and ((n.nspname = 'public' and c.relname = 'profiles') or (n.nspname = 'auth' and c.relname = 'users'))
order by 1, 2;
