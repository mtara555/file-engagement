let camps = [], suivi = [], chs = {};
const budOn = rows => rows.some(r => 'budget' in r);   // vue de suivi avec budget (sql/25)
(async () => {
  if (!await requireAuth('dashboard-campagnes.html')) return;
  if (!ME.isGlobal && !ME.isDirecteur) { location.href = 'engagement.html'; return; }
  await load();
})();

async function load() {
  try {
    $('banner').innerHTML = '<div class="banner warn">⏳ Chargement…</div>';
    const [{ data: c, error: e1 }, s] = await Promise.all([
      db.from('campagnes').select('*').order('created_at', { ascending: false }),
      fetchAll(() => db.from('v_campagne_suivi').select('*').order('campagne_id').order('nom'))]);
    if (e1) throw e1;
    const keep = $('s-camp').value; camps = c || []; suivi = s;
    $('s-camp').innerHTML = camps.map(x => `<option value="${x.id}">${esc(x.code)} — ${esc(x.libelle)}</option>`).join('');
    if (keep && camps.some(x => x.id === keep)) $('s-camp').value = keep;
    $('banner').innerHTML = camps.length ? '' : '<div class="banner warn">Aucune campagne créée.</div>';
    render();
  } catch (e) { $('banner').innerHTML = `<div class="banner err">${esc(humanError(e, 'dashboard campagnes'))} <button class="btn sm" onclick="load()">Réessayer</button></div>`; }
}

const agg = rows => ({
  mags: rows.length, eng: rows.filter(r => r.statut === 'engage').length, brou: rows.filter(r => r.statut === 'brouillon').length,
  sou: rows.filter(r => r.statut === 'soumis').length, rej: rows.filter(r => r.statut === 'rejete').length,
  colis: rows.reduce((t, r) => t + Number(r.total_colis || 0), 0), val: rows.reduce((t, r) => t + Number(r.valeur || 0), 0),
  arts: rows[0] ? Number(rows[0].nb_articles || 0) : 0
});
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;

function render() {
  const id = $('s-camp').value, c = camps.find(x => x.id === id);
  // tableau « toutes les campagnes » (indépendant du filtre)
  $('b-camps').innerHTML = camps.map(x => {
    const a = agg(suivi.filter(r => r.campagne_id === x.id)), ouv = campagneOuverte(x), p = pct(a.eng, a.mags);
    return `<tr style="cursor:pointer" onclick="$('s-camp').value='${x.id}';render()"><td><b>${esc(x.code)}</b> — ${esc(x.libelle)}</td>
      <td><span class="badge ${ouv ? 'b-ouverte' : 'b-fermee'}">${ouv ? 'Ouverte' : esc(x.statut === 'ouverte' ? 'Hors période' : x.statut)}</span></td>
      <td>${esc(x.date_debut || '…')} → ${esc(x.date_fin || '…')}</td><td class="n">${a.eng} / ${a.mags}</td>
      <td class="n">${nf(a.colis)}</td><td class="n">${nf(a.val, 2)}</td><td><div class="bar"><i style="width:${p}%"></i></div> ${p} %</td></tr>`;
  }).join('') || '<tr><td colspan="7" class="muted">Aucune campagne.</td></tr>';
  if (!c) { $('kpis').innerHTML = ''; return; }
  const all = suivi.filter(r => r.campagne_id === id), st = $('f-st').value, rows = all.filter(r => !st || r.statut === st), a = agg(all);
  $('kpis').innerHTML = [['Magasins engagés', `${a.eng} / ${a.mags}`], ['Taux d\'engagement', pct(a.eng, a.mags) + ' %'], ['À valider (soumis)', a.sou], ['Rejetés', a.rej], ['Brouillons', a.brou],
    ['Non commencés', a.mags - a.eng - a.brou - a.sou - a.rej], ['Articles de la campagne', nf(a.arts)], ['Colis', nf(a.colis)], ['Valeur (DH)', nf(a.val, 2)],
    ...(budOn(all) && all.some(r => r.budget != null) ? [['Budget total (DH)', nf(all.reduce((t, r) => t + Number(r.budget || 0), 0), 2)], ['Dépassements de budget', all.filter(r => budEtat(r.budget, r.valeur)?.depasse).length]] : [])]
    .map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');
  document.querySelectorAll('.bud-col').forEach(el => el.classList.toggle('hide', !budOn(all)));
  $('b-mags').innerHTML = rows.map(r => { const be = budEtat(r.budget, r.valeur); return `<tr class="${be?.depasse ? 'row-over' : ''}"><td>${esc(r.nom)}</td><td>${statutBadge(r.statut)}</td>
    <td class="n">${nf(r.nb_saisis)} / ${nf(r.nb_articles)}</td><td class="n">${nf(r.total_colis)}</td><td class="n">${nf(r.valeur, 2)}</td>
    <td class="n bud-col ${budOn(all) ? '' : 'hide'}">${r.budget == null ? '—' : nf(r.budget, 2)}</td><td class="n bud-col ${budOn(all) ? '' : 'hide'}">${!be ? '—' : be.depasse ? '<b style="color:#B3261E">⚠ -' + nf(-be.reste, 2) + '</b>' : nf(be.reste, 2)}</td>
    <td>${r.updated_at ? new Date(r.updated_at).toLocaleString('fr-FR') : '—'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">Aucun magasin.</td></tr>';
  charts(all, a);
}

function charts(all, a) {
  Object.values(chs).forEach(x => x.destroy()); chs = {};
  chs.st = new Chart($('c-st'), { type: 'doughnut', data: { labels: ['Validé', 'Soumis', 'Brouillon', 'Rejeté', 'Non commencé'],
    datasets: [{ data: [a.eng, a.sou, a.brou, a.rej, a.mags - a.eng - a.brou - a.sou - a.rej], backgroundColor: ['#16A34A', '#1565C0', '#D97706', '#C62828', '#CBD5E1'] }] } });
  const top = [...all].sort((x, y) => y.valeur - x.valeur).filter(r => r.valeur > 0).slice(0, 10);
  chs.mag = new Chart($('c-mag'), { type: 'bar', data: { labels: top.map(r => r.nom), datasets: [{ label: 'Valeur DH', data: top.map(r => Number(r.valeur)), backgroundColor: '#0D1B4B' }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
}
