/* Outils partagés — module Campagnes (nécessite supabase-js, config.js, xlsx) */
const db = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON);
/* Lecteurs globaux (tous les magasins). Le DIRECTEUR n'en fait plus partie : lecture seule limitée à SON magasin (tous les rayons).
   Les autres comptes sont des MANAGERS DE RAYON : leur magasin et leur rayon uniquement (profiles.rayon_id, sql/24). */
const GLOBAL_ROLES = ['admin', 'controleur', 'acheteur', 'expert_zone'];   // non liés à un magasin ; la base limite les données (rayon, zone)
const MAX_UNIVERS = 12, MAX_ART_UNIVERS = 500;   // limites métier : univers par campagne, articles par univers
/* Rôles pouvant valider / rejeter un engagement soumis — DOIT rester identique à la fonction SQL est_validateur() (sql/18).
   Pour autoriser le directeur : l'ajouter ici ET dans est_validateur(). */
const VALIDATEUR_ROLES = ['admin', 'acheteur', 'expert_zone'];   // valident / rejettent / rouvrent / transfèrent dans leur périmètre
let ME = null; // profil courant

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
/* Budget par campagne et par magasin (sql/25) : état d'un engagement par rapport à son budget (null = budget non défini) */
function budEtat(budget, val) {
  if (budget == null || budget === '') return null;
  const b = Number(budget), v = Number(val) || 0;
  return { reste: b - v, pct: b > 0 ? Math.round(100 * v / b) : (v > 0 ? 100 : 0), depasse: v > b };
}
/* PV / marges (v2.17.0) : prix à 2 décimales, marges en % à 1 décimale, « — » si absent */
const fmtPx = v => v == null || v === '' ? '—' : nf(v, 2);
const fmtPct = v => v == null || v === '' ? '—' : nf(v, 1) + ' %';
const today = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Casablanca' })).toISOString().slice(0, 10);

function toast(msg, type = '') {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.setAttribute('role', type === 'err' ? 'alert' : 'status');
    const icon = type === 'err' ? '✖ ' : type === 'ok' ? '✔ ' : '';
    t.className = type; t.textContent = icon + msg; t.style.display = 'block';
    clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', type === 'err' ? 7000 : 3800);
}

/* T2.3 — message d'erreur lisible (réseau, session, droits, doublon…). Le détail technique reste dans la console. */
function humanError(e, contexte) {
    const raw = String((e && (e.message || e.error_description)) || e || 'Erreur inconnue');
    const code = e && e.code;
    console.error('[File Engagement]' + (contexte ? ' ' + contexte : ''), e);
    if (!navigator.onLine || /failed to fetch|networkerror|load failed|network request failed/i.test(raw))
        return 'Connexion impossible : vérifiez votre réseau puis réessayez. Ce qui est affiché à l\'écran n\'est pas perdu.';
    if (code === 'PGRST301' || /jwt expired|invalid jwt/i.test(raw))
        return 'Session expirée : enregistrez si possible, puis reconnectez-vous.';
    if (code === '42501' || /row-level security|permission denied/i.test(raw))
        return 'Accès refusé par la base de données (droits insuffisants pour cette action). Contactez l\'administrateur si le problème persiste.';
    if (code === '23505') return 'Cet enregistrement existe déjà (doublon).';
    if (code === '23503') return 'Action impossible : cet élément est lié à d\'autres données.';
    if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || /does not exist|schema cache/i.test(raw))
        return 'Élément introuvable côté base (script SQL non exécuté ?) : ' + raw;
    if (/statement timeout|timeout/i.test(raw)) return 'Le serveur met trop de temps à répondre : réessayez dans un instant.';
    return raw; // messages métier des triggers (campagne fermée, engagement validé…) déjà en français
}

/* T2.2 — bouton occupé pendant une action asynchrone (évite les doubles clics, affiche l'état) */
async function withBusy(btn, label, fn) {
    const el = typeof btn === 'string' ? document.getElementById(btn) : btn;
    if (!el) return fn();
    if (el.dataset.busy) return;
    const old = el.textContent; el.dataset.busy = '1'; el.classList.add('busy'); el.textContent = '⏳ ' + label;
    try { return await fn(); }
    finally { delete el.dataset.busy; el.classList.remove('busy'); el.textContent = old; }
}

