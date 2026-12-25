let rayNom = {};
let budget = null, budOk = false, curVal = 0;   // budget de la campagne pour ce magasin (sql/25) et valeur saisie
let camps = [], mags = [], arts = [], eng = null, vals = {}, saved = {}, parsed = null, pickBlock = null;

(async () => {
  if (!await requireAuth('engagement.html')) return;
  if (ME.isGlobal && !ME.isValidateur) { location.href = 'consolide.html'; return; }   // contrôleur / directeur : lecture seule via le consolidé
  if (ME.isGlobal) {   // admin et validateurs choisissent le magasin
    const { data } = await db.from('magasins').select('*').order('nom'); mags = data || [];
    if (ME.role === 'expert_zone') mags = mags.filter(m => m.zone && m.zone === ME.zone);   // expert de zone : les magasins de sa zone (la base le garantit aussi)
    $('s-mag').innerHTML = mags.map(m => `<option value="${m.id}">${esc(m.nom)}</option>`).join(''); $('s-mag').classList.remove('hide');
    if (ME.magasin_id) $('s-mag').value = ME.magasin_id;
    if (!mags.length) {   // ex. : aucun magasin rattaché à la zone de l'expert (sinon erreur technique au chargement)
      $('banner').innerHTML = '<div class="banner err">Aucun magasin dans votre périmètre' + (ME.role === 'expert_zone' ? ' (zone ' + esc(ME.zone) + ')' : '') + ' : vérifiez la zone des magasins. Contactez un administrateur.</div>'; return;
    }
  }
  const { data } = await db.from('campagnes').select('*').neq('statut', 'archivee').order('created_at', { ascending: false });
  camps = data || [];
  const { data: ry } = await db.from('rayons').select('id,libelle'); rayNom = Object.fromEntries((ry || []).map(r => [String(r.id), r.libelle]));
  if (!camps.length) { $('banner').innerHTML = `<div class="banner warn">${msgAucuneCampagne()}</div>`; return; }
  $('s-camp').innerHTML = camps.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.libelle)}${c.rayon_id != null && rayNom[String(c.rayon_id)] ? ' · rayon ' + esc(rayNom[String(c.rayon_id)]) : ''}${campagneOuverte(c) ? '' : ' (fermée)'}</option>`).join('');
  const open = camps.find(campagneOuverte); if (open) $('s-camp').value = open.id;
  const qs = new URLSearchParams(location.search);   // lien direct depuis le consolidé : ?camp=<id>&mag=<id>
  if (qs.get('camp') && camps.some(c => c.id === qs.get('camp'))) $('s-camp').value = qs.get('camp');
  if (qs.get('mag') && ME.isGlobal && mags.some(m => String(m.id) === qs.get('mag'))) $('s-mag').value = qs.get('mag');
  loadEng();
})();

const magId = () => ME.isGlobal ? $('s-mag').value : ME.magasin_id;
const camp = () => camps.find(c => c.id === $('s-camp').value);
const readOnly = () => ME.isDirecteur || (ME.isGlobal && !ME.canAdmin);   // validateur non-admin : consultation + validation / rejet uniquement
const locked = () => readOnly() || (!ME.canAdmin && (!campagneOuverte(camp()) || ['soumis', 'engage'].includes(eng?.statut)));

let lienBudget = null;
async function loadEng() {
  const c = camp(); if (!c) return;
  $('body').innerHTML = '<tr><td colspan="9" class="muted">⏳ Chargement des articles…</td></tr>';
  try {
  arts = await fetchAll(() => db.from('campagne_articles').select('*').eq('campagne_id', c.id).eq('actif', true).order('ordre'));
  const { data: e, error: ee } = await db.from('campagne_engagements').select('*').eq('campagne_id', c.id).eq('magasin_id', magId()).maybeSingle();
  if (ee) throw ee;
  eng = e; vals = {}; saved = {}; lienBudget = null;
  { const { data: b, error: be } = await db.from('campagne_budgets').select('montant').eq('campagne_id', c.id).eq('magasin_id', magId()).maybeSingle(); budOk = !be; budget = !be && b ? Number(b.montant) : null; }
  if (eng && eng.statut === 'engage') {
    const { data: lk } = await db.from('campagne_budget_liens').select('budget_engagement_id').eq('engagement_id', eng.id);
    lienBudget = lk?.length ? lk.length : null;
  }
  if (eng) {
    const l = await fetchAll(() => db.from('campagne_lignes').select('article_id,colis').eq('engagement_id', eng.id).order('article_id'));
    l.forEach(x => { if (x.colis > 0) { vals[x.article_id] = x.colis; saved[x.article_id] = x.colis; } });
  }
  const univs = [...new Set(arts.map(a => a.univers).filter(Boolean))], keepU = $('f-univ').value;   // univers (sql/22) : ordre de la maquette
  $('f-univ').innerHTML = '<option value="">Tous les univers</option>' + univs.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('') + (arts.some(a => !a.univers) && univs.length ? '<option value="__none">Sans univers</option>' : '');
  $('f-univ').value = [...$('f-univ').options].some(o => o.value === keepU) ? keepU : '';
  $('f-univ').classList.add('hide');   // remplacé par les onglets (menu conservé en interne)
  $('univ-tabs').classList.toggle('hide', univs.length < 2);
  if (!$('f-univ').value && univs.length > 1 && arts.length > 300) $('f-univ').value = univs[0];   // grosse campagne : un univers à la fois
  const ubs = [...new Set(arts.map(a => a.ub).filter(Boolean))].sort();
  $('f-ub').innerHTML = '<option value="">Toutes UB</option>' + ubs.map(u => `<option>${esc(u)}</option>`).join('');
  const st = eng?.statut || 'non_commence';
  const dt = d => d ? new Date(d).toLocaleDateString('fr-FR') : '';
  $('st-badge').innerHTML = statutBadge(st, st === 'engage' ? ' le ' + dt(eng.engage_le) : st === 'soumis' && eng.soumis_le ? ' le ' + dt(eng.soumis_le) : '');
  const o = campagneOuverte(c), ro = readOnly();
  const closedNote = !o ? ` La campagne est fermée${c.date_fin ? ' (fin le ' + c.date_fin + ')' : ''} : ${ME.canAdmin ? 'vous pouvez encore intervenir dans votre périmètre.' : 'contactez l\'acheteur de votre rayon ou l\'administrateur.'}` : '';
  let bn;
  if (st === 'engage') bn = '<div class="banner ok">Engagement validé' + (lienBudget ? ' et transféré au Budget' + (lienBudget > 1 ? ' (' + lienBudget + ' engagements, un par fournisseur)' : '') : ' — pas encore transféré au Budget') + (ME.canAdmin ? '. Vous pouvez le rouvrir (motif obligatoire).' : '. Pour le modifier, demandez sa réouverture à l\'acheteur de votre rayon ou à l\'administrateur.') + '</div>';
  else if (st === 'soumis') bn = canValidate(eng) ? '<div class="banner warn">Engagement soumis' + (eng.soumis_le ? ' le ' + dt(eng.soumis_le) : '') + ' : <b>à valider ou à rejeter</b> (motif obligatoire en cas de rejet).</div>'
    : '<div class="banner warn">Engagement soumis' + (eng.soumis_le ? ' le ' + dt(eng.soumis_le) : '') + ' : en attente de validation par l\'acheteur de rayon ou l\'expert de zone. Saisie verrouillée.</div>';
  else if (st === 'rejete') bn = `<div class="banner err">Engagement <b>rejeté</b> — motif : ${esc(eng.motif_rejet || 'non précisé')}.${ro ? '' : ' Corrigez la saisie puis soumettez-le à nouveau.'}${closedNote}</div>`;
  else if (!o) bn = `<div class="banner ${ME.canAdmin ? 'warn' : 'err'}">Campagne fermée${c.date_fin ? ' (fin le ' + c.date_fin + ')' : ''} : ${ME.canAdmin ? 'vous pouvez encore intervenir dans votre périmètre.' : 'saisie impossible.'}</div>`;
  else if (ME.isDirecteur) bn = '<div class="banner warn">Consultation (directeur) : ' + (st === 'non_commence' ? 'aucune saisie pour ce rayon dans votre magasin.' : 'saisie en cours, rien à valider de votre côté.') + '</div>';
  else if (ro) bn = '<div class="banner warn">' + (st === 'non_commence' ? 'Aucune saisie pour ce magasin sur cette campagne.' : 'Brouillon en cours de saisie par le magasin : rien à valider pour le moment.') + '</div>';
  else bn = (eng?.motif_reouverture ? `<div class="banner err">Engagement rouvert pour correction — motif : ${esc(eng.motif_reouverture)}.</div>` : '')
    + `<div class="banner warn">Saisissez le nombre de <b>colis</b> par article${c.date_fin ? ' avant le ' + c.date_fin : ''}. N'oubliez pas d'enregistrer puis de <b>soumettre pour validation</b>.</div>`;
  $('banner').innerHTML = bn;
  const L = locked();
  ['b-save', 'b-imp'].forEach(i => { $(i).disabled = L; $(i).classList.toggle('hide', ro); });
  $('b-valid').disabled = L; $('b-valid').classList.toggle('hide', !canSubmit(eng, c));
  $('b-approve').classList.toggle('hide', !canValidate(eng)); $('b-reject').classList.toggle('hide', !canValidate(eng));
  $('b-reopen').classList.toggle('hide', !canReopen(eng));
  $('b-transfer').classList.toggle('hide', !(st === 'engage' && !lienBudget && ME.isValidateur));
  render();
  lastCtx = { camp: $('s-camp').value, mag: ME.isGlobal ? $('s-mag').value : null };
  } catch (e) {
    $('body').innerHTML = '';
    $('banner').innerHTML = `<div class="banner err">${esc(humanError(e, 'chargement'))} <button class="btn sm" onclick="loadEng()">Réessayer</button></div>`;
  }
}

function render() {
  const q = $('q').value, ub = $('f-ub').value, sel = $('f-sel').value, im = $('f-img').value, tri = $('f-tri').value, L = locked();
  const un = $('f-univ').value;
  const list = arts.filter(a => (!ub || a.ub === ub) && (!un || (un === '__none' ? !a.univers : a.univers === un)) && (sel === '' || (sel === '1') === !!vals[a.id]) &&
    (!im || (im === '1') === !!a.image_url) && matchAll([a.gencode, a.code_interne, a.designation, a.ub].join(' '), q));
  if (tri === 'des') list.sort((x, y) => norm(x.designation).localeCompare(norm(y.designation)));
  else if (tri === 'val') list.sort((x, y) => (vals[y.id] || 0) * y.colisage * (y.pa_ht || 0) - (vals[x.id] || 0) * x.colisage * (x.pa_ht || 0));
  else if (tri === 'pa') list.sort((x, y) => (y.pa_ht || 0) - (x.pa_ht || 0));
  document.querySelectorAll('.pv-col').forEach(el => el.classList.toggle('hide', !pvOn()));
  const rowOf = a => `<tr><td>${a.image_url ? `<img class="thumb" loading="lazy" src="${esc(a.image_url)}" onclick="zoom('${esc(a.image_url)}')">` : '<span class="noimg">▫</span>'}</td><td>${esc(a.gencode || a.code_interne)}</td><td>${esc(a.designation)}</td>
    <td class="hide-sm">${esc(a.ub)}</td><td class="n">${a.colisage}</td><td class="n hide-sm">${a.pa_ht == null ? '—' : nf(a.pa_ht, 2)}</td>
    <td class="n"><input data-id="${a.id}" class="q ${vals[a.id] ? 'has' : ''} ${vals[a.id] !== saved[a.id] ? 'dirty' : ''}" type="number" min="0" step="1" inputmode="numeric" ${L ? 'disabled' : ''}
      value="${vals[a.id] || ''}" onchange="setV('${a.id}',this)"></td>
    <td class="n" id="qt-${a.id}">${vals[a.id] ? nf(vals[a.id] * a.colisage) : ''}</td>
    <td class="n hide-sm" id="vl-${a.id}">${vals[a.id] && a.pa_ht ? nf(vals[a.id] * a.colisage * a.pa_ht, 2) : ''}</td>${pvCells(a)}</tr>`;
  const lim = un ? 600 : 300;   // un univers = 500 articles au maximum : affiché en entier
  $('body').innerHTML = groupRows(list.slice(0, lim), rowOf) +
    (list.length > lim ? `<tr><td colspan="14" class="muted">${lim} premières lignes affichées — choisissez un univers (onglets ci-dessus), ou utilisez la recherche / le filtre UB.</td></tr>` : '');
  renderTabs();
  totals();
}
/* Univers (sql/22) : une ligne de titre par univers, avec son avancement (articles saisis, colis, valeur) */
const pvOn = () => arts.some(a => a.pv != null || a.mge != null || a.pv_promo != null || a.mge_nette != null);   // colonnes PV / marges affichées si la campagne en contient
const pvCells = a => !pvOn() ? '' : `<td class="n hide-sm">${fmtPx(a.pv)}</td><td class="n hide-sm">${fmtPct(a.mge)}</td><td class="n hide-sm">${fmtPx(a.pv_promo)}</td><td class="n hide-sm">${fmtPct(a.mge_nette)}</td><td class="pv-m">PV ${fmtPx(a.pv)} · %MGE ${fmtPct(a.mge)} · Promo ${fmtPx(a.pv_promo)} · N %MGE ${fmtPct(a.mge_nette)}</td>`;   // smartphone : une seule ligne compacte
const univKey = a => a.univers || '';
function groupRows(list, rowOf) {
  if (!arts.some(a => a.univers)) return list.map(rowOf).join('');   // campagne sans univers : affichage inchangé
  const keys = []; list.forEach(a => { if (!keys.includes(univKey(a))) keys.push(univKey(a)); });
  return keys.map((k, i) => `<tr class="univ-h"><td colspan="14"><b>${esc(k || 'Sans univers')}</b> <span class="muted" id="uh-${i}" data-k="${esc(k)}"></span></td></tr>`
    + list.filter(a => univKey(a) === k).map(rowOf).join('')).join('');
}
function univStats(k) {
  let n = 0, tot = 0, col = 0, val = 0;
  arts.forEach(a => { if (univKey(a) !== k) return; tot++; const v = vals[a.id]; if (v) { n++; col += v; val += v * a.colisage * (a.pa_ht || 0); } });
  return { n, tot, col, val };
}
function renderTabs() {   // un onglet par univers (12 au maximum), avec l'avancement n / total
  const el = $('univ-tabs'); if (el.classList.contains('hide')) return;
  const un = $('f-univ').value, keys = [...new Set(arts.map(univKey))];
  el.innerHTML = `<button class="utab ${un === '' ? 'on' : ''}" data-u="">Tous <small id="ut-all"></small></button>`
    + keys.map(k => `<button class="utab ${(k || '__none') === un ? 'on' : ''}" data-u="${esc(k || '__none')}">${esc(k || 'Sans univers')} <small data-k="${esc(k)}"></small></button>`).join('');
  el.querySelectorAll('.utab').forEach(b => b.onclick = () => { $('f-univ').value = b.dataset.u; render(); });
  refreshTabs();
}
function refreshTabs() {
  document.querySelectorAll('#univ-tabs small[data-k]').forEach(s => { const t = univStats(s.dataset.k); s.textContent = t.n + '/' + t.tot; });
  const all = $('ut-all'); if (all) all.textContent = arts.filter(a => vals[a.id]).length + '/' + arts.length;
}
function updUniv() {
  refreshTabs();
  document.querySelectorAll('[id^="uh-"]').forEach(el => {
    const k = el.dataset.k; let n = 0, tot = 0, col = 0, val = 0;
    arts.forEach(a => { if (univKey(a) !== k) return; tot++; const v = vals[a.id]; if (v) { n++; col += v; val += v * a.colisage * (a.pa_ht || 0); } });
    el.textContent = `— ${n} / ${tot} saisis · ${nf(col)} colis · ${nf(val, 2)} DH`;
  });
}
function zoom(u) { $('zoom-img').src = u; $('zoom').classList.add('on'); }
function setV(id, el) {
  const v = Number(el.value);
  if (el.value !== '' && (!Number.isInteger(v) || v < 0)) { el.value = vals[id] || ''; return toast('Entier positif uniquement', 'err'); }
  if (v > 0) vals[id] = v; else delete vals[id];
  const a = arts.find(x => x.id === id);
  $('qt-' + id).textContent = v > 0 ? nf(v * a.colisage) : ''; $('vl-' + id).textContent = v > 0 && a.pa_ht ? nf(v * a.colisage * a.pa_ht, 2) : '';
  el.classList.toggle('has', v > 0); el.classList.toggle('dirty', vals[id] !== saved[id]); totals(); autoSaveSoon();
}
/* T2.1 — modifications non enregistrées */
function dirtyCount() {
  let n = 0; const ids = new Set([...Object.keys(vals), ...Object.keys(saved)]);
  ids.forEach(id => { if (vals[id] !== saved[id]) n++; }); return n;
}
function updateDirty() {
  const n = dirtyCount(), el = $('dirty');
  el.classList.toggle('hide', n === 0);
  el.textContent = '● ' + n + ' modification' + (n > 1 ? 's' : '') + ' non enregistrée' + (n > 1 ? 's' : '');
  $('b-save').classList.toggle('attn', n > 0);
}
window.addEventListener('beforeunload', e => { if (dirtyCount() > 0) { e.preventDefault(); e.returnValue = ''; } });
let lastCtx = null;
function changeCtx() {
  if (dirtyCount() > 0 && !confirm('Des modifications ne sont pas enregistrées. Changer de magasin ou de campagne les fera perdre. Continuer ?')) {
    if (lastCtx) { $('s-camp').value = lastCtx.camp; if (ME.isGlobal) $('s-mag').value = lastCtx.mag; }
    return;
  }
  loadEng();
}

/* Budget de la campagne : alerte visible en cas de dépassement, la soumission reste autorisée */
function updBudget(val) {
  const el = $('bud-bar'); if (!budOk) { el.classList.add('hide'); return; }
  el.classList.remove('hide'); const be = budEtat(budget, val);
  el.classList.toggle('over', !!be?.depasse);
  if (!be) { el.innerHTML = '<span class="muted">Budget de la campagne : non défini pour ce magasin.</span>'; return; }
  el.innerHTML = `Budget de la campagne : <b>${nf(budget, 2)} DH</b> · Engagé : <b>${nf(val, 2)} DH</b> (${be.pct} %) · `
    + (be.depasse ? `<b>⚠ Dépassement de ${nf(-be.reste, 2)} DH</b> — alerte : vous pouvez tout de même soumettre.` : `Reste : <b>${nf(be.reste, 2)} DH</b>`)
    + `<div class="bar"><i style="width:${Math.min(100, be.pct)}%"></i></div>`;
}
function totals() {
  let nb = 0, colis = 0, qte = 0, val = 0;
  for (const a of arts) { const v = vals[a.id]; if (!v) continue; nb++; colis += v; qte += v * a.colisage; val += v * a.colisage * (a.pa_ht || 0); }
  updUniv(); curVal = val; updBudget(val);
  $('t-nb').textContent = nf(nb); $('t-colis').textContent = nf(colis); $('t-qte').textContent = nf(qte); $('t-val').textContent = nf(val, 2);
  updateDirty();
}

async function ensureEng() {
  if (eng) return eng;
  const { data, error } = await db.from('campagne_engagements').insert({ campagne_id: camp().id, magasin_id: magId() }).select().single();
  if (error) throw error; return eng = data;
}
async function save(silent) {
  if (silent) return saveCore(true);
  return withBusy('b-save', 'Enregistrement…', () => saveCore(false));
}
let saving = false, autoOff = false, autoT = null;
async function saveCore(silent) {
  for (let i = 0; saving && i < 10; i++) await new Promise(r => setTimeout(r, 500));   // attend la fin d'un enregistrement en cours
  if (saving) return false;
  saving = true;
  try {
    await ensureEng();
    const snap = { ...vals };   // instantané : les saisies faites pendant l'envoi restent « non enregistrées »
    const up = [], del = [];
    for (const a of arts) {
      if (snap[a.id] === saved[a.id]) continue;
      if (snap[a.id]) up.push({ engagement_id: eng.id, article_id: a.id, colis: snap[a.id] }); else del.push(a.id);
    }
    for (let i = 0; i < up.length; i += 200) { const { error } = await db.from('campagne_lignes').upsert(up.slice(i, i + 200), { onConflict: 'engagement_id,article_id' }); if (error) throw error; }
    for (let i = 0; i < del.length; i += 100) { const { error } = await db.from('campagne_lignes').delete().eq('engagement_id', eng.id).in('article_id', del.slice(i, i + 100)); if (error) throw error; }
    saved = snap; autoOff = false; refreshMarks();
    if (EDITABLE.includes(eng.statut)) await db.from('campagne_engagements').update({ updated_at: new Date().toISOString() }).eq('id', eng.id);
    if (!silent) { toast('Brouillon enregistré', 'ok'); render(); }
    return true;
  } catch (e) { toast(humanError(e, 'engagement'), 'err'); return false; }
  finally { saving = false; }
}

/* T3.1 — sauvegarde automatique du brouillon (15 s après la dernière saisie, et quand l'onglet passe en arrière-plan) */
function refreshMarks() { document.querySelectorAll('input.q[data-id]').forEach(el => el.classList.toggle('dirty', vals[el.dataset.id] !== saved[el.dataset.id])); totals(); }
function autoSaveSoon() { clearTimeout(autoT); if (!autoOff) autoT = setTimeout(autoSave, 15000); }
async function autoSave() {
  clearTimeout(autoT);
  if (saving || autoOff || !eng && !camp() || locked() || dirtyCount() === 0) return;
  if (await saveCore(true)) { const d = new Date(); $('autosave').textContent = '✔ Brouillon enregistré automatiquement à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  else { autoOff = true; $('autosave').textContent = '⚠ Enregistrement automatique en pause : utilisez « Enregistrer le brouillon »'; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) autoSave(); });
async function submitEng() {
  const nb = Object.keys(vals).length;
  if (!nb) return toast('Aucune quantité saisie', 'err');
  const bd = budEtat(budget, curVal), alerte = bd?.depasse ? `⚠ DÉPASSEMENT DE BUDGET : ${nf(curVal, 2)} DH engagés pour un budget de ${nf(budget, 2)} DH (${nf(-bd.reste, 2)} DH de plus).\nVous pouvez soumettre, l'acheteur sera alerté.\n\n` : '';
  if (!confirm(`${alerte}Soumettre l'engagement pour validation (${nb} articles, ${$('t-colis').textContent} colis) ?\nAprès soumission, la saisie est verrouillée jusqu'à la décision de l'acheteur (validation ou rejet motivé).`)) return;
  await withBusy('b-valid', 'Envoi…', async () => {
    if (!await save(true)) return;
    const { data, error } = await db.from('campagne_engagements').update({ statut: 'soumis' }).eq('id', eng.id).select('id');
    if (error) return toast(humanError(error, 'soumission'), 'err');
    if (!data?.length) { toast('Soumission refusée : campagne fermée ou engagement non modifiable. Rechargez la page.', 'err'); return loadEng(); }
    toast('Engagement soumis pour validation', 'ok');
    loadEng();
  });
}
async function approveEng() {
  await withBusy('b-approve', 'Validation…', async () => { if (await validerEngagement(eng.id, camp())) loadEng(); });
}
async function rejectEng() {
  await withBusy('b-reject', 'Rejet…', async () => { if (await rejeterEngagement(eng.id)) loadEng(); });
}

