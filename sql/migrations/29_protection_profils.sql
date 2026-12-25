-- =====================================================================
-- PROTECTION DES COMPTES (étape 2 du plan de modification)
--
-- Constat (sql/maintenance/97_diagnostic_securite_comptes.sql, 21/12/2026) :
--  1. La politique `profiles_update` laisse chaque utilisateur modifier SA ligne ; le trigger `trg_profiles_protect`
--     bloquait role, magasin_id et actif, mais PAS rayon_id ni zone. Un acheteur ou un expert de zone pouvait donc
--     changer son propre rayon ou sa zone (appel direct à l'API) et sortir de son périmètre (peut_gerer, sql/26).
--  2. Le trigger `handle_new_user` reprenait le rôle demandé dans les métadonnées d'inscription : avec l'inscription
--     libre ouverte, n'importe qui pouvait créer un compte `admin`.
--
-- Correctif :
--  * trg_profiles_protect : hors administrateur (et hors SQL Editor), id, rôle, magasin, rayon, zone et statut sont
--    immuables ; nom, prénom, téléphone et doit_changer_mdp restent modifiables par le titulaire ;
--  * handle_new_user : tout nouveau compte est créé `consultation` ; l'administrateur fixe ensuite le rôle
--    (écran Utilisateurs), ce qu'autorise le trigger.
--
-- Prérequis : sql/migrations/28. Relançable. SAUVEGARDER avant exécution.
-- Urgent : indépendante du frontend (peut être exécutée avant le déploiement de la 2.24.0).
-- =====================================================================

create or replace function public.trg_profiles_protect() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- SQL Editor / service role (pas d'utilisateur connecté) ou administrateur : tout est permis
  if auth.uid() is null or public.est_admin() then return new; end if;

  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.magasin_id is distinct from old.magasin_id
     or (to_jsonb(new)->>'rayon_id') is distinct from (to_jsonb(old)->>'rayon_id')
     or (to_jsonb(new)->>'zone')     is distinct from (to_jsonb(old)->>'zone')
     or (to_jsonb(new)->>'actif')    is distinct from (to_jsonb(old)->>'actif') then
    raise exception 'Modification du rôle, du magasin, du rayon, de la zone ou du statut réservée à l''administrateur';
  end if;
  return new;
end $$;

-- on garantit que le verrou est bien attaché (BEFORE UPDATE, une fois par ligne)
drop trigger if exists trg_profiles_protect on public.profiles;
create trigger trg_profiles_protect before update on public.profiles
  for each row execute function public.trg_profiles_protect();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.profiles (id, nom, role)
    values (new.id,
            coalesce(new.raw_user_meta_data->>'nom', new.email),
            'consultation')   -- le rôle demandé à l'inscription est ignoré : seul un administrateur l'attribue
    on conflict (id) do nothing;
  exception when others then
    raise warning 'handle_new_user ignoré : %', sqlerrm;  -- ne bloque jamais la création du compte
  end;
  return new;
end $$;

select public.enregistrer_migration('29', 'protection des profils : rayon, zone, rôle à l''inscription');

-- CONTRÔLE (lecture seule) :
--   select tgname, tgenabled, tgtype & 2 as avant, tgtype & 16 as maj from pg_trigger
--    where tgrelid = 'public.profiles'::regclass and tgname = 'trg_profiles_protect';     -- O, 2, 16
--   puis sql/audit/90_audit_rls.sql : 0 alerte.
-- ANNULATION : réexécuter les définitions de ces deux fonctions telles que présentées dans sql/maintenance/97 (état avant 29) ;
--   non recommandé : l'état précédent laissait des droits en trop.