/* ===== Cycle de vie des engagements (sql/18, 19) : brouillon → soumis → engage (validé) | rejete ===== */
const STATUTS = { non_commence: 'Non commencé', brouillon: 'Brouillon', soumis: 'Soumis', engage: 'Validé', rejete: 'Rejeté' };
const statutLabel = s => STATUTS[s] || String(s ?? '').replace('_', ' ');
const statutBadge = (s, extra = '') => `<span class="badge b-${esc(s)}">${esc(statutLabel(s))}${extra}</span>`;
const EDITABLE = ['brouillon', 'rejete'];           // états où le magasin peut saisir
/* Qui peut faire quoi (l'interface reflète les droits ; le serveur — RLS + triggers — reste l'autorité) */
const canSubmit   = (e, c) => (ME.canAdmin || (ME.isManager && campagneOuverte(c))) && (!e || EDITABLE.includes(e.statut));
const canValidate = e => !!e && ME.isValidateur && e.statut === 'soumis';
const canReopen   = e => !!e && ME.canAdmin && ['engage', 'soumis'].includes(e.statut);

/* Motif obligatoire (5 caractères minimum), renvoie le texte ou null */
function askMotif(titre) {
    const m = prompt(titre + ' (obligatoire, 5 caractères minimum) :');
    if (m === null) return null;
    const motif = m.trim();
    if (motif.length < 5) { toast('Motif obligatoire (5 caractères minimum)', 'err'); return null; }
    return motif;
}

/* T2.5 — réouverture d'un engagement : motif obligatoire, journalisé côté serveur (sql/13 + sql/18) */
async function rouvrirEngagement(id) {
    if (!ME?.canAdmin) { toast('Réservé à l\'administrateur, à l\'acheteur de rayon et à l\'expert de zone', 'err'); return false; }
    const motif = askMotif('Motif de la réouverture'); if (!motif) return false;
    const { error } = await db.rpc('rouvrir_engagement', { p_id: id, p_motif: motif });
    if (error) { toast(humanError(error, 'réouverture'), 'err'); return false; }
    toast('Engagement rouvert', 'ok'); return true;
}

/* Une mise à jour filtrée sur le statut ne touche aucune ligne si l'engagement a déjà été traité par quelqu'un d'autre
   (ou est hors périmètre) : ce n'est PAS un succès. Les fonctions renvoient alors true pour que l'appelant recharge l'état réel. */
const MSG_DEJA_TRAITE = 'Cet engagement n\'est plus « soumis » (déjà traité par un autre utilisateur, ou hors de votre périmètre). La liste est actualisée.';

/* Rejet par un validateur : motif obligatoire, enregistré avec l'engagement et dans le journal */
async function rejeterEngagement(id) {
    if (!ME?.isValidateur) { toast('Réservé aux validateurs', 'err'); return false; }
    const motif = askMotif('Motif du rejet'); if (!motif) return false;
    const { data, error } = await db.from('campagne_engagements').update({ statut: 'rejete', motif_rejet: motif }).eq('id', id).eq('statut', 'soumis').select('id');
    if (error) { toast(humanError(error, 'rejet'), 'err'); return false; }
    if (!data?.length) { toast(MSG_DEJA_TRAITE, 'err'); return true; }
    toast('Engagement rejeté : le magasin peut le corriger et le soumettre à nouveau', 'ok'); return true;
}

/* Validation par un validateur : statut « engage », puis transfert vers le Budget.
   Le rayon est celui de la campagne (une maquette = un seul rayon) ; il n'est demandé qu'aux anciennes campagnes sans rayon. */
async function validerEngagement(id, camp) {
    if (!ME?.isValidateur) { toast('Réservé aux validateurs', 'err'); return false; }
    if (!confirm('Valider cet engagement ?\nIl sera verrouillé puis transmis au module Budgets (soumis pour validation).')) return false;
    const rayon = camp?.rayon_id != null ? camp.rayon_id : await choisirRayon(); if (!rayon) return false;
    const { data, error } = await db.from('campagne_engagements').update({ statut: 'engage' }).eq('id', id).eq('statut', 'soumis').select('id');
    if (error) { toast(humanError(error, 'validation'), 'err'); return false; }
    if (!data?.length) { toast(MSG_DEJA_TRAITE, 'err'); return true; }   // pas de transfert Budget : l'engagement n'a pas été validé par nous
    toast('Engagement validé', 'ok');
    await transfererVersBudget(id, rayon);
    return true;
}

