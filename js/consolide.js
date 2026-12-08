let camps = [], suiviAll = [], lignes = [], arts = [], engs = {}, magReg = {}, rayName = {}, regNom = {}, chs = {};
(async () => {
  if (!await requireAuth('consolide.html')) return;
  if (!ME.isGlobal && !ME.isDirecteur) { location.href = 'engagement.html'; return; }   // directeur : son magasin seulement (vue de suivi filtrée côté base)
  const { data } = await db.from('campagnes').select('*').order('created_at', { ascending: false }); camps = data || [];
  $('s-camp').innerHTML = camps.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.libelle)}</option>`).join('');
  if (camps.length) load(); else $('kpis').innerHTML = '<div class="banner warn">Aucune campagne.</div>';
})();
const tab = t => { document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); ['suivi', 'art', 'graph'].forEach(x => $('p-' + x).classList.toggle('hide', x !== t)); if (t === 'graph') charts(); };
async function load() {
  const id = $('s-camp').value;
  [suiviAll, lignes, arts] = await Promise.all([
    fetchAll(() => db.from('v_campagne_suivi').select('*').eq('campagne_id', id).order('nom')),
    fetchAll(() => db.from('v_campagne_lignes').select('*').eq('campagne_id', id).order('article_id').order('magasin_id')),
    fetchAll(() => db.from('campagne_articles').select('*').eq('campagne_id', id).eq('actif', true).order('ordre'))]);
  const { data: e } = await db.from('campagne_engagements').select('id,magasin_id').eq('campagne_id', id); engs = {}; (e || []).forEach(x => engs[x.magasin_id] = x.id);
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
const univOkA = (a, un) => !un || (un === '__none' ? !a.univers : a.univers === un);
const regOk = id => !$('f-reg').value || String(magReg[id]) === $('f-reg').value;
const okL = l => (!$('only-eng').checked || l.statut_eng === 'engage') && regOk(l.magasin_id);
function render() {
  const c = camps.find(x => x.id === $('s-camp').value), ferme = !campagneOuverte(c);
  const suivi = suiviAll.filter(s => regOk(s.magasin_id)), nbEng = suivi.filter(s => s.statut === 'engage').length, ls = lignes.filter(okL);
  $('kpis').innerHTML = `<div class="kpi"><b>${nbEng} / ${suivi.length}</b><span>Magasins engagés</span></div>
    <div class="kpi"><b>${suivi.length ? Math.round(100 * nbEng / suivi.length) : 0} %</b><span>Taux de saisie validée</span></div>
    <div class="kpi"><b>${suivi.filter(s => s.statut === 'soumis').length}</b><span>À valider (soumis)</span></div>
    <div class="kpi"><b>${suivi.filter(s => s.statut === 'non_commence').length}</b><span>Non commencés</span></div>
    <div class="kpi"><b>${nf(ls.reduce((s, l) => s + l.colis, 0))}</b><span>Colis</span></div>
    <div class="kpi"><b>${nf(ls.reduce((s, l) => s + Number(l.valeur), 0))} DH</b><span>Valeur d'achat</span></div>`;
  if (!$('p-graph').classList.contains('hide')) charts();
  const fs = $('f-st').value;
  $('b-suivi').innerHTML = suivi.filter(s => (!fs || s.statut === fs) && matchAll(s.nom + ' ' + s.code, $('f-mag').value)).map(s => {
    const pct = s.nb_articles ? Math.round(100 * s.nb_saisis / s.nb_articles) : 0;
    return `<tr><td><b>${esc(s.nom)}</b> <span class="muted">${esc(s.code)}</span></td><td>${statutBadge(s.statut)}${s.statut !== 'engage' && ferme && c.statut !== 'archivee' ? ' <span class="badge b-retard">en retard</span>' : ''}</td>
      <td class="n">${s.nb_saisis} / ${s.nb_articles}</td><td class="n">${nf(s.total_colis)}</td><td class="n">${nf(s.valeur, 2)}</td>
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
  if (await rouvrirEngagement(id)) load();
}
async function approve(id) { if (await validerEngagement(id, camps.find(x => x.id === $('s-camp').value))) load(); }
async function rejectE(id) { if (await rejeterEngagement(id)) load(); }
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
  const m2 = [['Magasin', 'Code', 'Statut', 'Articles saisis', 'Articles campagne', 'Colis', 'Valeur DH', 'Validé le'],
    ...suivi.map(s => [s.nom, s.code, s.statut, s.nb_saisis, s.nb_articles, s.total_colis, +Number(s.valeur).toFixed(2), s.engage_le ? s.engage_le.slice(0, 10) : ''])];
  const wb = XLSX.utils.book_new();
  [['Consolidé', m1], ['Suivi magasins', m2]].forEach(([n, d]) => { const ws = XLSX.utils.aoa_to_sheet(d); ws['!cols'] = d[0].map((_, i) => ({ wch: i === 2 ? 46 : 14 })); XLSX.utils.book_append_sheet(wb, ws, n); });
  XLSX.writeFile(wb, `CONSOLIDE_${c.code}_${today()}.xlsx`);
}
