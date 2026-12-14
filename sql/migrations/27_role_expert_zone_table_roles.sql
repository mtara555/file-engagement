-- =====================================================================
-- CORRECTIF sql/26 : le rôle `expert_zone` doit aussi exister dans la TABLE DE RÔLES de l'ancien module
-- (clé étrangère profiles_role_fkey). Symptôme : « insert or update on table "profiles" violates
-- foreign key constraint "profiles_role_fkey" » à l'enregistrement d'un compte « Expert de zone ».
--
-- Le script repère la table référencée, puis y AJOUTE la ligne `expert_zone` en copiant la ligne du rôle
-- « consultation » (le MOINS privilégié : aucun droit annexe supplémentaire dans l'ancien module ; les droits du
-- module Campagnes viennent du nom du rôle, pas de cette table), avec le libellé « Expert de zone ».
-- Prérequis : sql/migrations/26. Relançable (ne fait rien si la ligne existe). Ne modifie aucune autre ligne. SAUVEGARDER avant.
-- =====================================================================
do $$
declare
  reft regclass; keycol text; modele text; j jsonb; cols text; lib record; n int;
begin
  select k.confrelid::regclass, a.attname into reft, keycol
    from pg_constraint k join pg_attribute a on a.attrelid = k.confrelid and a.attnum = k.confkey[1]
   where k.conname = 'profiles_role_fkey' and k.conrelid = 'public.profiles'::regclass;
  if reft is null then raise notice 'Aucune clé étrangère profiles_role_fkey : rien à faire.'; return; end if;

  execute format('select count(*) from %s where %I::text = %L', reft, keycol, 'expert_zone') into n;
  if n > 0 then raise notice 'Le rôle expert_zone existe déjà dans % : rien à faire.', reft; return; end if;

  -- ligne modèle : « consultation » (moindre privilège), à défaut « acheteur »
  foreach modele in array array['consultation', 'acheteur'] loop
    execute format('select to_jsonb(t) from %s t where %I::text = %L limit 1', reft, keycol, modele) into j;
    exit when j is not null;
  end loop;
  if j is null then raise exception 'La table % ne contient ni « consultation » ni « acheteur » : ajoutez la ligne expert_zone à la main (envoyez-moi sa structure).', reft; end if;

  j := jsonb_set(j, array[keycol], to_jsonb('expert_zone'::text));
  -- libellés lisibles
  for lib in select a.attname from pg_attribute a
            where a.attrelid = reft and a.attnum > 0 and not a.attisdropped and a.atttypid in ('text'::regtype, 'varchar'::regtype)
              and a.attname <> keycol and lower(a.attname) in ('libelle','label','nom','name','intitule','description') loop
    j := jsonb_set(j, array[lib.attname],
         to_jsonb(case when lower(lib.attname) = 'description' then 'Expert de zone : administre son rayon dans sa zone' else 'Expert de zone' end));
  end loop;

  -- colonnes à fournir : la clé + toutes celles sans valeur par défaut ni identité (les autres reprennent leur défaut)
  select string_agg(quote_ident(a.attname), ', ') into cols
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = reft and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
     and (a.attname = keycol or (d.adbin is null and a.attidentity = ''));
  execute format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, $1)', reft, cols, cols, reft) using j;
  raise notice 'Rôle expert_zone ajouté dans % (colonne %).', reft, keycol;
end $$;

-- Version corrigée le 12/12/2026 (moindre privilège).
-- CONTRÔLE : select * from <table de rôles> ;   puis ré-enregistrer le compte dans Budgets (ancien) > Utilisateurs.