/* T2.3 — retour d'état réseau */
window.addEventListener('offline', () => toast('Vous êtes hors ligne : les enregistrements sont impossibles.', 'err'));
window.addEventListener('online', () => toast('Connexion rétablie', 'ok'));

/* Lecture paginée (PostgREST limite à 1000 lignes) */
async function fetchAll(buildQuery) {
    const out = []; const size = 1000;
    for (let from = 0; ; from += size) {
        const { data, error } = await buildQuery().range(from, from + size - 1);
        if (error) throw error;
        out.push(...data);
        if (data.length < size) break;
    }
    return out;
}

/* Statut d'une campagne côté interface (reflète le verrou serveur) */
function campagneOuverte(c) {
    if (!c || c.statut !== 'ouverte') return false;
    const d = today();
    if (c.date_debut && d < c.date_debut) return false;
    if (c.date_fin && d > c.date_fin) return false;
    return true;
}

async function requireAuth(activePage) {
    const { data: { session } } = await db.auth.getSession();
    if (!session) { location.href = 'index.html'; return null; }
    const { data: p } = await db.from('profiles').select('*, magasin:magasins(id,nom,code)').eq('id', session.user.id).maybeSingle();
    if (!p) { await db.auth.signOut(); location.href = 'index.html?err=profil'; return null; }   // profil introuvable / illisible : on déconnecte (sinon boucle de redirections)
    ME = p; ME.email = session.user.email;
    ME.isAdmin = p.role === 'admin';
    ME.isGestionnaire = ['acheteur', 'expert_zone'].includes(p.role);   // acheteur de rayon (son rayon) / expert de zone (son rayon + sa zone)
    ME.canAdmin = ME.isAdmin || ME.isGestionnaire;                      // administre les campagnes et engagements de son périmètre
    ME.isGlobal = GLOBAL_ROLES.includes(p.role);
    ME.isDirecteur = p.role === 'directeur';
    ME.isManager = !ME.isGlobal && !ME.isDirecteur;   // manager de rayon (compte magasin)
    ME.isValidateur = VALIDATEUR_ROLES.includes(p.role);
    renderTopbar(activePage);
    if (p.doit_changer_mdp) forcePasswordChange();
    if (bloquerSiPerimetreIncomplet()) return null;   // A.1 : message clair au lieu d'un écran vide
    return ME;
}

/* A.1 — informations de périmètre manquantes sur le compte (miroir des règles RLS de sql/26) */
function perimetreManquant() {
    const m = [];
    if ((ME.isManager || ME.isGestionnaire) && ME.rayon_id == null) m.push('rayon');
    if (ME.role === 'expert_zone' && !ME.zone) m.push('zone');
    if ((ME.isManager || ME.isDirecteur) && !ME.magasin_id) m.push('magasin');
    return m;
}
function bloquerSiPerimetreIncomplet() {
    const m = perimetreManquant();
    const wrap = document.querySelector('.wrap');
    if (!m.length || !wrap) return false;
    const libelle = { rayon: 'aucun rayon', zone: 'aucune zone', magasin: 'aucun magasin' };
    const ancien = ME.role === 'expert_zone' ? null : (ME.isDirecteur || ME.role === 'acheteur') ? 'validation.html' : 'saisie.html';
    wrap.innerHTML = `<div id="banner"><div class="banner err" role="alert" id="perimetre-incomplet">
      <b>Aucune donnée à afficher :</b> votre compte n'est rattaché à <b>${m.map(x => libelle[x]).join('</b> ni à <b>')}</b>.
      Contactez un administrateur pour compléter votre compte, puis reconnectez-vous.</div></div>`
      + (ancien ? `<p><a href="${ancien}">Accéder au module Budgets (ancien)</a></p>` : '');
    return true;
}

/* Liste de campagnes vide alors que le compte est complet */
const msgAucuneCampagne = () => ME.isManager || ME.isGestionnaire ? 'Aucune campagne disponible pour votre rayon pour le moment.' : 'Aucune campagne disponible pour le moment.';

