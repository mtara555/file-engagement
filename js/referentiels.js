let regs = [], rays = [], fams = [], cnt = {}, edR = null, edY = null;
(async () => {
  if (!await requireAuth('referentiels.html')) return;
  if (!ME.isAdmin) { location.href = 'engagement.html'; return; }
  await load();
})();
const tab = t => { document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ['reg', 'ray'].forEach(x => $('p-' + x).classList.toggle('hide', x !== t)); };
async function load() {
  const [r, y, f, m] = await Promise.all([db.from('regions').select('*').order('nom'), db.from('rayons').select('*').order('libelle'),
    db.from('familles').select('id,libelle').order('libelle'), fetchAll(() => db.from('magasins').select('id,region_id').order('id'))]);
  if (r.error || y.error) return toast(humanError(r.error || y.error, 'référentiels') + ' — exécutez sql/migrations/12_regions_rayons.sql', 'err');
  regs = r.data || []; rays = y.data || []; fams = f.data || []; cnt = {}; m.forEach(x => { if (x.region_id) cnt[x.region_id] = (cnt[x.region_id] || 0) + 1; });
  $('y-fam').innerHTML = '<option value="">—</option>' + fams.map(x => `<option value="${x.id}">${esc(x.libelle)}</option>`).join('');
  renderReg(); renderRay();
}
const badge = a => `<span class="badge ${a === false ? 'b-non_commence' : 'b-engage'}">${a === false ? 'Désactivé' : 'Actif'}</span>`;
function renderReg() {
  $('b-reg').innerHTML = regs.map(x => `<tr><td><b>${esc(x.nom)}</b></td><td class="n">${cnt[x.id] || 0}</td><td>${badge(x.actif)}</td>
    <td><button class="btn sm ghost" onclick="openR('${x.id}')">✎</button> <button class="btn sm ${x.actif === false ? 'green' : 'red'}" onclick="toggle('regions','${x.id}',${x.actif === false})">${x.actif === false ? 'Activer' : 'Désactiver'}</button></td></tr>`).join('')
    || '<tr><td colspan="4" class="muted">Aucune région.</td></tr>';
}
function renderRay() {
  const q = norm($('q-ray').value), fn = id => fams.find(f => String(f.id) === String(id))?.libelle || '—';
  $('b-ray').innerHTML = rays.filter(x => !q || norm(x.libelle).includes(q)).map(x => `<tr><td><b>${esc(x.libelle)}</b></td><td>${esc(fn(x.famille_id))}</td><td>${badge(x.actif)}</td>
    <td><button class="btn sm ghost" onclick="openY('${x.id}')">✎</button> <button class="btn sm ${x.actif === false ? 'green' : 'red'}" onclick="toggle('rayons','${x.id}',${x.actif === false})">${x.actif === false ? 'Activer' : 'Désactiver'}</button></td></tr>`).join('')
    || '<tr><td colspan="4" class="muted">Aucun rayon.</td></tr>';
}
async function toggle(tbl, id, actif) {
  if (!actif && !confirm('Désactiver ? Les données existantes sont conservées.')) return;
  const { error } = await db.from(tbl).update({ actif }).eq('id', id); if (error) return toast(humanError(error, 'referentiels'), 'err'); toast(actif ? 'Activé' : 'Désactivé', 'ok'); load();
}
function openR(id) { edR = id ? regs.find(x => String(x.id) === String(id)) : null; $('mr-t').textContent = edR ? 'Modifier la région' : 'Nouvelle région'; $('r-nom').value = edR?.nom || ''; $('m-reg').classList.add('on'); }
function openY(id) { edY = id ? rays.find(x => String(x.id) === String(id)) : null; $('my-t').textContent = edY ? 'Modifier le rayon' : 'Nouveau rayon'; $('y-lib').value = edY?.libelle || ''; $('y-fam').value = edY?.famille_id || ''; $('m-ray').classList.add('on'); }
async function saveR() {
  const nom = $('r-nom').value.trim(); if (!nom) return toast('Nom obligatoire', 'err');
  if (regs.some(x => norm(x.nom) === norm(nom) && x !== edR)) return toast('Cette région existe déjà', 'err');
  const { error } = edR ? await db.from('regions').update({ nom }).eq('id', edR.id) : await db.from('regions').insert({ nom });
  if (error) return toast(humanError(error, 'referentiels'), 'err'); $('m-reg').classList.remove('on'); toast('Région enregistrée', 'ok'); load();
}
async function saveY() {
  const libelle = $('y-lib').value.trim(); if (!libelle) return toast('Libellé obligatoire', 'err');
  if (rays.some(x => norm(x.libelle) === norm(libelle) && x !== edY)) return toast('Ce rayon existe déjà', 'err');
  const row = { libelle, famille_id: $('y-fam').value || null };
  const { error } = edY ? await db.from('rayons').update(row).eq('id', edY.id) : await db.from('rayons').insert(row);
  if (error) return toast(humanError(error, 'referentiels'), 'err'); $('m-ray').classList.remove('on'); toast('Rayon enregistré', 'ok'); load();
}
