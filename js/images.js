let camps = [], arts = [], idx = {}, items = [], busy = false;

(async () => {
  if (!await requireAuth('images.html')) return;
  if (!ME.isAdmin) { location.href = 'engagement.html'; return; }
  const { data } = await db.from('campagnes').select('id,code,libelle').neq('statut', 'archivee').order('created_at', { ascending: false }); camps = data || [];
  $('s-camp').innerHTML = camps.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.libelle)}</option>`).join('');
  if (camps.length) loadArts(); else $('stat-arts').textContent = 'Aucune campagne.';
  const d = $('drop');
  ['dragover', 'dragenter'].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.style.background = '#eef3ff'; }));
  ['dragleave', 'drop'].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.style.background = ''; }));
  d.addEventListener('drop', ev => pick(ev.dataTransfer.files));
})();

const key = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
const noZero = s => s.replace(/^0+/, '');
async function loadArts() {
  arts = await fetchAll(() => db.from('campagne_articles').select('id,cle,gencode,code_interne,designation,image_url').eq('campagne_id', $('s-camp').value).order('id'));
  idx = {};
  for (const a of arts) [a.gencode, a.code_interne, a.cle].forEach(k => { const x = key(k); if (x) { idx[x] ??= a; idx[noZero(x)] ??= a; } });
  $('stat-arts').textContent = `${arts.length} articles · ${arts.filter(a => !a.image_url).length} sans image`;
  analyse();
}
function pick(list) {
  const ok = [...list].filter(f => f.type.startsWith('image/'));
  const seen = new Set(items.map(i => i.file.name + i.file.size));
  ok.forEach(f => { if (!seen.has(f.name + f.size)) items.push({ file: f, st: 'wait' }); });
  $('files').value = ''; analyse();
}
function analyse() {
  const used = {};
  items.forEach(it => {
    if (it.st === 'ok') return;
    const base = key(it.file.name.replace(/\.[^.]+$/, '')); const a = idx[base] || idx[noZero(base)];
    it.art = a || null; it.dup = false;
    if (a) { if (used[a.id]) it.dup = true; else used[a.id] = true; }
    it.st = !a ? 'none' : it.dup ? 'dup' : (a.image_url && !$('repl').checked) ? 'skip' : 'wait';
    it.msg = !a ? '⚠ Aucun article avec ce code' : it.dup ? '⚠ Doublon : une autre image cible déjà cet article' : it.st === 'skip' ? 'Image existante conservée' : a.image_url ? 'Remplacera l\'image existante' : 'Prêt';
  });
  render();
}
function render() {
  $('res').classList.toggle('hide', !items.length);
  const n = s => items.filter(i => i.st === s).length;
  $('sum').textContent = `${items.length} image(s) : ${n('wait')} à envoyer · ${n('ok')} liées · ${n('none') + n('dup') + n('err')} à vérifier`;
  $('go').disabled = busy || !n('wait');
  $('body').innerHTML = items.slice(0, 400).map(i => `<tr><td><img class="thumb" src="${i.url ||= URL.createObjectURL(i.file)}"></td><td>${esc(i.file.name)}</td>
    <td>${i.art ? esc(i.art.designation) : '—'}</td><td>${i.st === 'ok' ? '✅ Liée' : i.st === 'err' ? '❌ ' + esc(i.msg) : esc(i.msg)}</td></tr>`).join('');
}
function reset() { if (busy) return; items = []; render(); loadArts(); }
async function one(it) {
  try {
    const blob = await resizeImg(it.file); const a = it.art;
    const path = `${$('s-camp').value}/${String(a.cle).replace(/[^A-Za-z0-9_-]/g, '_')}-${Date.now()}.jpg`;
    const { error: ue } = await db.storage.from('articles').upload(path, blob, { contentType: 'image/jpeg', upsert: true }); if (ue) throw ue;
    const url = db.storage.from('articles').getPublicUrl(path).data.publicUrl;
    const { error: de } = await db.from('campagne_articles').update({ image_url: url }).eq('id', a.id); if (de) throw de;
    a.image_url = url; it.st = 'ok';
  } catch (e) { it.st = 'err'; it.msg = humanError(e, 'image en lot'); }
}
async function start() {
  const todo = items.filter(i => i.st === 'wait'); if (!todo.length || busy) return;
  busy = true; let done = 0, q = [...todo];
  const worker = async () => { while (q.length) { const it = q.shift(); await one(it); $('pg').style.width = Math.round(100 * ++done / todo.length) + '%'; render(); } };
  await Promise.all([worker(), worker(), worker()]); busy = false; render();
  const ok = todo.filter(i => i.st === 'ok').length;
  const autres = ok ? await propagerImages($('s-camp').value, 'vers', $('repl').checked) : null;
  toast(`${ok} image(s) liée(s)${autres ? ' · copiées dans ' + autres + ' article(s) d\'autres campagnes' : ''}${ok < todo.length ? ', ' + (todo.length - ok) + ' en erreur' : ''}`, ok === todo.length ? 'ok' : 'err');
  $('stat-arts').textContent = `${arts.length} articles · ${arts.filter(a => !a.image_url).length} sans image`;
}

/* Récupère les images déjà envoyées pour le même code dans les autres campagnes */
async function completerDepuisAutres() {
  await withBusy('b-comp', 'Recherche…', async () => {
    const n = await propagerImages($('s-camp').value, 'depuis', false);
    if (n === null) return toast('Fonction indisponible : exécutez sql/migrations/15_propager_images.sql dans Supabase', 'err');
    toast(n + ' article(s) complété(s) avec une image d\'une autre campagne', n ? 'ok' : '');
    await loadArts();
  });
}

/* T3.4 — suppression en masse (détache les images ; les fichiers du Storage sont conservés car ils peuvent être partagés) */
async function supprimerImages() {
  if (!ME.isAdmin) return toast('Réservé à l\'administrateur', 'err');
  const avec = arts.filter(a => a.image_url);
  if (!avec.length) return toast('Aucune image à supprimer dans cette campagne');
  const aussi = $('del-all').checked;
  const m = prompt(`Retirer ${avec.length} image(s) de cette campagne${aussi ? ' ET des autres campagnes (même fichier)' : ''} ?\nTapez SUPPRIMER pour confirmer :`);
  if (m === null) return;
  if (m.trim() !== 'SUPPRIMER') return toast('Confirmation incorrecte : rien n\'a été supprimé', 'err');
  await withBusy('b-del', 'Suppression…', async () => {
    try {
      const { error } = await db.from('campagne_articles').update({ image_url: null }).eq('campagne_id', $('s-camp').value).not('image_url', 'is', null);
      if (error) throw error;
      if (aussi) {
        const urls = [...new Set(avec.map(a => a.image_url))];
        for (let i = 0; i < urls.length; i += 40) { const { error: e2 } = await db.from('campagne_articles').update({ image_url: null }).in('image_url', urls.slice(i, i + 40)); if (e2) throw e2; }
      }
      toast(avec.length + ' image(s) retirée(s)', 'ok'); await loadArts();
    } catch (e) { toast(humanError(e, 'suppression images'), 'err'); }
  });
}
