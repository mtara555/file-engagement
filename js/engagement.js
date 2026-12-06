let camps = [], mags = [], arts = [], eng = null, vals = {}, saved = {}, parsed = null, pickBlock = null;

(async () => {
  if (!await requireAuth('engagement.html')) return;
  if (ME.isGlobal && !ME.isAdmin) { location.href = 'consolide.html'; return; }
  if (ME.isAdmin) {
    const { data } = await db.from('magasins').select('id,code,nom').order('nom'); mags = data || [];
    $('s-mag').innerHTML = mags.map(m => `<option value="${m.id}">${esc(m.nom)}</option>`).join(''); $('s-mag').classList.remove('hide');
    if (ME.magasin_id) $('s-mag').value = ME.magasin_id;
  } else if (!ME.magasin_id) { $('banner').innerHTML = '<div class="banner err">Votre compte n\'est lié à aucun magasin. Contactez l\'administrateur.</div>'; return; }
  const { data } = await db.from('campagnes').select('*').neq('statut', 'archivee').order('created_at', { ascending: false });
  camps = data || [];
  if (!camps.length) { $('banner').innerHTML = '<div class="banner warn">Aucune campagne disponible pour le moment.</div>'; return; }
  $('s-camp').innerHTML = camps.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.libelle)}${campagneOuverte(c) ? '' : ' (fermée)'}</option>`).join('');
  const open = camps.find(campagneOuverte); if (open) $('s-camp').value = open.id;
  loadEng();
})();

const magId = () => ME.isAdmin ? $('s-mag').value : ME.magasin_id;
const camp = () => camps.find(c => c.id === $('s-camp').value);
const locked = () => !ME.isAdmin && (!campagneOuverte(camp()) || eng?.statut === 'engage');

let lienBudget = null;
async function loadEng() {
  const c = camp(); if (!c) return;
  $('body').innerHTML = '<tr><td colspan="9" class="muted">⏳ Chargement des articles…</td></tr>';
  try {
  arts = await fetchAll(() => db.from('campagne_articles').select('*').eq('campagne_id', c.id).eq('actif', true).order('ordre'));
  const { data: e, error: ee } = await db.from('campagne_engagements').select('*').eq('campagne_id', c.id).eq('magasin_id', magId()).maybeSingle();
  if (ee) throw ee;
  eng = e; vals = {}; saved = {}; lienBudget = null;
  if (eng && eng.statut === 'engage') {
    const { data: lk } = await db.from('campagne_budget_liens').select('budget_engagement_id').eq('engagement_id', eng.id);
    lienBudget = lk?.length ? lk.length : null;
  }
  if (eng) {
    const l = await fetchAll(() => db.from('campagne_lignes').select('article_id,colis').eq('engagement_id', eng.id).order('article_id'));
    l.forEach(x => { if (x.colis > 0) { vals[x.article_id] = x.colis; saved[x.article_id] = x.colis; } });
  }
  const ubs = [...new Set(arts.map(a => a.ub).filter(Boolean))].sort();
  $('f-ub').innerHTML = '<option value="">Toutes UB</option>' + ubs.map(u => `<option>${esc(u)}</option>`).join('');
  const st = eng?.statut || 'non_commence';
  $('st-badge').innerHTML = `<span class="badge b-${st}">${st === 'engage' ? 'Engagé le ' + new Date(eng.engage_le).toLocaleDateString('fr-FR') : st === 'brouillon' ? 'Brouillon' : 'Non commencé'}</span>`;
  const o = campagneOuverte(c);
  $('banner').innerHTML = !o ? `<div class="banner ${ME.isAdmin ? 'warn' : 'err'}">Campagne fermée${c.date_fin ? ' (fin le ' + c.date_fin + ')' : ''} : ${ME.isAdmin ? 'modification réservée à l\'administrateur.' : 'saisie impossible.'}</div>`
    : st === 'engage' ? '<div class="banner ok">Engagement validé' + (lienBudget ? ' et transféré au Budget' + (lienBudget > 1 ? ' (' + lienBudget + ' engagements, un par fournisseur)' : '') : ' — pas encore transféré au Budget') + '. Seul l\'administrateur peut le rouvrir.</div>'
    : `<div class="banner warn">Saisissez le nombre de <b>colis</b> par article${c.date_fin ? ' avant le ' + c.date_fin : ''}. N'oubliez pas d'enregistrer puis de valider.</div>`;
  const L = locked();
  ['b-save', 'b-valid', 'b-imp'].forEach(i => $(i).disabled = L);
  $('b-reopen').classList.toggle('hide', !(ME.isAdmin && st === 'engage'));
  $('b-transfer').classList.toggle('hide', !(st === 'engage' && !lienBudget));
  render();
  lastCtx = { camp: $('s-camp').value, mag: ME.isAdmin ? $('s-mag').value : null };
  } catch (e) {
    $('body').innerHTML = '';
    $('banner').innerHTML = `<div class="banner err">${esc(humanError(e, 'chargement'))} <button class="btn sm" onclick="loadEng()">Réessayer</button></div>`;
  }
}

function render() {
  const q = $('q').value, ub = $('f-ub').value, sel = $('f-sel').value, im = $('f-img').value, tri = $('f-tri').value, L = locked();
  const list = arts.filter(a => (!ub || a.ub === ub) && (sel === '' || (sel === '1') === !!vals[a.id]) &&
    (!im || (im === '1') === !!a.image_url) && matchAll([a.gencode, a.code_interne, a.designation, a.ub].join(' '), q));
  if (tri === 'des') list.sort((x, y) => norm(x.designation).localeCompare(norm(y.designation)));
  else if (tri === 'val') list.sort((x, y) => (vals[y.id] || 0) * y.colisage * (y.pa_ht || 0) - (vals[x.id] || 0) * x.colisage * (x.pa_ht || 0));
  else if (tri === 'pa') list.sort((x, y) => (y.pa_ht || 0) - (x.pa_ht || 0));
  $('body').innerHTML = list.slice(0, 300).map(a => `<tr><td>${a.image_url ? `<img class="thumb" loading="lazy" src="${esc(a.image_url)}" onclick="zoom('${esc(a.image_url)}')">` : '<span class="noimg">▫</span>'}</td><td>${esc(a.gencode || a.code_interne)}</td><td>${esc(a.designation)}</td>
    <td class="hide-sm">${esc(a.ub)}</td><td class="n">${a.colisage}</td><td class="n hide-sm">${a.pa_ht == null ? '—' : nf(a.pa_ht, 2)}</td>
    <td class="n"><input data-id="${a.id}" class="q ${vals[a.id] ? 'has' : ''} ${vals[a.id] !== saved[a.id] ? 'dirty' : ''}" type="number" min="0" step="1" inputmode="numeric" ${L ? 'disabled' : ''}
      value="${vals[a.id] || ''}" onchange="setV('${a.id}',this)"></td>
    <td class="n" id="qt-${a.id}">${vals[a.id] ? nf(vals[a.id] * a.colisage) : ''}</td>
    <td class="n hide-sm" id="vl-${a.id}">${vals[a.id] && a.pa_ht ? nf(vals[a.id] * a.colisage * a.pa_ht, 2) : ''}</td></tr>`).join('') +
    (list.length > 300 ? '<tr><td colspan="9" class="muted">300 premières lignes affichées — utilisez la recherche ou le filtre UB.</td></tr>' : '');
  totals();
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
    if (lastCtx) { $('s-camp').value = lastCtx.camp; if (ME.isAdmin) $('s-mag').value = lastCtx.mag; }
    return;
  }
  loadEng();
}

function totals() {
  let nb = 0, colis = 0, qte = 0, val = 0;
  for (const a of arts) { const v = vals[a.id]; if (!v) continue; nb++; colis += v; qte += v * a.colisage; val += v * a.colisage * (a.pa_ht || 0); }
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
    if (eng.statut !== 'engage') await db.from('campagne_engagements').update({ updated_at: new Date().toISOString() }).eq('id', eng.id);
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
async function validate() {
  const nb = Object.keys(vals).length;
  if (!nb) return toast('Aucune quantité saisie', 'err');
  if (!confirm(`Valider l'engagement (${nb} articles, ${$('t-colis').textContent} colis) ?\nAprès validation, la saisie est verrouillée et l'engagement est transmis au module Budgets (soumis pour validation).`)) return;
  const rayon = await choisirRayon(); if (!rayon) return;
  await withBusy('b-valid', 'Validation…', async () => {
    if (!await save(true)) return;
    const { error } = await db.from('campagne_engagements').update({ statut: 'engage' }).eq('id', eng.id);
    if (error) return toast(humanError(error, 'validation'), 'err');
    toast('Engagement validé', 'ok');
    await transfererVersBudget(eng.id, rayon);
    loadEng();
  });
}

async function retryTransfer() {
  const rayon = await choisirRayon(); if (!rayon) return;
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
    const nom = ME.isAdmin ? mags.find(m => String(m.id) === String($('s-mag').value))?.nom : ME.magasin?.nom;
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
  const c = camp(), nom = ME.isAdmin ? mags.find(m => String(m.id) === String($('s-mag').value))?.nom : ME.magasin?.nom;
  const rows = [['GENCODE', 'CODE INTERNE', 'DESIGNATION', 'DEP', 'UB', 'ETAT', 'COLISAGE', 'PA HT (DH)', 'COLIS', 'QUANTITE', 'VAL ACHAT (DH)']];
  for (const a of arts) { const v = vals[a.id] || 0; rows.push([a.gencode, a.code_interne, a.designation, a.dep, a.ub, a.etat, a.colisage, a.pa_ht, v || '', v ? v * a.colisage : '', v && a.pa_ht ? +(v * a.colisage * a.pa_ht).toFixed(2) : '']); }
  const ws = XLSX.utils.aoa_to_sheet([[`Engagement ${c.code} — ${nom}`], [], ...rows]); ws['!cols'] = [14, 12, 48, 12, 24, 8, 9, 9, 8, 10, 12].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Engagement');
  XLSX.writeFile(wb, `ENGAGEMENT_${c.code}_${norm(nom).replace(/[^A-Z0-9]+/g, '_')}.xlsx`);
}
