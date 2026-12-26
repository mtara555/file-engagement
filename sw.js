const CACHE = 'file-engagement-v32';
const ASSETS = [
    './', './index.html', './dashboard.html', './saisie.html', './validation.html', './profil.html',
    './campagnes.html', './engagement.html', './consolide.html', './images.html', './referentiels.html', './campagne.css', './campagne-common.js', './js/legacy.js',
    './js/engagement.js', './js/campagnes.js', './js/consolide.js', './js/rapport-pdf.js', './js/images.js', './js/referentiels.js', './dashboard-campagnes.html', './js/dashboard-campagnes.js',
    './notifications.js', './config.js', './manifest.json', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', e => {
    e.waitUntil(
        caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', e => {
    e.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;
    // On ne met en cache que les fichiers de l'application (même origine) :
    // jamais les réponses Supabase (données privées des magasins).
    if (new URL(e.request.url).origin !== self.location.origin) return;
    e.respondWith(
        fetch(e.request)
            .then(res => {
                if (res.ok) { const clone = res.clone(); caches.open(CACHE).then(c => c.put(e.request, clone)); }
                return res;
            })
            .catch(() => caches.match(e.request))
    );
});
