/* Harnais : sert les bibliothèques CDN depuis node_modules, simule l'API Supabase (REST + RPC) et pré-ouvre une session. */
const fs = require('fs'), path = require('path');
const { makeData, derive } = require('./fixtures');
const nm = p => fs.readFileSync(path.join(__dirname, '..', '..', 'node_modules', p));
const CDN = [[/@supabase\/supabase-js/, '@supabase/supabase-js/dist/umd/supabase.js'], [/chart\.js@/, 'chart.js/dist/chart.umd.js'], [/jspdf@/, 'jspdf/dist/jspdf.umd.min.js'],
  [/jspdf-autotable@/, 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js'], [/xlsx@/, 'xlsx/dist/xlsx.full.min.js']];
const REF = 'ttudfauyjhbzqrvkxdiz', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeJwt = sub => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: 4102444800 })}.sig`;

function applyFilters(rows, params) {
  params.forEach((v, k) => {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) return;
    let m;
    if ((m = v.match(/^eq\.(.*)$/))) rows = rows.filter(r => String(r[k]) === m[1]);
    else if ((m = v.match(/^in\.\((.*)\)$/))) { const set = m[1].split(',').map(s => s.replace(/^"|"$/g, '')); rows = rows.filter(r => set.includes(String(r[k]))); }
    else if (v === 'is.null') rows = rows.filter(r => r[k] == null);
    else if (v === 'not.is.null') rows = rows.filter(r => r[k] != null);
  });
  return rows;
}

/* options : role ('admin' | 'magasin' | 'directeur' | null = non connecté), data (surcharges), anon */
async function setup(page, { role = 'admin', data = {} } = {}) {
  const db = makeData(data), calls = [];
  for (const [re, file] of CDN) await page.route(u => re.test(u.href) && /cdn\.jsdelivr\.net/.test(u.hostname), r => r.fulfill({ contentType: 'text/javascript', body: nm(file) }));
  await page.route(/supabase\.co\/rest\/v1\//, async route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/rest/v1/')[1], method = req.method();
    const accept = req.headers()['accept'] || '', json = (status, body, extra = {}) => route.fulfill({ status, contentType: 'application/json', headers: extra, body: JSON.stringify(body) });
    if (name.startsWith('rpc/')) { const fn = name.slice(4); calls.push({ method, rpc: fn, body: req.postDataJSON() }); const r = db.rpc[fn]; return r ? json(r.status || 200, r.body) : json(200, null); }
    let body = null; try { body = req.postDataJSON(); } catch (e) { }
    if (method === 'GET' || method === 'HEAD') {
      let rows = applyFilters([...(db[name] || [])], url.searchParams);
      const off = Number(url.searchParams.get('offset') || 0), lim = url.searchParams.get('limit'); rows = rows.slice(off, lim ? off + Number(lim) : undefined);
      if (accept.includes('vnd.pgrst.object')) return rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116', message: 'no rows', details: '', hint: '' });
      return json(200, rows, { 'Content-Range': `0-${Math.max(rows.length - 1, 0)}/*` });
    }
    calls.push({ method, table: name, query: url.search, body });
    if (method === 'POST') {
      const arr = Array.isArray(body) ? body : [body], made = arr.map(r => ({ id: r.id || 'new-' + name, ...r }));
      db[name] = [...(db[name] || []), ...made]; derive(db);
      return accept.includes('vnd.pgrst.object') ? json(201, made[0]) : json(201, made);
    }
    if (method === 'PATCH') {
      const hit = applyFilters(db[name] || [], url.searchParams); hit.forEach(r => Object.assign(r, body)); derive(db);
      return (req.headers()['prefer'] || '').includes('return=representation') ? json(200, hit) : route.fulfill({ status: 204 });   // .select() après update : lignes réellement modifiées
    }
    return route.fulfill({ status: 204 });
  });
  await page.route(/supabase\.co\/(auth|storage)\//, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  if (role) {
    const p = db.profiles.find(x => x.role === role) || db.profiles[0];
    await page.addInitScript(([key, s]) => localStorage.setItem(key, JSON.stringify(s)), [`sb-${REF}-auth-token`,
      { access_token: fakeJwt(p.id), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: p.id, email: role + '@test.ma', aud: 'authenticated', role: 'authenticated' } }]);
  }
  return { db, calls };
}
module.exports = { setup };
