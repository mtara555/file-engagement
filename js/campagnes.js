let pvOk = false;    // colonnes campagne_articles.pv / mge / pv_promo / mge_nette (sql/migrations/23_prix_vente_marges.sql)
let univOk = false;  // colonne campagne_articles.univers disponible (sql/migrations/22_univers_articles.sql)
let rayOk = false;   // colonne campagnes.rayon_id disponible (sql/migrations/21_rayon_campagne.sql)
let camps = [], cur = null, arts = [], editCamp = null, editArt = null, pending = null;
const closeM = id => $(id).classList.remove('on');

(async () => {
  if (!await requireAuth('campagnes.html')) return;
  if (!ME.canAdmin) { location.href = 'consolide.html'; return; }   // admin, acheteur de rayon, expert de zone (leur rayon)
  await loadCamps();
})();

async function loadCamps() {
  const [{ data: c }, { data: a }, { data: e }] = await Promise.all([
    db.from('campagnes').select('*').order('created_at', { ascending: false }),
    db.from('campagne_articles').select('campagne_id', { count: 'exact' }).limit(1),
    db.from('campagne_engagements').select('campagne_id,statut').limit(5000)]);
  camps = c || [];
  await loadRay(); rayOk = !(await db.from('campagnes').select('rayon_id').limit(1)).error;
  document.querySelectorAll('.rayc-ui').forEach(el => el.classList.toggle('hide', !rayOk));
  univOk = !(await db.from('campagne_articles').select('univers').limit(1)).error;
  document.querySelectorAll('.univ-ui').forEach(el => el.classList.toggle('hide', !univOk));
  pvOk = !(await db.from('campagne_articles').select('pv,mge,pv_promo,mge_nette').limit(1)).error;
  document.querySelectorAll('.pv-ui').forEach(el => el.classList.toggle('hide', !pvOk));
  const nbArt = {};
  for (const x of camps) { const { count } = await db.from('campagne_articles').select('id', { count: 'exact', head: true }).eq('campagne_id', x.id); nbArt[x.id] = count || 0; }
  const nbEng = {}; (e || []).forEach(x => { if (x.statut === 'engage') nbEng[x.campagne_id] = (nbEng[x.campagne_id] || 0) + 1; });
  $('camp-body').innerHTML = camps.map(x => `<tr>
    <td><b>${esc(x.code)}</b></td><td>${esc(x.libelle)}</td><td>${x.rayon_id != null ? esc(rayNom(x.rayon_id)) : (rayOk ? '<span class="badge b-retard">à définir</span>' : '—')}</td><td>${x.date_debut || '—'}</td><td>${x.date_fin || '—'}</td>
    <td><span class="badge b-${x.statut}">${x.statut}</span>${x.statut === 'ouverte' && !campagneOuverte(x) ? ' <span class="badge b-retard">hors période</span>' : ''}</td>
    <td class="n">${nbArt[x.id]}</td><td class="n">${nbEng[x.id] || 0}</td>
    <td style="white-space:nowrap"><button class="btn sm" onclick="selCamp('${x.id}')">Articles</button>
      <button class="btn sm ghost" onclick="openCamp('${x.id}')">Modifier</button>
      ${x.statut !== 'ouverte' ? `<button class="btn sm green" onclick="setStatut('${x.id}','ouverte')">Ouvrir</button>` : `<button class="btn sm red" onclick="setStatut('${x.id}','fermee')">Fermer</button>`}
      ${x.statut !== 'archivee' ? `<button class="btn sm ghost" onclick="setStatut('${x.id}','archivee')">Archiver</button>` : ''}
      ${ME.isAdmin ? `<button class="btn sm ghost" onclick="delCamp('${x.id}')" title="Supprimer (administrateur)">🗑</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Aucune campagne. Créez-en une, puis importez le modèle Excel.</td></tr>';
  if (cur && camps.find(x => x.id === cur.id)) cur = camps.find(x => x.id === cur.id);
}
async function openCamp(id) {
  if (ME.isGestionnaire && ME.rayon_id == null) return toast('Votre compte n\'est rattaché à aucun rayon : demandez à l\'administrateur de le renseigner.', 'err');
  await loadRay();
  editCamp = id ? camps.find(x => x.id === id) : null;
  $('c-code').value = editCamp?.code || ''; $('c-lib').value = editCamp?.libelle || '';
  $('c-d1').value = editCamp?.date_debut || ''; $('c-d2').value = editCamp?.date_fin || ''; $('c-st').value = editCamp?.statut || 'fermee';
  $('c-ray').innerHTML = '<option value="">— Choisir un rayon —</option>' + rayList.filter(r => r.actif !== false || String(r.id) === String(editCamp?.rayon_id)).map(r => `<option value="${esc(String(r.id))}">${esc(r.libelle)}</option>`).join('');
  $('c-ray').value = editCamp?.rayon_id != null ? String(editCamp.rayon_id) : '';
  if (ME.isGestionnaire) { $('c-ray').value = ME.rayon_id != null ? String(ME.rayon_id) : ''; $('c-ray').disabled = true; } else $('c-ray').disabled = false;   // acheteur / expert : leur rayon uniquement
  $('m-camp').classList.add('on');
}
async function saveCamp() {
  const row = { code: $('c-code').value.trim(), libelle: $('c-lib').value.trim(), date_debut: $('c-d1').value || null, date_fin: $('c-d2').value || null, statut: $('c-st').value };
  if (!row.code || !row.libelle) return toast('Code et libellé obligatoires', 'err');
  if (row.date_debut && row.date_fin && row.date_fin < row.date_debut) return toast('La date de fin précède le début', 'err');
  if (rayOk) { row.rayon_id = $('c-ray').value || null; if (!row.rayon_id) return toast('Choisissez le rayon de la campagne (une maquette = un seul rayon)', 'err'); }
  const { error } = editCamp ? await db.from('campagnes').update(row).eq('id', editCamp.id) : await db.from('campagnes').insert(row);
  if (error) return toast(humanError(error, 'campagnes'), 'err');
  if (rayOk && editCamp && row.rayon_id) {   // les articles sans rayon prennent celui de la campagne (les autres ne sont pas touchés)
    const { error: e2 } = await db.from('campagne_articles').update({ rayon_id: row.rayon_id }).eq('campagne_id', editCamp.id).is('rayon_id', null);
    if (e2) toast('Campagne enregistrée, mais les articles sans rayon n\'ont pas été mis à jour : ' + humanError(e2, 'articles'), 'err');
  }
  closeM('m-camp'); toast('Campagne enregistrée', 'ok'); loadCamps();
}
async function setStatut(id, statut) {
  const { error } = await db.from('campagnes').update({ statut }).eq('id', id);
  if (error) return toast(humanError(error, 'campagnes'), 'err'); toast('Statut : ' + statut, 'ok'); loadCamps();
}
async function delCamp(id) {
  if (!ME.isAdmin) return toast('La suppression d\'une campagne est réservée à l\'administrateur', 'err');
  if (!confirm('Supprimer cette campagne, ses articles et tous les engagements saisis ? Action irréversible.')) return;
  const { error } = await db.from('campagnes').delete().eq('id', id);
  if (error) return toast(humanError(error, 'campagnes'), 'err'); if (cur?.id === id) { cur = null; $('art-card').classList.add('hide'); } loadCamps();
}

async function selCamp(id) {
  cur = camps.find(x => x.id === id);
  $('art-title').textContent = 'Articles — ' + cur.code; $('art-card').classList.remove('hide');
  arts = await fetchAll(() => db.from('campagne_articles').select('*').eq('campagne_id', id).order('ordre'));
  const ubs = [...new Set(arts.map(a => a.ub).filter(Boolean))].sort();
  $('f-ub').innerHTML = '<option value="">Toutes sous-familles (UB)</option>' + ubs.map(u => `<option>${esc(u)}</option>`).join('');
  refreshUniv(); await loadFou(); renderArts(); $('art-card').scrollIntoView({ behavior: 'smooth' });
}
/* Limites métier : 12 univers par campagne, 500 articles par univers. `cles` = articles ajoutés / déplacés (exclus du décompte de l'existant) */
function limiteUnivers(univ, cles) {
  if (!univOk || !univ) return null;
  const reste = arts.filter(a => !cles.has(a.cle));
  const nbU = new Set([...reste.map(a => a.univers).filter(Boolean), univ]).size;
  if (nbU > MAX_UNIVERS) return `Maximum ${MAX_UNIVERS} univers par campagne : « ${univ} » serait le ${nbU}e.`;
  const nb = reste.filter(a => a.univers === univ).length + cles.size;
  if (nb > MAX_ART_UNIVERS) return `Maximum ${MAX_ART_UNIVERS} articles par univers : « ${univ} » en aurait ${nb}.`;
  return null;
}
/* Univers (sql/22) : liste des univers de la campagne pour le filtre, la saisie assistée et le récapitulatif */
function refreshUniv() {
  const cnt = {}; arts.forEach(a => { const k = a.univers || ''; cnt[k] = (cnt[k] || 0) + 1; });
  const noms = Object.keys(cnt).filter(Boolean).sort(), keep = $('f-univ').value;
  $('f-univ').innerHTML = '<option value="">Tous les univers</option>' + noms.map(u => `<option value="${esc(u)}">${esc(u)} (${cnt[u]})</option>`).join('') + (cnt[''] ? `<option value="__none">Sans univers (${cnt['']})</option>` : '');
  $('f-univ').value = [...$('f-univ').options].some(o => o.value === keep) ? keep : '';
  $('dl-univ').innerHTML = noms.map(u => `<option value="${esc(u)}">`).join('');
  $('univ-sum').innerHTML = noms.length || cnt[''] ? '<b>' + noms.length + ' univers</b> : ' + noms.map(u => esc(u) + ' (' + cnt[u] + ')').join(' · ') + (cnt[''] ? ' · <span class="badge b-retard">' + cnt[''] + ' article(s) sans univers</span>' : '') : '';
}
/* Fournisseur par article (sql/migrations/17_fournisseurs_articles.sql) : fouOk = colonne disponible */
let fouList = null, fouOk = false;
async function loadFou() {
  if (fouList) return;
  const [r, t] = await Promise.all([db.from('fournisseurs').select('id,nom,code,actif').order('nom'), db.from('campagne_articles').select('fournisseur_id').limit(1)]);
  fouList = r.data || []; fouOk = !t.error;
  document.querySelectorAll('.fou-ui').forEach(el => el.classList.toggle('hide', !fouOk));
  const opts = '<option value="">— (A MODIFIER APRÈS)</option>' + fouList.filter(f => f.actif !== false && f.code !== 'A-MODIFIER').map(f => `<option value="${esc(String(f.id))}">${esc(f.nom)}</option>`).join('');
  $('bulk-fou').innerHTML = opts; $('a-fou').innerHTML = opts;
}
const fouNom = id => id == null ? '' : ((fouList || []).find(f => String(f.id) === String(id)) || {}).nom || '?';
function listArts() {
  const ub = $('f-ub').value, ac = $('f-actif').value;
  const un = $('f-univ').value;
  return arts.filter(a => (!ub || a.ub === ub) && (!un || (un === '__none' ? !a.univers : a.univers === un)) && (ac === '' || (ac === '1') === a.actif) &&
    matchAll([a.gencode, a.code_interne, a.designation, a.ub].join(' '), $('q').value));
}
async function attribuerFou() {
  const list = listArts(); if (!list.length) return toast('Aucun article affiché', 'err');
  const v = $('bulk-fou').value, nom = v ? $('bulk-fou').selectedOptions[0].textContent : 'aucun fournisseur (A MODIFIER APRÈS)';
  if (!confirm(`Attribuer « ${nom} » aux ${list.length} article(s) affichés ?`)) return;
  await withBusy('b-fou', 'Attribution…', async () => {
    try {
      const ids = list.map(a => a.id);
      for (let i = 0; i < ids.length; i += 100) { const { error } = await db.from('campagne_articles').update({ fournisseur_id: v || null }).in('id', ids.slice(i, i + 100)); if (error) throw error; }
      toast(ids.length + ' article(s) mis à jour', 'ok'); await selCamp(cur.id);
    } catch (e) { toast(humanError(e, 'fournisseur'), 'err'); }
  });
}
function renderArts() {
  const list = listArts();
  $('art-count').textContent = list.length + ' / ' + arts.length + ' articles';
  const lim = $('f-univ').value ? 600 : 400;
  $('art-body').innerHTML = list.slice(0, lim).map(a => `<tr style="${a.actif ? '' : 'opacity:.5'}">
    <td><input type="checkbox" ${a.actif ? 'checked' : ''} onchange="toggleArt('${a.id}',this.checked)"></td>
    <td>${a.image_url ? `<img class="thumb" loading="lazy" src="${esc(a.image_url)}" onclick="openArt('${a.id}')">` : `<span class="noimg" style="cursor:pointer" onclick="openArt('${a.id}')">+</span>`}</td><td>${esc(a.gencode)}</td><td>${esc(a.code_interne)}</td><td>${esc(a.designation)}</td><td class="univ-ui ${univOk ? '' : 'hide'}" style="font-size:12px">${a.univers ? esc(a.univers) : '<span class="muted">—</span>'}</td><td>${esc(a.dep)}</td><td>${esc(a.ub)}</td>
    <td>${esc(a.etat)}</td><td class="fou-ui ${fouOk ? '' : 'hide'}" style="font-size:12px">${a.fournisseur_id != null ? esc(fouNom(a.fournisseur_id)) : '<span class="muted">—</span>'}</td><td class="n">${a.colisage}</td><td class="n">${a.pa_ht == null ? '—' : nf(a.pa_ht, 4)}</td>
    <td class="n pv-ui ${pvOk ? '' : 'hide'}">${fmtPx(a.pv)}</td><td class="n pv-ui ${pvOk ? '' : 'hide'}">${fmtPct(a.mge)}</td><td class="n pv-ui ${pvOk ? '' : 'hide'}">${fmtPx(a.pv_promo)}</td><td class="n pv-ui ${pvOk ? '' : 'hide'}">${fmtPct(a.mge_nette)}</td>
    <td><button class="btn sm ghost" onclick="openArt('${a.id}')">✎</button></td></tr>`).join('') +
    (list.length > lim ? `<tr><td colspan="17" class="muted">${lim} premières lignes affichées — choisissez un univers ou affinez la recherche.</td></tr>` : '');
}
async function toggleArt(id, v) {
  const { error } = await db.from('campagne_articles').update({ actif: v }).eq('id', id);
  if (error) return toast(humanError(error, 'campagnes'), 'err'); arts.find(a => a.id === id).actif = v; renderArts();
}
let rayList = null;
const rayNom = id => ((rayList || []).find(r => String(r.id) === String(id)) || {}).libelle || '?';
async function loadRay() { if (rayList) return; const { data } = await db.from('rayons').select('id,libelle,actif').order('libelle'); rayList = data || []; }
async function openArt(id) {
  if (!cur) return toast('Choisissez une campagne', 'err');
  await loadRay();
  editArt = id ? arts.find(a => a.id === id) : null; const a = editArt || {};
  $('a-g').value = a.gencode || ''; $('a-ci').value = a.code_interne || ''; $('a-des').value = a.designation || '';
  $('a-univ').value = a.univers || (!editArt && $('f-univ').value && $('f-univ').value !== '__none' ? $('f-univ').value : '');
  $('a-dep').value = a.dep || ''; $('a-ub').value = a.ub || ''; $('a-etat').value = a.etat || ''; $('a-cond').value = a.colisage || 1; $('a-pa').value = a.pa_ht ?? '';
  $('a-pv').value = a.pv ?? ''; $('a-mge').value = a.mge ?? ''; $('a-pvp').value = a.pv_promo ?? ''; $('a-nmge').value = a.mge_nette ?? '';
  $('a-ray').innerHTML = '<option value="">—</option>' + rayList.filter(r => r.actif !== false || String(r.id) === String(a.rayon_id)).map(r => `<option value="${r.id}">${esc(r.libelle)}</option>`).join(''); $('a-ray').value = a.rayon_id || (!editArt && cur?.rayon_id) || '';
  await loadFou(); $('a-fou').value = a.fournisseur_id != null ? String(a.fournisseur_id) : '';
  imgFile = null; rmFlag = false; $('a-img').value = ''; showPrev(a.image_url);
  $('m-art').classList.add('on');
}
let imgFile = null, rmFlag = false;
function showPrev(u) { $('a-prev').classList.toggle('hide', !u); if (u) $('a-prev').src = u; $('a-rmimg').classList.toggle('hide', !u); }
function prevImg(inp) { imgFile = inp.files[0] || null; rmFlag = false; if (imgFile) showPrev(URL.createObjectURL(imgFile)); }
function rmImg() { imgFile = null; rmFlag = true; $('a-img').value = ''; showPrev(null); }
async function saveArt() {
  const g = $('a-g').value.trim(), ci = $('a-ci').value.trim(), des = $('a-des').value.trim(), cond = parseInt($('a-cond').value);
  if (!des) return toast('Désignation obligatoire', 'err'); if (!g && !ci) return toast('EAN ou code interne obligatoire', 'err');
  if (!(cond > 0)) return toast('Colisage ≥ 1', 'err');
  const row = { campagne_id: cur.id, cle: g || 'CI' + ci, gencode: g || null, code_interne: ci || null, designation: des,
    dep: $('a-dep').value.trim() || null, ub: $('a-ub').value.trim() || null, etat: $('a-etat').value || null, rayon_id: $('a-ray').value || null, colisage: cond,
    pa_ht: $('a-pa').value === '' ? null : parseFloat($('a-pa').value) };
  if (fouOk) row.fournisseur_id = $('a-fou').value || null;
  if (univOk) { row.univers = $('a-univ').value.trim() || null; const lim = limiteUnivers(row.univers, new Set([row.cle])); if (lim) return toast(lim, 'err'); }
  if (pvOk) { const nn = id => $(id).value === '' ? null : parseFloat($(id).value); row.pv = nn('a-pv'); row.mge = nn('a-mge'); row.pv_promo = nn('a-pvp'); row.mge_nette = nn('a-nmge'); }
  if (imgFile) {
    try {
      const blob = await resizeImg(imgFile); const path = `${cur.id}/${row.cle.replace(/[^A-Za-z0-9_-]/g, '_')}-${Date.now()}.jpg`;
      const { error: ue } = await db.storage.from('articles').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      if (ue) throw ue; row.image_url = db.storage.from('articles').getPublicUrl(path).data.publicUrl;
    } catch (e) { return toast('Image : ' + humanError(e, 'image'), 'err'); }
  } else if (rmFlag) row.image_url = null;
  if (!editArt) row.ordre = (arts.reduce((m, a) => Math.max(m, a.ordre || 0), 0)) + 1;
  const { error } = editArt ? await db.from('campagne_articles').update(row).eq('id', editArt.id) : await db.from('campagne_articles').insert(row);
  if (error) return toast(error.code === '23505' ? 'Article déjà présent (même EAN / code)' : humanError(error, 'article'), 'err');
  closeM('m-art'); toast('Article enregistré', 'ok'); selCamp(cur.id);
}

async function importXlsx(inp) {
  const f = inp.files[0]; inp.value = ''; if (!f) return;
  if (!cur) return toast('Choisissez d\'abord une campagne', 'err');
  toast('Lecture du fichier…');
  try {
    pending = await parseMaquette(f);
    const nouveaux = pending.articles.filter(a => !arts.some(x => x.cle === a.cle)).length;
    $('imp-info').innerHTML = `Onglet <b>${esc(pending.sheet)}</b> : <b>${pending.articles.length}</b> articles détectés (dont <b>${nouveaux}</b> nouveaux) pour la campagne <b>${esc(cur.code)}</b>.${pending.blocks.length ? '<br>Magasins détectés dans le fichier : ' + pending.blocks.length + '.' : ''}${!pvOk && pending.articles.some(a => a.pv != null || a.mge != null || a.pv_promo != null || a.mge_nette != null) ? '<br><b>⚠ PV / marges détectés mais non enregistrés : exécutez d\'abord sql/migrations/23_prix_vente_marges.sql.</b>' : ''}`;
    if (univOk) $('imp-univ').value = $('f-univ').value && $('f-univ').value !== '__none' ? $('f-univ').value : '';   // une maquette = un univers
    $('m-imp').classList.add('on');
  } catch (e) { toast(humanError(e, 'campagnes'), 'err'); }
}
async function confirmImport() {
  const univ = univOk ? $('imp-univ').value.trim() : '';
  if (univOk && !univ) return toast('Indiquez l\'univers de cette maquette (ex. Univers bureau)', 'err');
  const lim = limiteUnivers(univ, new Set(pending.articles.map(a => a.cle))); if (lim) return toast(lim, 'err');
  const deplaces = univOk ? pending.articles.filter(a => arts.some(x => x.cle === a.cle && x.univers && x.univers !== univ)).length : 0;
  if (deplaces && !confirm(deplaces + ' article(s) de cette maquette sont déjà dans un autre univers : ils seront déplacés vers « ' + univ + ' ». Continuer ?')) return;
  $('imp-go').disabled = true;
  try {
    await loadFou();
    const rows = pending.articles.map(({ fou_nom, ...a }) => (pvOk ? a : (delete a.pv, delete a.mge, delete a.pv_promo, delete a.mge_nette, a))).map(a => ({ ...a, campagne_id: cur.id, ...(cur.rayon_id != null ? { rayon_id: cur.rayon_id } : {}), ...(univOk ? { univers: univ } : {}) }));   // une maquette = un seul rayon : celui de la campagne
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from('campagne_articles').upsert(rows.slice(i, i + 200), { onConflict: 'campagne_id,cle' });
      if (error) throw error;
    }
    let fouMsg = '';
    if (fouOk) {   // colonne FOURNISSEUR du fichier → fournisseur_id (rapprochement par nom ou code)
      const idx = new Map(); (fouList || []).forEach(f => { idx.set(norm(f.nom), f.id); if (f.code) idx.set(norm(f.code), f.id); });
      const byF = new Map(), inconnus = new Set();
      pending.articles.forEach(a => { if (!a.fou_nom) return; const id = idx.get(norm(a.fou_nom)); if (id == null) inconnus.add(a.fou_nom); else { if (!byF.has(id)) byF.set(id, []); byF.get(id).push(a.cle); } });
      let nb = 0; for (const [id, keys] of byF) for (let i = 0; i < keys.length; i += 100) { const { error } = await db.from('campagne_articles').update({ fournisseur_id: id }).eq('campagne_id', cur.id).in('cle', keys.slice(i, i + 100)); if (error) throw error; nb += Math.min(100, keys.length - i); }
      fouMsg = (nb ? ' · ' + nb + ' fournisseur(s) attribué(s)' : '') + (inconnus.size ? ' · fournisseurs inconnus ignorés : ' + [...inconnus].slice(0, 3).join(', ') + (inconnus.size > 3 ? '…' : '') : '');
    }
    const repris = await propagerImages(cur.id, 'depuis', false);
    closeM('m-imp'); toast(rows.length + ' articles importés' + fouMsg + (repris ? ' · ' + repris + ' image(s) reprise(s) d\'autres campagnes' : ''), 'ok'); await loadCamps(); await selCamp(cur.id);
  } catch (e) { toast(humanError(e, 'campagnes'), 'err'); }
  $('imp-go').disabled = false;
}
