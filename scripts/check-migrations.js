#!/usr/bin/env node
/* Contrôle de gouvernance SQL (phase 4) — lancé automatiquement avant les tests (npm test) et par la CI.
   Règles : sql/migrations/NN_nom.sql ; numéros uniques et continus ; en-tête « Prérequis » (>= 18) ;
   registre (enregistrer_migration) à partir de 29 ; chaque migration >= 18 citée dans CHANGELOG.md ;
   aucun script .sql à la racine de sql/ ; aucune remise à zéro (truncate, drop table, delete sans where) dans une migration ;
   scripts d'audit et de maintenance nommés 9N_nom.sql. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), dir = path.join(root, 'sql', 'migrations');
const errors = [];
const err = m => errors.push(m);

const files = fs.readdirSync(dir).filter(f => f !== '_modele.sql' && !f.startsWith('.'));
const nums = [];
for (const f of files) {
  const m = /^(\d{2})_[a-z0-9_]+\.sql$/.exec(f);
  if (!m) { err(`sql/migrations/${f} : nom invalide (attendu NN_nom_minuscules.sql)`); continue; }
  nums.push(Number(m[1]));
}
const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
[...new Set(dup)].forEach(n => err(`numéro ${n} utilisé par plusieurs migrations : ${files.filter(f => f.startsWith(String(n))).join(', ')}`));
const max = Math.max(...nums);
for (let n = 10; n <= max; n++) if (!nums.includes(n)) err(`numéro ${n} manquant (les migrations doivent être continues de 10 à ${max})`);

const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
for (const f of files) {
  const m = /^(\d{2})_/.exec(f); if (!m) continue; const n = Number(m[1]);
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  if (n >= 18 && !/pr[ée]requis/i.test(src.split('\n').slice(0, 40).join('\n'))) err(`${f} : en-tête sans « Prérequis » dans les 40 premières lignes`);
  if (n >= 18) {   // remises à zéro interdites dans une migration : truncate, drop table, delete sans where (hors commentaires)
    const bad = src.split('\n').filter(l => !/^\s*--/.test(l)).find(l => /^\s*(truncate\b|drop\s+table\b|delete\s+from\s+[\w."]+\s*;)/i.test(l));
    if (bad) err(`${f} : « ${bad.trim().slice(0, 60)} » interdit dans une migration (les remises à zéro sont dans sql/maintenance/)`);
  }
  if (n >= 29 && !src.includes(`enregistrer_migration('${m[1]}'`)) err(`${f} : doit se terminer par select public.enregistrer_migration('${m[1]}', '…');`);
  if (n >= 18 && !new RegExp(`${m[1]}_[a-z0-9_]+\\.sql`).test(changelog)) err(`${f} : non cité dans CHANGELOG.md (chaque migration = une entrée du changelog)`);
}
for (const sub of ['audit', 'maintenance']) {
  const d = path.join(root, 'sql', sub); if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) if (!/^9\d_[a-z0-9_]+\.sql$/.test(f)) err(`sql/${sub}/${f} : nom invalide (attendu 9N_nom.sql)`);
}
for (const f of fs.readdirSync(path.join(root, 'sql'))) {
  if (f.endsWith('.sql')) err(`sql/${f} : script à la racine de sql/ (le ranger dans migrations/, audit/ ou maintenance/)`);
}
if (errors.length) { console.error('✖ Gouvernance SQL : ' + errors.length + ' problème(s)\n  - ' + errors.join('\n  - ')); process.exit(1); }
console.log(`✔ Gouvernance SQL : ${files.length} migrations (10 à ${max}), numérotation continue, changelog à jour.`);