async function retryTransfer() {
  const rayon = camp()?.rayon_id != null ? camp().rayon_id : await choisirRayon(); if (!rayon) return;
  await withBusy('b-transfer', 'Transfert…', async () => { if (await transfererVersBudget(eng.id, rayon)) loadEng(); });
}
async function reopen() {
  await withBusy('b-reopen', 'Réouverture…', async () => { if (await rouvrirEngagement(eng.id)) loadEng(); });
}

async function importXlsx(inp) {
  const f = inp.files[0]; inp.value = ''; if (!f) return; toast('Lecture du fichier…');
  try {
    const sm = await parseSimple(f);
    if (sm) {
      parsed = sm; const idx = {}, k = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ''), nz = s => s.replace(/^0+/, '');
      arts.forEach(a => [a.gencode, a.code_interne, a.cle].forEach(x => { const y = k(x); if (y) { idx[y] ??= a; idx[nz(y)] ??= a; } }));
      parsed.ok = {}; parsed.bad = [];
      for (const r of sm.rows) {
        const a = idx[k(r.g)] || idx[nz(k(r.g))] || idx[k(r.ci)] || idx[nz(k(r.ci))];
        if (!a) { parsed.bad.push(`Ligne ${r.line} : article introuvable (${r.g || r.ci})`); continue; }
        if (!Number.isInteger(r.colis) || r.colis < 0) { parsed.bad.push(`Ligne ${r.line} : COLIS invalide (« ${r.raw} »)`); continue; }
        parsed.ok[a.id] = r.colis;
      }
      $('imp-info').innerHTML = `Modèle d'engagement détecté (feuille « ${esc(sm.sheet)} ») : <b>${Object.keys(parsed.ok).length}</b> ligne(s) reconnue(s), <b>${parsed.bad.length}</b> à vérifier.`;
      $('imp-pick').innerHTML = parsed.bad.length ? `<div style="max-height:160px;overflow:auto;font-size:12px;color:#b00">${parsed.bad.slice(0, 50).map(esc).join('<br>')}</div>` : '';
      $('m-imp').classList.add('on'); return;
    }
    parsed = await parseRDC(f);
    const nom = ME.isGlobal ? mags.find(m => String(m.id) === String($('s-mag').value))?.nom : ME.magasin?.nom;
    pickBlock = matchBlock(parsed.blocks, nom);
    $('imp-info').innerHTML = pickBlock ? `Colonne « COLIS » trouvée pour <b>${esc(pickBlock.label)}</b>.` : `Magasin « ${esc(nom)} » non reconnu automatiquement : choisissez la colonne.`;
    $('imp-pick').innerHTML = `<select id="blk" style="width:100%">${parsed.blocks.map(b => `<option value="${b.col}" ${pickBlock?.col === b.col ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}</select>`;
    $('m-imp').classList.add('on');
  } catch (e) { toast(humanError(e, 'engagement'), 'err'); }
}
function applyImport() {
  if (parsed?.simple) { vals = {}; for (const [id, v] of Object.entries(parsed.ok)) if (v > 0) vals[id] = v; $('m-imp').classList.remove('on'); render(); return toast(`${Object.keys(vals).length} articles appliqués — pensez à enregistrer`, 'ok'); }
  const m = colisFromBlock(parsed, parseInt($("blk").value)); let n = 0, miss = 0; vals = {};
  const byCle = {}; arts.forEach(a => byCle[a.cle] = a);
  for (const [cle, v] of Object.entries(m)) { if (byCle[cle]) { vals[byCle[cle].id] = v; n++; } else miss++; }
  $('m-imp').classList.remove('on'); render();
  toast(`${n} articles appliqués${miss ? ' (' + miss + ' absents de la campagne)' : ''} — pensez à enregistrer`, miss ? '' : 'ok');
}

function exportXlsx() {
  const c = camp(), nom = ME.isGlobal ? mags.find(m => String(m.id) === String($('s-mag').value))?.nom : ME.magasin?.nom;
  const rows = [['GENCODE', 'CODE INTERNE', 'DESIGNATION', 'DEP', 'UB', 'ETAT', 'COLISAGE', 'PA HT (DH)', 'PV (DH)', '%MGE', 'PV PROMO (DH)', 'N %MGE S/PVP', 'COLIS', 'QUANTITE', 'VAL ACHAT (DH)']];
  for (const a of arts) { const v = vals[a.id] || 0; rows.push([a.gencode, a.code_interne, a.designation, a.dep, a.ub, a.etat, a.colisage, a.pa_ht, a.pv ?? '', a.mge ?? '', a.pv_promo ?? '', a.mge_nette ?? '', v || '', v ? v * a.colisage : '', v && a.pa_ht ? +(v * a.colisage * a.pa_ht).toFixed(2) : '']); }
  const bl = budEtat(budget, curVal), ws = XLSX.utils.aoa_to_sheet([[`Engagement ${c.code} — ${nom}`], ...(bl ? [[`Budget de la campagne (DH) : ${budget} — Engagé (DH) : ${+curVal.toFixed(2)} — ${bl.depasse ? 'DÉPASSEMENT de ' + (+(-bl.reste).toFixed(2)) : 'Reste : ' + (+bl.reste.toFixed(2))} DH`]] : []), [], ...rows]); ws['!cols'] = [14, 12, 48, 12, 24, 8, 9, 9, 9, 8, 10, 10, 8, 10, 12].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Engagement');
  XLSX.writeFile(wb, `ENGAGEMENT_${c.code}_${norm(nom).replace(/[^A-Z0-9]+/g, '_')}.xlsx`);
}