function renderTopbar(active) {
    const links = [];
    if (!ME.isGlobal || ME.isAdmin) links.push(['engagement.html', ME.isDirecteur ? 'Engagements du magasin' : 'Mes engagements']);
    else if (ME.isValidateur) links.push(['engagement.html', 'Validation des engagements']);
    if (ME.canAdmin) links.push(['campagnes.html', 'Campagnes & articles']);
    if (ME.isAdmin) links.push(['images.html', 'Images en lot'], ['referentiels.html', 'Régions & rayons']);
    if (ME.isGlobal || ME.isDirecteur) links.push(['consolide.html', 'Consolidé & exports']);
    if (ME.isGlobal || ME.isDirecteur) links.push(['dashboard-campagnes.html', 'Tableau de bord']);
    if (['admin', 'controleur'].includes(ME.role)) links.push(['dashboard.html', 'Budgets (legacy)']);   // C.1 : libellé « legacy », réservé à l'administrateur et au contrôleur (module en cours de dépréciation)
    const el = document.getElementById('topbar');
    el.className = 'topbar';
    el.innerHTML = `<div class="brand"><div class="m">M</div>Engagements Achats</div>
      <nav>${links.map(([h, l]) => `<a href="${h}" class="${h === active ? 'on' : ''}">${l}</a>`).join('')}</nav>
      <div class="who">${esc((ME.nom || '') + ' ' + (ME.prenom || ''))}<br>${esc(ME.magasin?.nom || ME.role)}</div>
      <button onclick="logout()">Déconnexion</button>`;
}
async function logout() { await db.auth.signOut(); location.href = 'index.html'; }

function forcePasswordChange() {
    const bg = document.createElement('div');
    bg.className = 'modal-bg on'; bg.style.zIndex = 300;
    bg.innerHTML = `<div class="modal"><h3>Changez votre mot de passe</h3>
      <p class="muted">Première connexion : choisissez un nouveau mot de passe (8 caractères minimum).</p>
      <label class="f">Nouveau mot de passe</label><input type="password" id="np1" style="width:100%">
      <label class="f">Confirmation</label><input type="password" id="np2" style="width:100%">
      <div class="row" style="margin-top:14px"><button class="btn" id="np-ok">Enregistrer</button></div></div>`;
    document.body.appendChild(bg);
    bg.querySelector('#np-ok').onclick = async () => {
        const a = bg.querySelector('#np1').value, b = bg.querySelector('#np2').value;
        if (a.length < 8) return toast('8 caractères minimum', 'err');
        if (a !== b) return toast('Les deux mots de passe diffèrent', 'err');
        const { error } = await db.auth.updateUser({ password: a });
        if (error) return toast(humanError(error), 'err');
        await db.from('profiles').update({ doit_changer_mdp: false }).eq('id', ME.id);
        bg.remove(); toast('Mot de passe modifié', 'ok');
    };
}

/* ───────── Lecture du modèle Excel « RDC 2027 » (navigateur) ─────────
   - lit uniquement l'onglet RDC 2027 (le classeur contient un onglet de 1 M de lignes)
   - articles : colonnes repérées par leur en-tête
   - magasins : colonnes « COLIS » à droite, libellé du magasin sur la ligne au-dessus */
