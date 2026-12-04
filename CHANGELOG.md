# Changelog — File Engagement (module Campagnes)

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) · versionnage sémantique.

## [2.1.0] — 2026-12-04
### Phase 0 — Préparation
- Ajout des icônes PWA manquantes `icon-192.png` et `icon-512.png` (référencées par `manifest.json`).
- Vérification de la configuration : `config.template.js` ne contient aucune clé ; `config.js` ne contient que la clé publiable `sb_publishable_…` (aucune clé `service_role`).

### Phase 1 — Stabilisation & dette technique
- T1.1 : JavaScript de `engagement.html` extrait vers `js/engagement.js`.
- T1.2 : JavaScript de `campagnes.html` extrait vers `js/campagnes.js`.
- T1.3 : JavaScript de `consolide.html` extrait vers `js/consolide.js`.
- T1.4 : JavaScript de `images.html` et `referentiels.html` extrait vers `js/images.js` et `js/referentiels.js`.
- T1.5 : dossier `js/` créé ; ordre de chargement uniforme (supabase-js → librairies → `config.js` → `campagne-common.js` → `js/<page>.js`).
- T1.6 : `resizeImg()` (dupliquée dans campagnes et images) et le raccourci `$` déplacés dans `campagne-common.js`.
- Service worker : cache `file-engagement-v5`, nouveaux fichiers ajoutés à la liste de pré-cache.

### Inchangé (volontairement)
- Aucune modification SQL, triggers (`trg_engagement_verrou`, `trg_ligne_verrou`) ni politiques RLS.
- Aucun changement fonctionnel : comportement identique à la 2.0.0.

## [2.0.0]
- Version initiale du module Campagnes (campagnes, engagement, consolidé, images, référentiels).
