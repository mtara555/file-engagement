-- ============================================================
-- AUDIT RLS / TRIGGERS / FONCTIONS — lecture seule (aucune modification)
-- À exécuter dans Supabase > SQL Editor ; comparer avec docs/RLS_AUDIT.md
-- ============================================================

-- 1. RLS activée ? (rowsecurity doit être true pour toutes les tables campagne_*)
select c.relname as table, c.relrowsecurity as rls_active, c.relforcerowsecurity as rls_forcee
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and (c.relname like 'campagne%' or c.relname in ('profiles','magasins','regions','rayons'))
order by 1;

-- 2. Politiques réellement en place (public + storage)
select schemaname, tablename, policyname, cmd, roles, qual as using_expr, with_check
from pg_policies
where (schemaname = 'public' and (tablename like 'campagne%' or tablename in ('profiles','magasins','regions','rayons')))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, cmd, policyname;

-- 3. Triggers de verrouillage / journal (doivent tous exister et être actifs : tgenabled = 'O')
select c.relname as table, t.tgname as trigger, t.tgenabled as etat
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where not t.tgisinternal and c.relname like 'campagne%'
order by 1, 2;

-- 4. Fonctions de sécurité (security definer + search_path fixé)
select p.proname, p.prosecdef as security_definer, p.proconfig as config
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('est_admin','est_lecteur_global','est_mon_magasin','campagne_ouverte','date_maroc',
                    'trg_engagement_verrou','trg_ligne_verrou','trg_engagement_journal','rouvrir_engagement')
order by 1;

-- 5. Vues : security_invoker doit être activé
select c.relname as vue, c.reloptions
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'v_campagne%';

-- 6. Comptes admin (qui peut tout faire ?)
select p.id, u.email, p.role from public.profiles p join auth.users u on u.id = p.id
where p.role = 'admin' order by 2;
