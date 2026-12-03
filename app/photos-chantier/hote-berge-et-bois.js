/*
 * Berge & Bois — branchement du module Photos chantier (socle)
 * ------------------------------------------------------------------
 *  - Onglet « Photos WhatsApp » (groupe Photos) : la photothèque chantier
 *    partagée, filtrée sur le chantier ouvert (PROJ.nom).
 *  - Liste commune des chantiers : les projets enregistrés de Berge & Bois.
 *  - Chaque nouvelle photo WhatsApp est aussi ajoutée à la photothèque de
 *    Berge & Bois (onglet Photothèque), avec date, auteur, légende et étape.
 */
(function () {
  'use strict';
  var PC = window.PhotosChantier;
  if (!PC) return;

  /* Étapes du socle → étapes de la photothèque Berge & Bois */
  var ETAPE_BB = {'Avant travaux': 'Avant travaux', 'Terrassement': 'Terrassement', 'Pose': 'Pose', 'Finition': 'Finitions', 'Réception': 'Après travaux'};

  function nomsDesProjets() {
    var noms = [];
    try { noms = Object.keys(lsGet(LS_PROJ) || {}); } catch (e) { /* rien */ }
    try { if (PROJ && PROJ.nom) noms.push(PROJ.nom); } catch (e) { /* rien */ }
    return noms.filter(function (n) { return n && n !== 'Sans nom'; });
  }
  function accent() {
    try { return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2B6649'; } catch (e) { return '#2B6649'; }
  }

  /* Photo WhatsApp → photothèque Berge & Bois (IndexedDB « structubois-photos ») */
  function versPhotothequeBB(p, data, chantier) {
    if (p.type !== 'photo' || typeof PT === 'undefined' || typeof ptPut !== 'function') return Promise.resolve();
    if (PT.list.some(function (x) { return x.pcId === p.id; })) return Promise.resolve();
    var f = new Blob([data], {type: /\.png$/i.test(p.nomOrigine) ? 'image/png' : 'image/jpeg'});
    var ts = Date.parse(p.date) || Date.now();
    var rec = {id: 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nom: p.nomOrigine, taille: p.taille,
      chantier: chantier ? chantier.nom : (PROJ.nom || 'Chantier'), modId: '', modNom: '', lieu: '', etape: ETAPE_BB[p.etape] || '',
      note: [p.legende, p.auteur ? '(' + p.auteur + ', WhatsApp)' : '(WhatsApp)'].filter(Boolean).join(' '),
      ts: ts, imp: Date.now(), th: '', im: '', hash: '', flou: null, w: 0, h: 0, lat: null, lon: null, pcId: p.id, source: 'WhatsApp'};
    return createImageBitmap(f, {imageOrientation: 'from-image'}).then(function (bmp) {
      rec.w = bmp.width; rec.h = bmp.height; rec.th = ptCanvas(bmp, 360, 0.72); rec.im = ptCanvas(bmp, 1400, 0.78);
      rec.hash = ptDHash(bmp); rec.flou = Math.round(ptFlou(bmp)); if (bmp.close) bmp.close();
    }).catch(function () { rec.noimg = true; }).then(function () {
      if (rec.hash && PT.list.some(function (x) { return x.hash && ptHamming(x.hash, rec.hash) <= 2; })) return;   // déjà là (même photo prise ailleurs)
      PT.list.push(rec);
      return ptPut(rec);
    }).then(function () {
      if (typeof TAB !== 'undefined' && TAB === 'phototheque' && typeof renderPhototheque === 'function') renderPhototheque();
    });
  }

  PC.config({
    logiciel: 'Berge & Bois',
    couleur: accent(),
    bouton: false,                       // l'onglet « Photos WhatsApp » remplace le bouton flottant
    chantiers: nomsDesProjets,
    chantierActif: function () { try { return PROJ.nom || ''; } catch (e) { return ''; } },
    surNouvellePhoto: versPhotothequeBB,
    surRappels: function (n) {
      document.querySelectorAll('[data-tab="whatsapp"],.stab[data-t="whatsapp"]').forEach(function (b) {
        b.textContent = 'Photos WhatsApp' + (n ? ' (' + n + ' à exporter)' : '');
      });
    }
  });

  var section = document.getElementById('tab-whatsapp');
  var monte = false;
  function afficher() {
    if (!section || section.hidden) return;
    if (!monte) { monte = true; PC.monter(section); }
    else PC.ouvrir({conteneur: section});
  }
  /* L'onglet devient visible → on (re)dessine, sur le chantier ouvert */
  if (section) new MutationObserver(afficher).observe(section, {attributes: true, attributeFilter: ['hidden']});
  PC.demarrer();
})();
