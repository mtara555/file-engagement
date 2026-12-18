/* Phase 5 — PWA et déploiement statique (GitHub Pages) : manifeste, icônes, service worker, fichiers référencés. Sans navigateur. */
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const lire = f => fs.readFileSync(path.join(root, f), 'utf8');
const existe = f => fs.existsSync(path.join(root, f.replace(/^\.\//, '').split('?')[0]));
const png = f => { const b = fs.readFileSync(path.join(root, f)); return { sig: b.slice(0, 8).toString('hex'), w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
const pages = fs.readdirSync(root).filter(f => f.endsWith('.html'));
const assets = () => [...lire('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('manifeste : installable, icônes réelles (192 / 512), orientation libre pour les tablettes', () => {
  const m = JSON.parse(lire('manifest.json'));
  expect(m.name).toBeTruthy(); expect(m.short_name).toBeTruthy(); expect(m.display).toBe('standalone');
  expect(existe(m.start_url), 'start_url').toBeTruthy(); expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i); expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  expect(m.orientation, 'une application de saisie doit fonctionner en paysage (tablette avec clavier)').toBe('any');
  for (const taille of [192, 512]) {
    const ic = m.icons.find(i => i.sizes === `${taille}x${taille}`); expect(ic, `icône ${taille}`).toBeTruthy(); expect(existe(ic.src)).toBeTruthy();
    const p = png(ic.src); expect(p.sig).toBe('89504e470d0a1a0a'); expect([p.w, p.h]).toEqual([taille, taille]);
  }
  for (const s of m.shortcuts || []) expect(existe(s.url), `raccourci ${s.name}`).toBeTruthy();
});

test('service worker : tous les fichiers pré-cachés existent (sinon l\'installation échoue et l\'ancienne version reste en cache)', () => {
  const liste = assets(); expect(liste.length).toBeGreaterThan(20);
  const absents = liste.filter(f => f !== './' && !existe(f)); expect(absents).toEqual([]);
  expect(lire('sw.js')).toMatch(/const CACHE = 'file-engagement-v\d+'/);
});

test('chaque page : manifeste, viewport, couleur ; scripts et feuilles de style locaux présents ET pré-cachés', () => {
  const liste = assets(); const problemes = [];
  for (const p of pages) {
    const h = lire(p);
    if (!/rel="manifest"/.test(h)) problemes.push(`${p} : manifeste absent`);
    if (!/name="viewport"[^>]*width=device-width/.test(h)) problemes.push(`${p} : viewport mobile absent`);
    if (!/name="theme-color"/.test(h)) problemes.push(`${p} : theme-color absent`);
    if (!liste.includes('./' + p)) problemes.push(`${p} : page absente du pré-cache (hors ligne)`);
    for (const m of h.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"#]+)"/g)) {
      const f = m[1]; if (/^(https?:)?\/\//.test(f) || f.startsWith('data:')) continue;
      if (!existe(f)) problemes.push(`${p} : ${f} introuvable`);
      else if (/\.(js|css)(\?.*)?$/.test(f) && !liste.includes('./' + f.replace(/^\.\//, '').split('?')[0])) problemes.push(`${p} : ${f} absent du pré-cache`);
    }
  }
  expect(problemes).toEqual([]);
});

test('la page d\'accueil enregistre le service worker (installation de la PWA)', () => {
  expect(lire('index.html')).toMatch(/serviceWorker\.register\('sw\.js'\)/);
});