async function parseRDC(file) {
    const buf = await file.arrayBuffer();
    const names = XLSX.read(buf, { type: 'array', bookSheets: true }).SheetNames;
    const sheet = names.find(n => norm(n).startsWith('RDC 2027')) || names.find(n => norm(n).includes('RDC')) || names[0];
    const wb = XLSX.read(buf, { type: 'array', sheets: sheet });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: true, defval: null });
    let h = rows.findIndex(r => r.some(c => norm(c) === 'GENCODE 2027') && r.some(c => norm(c).startsWith('LIBELLE')));
    if (h < 0) throw new Error('En-têtes introuvables (GENCODE 2027 / LIBELLE ARTICLES) dans l\'onglet « ' + sheet + ' »');
    const head = rows[h].map(norm);
    const col = n => head.findIndex((x, i) => i < 14 && x === n);
    const C = { g27: col('GENCODE 2027'), g26: col('GENCODE 2026'), ci: col('CODE INTERNE 2026'), dep: col('DEP'),
        lib: head.findIndex((x, i) => i < 14 && x.startsWith('LIBELLE')), ub: col('UB'), com: col('COMMENTAIRE'),
        etat: col('ETAT'), fou: col('FOURNISSEUR'), cond: col('COLISAGE'), pa: head.findIndex((x, i) => i < 14 && x.startsWith('PA HT')) };
    const articles = []; const seen = new Set(); const rowOf = {};
    for (let i = h + 1; i < rows.length; i++) {
        const r = rows[i];
        const lib = String(r[C.lib] ?? '').trim();
        if (!lib || norm(lib).startsWith('TOTAL')) continue;
        const g = r[C.g27] ?? r[C.g26]; const ci = r[C.ci];
        if (g == null && ci == null) continue;
        let cle = g != null ? String(g).trim() : 'CI' + String(ci).trim();
        if (seen.has(cle)) cle += '#' + i; seen.add(cle);
        const cond = parseInt(r[C.cond]); const pa = parseFloat(r[C.pa]);
        articles.push({ cle, gencode: g != null ? String(g).trim() : null, gencode_2026: r[C.g26] != null ? String(r[C.g26]).trim() : null,
            code_interne: ci != null ? String(ci).trim() : null, designation: lib,
            dep: r[C.dep] ? String(r[C.dep]).trim().toUpperCase() : null, ub: r[C.ub] ? String(r[C.ub]).replace(/\s+/g, ' ').trim() : null,
            etat: r[C.etat] ? String(r[C.etat]).trim() : null, colisage: cond > 0 ? cond : 1, pa_ht: isFinite(pa) ? pa : null,
            commentaire: r[C.com] ? String(r[C.com]).trim() : null, ordre: i,
            fou_nom: C.fou >= 0 && r[C.fou] ? String(r[C.fou]).trim() : null });   // fou_nom : lu dans le fichier, jamais envoyé tel quel à la base
        rowOf[cle] = i;
    }
    const labels = rows[h - 1] || [];
    const blocks = [];
    head.forEach((x, i) => { if (i >= 13 && x === 'COLIS' && labels[i]) blocks.push({ col: i, label: String(labels[i]).trim() }); });
    return { sheet, articles, blocks, rows, rowOf };
}
/* Modèle d'importation d'une maquette d'engagement (MODELE_IMPORTATION_ENGAGEMENT.xlsx) :
   UB | PHOTO | REF | GENCODE | DEP/BOMBE | FOURNISSEURS | DESIGNATION | PCB | PA HT | PV | %MGE | PV PROMO | N %MGE S/PVP
   PCB = colisage ; REF = code interne ; PV, %MGE, PV PROMO, N %MGE sont conservés (marges en %, 0,35 lu comme 35 %) ; la photo n'est pas lue (images : écran « Images en lot » ou reprise d'une autre campagne). */
