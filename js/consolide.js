let camps = [], suiviAll = [], lignes = [], arts = [], engs = {}, engDet = {}, magReg = {}, rayName = {}, regNom = {}, chs = {};
(async () => {
  if (!await requireAuth('consolide.html')) return;
  if (!ME.isGlobal && !ME.isDirecteur) { location.href = 'engagement.html'; return; }   // directeur : son magasin seulement (vue de suivi filtrée côté base)
  const { data } = await db.from('campagnes').select('*').order('created_at', { ascending: false }); camps = data || [];
  $('s-camp').innerHTML = camps.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.libelle)}</option>`).join('');
  restoreStatut();
  if (camps.length) { load(); loadQueue(); } else $('kpis').innerHTML = `<div class="banner warn">${msgAucuneCampagne()}</div>`;
})();
const tab = t => { document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ['suivi', 'art', 'graph', 'bud'].forEach(x => $('p-' + x).classList.toggle('hide', x !== t)); if (t === 'graph') charts(); if (t === 'bud') renderBud(); };
async function load() {
  const id = $('s-camp').value;
  [suiviAll, lignes, arts] = await Promise.all([
    fetchAll(() => db.from('v_campagne_suivi').select('*').eq('campagne_id', id).order('nom')),
    fetchAll(() => db.from('v_campagne_lignes').select('*').eq('campagne_id', id).order('article_id').order('magasin_id')),
    fetchAll(() => db.from('campagne_articles').select('*').eq('campagne_id', id).eq('actif', true).order('ordre'))]);
  const { data: e } = await db.from('campagne_engagements').select('id,magasin_id,statut,soumis_le,motif_rejet,motif_reouverture').eq('campagne_id', id); engs = {}; engDet = {}; (e || []).forEach(x => { engs[x.magasin_id] = x.id; engDet[x.magasin_id] = x; });
  const [{ data: rg }, { data: mg }, { data: ry }] = await Promise.all([db.from('regions').select('id,nom').order('nom'), db.from('magasins').select('id,region_id'), db.from('rayons').select('id,libelle').order('libelle')]);
  regNom = {}; (rg || []).forEach(r => regNom[r.id] = r.nom);
  magReg = {}; (mg || []).forEach(m => magReg[m.id] = m.region_id); rayName = {}; (ry || []).forEach(r => rayName[r.id] = r.libelle);
  const keep = ['f-reg', 'f-ray'].map(i => $(i).value);
  $('f-reg').innerHTML = '<option value="">Toutes régions</option>' + (rg || []).map(r => `<option value="${r.id}">${esc(r.nom)}</option>`).join('');
  $('f-ray').innerHTML = '<option value="">Tous rayons</option>' + (ry || []).map(r => `<option value="${r.id}">${esc(r.libelle)}</option>`).join('');
  $('f-reg').value = keep[0]; $('f-ray').value = keep[1];
  const univs = [...new Set(arts.map(a => a.univers).filter(Boolean))].sort(), keepU = $('f-univ').value;   // univers (sql/22)
  $('f-univ').innerHTML = '<option value="">Tous les univers</option>' + univs.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('') + (univs.length && arts.some(a => !a.univers) ? '<option value="__none">Sans univers</option>' : '');
  $('f-univ').value = [...$('f-univ').options].some(o => o.value === keepU) ? keepU : '';
  $('f-univ').classList.toggle('hide', !univs.length); document.querySelectorAll('.univ-col').forEach(el => el.classList.toggle('hide', !univs.length));
  const ubs = [...new Set(arts.map(a => a.ub).filter(Boolean))].sort();
  $('f-ub').innerHTML = '<option value="">Toutes UB</option>' + ubs.map(u => `<option>${esc(u)}</option>`).join('');
  render();
}
/* B.3 — filtre de statut : raccourcis en 1 clic, mémorisé par utilisateur (validateurs) */
const STAT_KEY = () => 'fe_conso_statut_' + (ME?.id || '');
const STAT_OK = ['', 'soumis', 'rejete', 'engage', 'engage_7j', 'brouillon', 'non_commence'];
const okStatut = (s, fs) => !fs || (fs === 'engage_7j' ? s.statut === 'engage' && !!s.engage_le && Date.now() - new Date(s.engage_le).getTime() <= 7 * 864e5 : s.statut === fs);
function restoreStatut() {
  if (!ME.isValidateur) return;
  try { const v = localStorage.getItem(STAT_KEY()); if (v && STAT_OK.includes(v)) $('f-st').value = v; } catch (e) { /* stockage indisponible : sans mémoire */ }
}
function onStatut() {
  if (ME.isValidateur) { try { localStorage.setItem(STAT_KEY(), $('f-st').value); } catch (e) { } }
  render();
}
function setStatut(v) { $('f-st').value = v; onStatut(); }
function renderChips(suivi) {
  const fs = $('f-st').value, defs = [['', 'Tous'], ['soumis', 'Soumis uniquement'], ['rejete', 'Rejetés'], ['engage_7j', 'Validés cette semaine']];
  $('chips').innerHTML = defs.map(([v, l]) => `<button type="button" class="btn sm ${fs === v ? 'green' : 'ghost'}" aria-pressed="${fs === v}" onclick="setStatut('${v}')">${l} <b>(${suivi.filter(s => okStatut(s, v)).length})</b></button>`).join(' ');
}
const univOkA = (a, un) => !un || (un === '__none' ? !a.univers : a.univers === un);
const regOk = id => !$('f-reg').value || String(magReg[id]) === $('f-reg').value;
const okL = l => (!$('only-eng').checked || l.statut_eng === 'engage') && regOk(l.magasin_id);
function render() {
  const c = camps.find(x => x.id === $('s-camp').value), ferme = !campagneOuverte(c);
  const budOn = suiviAll.some(s => 'budget' in s);   // vue de suivi avec budget (sql/25)
  document.querySelectorAll('.bud-col').forEach(el => el.classList.toggle('hide', !budOn)); $('tab-bud').classList.toggle('hide', !(budOn && ME.isValidateur));
  const suivi = suiviAll.filter(s => regOk(s.magasin_id)), nbEng = suivi.filter(s => s.statut === 'engage').length, ls = lignes.filter(okL);
  $('kpis').innerHTML = `<div class="kpi"><b>${nbEng} / ${suivi.length}</b><span>Magasins engagés</span></div>
    <div class="kpi"><b>${suivi.length ? Math.round(100 * nbEng / suivi.length) : 0} %</b><span>Taux de saisie validée</span></div>
    <div class="kpi"><b>${suivi.filter(s => s.statut === 'soumis').length}</b><span>À valider (soumis)</span></div>
    <div class="kpi"><b>${suivi.filter(s => s.statut === 'non_commence').length}</b><span>Non commencés</span></div>
    <div class="kpi"><b>${nf(ls.reduce((s, l) => s + l.colis, 0))}</b><span>Colis</span></div>
    <div class="kpi"><b>${nf(ls.reduce((s, l) => s + Number(l.valeur), 0))} DH</b><span>Valeur d'achat</span></div>`
    + (budOn && suivi.some(s => s.budget != null) ? `<div class="kpi"><b>${nf(suivi.reduce((t, s) => t + Number(s.budget || 0), 0))} DH</b><span>Budget total</span></div><div class="kpi ${suivi.some(s => budEtat(s.budget, s.valeur)?.depasse) ? 'alert' : ''}"><b>${suivi.filter(s => budEtat(s.budget, s.valeur)?.depasse).length}</b><span>Dépassements de budget</span></div>` : '');
  if (!$('p-graph').classList.contains('hide')) charts();
  const fs = $('f-st').value; renderChips(suivi);
  $('b-suivi').innerHTML = suivi.filter(s => okStatut(s, fs) && matchAll(s.nom + ' ' + s.code, $('f-mag').value)).map(s => {
    const pct = s.nb_articles ? Math.round(100 * s.nb_saisis / s.nb_articles) : 0, be = budEtat(s.budget, s.valeur);
    return `<tr class="${be?.depasse ? 'row-over' : ''}"><td><b>${esc(s.nom)}</b> <span class="muted">${esc(s.code)}</span></td><td>${statutBadge(s.statut)}${s.statut !== 'engage' && ferme && c.statut !== 'archivee' ? ' <span class="badge b-retard">en retard</span>' : ''}</td>
      <td class="n">${s.nb_saisis} / ${s.nb_articles}</td><td class="n">${nf(s.total_colis)}</td><td class="n">${nf(s.valeur, 2)}</td>
      <td class="n bud-col ${budOn ? '' : 'hide'}">${s.budget == null ? '—' : nf(s.budget, 2)}</td><td class="n bud-col ${budOn ? '' : 'hide'}">${!be ? '—' : be.depasse ? '<b style="color:#B3261E">⚠ -' + nf(-be.reste, 2) + '</b>' : nf(be.reste, 2)}</td>
      <td><div class="bar"><i style="width:${pct}%"></i></div></td><td>${s.engage_le ? new Date(s.engage_le).toLocaleDateString('fr-FR') : '—'}</td>
      <td class="nowrap">${actionsMagasin(s, c)}</td></tr>`;
  }).join('');
  const agg = {}; ls.forEach(l => { const a = agg[l.article_id] ||= { n: 0, colis: 0, qte: 0, val: 0 }; a.n++; a.colis += l.colis; a.qte += l.qte; a.val += Number(l.valeur); });
  const ub = $('f-ub').value;
  const ray = $('f-ray').value, un = $('f-univ').value, rows = arts.filter(a => agg[a.id] && (!ub || a.ub === ub) && (!ray || String(a.rayon_id) === ray) && univOkA(a, un) && matchAll([a.gencode, a.code_interne, a.designation, a.ub].join(' '), $('q').value));
  const pvOnC = arts.some(a => a.pv != null || a.mge != null || a.pv_promo != null || a.mge_nette != null);
  document.querySelectorAll('.pv-col').forEach(el => el.classList.toggle('hide', !pvOnC));
  $('b-art').innerHTML = rows.slice(0, 1000).map(a => { const g = agg[a.id]; return `<tr><td>${esc(a.gencode || a.code_interne)}</td><td>${esc(a.designation)}</td><td class="univ-col ${$('f-univ').classList.contains('hide') ? 'hide' : ''}">${esc(a.univers)}</td><td>${esc(a.ub)}</td>${pvOnC ? `<td class="n">${fmtPx(a.pv)}</td><td class="n">${fmtPct(a.mge)}</td><td class="n">${fmtPx(a.pv_promo)}</td><td class="n">${fmtPct(a.mge_nette)}</td>` : ''}<td class="n">${g.n}</td><td class="n">${nf(g.colis)}</td><td class="n">${nf(g.qte)}</td><td class="n">${nf(g.val, 2)}</td></tr>`; }).join('')
    + (rows.length > 1000 ? '<tr><td colspan="12" class="muted">1000 premières lignes — filtrez par univers ou exportez en Excel.</td></tr>' : '');
}
function mk(id, cfg) { chs[id]?.destroy(); chs[id] = new Chart($(id), cfg); }
function charts() {
  const sv = suiviAll.filter(s => regOk(s.magasin_id)), ls = lignes.filter(okL), pal = ['#0D1B4B', '#2E7D32', '#F9A825', '#C62828', '#1565C0', '#6A1B9A', '#00838F', '#EF6C00', '#558B2F', '#AD1457'];
  const n = s => sv.filter(x => x.statut === s).length;
  $('gr-empty').textContent = ls.length ? '' : 'Aucun engagement enregistré pour le moment (décochez « validés uniquement » pour inclure les brouillons).';
  mk('c-st', { type: 'doughnut', data: { labels: ['Validé', 'Soumis', 'Brouillon', 'Rejeté', 'Non commencé'], datasets: [{ data: [n('engage'), n('soumis'), n('brouillon'), n('rejete'), n('non_commence')], backgroundColor: ['#2E7D32', '#1565C0', '#F9A825', '#C62828', '#B0B7C3'] }] }, options: { plugins: { legend: { position: 'bottom' } } } });
  const vm = {}; ls.forEach(l => vm[l.magasin_id] = (vm[l.magasin_id] || 0) + Number(l.valeur));
  const nm = Object.fromEntries(sv.map(s => [s.magasin_id, s.nom])), tm = Object.entries(vm).sort((a, b) => b[1] - a[1]).slice(0, 15);
  mk('c-mag', { type: 'bar', data: { labels: tm.map(([id]) => nm[id] || id), datasets: [{ label: 'DH', data: tm.map(x => Math.round(x[1])), backgroundColor: '#0D1B4B' }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  const va = {}; ls.forEach(l => va[l.article_id] = (va[l.article_id] || 0) + Number(l.valeur));
  const an = Object.fromEntries(arts.map(a => [a.id, a.designation])), ta = Object.entries(va).sort((a, b) => b[1] - a[1]).slice(0, 10);
  mk('c-art', { type: 'bar', data: { labels: ta.map(([id]) => (an[id] || '').slice(0, 28)), datasets: [{ label: 'DH', data: ta.map(x => Math.round(x[1])), backgroundColor: '#2E7D32' }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  const au = Object.fromEntries(arts.map(a => [a.id, a.univers])), vu = {};
  ls.forEach(l => { const k = au[l.article_id] || 'Sans univers'; vu[k] = (vu[k] || 0) + Number(l.valeur); });
  const tu = Object.entries(vu).sort((a, b) => b[1] - a[1]);
  mk('c-univ', { type: 'bar', data: { labels: tu.map(x => x[0]), datasets: [{ label: 'DH', data: tu.map(x => Math.round(x[1])), backgroundColor: tu.map((_, i) => pal[i % pal.length]) }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
}
/* Actions par magasin selon le rôle et le statut (canValidate / canReopen : campagne-common.js) */
function actionsMagasin(s, c) {
  const id = engs[s.magasin_id], e = id ? { statut: s.statut } : null, out = [];
  if (!id) return '';
  if (ME.isValidateur && s.statut !== 'non_commence') out.push(`<a class="btn sm ghost" href="engagement.html?camp=${encodeURIComponent(c.id)}&mag=${encodeURIComponent(s.magasin_id)}">Voir</a>`);
  if (canValidate(e)) out.push(`<button class="btn sm green" onclick="approve('${id}')">Valider</button>`, `<button class="btn sm red" onclick="rejectE('${id}')">Rejeter</button>`);
  if (canReopen(e)) out.push(`<button class="btn sm red" onclick="reopen('${id}')">Rouvrir</button>`);
  return out.join(' ');
}
async function reopen(id) {
  if (await rouvrirEngagement(id)) { load(); loadQueue(); }
}
async function approve(id) { if (await validerEngagement(id, camps.find(x => x.id === $('s-camp').value))) { load(); loadQueue(); } }
async function rejectE(id) { if (await rejeterEngagement(id)) { load(); loadQueue(); } }

/* ---- B.1 — File « À valider » : engagements soumis de TOUTES les campagnes visibles du validateur.
   Le périmètre (rayon de l'acheteur, rayon × zone de l'expert) est imposé par la base (RLS sql/26), pas par ce code. ---- */
let queue = [];
async function loadQueue() {
  const box = $('p-valider'); if (!box) return;
  box.classList.toggle('hide', !ME.isValidateur); if (!ME.isValidateur) return;
  try {
    const [{ data: e, error }, sv] = await Promise.all([
      db.from('campagne_engagements').select('id,campagne_id,magasin_id,soumis_le').eq('statut', 'soumis'),
      fetchAll(() => db.from('v_campagne_suivi').select('*').eq('statut', 'soumis'))]);
    if (error) throw error;
    const det = {}; sv.forEach(s => det[s.campagne_id + '|' + s.magasin_id] = s);
    queue = (e || []).map(x => { const s = det[x.campagne_id + '|' + x.magasin_id] || {};
      return { id: x.id, campagne_id: x.campagne_id, magasin_id: x.magasin_id, soumis_le: x.soumis_le, nom: s.nom || '—', code: s.code || '', colis: s.total_colis || 0, valeur: s.valeur || 0, budget: s.budget }; })
      .sort((a, b) => (a.soumis_le || '9').localeCompare(b.soumis_le || '9') || a.nom.localeCompare(b.nom));
    $('valider-titre').textContent = `À valider (${queue.length})`;
    $('b-valider').innerHTML = queue.length ? queue.map(q => { const c = camps.find(x => x.id === q.campagne_id), be = budEtat(q.budget, q.valeur);
      return `<tr><td><b>${esc(q.nom)}</b> <span class="muted">${esc(q.code)}</span></td><td>${esc(c ? c.code : '—')}</td>
        <td>${q.soumis_le ? new Date(q.soumis_le).toLocaleDateString('fr-FR') : '—'}</td><td class="n">${nf(q.colis)}</td>
        <td class="n">${nf(q.valeur, 2)}${be?.depasse ? ' <span class="badge b-rejete" title="Dépasse le budget du magasin">⚠ budget</span>' : ''}</td>
        <td class="nowrap"><a class="btn sm ghost" href="engagement.html?camp=${encodeURIComponent(q.campagne_id)}&mag=${encodeURIComponent(q.magasin_id)}">Voir</a>
          <button class="btn sm green" onclick="approveQ('${esc(q.id)}')">Valider</button> <button class="btn sm red" onclick="rejectQ('${esc(q.id)}')">Rejeter</button></td></tr>`; }).join('')
      : '<tr><td colspan="6" class="muted">Aucun engagement en attente de validation ✓</td></tr>';
  } catch (err) {
    $('valider-titre').textContent = 'À valider';
    $('b-valider').innerHTML = `<tr><td colspan="6" class="muted">File « À valider » indisponible : ${esc(humanError(err, 'file à valider'))}</td></tr>`;
  }
}
async function approveQ(id) { const q = queue.find(x => x.id === id); if (await validerEngagement(id, camps.find(c => c.id === q?.campagne_id))) { await loadQueue(); load(); } }
async function rejectQ(id) { if (await rejeterEngagement(id)) { await loadQueue(); load(); } }
/* Export consolidé : feuille « Consolidé » au format du modèle (infos article + bloc COLIS par magasin), + suivi + totaux */
function exportConso() {
  const c = camps.find(x => x.id === $('s-camp').value), ls = lignes.filter(okL), suivi = suiviAll.filter(s => regOk(s.magasin_id)), ray = $('f-ray').value, un = $('f-univ').value;
  const mags = suivi.map(s => ({ id: s.magasin_id, nom: s.nom })); const cell = {};
  ls.forEach(l => { cell[l.article_id + '|' + l.magasin_id] = l.colis; });
  const head = ['GENCODE', 'CODE INTERNE', 'LIBELLE ARTICLES', 'DEP', 'UB', 'UNIVERS', 'ETAT', 'COLISAGE', 'PA HT (DH)', 'PV (DH)', '%MGE', 'PV PROMO (DH)', 'N %MGE S/PVP', ...mags.map(m => m.nom), 'TOTAL COLIS', 'TOTAL QTE', 'TOTAL VAL ACHAT (DH)'];
  const m1 = [head];
  for (const a of arts) {
    if (ray && String(a.rayon_id) !== ray) continue;
    if (!univOkA(a, un)) continue;
    const v = mags.map(m => cell[a.id + '|' + m.id] || ''); const t = v.reduce((s, x) => s + (x || 0), 0); if (!t) continue;
    m1.push([a.gencode, a.code_interne, a.designation, a.dep, a.ub, a.univers || '', a.etat, a.colisage, a.pa_ht, a.pv ?? '', a.mge ?? '', a.pv_promo ?? '', a.mge_nette ?? '', ...v, t, t * a.colisage, +(t * a.colisage * (a.pa_ht || 0)).toFixed(2)]);
  }
  const m2 = [['Magasin', 'Code', 'Statut', 'Articles saisis', 'Articles campagne', 'Colis', 'Valeur DH', 'Budget DH', 'Reste DH', 'Validé le', 'Soumis le', 'Motif de rejet', 'Motif de réouverture'],
    ...suivi.map(s => { const d = engDet[s.magasin_id] || {};   // motifs : seulement quand ils existent (sql/18)
      return [s.nom, s.code, s.statut, s.nb_saisis, s.nb_articles, s.total_colis, +Number(s.valeur).toFixed(2), s.budget ?? '', s.budget == null ? '' : +(Number(s.budget) - Number(s.valeur)).toFixed(2), s.engage_le ? s.engage_le.slice(0, 10) : '',
        d.soumis_le ? d.soumis_le.slice(0, 10) : '', s.statut === 'rejete' ? d.motif_rejet || '' : '', d.motif_reouverture || '']; })];
  const wb = XLSX.utils.book_new();
  [['Consolidé', m1], ['Suivi magasins', m2]].forEach(([n, d]) => { const ws = XLSX.utils.aoa_to_sheet(d); ws['!cols'] = d[0].map((_, i) => ({ wch: i === 2 ? 46 : 14 })); XLSX.utils.book_append_sheet(wb, ws, n); });
  XLSX.writeFile(wb, `CONSOLIDE_${c.code}_${today()}.xlsx`);
}

/* ---- Budgets par magasin (administrateur et acheteur) : saisie, « même budget pour tous », import / export Excel ---- */
function renderBud() {
  $('b-bud').innerHTML = suiviAll.map(s => { const be = budEtat(s.budget, s.valeur);
    return `<tr><td><b>${esc(s.nom)}</b></td><td>${esc(s.code)}</td><td class="n"><input type="number" min="0" step="0.01" class="bud-in" style="width:150px;text-align:right" value="${s.budget ?? ''}" data-m="${esc(s.magasin_id)}" data-code="${esc(s.code)}" data-nom="${esc(s.nom)}" data-old="${s.budget ?? ''}"></td>
      <td class="n">${nf(s.valeur, 2)}</td><td class="n">${!be ? '—' : be.depasse ? '<b style="color:#B3261E">⚠ -' + nf(-be.reste, 2) + '</b>' : nf(be.reste, 2)}</td></tr>`; }).join('');
}
function budApplyAll() { const v = $('bud-all').value; if (v === '' || Number(v) < 0) return toast('Saisissez un montant valide', 'err'); document.querySelectorAll('.bud-in').forEach(i => i.value = v); toast('Montant appliqué à tous les magasins : pensez à enregistrer', 'ok'); }
async function budSave() {
  const cid = $('s-camp').value, ups = [], dels = [];
  document.querySelectorAll('.bud-in').forEach(i => { const v = i.value.trim(); if (v === i.dataset.old) return; if (v === '') dels.push(i.dataset.m); else if (Number(v) >= 0) ups.push({ campagne_id: cid, magasin_id: i.dataset.m, montant: Number(v) }); });
  if (!ups.length && !dels.length) return toast('Aucune modification', 'ok');
  if (ups.length) { const { error } = await db.from('campagne_budgets').upsert(ups, { onConflict: 'campagne_id,magasin_id' }); if (error) return toast(humanError(error, 'budgets'), 'err'); }
  if (dels.length) { const { error } = await db.from('campagne_budgets').delete().eq('campagne_id', cid).in('magasin_id', dels); if (error) return toast(humanError(error, 'budgets'), 'err'); }
  toast(`${ups.length} budget(s) enregistré(s)${dels.length ? ', ' + dels.length + ' supprimé(s)' : ''}`, 'ok');
  await load(); renderBud();
}
function budExport() {
  const c = camps.find(x => x.id === $('s-camp').value);
  const d = [['CODE', 'MAGASIN', 'BUDGET (DH)'], ...suiviAll.map(s => [s.code, s.nom, s.budget ?? ''])];
  const ws = XLSX.utils.aoa_to_sheet(d); ws['!cols'] = [{ wch: 12 }, { wch: 34 }, { wch: 16 }]; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Budgets');
  XLSX.writeFile(wb, `BUDGETS_${c ? c.code : 'campagne'}.xlsx`);
}
async function budImport(inp) {
  const f = inp.files[0]; if (!f) return; inp.value = '';
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    const h = rows.findIndex(r => r.some(x => norm(x).startsWith('BUDGET')) && r.some(x => ['CODE', 'MAGASIN', 'CODE MAGASIN'].includes(norm(x))));
    if (h < 0) return toast('Colonnes attendues : CODE (ou MAGASIN) et BUDGET (DH)', 'err');
    const head = rows[h].map(norm), ic = head.findIndex(x => x === 'CODE' || x === 'CODE MAGASIN'), im = head.indexOf('MAGASIN'), ib = head.findIndex(x => x.startsWith('BUDGET'));
    const ins = [...document.querySelectorAll('.bud-in')]; let ok = 0; const inconnus = [];
    for (const r of rows.slice(h + 1)) {
      const code = ic >= 0 ? norm(r[ic]) : '', nom = im >= 0 ? norm(r[im]) : '', v = r[ib]; if (!code && !nom) continue;
      const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
      const i = ins.find(x => (code && norm(x.dataset.code) === code) || (nom && norm(x.dataset.nom) === nom));
      if (!i) { inconnus.push(r[ic] || r[im]); continue; } if (!isFinite(n) || n < 0) continue; i.value = n; ok++;
    }
    toast(`${ok} budget(s) lu(s)${inconnus.length ? ' — magasin(s) inconnu(s) : ' + inconnus.slice(0, 5).join(', ') : ''} : pensez à enregistrer`, inconnus.length ? 'err' : 'ok');
  } catch (e) { toast('Fichier illisible : ' + e.message, 'err'); }
}