async function parseModele(file) {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const num = v => { if (v == null || v === '') return NaN; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return n; };
    for (const sheet of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: true, defval: null });
        const h = rows.findIndex(r => r.some(c => norm(c) === 'DESIGNATION') && r.some(c => norm(c) === 'PCB') && r.some(c => ['GENCODE', 'REF'].includes(norm(c))));
        if (h < 0) continue;
        const head = rows[h].map(norm), at = n => head.indexOf(n), start = p => head.findIndex(x => x.startsWith(p));
        const hc = head.map(x => x.replace(/\s/g, '')), atc = n => hc.indexOf(n);   // en-têtes comparés sans espaces (« % MGE » = « %MGE »)
        const C = { pv: atc('PV'), mge: atc('%MGE'), pvp: atc('PVPROMO'), nmge: hc.findIndex(x => x.startsWith('N%MGE')), ub: at('UB'), ref: at('REF'), g: at('GENCODE'), dep: start('DEP'), fou: start('FOURNISSEUR'), lib: at('DESIGNATION'), pcb: at('PCB'), pa: start('PA HT') };
        const articles = [], seen = new Set(), rowOf = {};
        for (let i = h + 1; i < rows.length; i++) {
            const r = rows[i], lib = String(r[C.lib] ?? '').trim();
            if (!lib || norm(lib).startsWith('TOTAL')) continue;
            const g = C.g >= 0 && r[C.g] != null && String(r[C.g]).trim() !== '' ? String(r[C.g]).trim() : null;
            const ref = C.ref >= 0 && r[C.ref] != null && String(r[C.ref]).trim() !== '' ? String(r[C.ref]).trim() : null;
            if (!g && !ref) continue;
            let cle = g || 'CI' + ref; if (seen.has(cle)) cle += '#' + i; seen.add(cle);
            const pcb = parseInt(num(r[C.pcb])), pa = num(r[C.pa]);
            const dec = v => { const n = num(v); return isFinite(n) ? Math.round(n * 10000) / 10000 : null; };
            const pc = v => { const n = num(v); return isFinite(n) ? Math.round((Math.abs(n) <= 1 ? n * 100 : n) * 100) / 100 : null; };   // 0,35 (cellule en %) ou 35 -> 35
            articles.push({ cle, gencode: g, gencode_2026: null, code_interne: ref, designation: lib,
                dep: C.dep >= 0 && r[C.dep] ? String(r[C.dep]).trim().toUpperCase() : null, ub: C.ub >= 0 && r[C.ub] ? String(r[C.ub]).replace(/\s+/g, ' ').trim() : null,
                etat: null, colisage: pcb > 0 ? pcb : 1, pa_ht: isFinite(pa) ? pa : null, commentaire: null, ordre: i,
                fou_nom: C.fou >= 0 && r[C.fou] ? String(r[C.fou]).trim() : null,
                ...(C.pv >= 0 ? { pv: dec(r[C.pv]) } : {}), ...(C.mge >= 0 ? { mge: pc(r[C.mge]) } : {}),
                ...(C.pvp >= 0 ? { pv_promo: dec(r[C.pvp]) } : {}), ...(C.nmge >= 0 ? { mge_nette: pc(r[C.nmge]) } : {}) });
            rowOf[cle] = i;
        }
        return { sheet, articles, blocks: [], rows, rowOf, format: 'modele' };
    }
    return null;
}
/* Import d'une maquette par l'administrateur : modèle d'engagement (prioritaire) ou ancien format « RDC 2027 » */
async function parseMaquette(file) {
    const m = await parseModele(file); if (m) return m;
    try { return await parseRDC(file); }
    catch (e) { throw new Error('Fichier non reconnu. Colonnes attendues : UB, REF, GENCODE, DEP/BOMBE, FOURNISSEURS, DESIGNATION, PCB, PA HT (modèle MODELE_IMPORTATION_ENGAGEMENT.xlsx). ' + e.message); }
}
/* Modèle simple d'engagement : en-têtes GENCODE / CODE INTERNE / DESIGNATION / COLIS (une seule colonne COLIS) */
async function parseSimple(file) {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const order = [...wb.SheetNames].sort((a, b) => (norm(b) === 'ENGAGEMENT') - (norm(a) === 'ENGAGEMENT'));
    for (const sh of order) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sh], { header: 1, raw: true, defval: null });
        const h = rows.findIndex(r => r.some(c => norm(c) === 'COLIS') && r.some(c => ['GENCODE', 'CODE INTERNE', 'CODE ARTICLE'].includes(norm(c))));
        if (h < 0) continue;
        const hd = rows[h].map(norm), ci = n => hd.indexOf(n);
        const C = { g: ci('GENCODE'), ci: ci('CODE INTERNE') >= 0 ? ci('CODE INTERNE') : ci('CODE ARTICLE'), lib: hd.findIndex(x => x === 'DESIGNATION' || x.startsWith('LIBELLE')), colis: ci('COLIS') };
        const out = [];
        for (let i = h + 1; i < rows.length; i++) {
            const r = rows[i]; const g = C.g >= 0 ? r[C.g] : null, c = C.ci >= 0 ? r[C.ci] : null; if (g == null && c == null) continue;
            const raw = r[C.colis]; if (raw == null || raw === '') continue;
            out.push({ line: i + 1, g: g != null ? String(g).trim() : '', ci: c != null ? String(c).trim() : '', lib: C.lib >= 0 ? String(r[C.lib] ?? '') : '', raw, colis: Number(raw) });
        }
        return { simple: true, sheet: sh, rows: out };
    }
    return null;
}
function colisFromBlock(parsed, col) {
    const m = {};
    for (const a of parsed.articles) {
        const v = parseInt(parsed.rows[parsed.rowOf[a.cle]][col]);
        if (v > 0) m[a.cle] = v;
    }
    return m;
}
/* Trouve le bloc magasin dont le libellé correspond au nom du magasin (« TANGER MEDINA » ↔ « Marjane Tanger Médina ») */
function matchBlock(blocks, magasinNom) {
    const n = norm(magasinNom).replace('MARJANE ', '');
    const hit = blocks.filter(b => { const l = norm(b.label).replace('MARJANE ', ''); return l && (n.includes(l) || l.includes(n)); });
    return hit.length === 1 ? hit[0] : null;
}

const $ = id => document.getElementById(id);

/* Redimensionne une image (max 700 px) et la convertit en JPEG — utilisé par campagnes.js et images.js */
function resizeImg(file, max = 700) {
  return new Promise((ok, ko) => { const im = new Image(); im.onload = () => { const r = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas');
    c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    c.toBlob(b => b ? ok(b) : ko(new Error('Image illisible')), 'image/jpeg', .82); }; im.onerror = () => ko(new Error('Image illisible')); im.src = URL.createObjectURL(file); });
}

/* ===== Transfert d'un engagement de campagne vers le module Budgets (sql/migrations/14_transfert_budget.sql) ===== */
async function choisirRayon() {
    const { data, error } = await db.from('rayons').select('id,code,libelle').order('libelle');
    if (error) { toast(humanError(error, 'rayons'), 'err'); return null; }
    if (!data?.length) { toast('Aucun rayon disponible (voir « Régions & rayons »)', 'err'); return null; }
    return new Promise(res => {
        const bg = document.createElement('div'); bg.className = 'modal-bg on';
        bg.innerHTML = `<div class="modal"><h3>Rayon pour le Budget</h3>
          <p class="muted">L'engagement validé sera aussi transmis au module Budgets (soumis pour validation).</p>
          <label class="f">Rayon</label><select id="mr-sel" style="width:100%"><option value="">— Choisir un rayon —</option>
          ${data.map(r => `<option value="${esc(String(r.id))}">${esc(r.libelle || r.code)}</option>`).join('')}</select>
          <div class="row" style="margin:14px 0 0"><button class="btn ghost" id="mr-no">Annuler</button><button class="btn" id="mr-ok">Continuer</button></div></div>`;
        document.body.appendChild(bg);
        const close = v => { bg.remove(); res(v); };
        bg.querySelector('#mr-no').onclick = () => close(null);
        bg.querySelector('#mr-ok').onclick = () => { const v = bg.querySelector('#mr-sel').value; if (!v) return toast('Choisissez un rayon', 'err'); close(v); };
    });
}

async function transfererVersBudget(engId, rayonId) {
    const { data, error } = await db.rpc('transferer_engagement_budget', { p_engagement_id: engId, p_rayon_id: rayonId == null ? null : String(rayonId) });
    if (error) {
        if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || ''))
            toast('Transfert Budget indisponible : script sql/migrations/14_transfert_budget.sql non installé. L\'engagement reste validé dans la campagne.', 'err');
        else toast('Transfert vers le Budget impossible : ' + humanError(error, 'transfert budget'), 'err');
        return false;
    }
    const n = parseInt(data, 10);
    toast(n > 1 ? `Transféré au Budget : ${n} engagements (un par fournisseur), soumis pour validation` : 'Engagement transféré au Budget (soumis pour validation)', 'ok'); return true;
}

/* ===== Partage des images entre campagnes (sql/migrations/15_propager_images.sql) : renvoie le nombre d'articles mis à jour, ou null si indisponible ===== */
async function propagerImages(campId, sens, remplacer) {
    const { data, error } = await db.rpc('propager_images', { p_campagne_id: campId, p_sens: sens, p_remplacer: !!remplacer });
    if (error) {
        if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) { console.warn('sql/migrations/15_propager_images.sql non installé'); return null; }
        toast('Partage des images impossible : ' + humanError(error, 'propager images'), 'err'); return null;
    }
    return data || 0;
}

/* T3.5 — recherche plein texte : tous les mots saisis doivent être présents (ordre libre, sans accents ni casse) */
const matchAll = (hay, q) => { const t = norm(q).split(' ').filter(Boolean); if (!t.length) return true; const h = norm(hay); return t.every(w => h.includes(w)); };
