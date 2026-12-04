/* Socle 2.0.1 — didail84/socle — fichier assemblé, ne pas modifier : changer app/socle/*.js puis « node construire.js » */
/* ===== noyau.js ===== */
/*
 * Socle 2.0 — noyau commun (didail84/socle)
 * ------------------------------------------------------------------
 * Chargé en premier. Les autres modules (sauvegarde.js, historique.js…)
 * s'y accrochent. Fonctionne dans l'appli installée, la page Claude
 * et sous Node (banc d'essai).
 *
 * Dans un logiciel :
 *   Socle.init({logiciel:'Berge & Bois', version:'1.3.0', suite:'chantier',
 *               cles:['sb_projets','sb_reglages'], depot:'didail84/berge-et-bois'});
 */
(function (racine) {
  'use strict';

  var SUITES = {
    chantier: {nom: 'Chantier', couleur: '#1F7A52'},
    trail: {nom: 'Trail', couleur: '#C2571A'},
    famille: {nom: 'Famille', couleur: '#2C5DA8'},
    savoirs: {nom: 'Savoirs', couleur: '#6A45A8'}
  };

  var S = racine.Socle || {};
  S.version = '2.0.1';
  S.SUITES = SUITES;
  S.conf = S.conf || {logiciel: 'Logiciel', version: '0.0.0', suite: 'chantier', cles: [], prefixe: '', depot: '', pont: null};
  S.aDom = typeof document !== 'undefined' && typeof window !== 'undefined';

  /* ---------- Stockage (localStorage, ou mémoire sous Node) ---------- */
  var memoire = {};
  var ls = null;
  try { ls = racine.localStorage || null; if (ls) { ls.setItem('__socle', '1'); ls.removeItem('__socle'); } } catch (e) { ls = null; }
  var brut = {
    get: function (k) { return ls ? ls.getItem(k) : (k in memoire ? memoire[k] : null); },
    set: function (k, v) { if (ls) S._setItemOrig ? S._setItemOrig.call(ls, k, v) : ls.setItem(k, v); else memoire[k] = String(v); },
    del: function (k) { if (ls) ls.removeItem(k); else delete memoire[k]; },
    cles: function () {
      if (!ls) return Object.keys(memoire);
      var t = []; for (var i = 0; i < ls.length; i++) t.push(ls.key(i)); return t;
    }
  };
  S.brut = brut;
  S.stock = {
    lire: function (cle, defaut) {
      try { var v = brut.get('socle:' + cle); return v == null ? defaut : JSON.parse(v); } catch (e) { return defaut; }
    },
    ecrire: function (cle, val) {
      try { brut.set('socle:' + cle, JSON.stringify(val)); return true; } catch (e) { S.emettre('stockage-plein', {cle: cle}); return false; }
    },
    effacer: function (cle) { brut.del('socle:' + cle); }
  };
  /* Remplace le stockage mémoire (tests) */
  S._reinitMemoire = function () { memoire = {}; };

  /* ---------- Événements ---------- */
  var abonnes = {};
  S.sur = function (nom, fn) { (abonnes[nom] = abonnes[nom] || []).push(fn); return function () { abonnes[nom] = (abonnes[nom] || []).filter(function (f) { return f !== fn; }); }; };
  S.emettre = function (nom, donnees) {
    (abonnes[nom] || []).slice().forEach(function (fn) { try { fn(donnees); } catch (e) { if (S.plantages) S.plantages.noter(e, 'événement ' + nom); } });
  };

  /* ---------- Utilitaires ---------- */
  S.u = {
    id: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
    maintenant: function () { return new Date().toISOString(); },
    jour: function (d) { return (d ? new Date(d) : new Date()).toISOString().slice(0, 10); },
    esc: function (s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; });
    },
    /* minuscules, sans accents ni ponctuation : « Étang d'Apt » → « etang d apt » */
    norm: function (s) {
      return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    },
    copie: function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); },
    taille: function (str) { return str ? str.length * 2 : 0; },
    dateFr: function (iso) {
      try { return new Date(iso).toLocaleString('fr-FR', {dateStyle: 'short', timeStyle: 'short'}); } catch (e) { return iso; }
    }
  };

  /* Clés de données du logiciel (celles qu'on sauvegarde / historise) */
  S.estCleDonnees = function (k) {
    if (!k || k.indexOf('socle:') === 0 || k.indexOf('qualite-') === 0) return false;
    if (S.conf.cles && S.conf.cles.indexOf(k) >= 0) return true;
    return !!(S.conf.prefixe && k.indexOf(S.conf.prefixe) === 0);
  };
  S.clesDonnees = function () { return brut.cles().filter(S.estCleDonnees).sort(); };

  /* ---------- Raccourcis clavier ---------- */
  S.raccourcis = [];
  S.raccourci = function (combo, libelle, action) {
    S.raccourcis = S.raccourcis.filter(function (r) { return r.combo !== combo; });
    S.raccourcis.push({combo: combo, libelle: libelle, action: action});
  };
  S.comboDe = function (ev) {
    var t = [];
    if (ev.ctrlKey || ev.metaKey) t.push('Ctrl');
    if (ev.shiftKey) t.push('Maj');
    if (ev.altKey) t.push('Alt');
    var k = ev.key && ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    t.push(k);
    return t.join('+');
  };

  /* ---------- Interface : petits composants partagés ---------- */
  S.ui = S.ui || {};
  S.ui.el = function (html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  /* Panneau latéral droit (même place que le panneau de détail) */
  S.ui.panneau = function (titre, contenuHtml, opts) {
    opts = opts || {};
    S.ui.fermerPanneau();
    var p = S.ui.el('<aside class="sc-panneau" role="dialog" aria-label="' + S.u.esc(titre) + '">' +
      '<header><h2>' + S.u.esc(titre) + '</h2><button class="sc-x" title="Fermer (Échap)">✕</button></header>' +
      '<div class="sc-corps"></div></aside>');
    p.querySelector('.sc-corps').innerHTML = contenuHtml;
    p.querySelector('.sc-x').onclick = S.ui.fermerPanneau;
    document.body.appendChild(p);
    if (opts.apres) opts.apres(p);
    return p;
  };
  S.ui.fermerPanneau = function () { var a = document.querySelector('.sc-panneau'); if (a) a.remove(); };
  S.ui.confirmer = function (message, ok) {
    var f = S.ui.el('<div class="sc-voile"><div class="sc-boite"><p></p><div class="sc-actions">' +
      '<button class="sc-btn">Annuler</button><button class="sc-btn sc-prim">Confirmer</button></div></div></div>');
    f.querySelector('p').textContent = message;
    var b = f.querySelectorAll('button');
    b[0].onclick = function () { f.remove(); };
    b[1].onclick = function () { f.remove(); ok(); };
    document.body.appendChild(f);
    b[1].focus();
  };

  /* ---------- Démarrage ---------- */
  S.init = function (conf) {
    Object.keys(conf || {}).forEach(function (k) { S.conf[k] = conf[k]; });
    var suite = SUITES[S.conf.suite] || SUITES.chantier;
    S.conf.couleur = S.conf.couleur || suite.couleur;
    if (!S.conf.pont && S.aDom) {
      /* pont Electron exposé par preload.js (voir electron/preload-socle.js) */
      S.conf.pont = racine.socleDisque || null;
    }
    S._debut = S._debut || Date.now();
    var modules = ['plantages', 'traduction', 'accessibilite', 'profils', 'securite', 'historique', 'corbeille',
      'sauvegarde', 'horsligne', 'notifications', 'recherche', 'favoris', 'usage', 'badges', 'aide', 'ia', 'base', 'demo', 'perf', 'voix'];
    modules.forEach(function (m) {
      if (S[m] && typeof S[m]._init === 'function') {
        try { S[m]._init(); } catch (e) { if (S.plantages) S.plantages.noter(e, 'démarrage ' + m); }
      }
    });
    if (S.aDom) {
      document.documentElement.style.setProperty('--sc-accent', S.conf.couleur);
      document.addEventListener('keydown', function (ev) {
        var c = S.comboDe(ev);
        for (var i = 0; i < S.raccourcis.length; i++) {
          if (S.raccourcis[i].combo === c) { ev.preventDefault(); S.raccourcis[i].action(ev); return; }
        }
        if (ev.key === 'Escape') S.ui.fermerPanneau();
      });
    }
    S.pret = true;
    S.emettre('pret', S.conf);
    if (S.perf) S.perf.marquer('socle prêt');
    return S;
  };

  racine.Socle = S;
  if (typeof module !== 'undefined' && module.exports) module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== historique.js ===== */
/*
 * Socle 2.0 — Historique des modifications, annuler/rétablir, corbeille 30 jours.
 * Points 16 et 17.
 *
 * Sans rien changer au logiciel : chaque écriture d'une clé de données
 * (localStorage) est notée automatiquement (qui, quand, avant/après).
 * Ctrl+Z annule, Ctrl+Maj+Z rétablit (hors champs de saisie).
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var MAX = 100;           /* étapes d'annulation gardées */
  var MAX_JOURNAL = 500;   /* lignes du journal */
  var JOURS_CORBEILLE = 30;

  var H = {pile: [], refaire: [], _enCours: false};

  function profil() { return S.profils && S.profils.actif() ? S.profils.actif().nom : ''; }

  H.noter = function (cle, avant, apres, libelle) {
    if (H._enCours || avant === apres) return;
    var e = {id: S.u.id(), cle: cle, avant: avant, apres: apres, quand: S.u.maintenant(), qui: profil(), libelle: libelle || ''};
    H.pile.push(e);
    if (H.pile.length > MAX) H.pile.shift();
    H.refaire = [];
    var j = S.stock.lire('journal', []);
    j.unshift({cle: cle, quand: e.quand, qui: e.qui, libelle: e.libelle, taille: apres == null ? 0 : apres.length});
    if (j.length > MAX_JOURNAL) j.length = MAX_JOURNAL;
    S.stock.ecrire('journal', j);
    S.emettre('modification', e);
  };

  function appliquer(cle, valeur) {
    H._enCours = true;
    try { if (valeur == null) S.brut.del(cle); else S.brut.set(cle, valeur); } finally { H._enCours = false; }
    S.emettre('donnees-restaurees', {cle: cle});
    if (typeof S.conf.recharger === 'function') S.conf.recharger(cle);
  }

  H.annuler = function () {
    var e = H.pile.pop(); if (!e) return false;
    appliquer(e.cle, e.avant); H.refaire.push(e);
    if (S.notifications) S.notifications.toast('Annulé' + (e.libelle ? ' : ' + e.libelle : ''), 'info');
    return true;
  };
  H.retablir = function () {
    var e = H.refaire.pop(); if (!e) return false;
    appliquer(e.cle, e.apres); H.pile.push(e);
    if (S.notifications) S.notifications.toast('Rétabli', 'info');
    return true;
  };
  H.journal = function () { return S.stock.lire('journal', []); };

  /* Surveillance automatique de localStorage.setItem / removeItem */
  H._init = function () {
    var ls = null; try { ls = racine.localStorage; } catch (e) { /* rien */ }
    if (ls && !S._setItemOrig) {
      var proto = Object.getPrototypeOf(ls);
      var setO = proto.setItem, delO = proto.removeItem;
      S._setItemOrig = setO;
      proto.setItem = function (k, v) {
        if (this === ls && !H._enCours && S.estCleDonnees(k)) {
          var avant = ls.getItem(k); setO.call(this, k, v);
          H.noter(k, avant, String(v));
          return;
        }
        return setO.call(this, k, v);
      };
      proto.removeItem = function (k) {
        if (this === ls && !H._enCours && S.estCleDonnees(k)) {
          var avant = ls.getItem(k); delO.call(this, k); H.noter(k, avant, null, 'suppression'); return;
        }
        return delO.call(this, k);
      };
    }
    S.raccourci('Ctrl+Z', 'Annuler la dernière modification', function (ev) { if (!champ(ev)) H.annuler(); else document.execCommand && document.execCommand('undo'); });
    S.raccourci('Ctrl+Maj+Z', 'Rétablir', function (ev) { if (!champ(ev)) H.retablir(); });
  };
  function champ(ev) { var t = ev && ev.target; return t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || (t && t.isContentEditable); }

  /* ---------- Corbeille ---------- */
  var C = {};
  C.jeter = function (type, objet, libelle, restaurer) {
    var l = S.stock.lire('corbeille', []);
    var e = {id: S.u.id(), type: type, objet: objet, libelle: libelle || type, quand: S.u.maintenant(), qui: profil()};
    l.unshift(e);
    S.stock.ecrire('corbeille', l);
    if (restaurer) C._restaurateurs[type] = restaurer;
    if (S.notifications) S.notifications.toast('« ' + e.libelle + ' » mis à la corbeille (30 jours)', 'info', {action: 'Annuler', fn: function () { C.restaurer(e.id); }});
    return e.id;
  };
  C._restaurateurs = {};
  C.quandRestaurer = function (type, fn) { C._restaurateurs[type] = fn; };
  C.liste = function () { return S.stock.lire('corbeille', []); };
  C.restaurer = function (id) {
    var l = C.liste(), i = l.findIndex(function (x) { return x.id === id; });
    if (i < 0) return null;
    var e = l.splice(i, 1)[0];
    S.stock.ecrire('corbeille', l);
    var fn = C._restaurateurs[e.type];
    if (fn) fn(e.objet);
    S.emettre('corbeille-restauree', e);
    return e.objet;
  };
  C.vider = function () { S.stock.ecrire('corbeille', []); };
  C.purger = function (maintenant) {
    var lim = (maintenant || Date.now()) - JOURS_CORBEILLE * 864e5;
    var l = C.liste(), gardes = l.filter(function (x) { return Date.parse(x.quand) >= lim; });
    S.stock.ecrire('corbeille', gardes);
    return l.length - gardes.length;
  };
  C._init = function () { C.purger(); };

  S.historique = H;
  S.corbeille = C;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== securite.js ===== */
/*
 * Socle 2.0 — Sécurité : code de verrouillage, verrouillage automatique,
 * chiffrement AES-GCM des sauvegardes et données sensibles. Point 11.
 * (Touch ID n'existe pas sur le MacBook Pro 2011 : code à 4-8 chiffres.)
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var sub = (racine.crypto && racine.crypto.subtle) || null;
  var ITER = 150000;
  var enc = new TextEncoder(), dec = new TextDecoder();

  function b64(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return (typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(s, 'binary').toString('base64'));
  }
  function deb64(t) {
    var s = typeof atob !== 'undefined' ? atob(t) : Buffer.from(t, 'base64').toString('binary');
    var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b;
  }
  function alea(n) { var b = new Uint8Array(n); racine.crypto.getRandomValues(b); return b; }

  async function cle(motDePasse, sel) {
    var base = await sub.importKey('raw', enc.encode(motDePasse), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
    return sub.deriveKey({name: 'PBKDF2', salt: sel, iterations: ITER, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
  }
  async function empreinte(code, sel) {
    var base = await sub.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    return b64(await sub.deriveBits({name: 'PBKDF2', salt: sel, iterations: ITER, hash: 'SHA-256'}, base, 256));
  }

  var X = {disponible: !!sub};

  /* Chiffre un texte → objet JSON {chiffre:true, sel, iv, donnees} */
  X.chiffrer = async function (texte, motDePasse) {
    var sel = alea(16), iv = alea(12);
    var k = await cle(motDePasse, sel);
    var c = await sub.encrypt({name: 'AES-GCM', iv: iv}, k, enc.encode(texte));
    return {chiffre: true, algo: 'AES-GCM-256/PBKDF2', sel: b64(sel), iv: b64(iv), donnees: b64(c)};
  };
  X.dechiffrer = async function (paquet, motDePasse) {
    var k = await cle(motDePasse, deb64(paquet.sel));
    try {
      var t = await sub.decrypt({name: 'AES-GCM', iv: deb64(paquet.iv)}, k, deb64(paquet.donnees));
      return dec.decode(t);
    } catch (e) { throw new Error('Mot de passe incorrect ou fichier abîmé'); }
  };

  /* ---------- Code de verrouillage ---------- */
  X.aUnCode = function () { return !!S.stock.lire('verrou', null); };
  X.definirCode = async function (code) {
    if (!/^\d{4,8}$/.test(String(code))) throw new Error('Le code doit faire 4 à 8 chiffres');
    var sel = alea(16);
    S.stock.ecrire('verrou', {sel: b64(sel), h: await empreinte(String(code), sel), minutes: (S.stock.lire('verrou', {}) || {}).minutes || 10});
  };
  X.retirerCode = function () { S.stock.effacer('verrou'); };
  X.verifier = async function (code) {
    var v = S.stock.lire('verrou', null); if (!v) return true;
    return (await empreinte(String(code), deb64(v.sel))) === v.h;
  };
  X.delai = function (minutes) { var v = S.stock.lire('verrou', null); if (v) { v.minutes = minutes; S.stock.ecrire('verrou', v); } };

  X.verrouiller = function () {
    if (!S.aDom || !X.aUnCode() || document.querySelector('.sc-verrou')) return;
    var f = S.ui.el('<div class="sc-verrou"><div class="sc-boite"><div class="sc-cadenas">🔒</div><h2></h2>' +
      '<input type="password" inputmode="numeric" maxlength="8" placeholder="Code" autocomplete="off">' +
      '<p class="sc-err"></p><button class="sc-btn sc-prim">Déverrouiller</button></div></div>');
    f.querySelector('h2').textContent = S.conf.logiciel;
    var inp = f.querySelector('input'), err = f.querySelector('.sc-err');
    async function ok() {
      if (await X.verifier(inp.value)) { f.remove(); S.emettre('deverrouille'); }
      else { err.textContent = 'Code incorrect'; inp.value = ''; inp.focus(); }
    }
    f.querySelector('button').onclick = ok;
    inp.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
    document.body.appendChild(f); inp.focus();
  };

  X._init = function () {
    if (!S.aDom) return;
    if (X.aUnCode()) X.verrouiller();
    var dernier = Date.now();
    ['mousemove', 'keydown', 'click', 'touchstart'].forEach(function (t) { document.addEventListener(t, function () { dernier = Date.now(); }, {passive: true}); });
    setInterval(function () {
      var v = S.stock.lire('verrou', null);
      if (v && v.minutes && Date.now() - dernier > v.minutes * 60000) X.verrouiller();
    }, 30000);
    S.raccourci('Ctrl+Maj+L', 'Verrouiller', X.verrouiller);
  };

  S.securite = X;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== sauvegarde.js ===== */
/*
 * Socle 2.0 — Sauvegarde automatique et restauration en un clic. Point 1 (+ 12, 57).
 *
 *  - une copie par jour (14 jours gardés), une toutes les 30 min s'il y a eu
 *    des modifications (10 gardées), une avant chaque mise à jour (5 gardées),
 *    les copies manuelles (20 gardées) ;
 *  - dans l'appli installée : fichiers dans Documents/Didail/Sauvegardes/<logiciel>,
 *    plus une copie dans un 2e dossier au choix (NAS, Google Drive…) ;
 *  - dans la page Claude : copies dans le navigateur (les 5 dernières) ;
 *  - export / import d'un fichier JSON (format ouvert), chiffré si on donne un mot de passe ;
 *  - avant de restaurer, l'état actuel est lui-même sauvegardé (on peut revenir en arrière).
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var GARDER = {jour: 14, auto: 10, 'avant-maj': 5, manuelle: 20, 'avant-restauration': 5, import: 5};
  var FORMAT = 'didail-sauvegarde';

  var B = {_modifie: false};

  /* ---------- Où écrire ---------- */
  function pont() { return S.conf.pont; }
  var navigateur = {
    lister: async function () { return S.stock.lire('instantanes', []).map(function (x) { return x.meta; }); },
    ecrire: async function (meta, texte) {
      var l = S.stock.lire('instantanes', []);
      l.unshift({meta: meta, texte: texte});
      while (l.length > 5) l.pop();
      while (l.length && !S.stock.ecrire('instantanes', l)) l.pop(); /* stockage plein : on garde moins */
    },
    lire: async function (id) { var x = S.stock.lire('instantanes', []).find(function (y) { return y.meta.id === id; }); return x ? x.texte : null; },
    supprimer: async function (id) { S.stock.ecrire('instantanes', S.stock.lire('instantanes', []).filter(function (y) { return y.meta.id !== id; })); }
  };
  var disque = {
    lister: async function () { return (await pont().listerSauvegardes(S.conf.logiciel)) || []; },
    ecrire: async function (meta, texte) {
      await pont().ecrireSauvegarde(S.conf.logiciel, meta.fichier, texte, JSON.stringify(meta));
      var dossier2 = S.stock.lire('sauvegarde-dossier2', '');
      if (dossier2 && pont().copierVers) {
        try { await pont().copierVers(dossier2, S.conf.logiciel, meta.fichier, texte); }
        catch (e) { if (S.notifications) S.notifications.ajouter('Copie de sauvegarde impossible vers ' + dossier2, 'warn'); }
      }
    },
    lire: async function (id) { return pont().lireSauvegarde(S.conf.logiciel, id); },
    supprimer: async function (id) { return pont().supprimerSauvegarde(S.conf.logiciel, id); }
  };
  function cible() { return pont() && pont().ecrireSauvegarde ? disque : navigateur; }
  B._cible = cible;

  /* ---------- Instantané ---------- */
  B.instantane = function (raison) {
    var donnees = {};
    S.clesDonnees().forEach(function (k) { donnees[k] = S.brut.get(k); });
    var d = new Date();
    var id = d.toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-' + (raison || 'manuelle');
    return {
      format: FORMAT, socle: S.version,
      meta: {id: id, fichier: id + '.json', logiciel: S.conf.logiciel, version: S.conf.version, raison: raison || 'manuelle',
        date: d.toISOString(), cles: Object.keys(donnees).length, profil: S.profils && S.profils.actif() ? S.profils.actif().nom : ''},
      donnees: donnees
    };
  };

  B.sauvegarder = async function (raison) {
    var inst = B.instantane(raison);
    var texte = JSON.stringify(inst);
    inst.meta.taille = texte.length;
    await cible().ecrire(inst.meta, texte);
    B._modifie = false;
    S.stock.ecrire('derniere-sauvegarde', inst.meta);
    await B.rotation();
    S.emettre('sauvegarde', inst.meta);
    return inst.meta;
  };

  B.liste = async function () {
    var l = await cible().lister();
    return l.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  };

  B.rotation = async function () {
    var l = await B.liste(), comptes = {};
    for (var i = 0; i < l.length; i++) {
      var r = l[i].raison; comptes[r] = (comptes[r] || 0) + 1;
      if (comptes[r] > (GARDER[r] || 10)) await cible().supprimer(l[i].id);
    }
  };

  /* Remet les données d'un instantané (texte JSON) */
  B._appliquer = function (inst) {
    if (!inst || inst.format !== FORMAT || !inst.donnees) throw new Error('Ce fichier n’est pas une sauvegarde reconnue');
    if (inst.meta && inst.meta.logiciel && inst.meta.logiciel !== S.conf.logiciel)
      throw new Error('Cette sauvegarde vient de « ' + inst.meta.logiciel + ' », pas de « ' + S.conf.logiciel + ' »');
    var H = S.historique; if (H) H._enCours = true;
    try {
      S.clesDonnees().forEach(function (k) { if (!(k in inst.donnees)) S.brut.del(k); });
      Object.keys(inst.donnees).forEach(function (k) { if (inst.donnees[k] != null) S.brut.set(k, inst.donnees[k]); });
    } finally { if (H) H._enCours = false; }
    if (inst.meta && inst.meta.version && inst.meta.version !== S.conf.version)
      S.emettre('migration', {de: inst.meta.version, vers: S.conf.version, source: 'restauration'});
    S.emettre('donnees-restaurees', {sauvegarde: inst.meta});
  };

  B.restaurer = async function (id) {
    var texte = await cible().lire(id);
    if (!texte) throw new Error('Sauvegarde introuvable');
    await B.sauvegarder('avant-restauration');
    B._appliquer(JSON.parse(texte));
    if (typeof S.conf.recharger === 'function') S.conf.recharger(); else if (S.aDom) racine.location.reload();
    return true;
  };

  /* ---------- Fichier à emporter (format ouvert) ---------- */
  B.exporterTexte = async function (motDePasse) {
    var inst = B.instantane('export');
    if (motDePasse) {
      var p = await S.securite.chiffrer(JSON.stringify(inst), motDePasse);
      p.format = FORMAT; p.meta = inst.meta;
      return JSON.stringify(p);
    }
    return JSON.stringify(inst, null, 1);
  };
  B.importerTexte = async function (texte, motDePasse) {
    var o = JSON.parse(texte);
    if (o.chiffre) {
      if (!motDePasse) { var e = new Error('Fichier chiffré : mot de passe nécessaire'); e.motDePasse = true; throw e; }
      o = JSON.parse(await S.securite.dechiffrer(o, motDePasse));
    }
    await B.sauvegarder('avant-restauration');
    B._appliquer(o);
    return o.meta;
  };
  B.exporterFichier = async function (motDePasse) {
    var t = await B.exporterTexte(motDePasse);
    var nom = S.conf.logiciel.replace(/[^\w-]+/g, '_') + '-sauvegarde-' + S.u.jour() + (motDePasse ? '-chiffree' : '') + '.json';
    if (S.exports) S.exports.telecharger(nom, t, 'application/json');
    return nom;
  };

  /* ---------- Automatique ---------- */
  B.automatique = async function () {
    var d = S.stock.lire('derniere-sauvegarde', null);
    var derniereVersion = S.stock.lire('version-lancee', null);
    if (derniereVersion && derniereVersion !== S.conf.version && S.clesDonnees().length) {
      await B.sauvegarder('avant-maj');
      S.emettre('migration', {de: derniereVersion, vers: S.conf.version, source: 'mise à jour'});
    }
    S.stock.ecrire('version-lancee', S.conf.version);
    var l = await B.liste();
    var aujourdHui = S.u.jour();
    if (S.clesDonnees().length && !l.some(function (x) { return x.raison === 'jour' && x.date.slice(0, 10) === aujourdHui; }))
      await B.sauvegarder('jour');
    return d;
  };

  B._init = function () {
    S.sur('modification', function () { B._modifie = true; });
    if (!S.aDom) return;
    setTimeout(function () { B.automatique().catch(function (e) { S.plantages && S.plantages.noter(e, 'sauvegarde auto'); }); }, 3000);
    setInterval(function () { if (B._modifie) B.sauvegarder('auto').catch(function () {}); }, 30 * 60000);
    racine.addEventListener('beforeunload', function () { if (B._modifie && cible() === navigateur) { try { B.sauvegarder('auto'); } catch (e) { /* rien */ } } });
    S.raccourci('Ctrl+Maj+S', 'Sauvegarder maintenant', function () {
      B.sauvegarder('manuelle').then(function () { S.notifications && S.notifications.toast('Sauvegarde faite', 'ok'); });
    });
  };

  S.sauvegarde = B;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== notifications.js ===== */
/*
 * Socle 2.0 — Notifications discrètes, centre de notifications unique,
 * alertes du jour pour le tableau d'accueil. Points 13 et 50.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var MAX = 200;
  var N = {_sources: []};

  /* Petite notification qui disparaît seule (remplace les fenêtres d'alerte) */
  N.toast = function (message, type, action) {
    if (!S.aDom) return;
    var zone = document.querySelector('.sc-toasts') || document.body.appendChild(S.ui.el('<div class="sc-toasts" aria-live="polite"></div>'));
    var t = S.ui.el('<div class="sc-toast sc-' + (type || 'info') + '"><span></span></div>');
    t.querySelector('span').textContent = message;
    if (action) {
      var b = S.ui.el('<button class="sc-lien"></button>'); b.textContent = action.action;
      b.onclick = function () { action.fn(); t.remove(); }; t.appendChild(b);
    }
    zone.appendChild(t);
    setTimeout(function () { t.classList.add('sc-sort'); setTimeout(function () { t.remove(); }, 400); }, action ? 7000 : 3500);
  };

  /* Centre : notifications gardées (lues / non lues) */
  N.ajouter = function (message, type, lien) {
    var l = S.stock.lire('notifs', []);
    var n = {id: S.u.id(), message: message, type: type || 'info', quand: S.u.maintenant(), lu: false, lien: lien || null, logiciel: S.conf.logiciel};
    l.unshift(n); if (l.length > MAX) l.length = MAX;
    S.stock.ecrire('notifs', l);
    S.emettre('notification', n);
    N._badge();
    if (S.conf.pont && S.conf.pont.notifier && (type === 'warn' || type === 'bad')) S.conf.pont.notifier(S.conf.logiciel, message);
    return n;
  };
  N.liste = function () { return S.stock.lire('notifs', []); };
  N.nonLues = function () { return N.liste().filter(function (n) { return !n.lu; }).length; };
  N.toutLu = function () { S.stock.ecrire('notifs', N.liste().map(function (n) { n.lu = true; return n; })); N._badge(); };
  N._badge = function () {
    if (!S.aDom) return;
    var b = document.querySelector('.sc-cloche-n'); if (!b) return;
    var k = N.nonLues(); b.textContent = k > 99 ? '99+' : String(k); b.hidden = !k;
  };

  /* Alertes du jour : chaque logiciel déclare ses sources
     Socle.alertes.source(function(){ return [{texte:'Analyse d’eau à refaire à Apt', niveau:'warn', ouvrir:fn}] }) */
  N.source = function (fn) { N._sources.push(fn); };
  N.alertesDuJour = function () {
    var t = [];
    N._sources.forEach(function (fn) { try { (fn() || []).forEach(function (a) { t.push(a); }); } catch (e) { S.plantages && S.plantages.noter(e, 'alertes'); } });
    var ordre = {bad: 0, warn: 1, info: 2, ok: 3};
    return t.sort(function (a, b) { return (ordre[a.niveau] || 2) - (ordre[b.niveau] || 2); });
  };
  /* Bloc HTML prêt à poser sur le tableau de bord */
  N.blocAccueil = function (conteneur) {
    var a = N.alertesDuJour();
    conteneur.innerHTML = '<div class="sc-alertes"><h3>Aujourd’hui</h3>' +
      (a.length ? '<ul>' + a.map(function (x, i) { return '<li class="sc-' + (x.niveau || 'info') + '" data-i="' + i + '">' + S.u.esc(x.texte) + '</li>'; }).join('') + '</ul>'
        : '<p class="sc-vide">Rien à signaler aujourd’hui.</p>') + '</div>';
    conteneur.querySelectorAll('li').forEach(function (li) { var x = a[+li.dataset.i]; if (x.ouvrir) { li.style.cursor = 'pointer'; li.onclick = x.ouvrir; } });
  };

  N.ouvrirCentre = function () {
    var l = N.liste();
    S.ui.panneau('Notifications', (l.length ? '<button class="sc-btn sc-toutlu">Tout marquer comme lu</button><ul class="sc-liste">' +
      l.map(function (n) { return '<li class="sc-' + n.type + (n.lu ? ' sc-lu' : '') + '"><b>' + S.u.esc(n.message) + '</b><small>' + S.u.dateFr(n.quand) + '</small></li>'; }).join('') + '</ul>'
      : '<p class="sc-vide">Aucune notification.</p>'), {apres: function (p) { var b = p.querySelector('.sc-toutlu'); if (b) b.onclick = function () { N.toutLu(); N.ouvrirCentre(); }; }});
  };

  N._init = function () {
    S.alertes = {source: N.source, du_jour: N.alertesDuJour, bloc: N.blocAccueil};
    if (!S.aDom) return;
    racine.alert = function (m) { N.toast(String(m), 'info'); }; /* plus de fenêtres d'alerte bloquantes */
  };

  S.notifications = N;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== recherche.js ===== */
/*
 * Socle 2.0 — Recherche universelle (Ctrl+K), commandes, feuille des raccourcis (Ctrl+/),
 * favoris et épingles. Points 3, 46 et 49.
 *
 *   Socle.recherche.source('Chantiers', function (q) {
 *     return chantiers.map(c => ({titre:c.nom, sous:c.ville, mots:c.client, ouvrir:()=>ouvrir(c.id), type:'chantier', id:c.id}));
 *   });
 *   Socle.recherche.commande('Nouveau chantier', () => nouveau(), 'Ctrl+N');
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var R = {_sources: [], _commandes: []};

  R.source = function (nom, fn) { R._sources.push({nom: nom, fn: fn}); };
  R.commande = function (libelle, fn, raccourci) { R._commandes.push({titre: libelle, ouvrir: fn, sous: raccourci || 'Commande', groupe: 'Commandes'}); };

  /* Note de 0 à 1 : tous les mots tapés doivent se retrouver (début de mot = mieux) */
  R.note = function (requete, texte) {
    var q = S.u.norm(requete), t = S.u.norm(texte);
    if (!q) return 0.01;
    if (t === q) return 1;
    var mots = q.split(' '), total = 0;
    for (var i = 0; i < mots.length; i++) {
      var m = mots[i], p = t.indexOf(m);
      if (p < 0) {
        /* tolère une faute de frappe sur les mots de 5 lettres et plus */
        if (m.length >= 5 && t.split(' ').some(function (w) { return S.base && S.base.distance(w.slice(0, m.length + 1), m) <= 1; })) { total += 0.3; continue; }
        return 0;
      }
      total += (p === 0 || t[p - 1] === ' ') ? 1 : 0.6;
    }
    return Math.min(0.99, total / mots.length * (t.indexOf(q) === 0 ? 1 : 0.9));
  };

  R.chercher = function (requete, max) {
    var res = [];
    R._sources.forEach(function (s) {
      var items = [];
      try { items = s.fn(requete) || []; } catch (e) { S.plantages && S.plantages.noter(e, 'recherche ' + s.nom); }
      items.forEach(function (it) {
        var n = R.note(requete, [it.titre, it.sous, it.mots].join(' '));
        if (n > 0) res.push(Object.assign({groupe: s.nom, note: n}, it));
      });
    });
    R._commandes.forEach(function (c) { var n = R.note(requete, c.titre); if (n > 0) res.push(Object.assign({note: n * 0.95}, c)); });
    if (S.favoris) S.favoris.liste().forEach(function (f) { res.forEach(function (r) { if (r.type === f.type && r.id === f.id) r.note += 0.2; }); });
    if (S.usage) res.forEach(function (r) { r.note += Math.min(0.15, (S.usage.compte('ouvrir:' + r.titre) || 0) * 0.01); });
    res.sort(function (a, b) { return b.note - a.note; });
    return res.slice(0, max || 30);
  };

  /* ---------- Palette ---------- */
  R.ouvrir = function () {
    if (!S.aDom) return;
    var old = document.querySelector('.sc-palette'); if (old) { old.remove(); return; }
    var p = S.ui.el('<div class="sc-voile sc-palette"><div class="sc-pal"><input type="search" placeholder="Rechercher partout, ou taper une commande…" aria-label="Recherche">' +
      '<ul role="listbox"></ul><footer>↑↓ choisir · Entrée ouvrir · Échap fermer · Ctrl+/ raccourcis</footer></div></div>');
    var inp = p.querySelector('input'), ul = p.querySelector('ul'), res = [], sel = 0;
    function rendre() {
      res = R.chercher(inp.value, 40);
      var groupe = '';
      ul.innerHTML = res.length ? res.map(function (r, i) {
        var h = r.groupe !== groupe ? '<li class="sc-grp">' + S.u.esc(r.groupe) + '</li>' : '';
        groupe = r.groupe;
        return h + '<li role="option" data-i="' + i + '" class="' + (i === sel ? 'sc-sel' : '') + '"><b>' + S.u.esc(r.titre) + '</b><small>' + S.u.esc(r.sous || '') + '</small></li>';
      }).join('') : '<li class="sc-vide">Aucun résultat' + (inp.value ? ' pour « ' + S.u.esc(inp.value) + ' »' : '') + '</li>';
      ul.querySelectorAll('[data-i]').forEach(function (li) { li.onclick = function () { lancer(+li.dataset.i); }; });
    }
    function lancer(i) {
      var r = res[i]; if (!r) return;
      p.remove();
      if (S.usage) S.usage.noter('ouvrir:' + r.titre);
      if (r.ouvrir) r.ouvrir();
    }
    inp.oninput = function () { sel = 0; rendre(); };
    inp.onkeydown = function (e) {
      if (e.key === 'ArrowDown') { sel = Math.min(res.length - 1, sel + 1); rendre(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); rendre(); e.preventDefault(); }
      else if (e.key === 'Enter') lancer(sel);
      else if (e.key === 'Escape') p.remove();
    };
    p.onclick = function (e) { if (e.target === p) p.remove(); };
    document.body.appendChild(p); rendre(); inp.focus();
  };

  R.feuilleRaccourcis = function () {
    S.ui.panneau('Raccourcis clavier', '<table class="sc-table">' + S.raccourcis.map(function (r) {
      return '<tr><td><kbd>' + S.u.esc(r.combo).replace(/\+/g, '</kbd> + <kbd>') + '</kbd></td><td>' + S.u.esc(r.libelle) + '</td></tr>';
    }).join('') + '</table><p class="sc-note">Sur Mac, Ctrl = ⌘ Cmd.</p>');
  };

  R._init = function () {
    S.raccourci('Ctrl+K', 'Recherche universelle', R.ouvrir);
    S.raccourci('Ctrl+/', 'Voir les raccourcis clavier', R.feuilleRaccourcis);
    S.raccourci('F1', 'Aide', function () { S.aide && S.aide.ouvrir(); });
  };

  /* ---------- Favoris / épingles ---------- */
  var F = {};
  F.liste = function () { return S.stock.lire('favoris', []); };
  F.est = function (type, id) { return F.liste().some(function (f) { return f.type === type && f.id === id; }); };
  F.basculer = function (type, id, titre) {
    var l = F.liste(), i = l.findIndex(function (f) { return f.type === type && f.id === id; });
    if (i >= 0) l.splice(i, 1); else l.unshift({type: type, id: id, titre: titre, quand: S.u.maintenant()});
    S.stock.ecrire('favoris', l); S.emettre('favoris', l);
    return i < 0;
  };
  F._init = function () {
    R.source('Favoris', function () { return F.liste().map(function (f) { return {titre: '★ ' + f.titre, sous: f.type, type: f.type, id: f.id, ouvrir: function () { S.emettre('ouvrir', f); }}; }); });
  };

  S.recherche = R;
  S.favoris = F;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== base.js ===== */
/*
 * Socle 2.0 — Base commune à tous les logiciels, liens entre logiciels,
 * détection des doublons. Points 4, 19 et 20.
 *
 * La base commune (clients, chantiers, personnes, lieux, fournisseurs) est un seul
 * fichier partagé : Documents/Didail/base-commune.json (appli installée).
 * Un client saisi dans PhytoQuant apparaît donc dans Berge & Bois, Pointage, Devis…
 * Dans la page Claude, elle vit dans le navigateur (et voyage avec la sauvegarde).
 *
 * Liens : didail://<logiciel>/<type>/<id>  (ex. didail://phytoquant/chantier/apt-raille)
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var TYPES = ['client', 'chantier', 'personne', 'lieu', 'fournisseur', 'materiel'];
  var D = {TYPES: TYPES, _cache: null};

  /* ---------- Distance d'édition (fautes de frappe) ---------- */
  D.distance = function (a, b) {
    a = a || ''; b = b || '';
    if (a === b) return 0;
    var m = a.length, n = b.length, prec = [], cour, i, j;
    for (j = 0; j <= n; j++) prec[j] = j;
    for (i = 1; i <= m; i++) {
      cour = [i];
      for (j = 1; j <= n; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prec = cour;
    }
    return prec[n];
  };
  /* Ressemblance de 0 à 1 */
  D.ressemblance = function (a, b) {
    var x = S.u.norm(a), y = S.u.norm(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    /* mêmes mots dans un autre ordre : « Dupont Jean » = « Jean Dupont » */
    if (x.split(' ').sort().join(' ') === y.split(' ').sort().join(' ')) return 0.98;
    return 1 - D.distance(x, y) / Math.max(x.length, y.length);
  };
  function telNorm(t) { var d = String(t || '').replace(/\D/g, ''); return d.replace(/^33/, '0').slice(-10); }

  /* Doublons probables dans une liste d'objets : renvoie des paires {a, b, note, raison} */
  D.doublons = function (liste, champs, seuil) {
    champs = champs || ['nom'];
    seuil = seuil || 0.85;
    var t = [];
    for (var i = 0; i < liste.length; i++) {
      for (var j = i + 1; j < liste.length; j++) {
        var a = liste[i], b = liste[j], raison = '', note = 0;
        if (a.email && b.email && S.u.norm(a.email) === S.u.norm(b.email)) { note = 1; raison = 'même e-mail'; }
        else if (a.tel && b.tel && telNorm(a.tel).length === 10 && telNorm(a.tel) === telNorm(b.tel)) { note = 1; raison = 'même téléphone'; }
        else {
          note = champs.reduce(function (acc, c) { return acc + D.ressemblance(a[c], b[c]); }, 0) / champs.length;
          raison = 'noms très proches';
        }
        if (note >= seuil) t.push({a: a, b: b, note: Math.round(note * 100) / 100, raison: raison});
      }
    }
    return t.sort(function (p, q) { return q.note - p.note; });
  };

  /* ---------- Base commune ---------- */
  function vide() { var o = {version: 1, maj: S.u.maintenant()}; TYPES.forEach(function (t) { o[t] = []; }); return o; }
  D.charger = async function () {
    var p = S.conf.pont, b = null;
    if (p && p.lireBase) { try { var txt = await p.lireBase(); b = txt ? JSON.parse(txt) : null; } catch (e) { b = null; } }
    else b = S.stock.lire('base-commune', null);
    D._cache = b || vide();
    TYPES.forEach(function (t) { if (!D._cache[t]) D._cache[t] = []; });
    return D._cache;
  };
  async function enregistrer() {
    D._cache.maj = S.u.maintenant();
    var p = S.conf.pont;
    if (p && p.ecrireBase) await p.ecrireBase(JSON.stringify(D._cache, null, 1));
    else S.stock.ecrire('base-commune', D._cache);
    S.emettre('base', D._cache);
  }
  D.liste = async function (type) { if (!D._cache) await D.charger(); return D._cache[type] || []; };
  /* Ajoute ou met à jour ; signale les doublons probables au lieu de créer un double */
  D.enregistrer = async function (type, objet, forcer) {
    if (TYPES.indexOf(type) < 0) throw new Error('Type inconnu : ' + type);
    if (!D._cache) await D.charger();
    var l = D._cache[type];
    if (objet.id) {
      var i = l.findIndex(function (x) { return x.id === objet.id; });
      if (i >= 0) { l[i] = Object.assign({}, l[i], objet, {modifie: S.u.maintenant(), par: S.conf.logiciel}); await enregistrer(); return {objet: l[i]}; }
    }
    if (!forcer) {
      var dbl = D.doublons(l.concat([Object.assign({id: '__nouveau'}, objet)]), ['nom']).filter(function (p) { return p.a.id === '__nouveau' || p.b.id === '__nouveau'; });
      if (dbl.length) return {doublon: dbl.map(function (p) { return p.a.id === '__nouveau' ? p.b : p.a; }), raison: dbl[0].raison};
    }
    var o = Object.assign({id: objet.id || S.u.id()}, objet, {cree: S.u.maintenant(), par: S.conf.logiciel});
    l.push(o); await enregistrer();
    return {objet: o};
  };
  D.supprimer = async function (type, id) {
    if (!D._cache) await D.charger();
    var l = D._cache[type], i = l.findIndex(function (x) { return x.id === id; });
    if (i < 0) return false;
    var o = l.splice(i, 1)[0];
    await enregistrer();
    if (S.corbeille) S.corbeille.jeter('base:' + type, o, o.nom || type, function (obj) { D.enregistrer(type, obj, true); });
    return true;
  };
  /* Fusionne b dans a (doublon confirmé) */
  D.fusionner = async function (type, idGarde, idRetire) {
    if (!D._cache) await D.charger();
    var l = D._cache[type];
    var a = l.find(function (x) { return x.id === idGarde; }), b = l.find(function (x) { return x.id === idRetire; });
    if (!a || !b) return null;
    Object.keys(b).forEach(function (k) { if (a[k] == null || a[k] === '') a[k] = b[k]; });
    a.alias = (a.alias || []).concat([b.nom]).filter(Boolean);
    D._cache[type] = l.filter(function (x) { return x.id !== idRetire; });
    await enregistrer();
    S.emettre('fusion', {type: type, garde: idGarde, retire: idRetire});
    return a;
  };

  /* ---------- Liens entre logiciels ---------- */
  D.lien = function (logiciel, type, id) { return 'didail://' + encodeURIComponent(logiciel) + '/' + encodeURIComponent(type) + '/' + encodeURIComponent(id); };
  D.lireLien = function (url) {
    var m = /^didail:\/\/([^/]+)\/([^/]+)\/(.+)$/.exec(String(url || ''));
    return m ? {logiciel: decodeURIComponent(m[1]), type: decodeURIComponent(m[2]), id: decodeURIComponent(m[3])} : null;
  };
  D.ouvrir = function (logiciel, type, id) {
    var url = D.lien(logiciel, type, id), p = S.conf.pont;
    if (p && p.ouvrirLien) return p.ouvrirLien(url);
    if (S.notifications) S.notifications.toast('Ouvrez ' + logiciel + ' pour voir cet élément (liens directs dans l’appli installée)', 'info');
    return false;
  };
  D._init = function () {
    var p = S.conf.pont;
    if (p && p.surLien) p.surLien(function (url) { var l = D.lireLien(url); if (l) S.emettre('ouvrir', l); });
    if (S.recherche) S.recherche.source('Base commune', function () {
      if (!D._cache) return [];
      var t = [];
      TYPES.forEach(function (ty) { D._cache[ty].forEach(function (o) { t.push({titre: o.nom || o.id, sous: ty + (o.ville ? ' · ' + o.ville : ''), mots: (o.alias || []).join(' '), type: ty, id: o.id, ouvrir: function () { S.emettre('ouvrir', {type: ty, id: o.id}); }}); }); });
      return t;
    });
    D.charger().catch(function () {});
  };

  S.base = D;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== ia.js ===== */
/*
 * Socle 2.0 — Assistant IA commun. Points 5, 30, 31, 32, 33 (34 : voir CAHIER).
 *
 *  - Gemini (clé dans Réglages) dans l'appli ; Claude dans la page Claude ;
 *  - l'IA reçoit le contexte de l'écran ouvert (chantier, fiche…) ;
 *  - plafond de requêtes par jour, réponses mises en cache ;
 *  - si pas de réseau / pas de clé : règles hors ligne propres au logiciel ;
 *  - chaque réponse porte l'étiquette 🤖 « estimation IA » + la source.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var I = {_regles: [], _suggestions: [], _contexte: null};
  var STYLE = 'Tu es l’assistant du logiciel « {logiciel} » de Didier Beltran. Réponds en français, court et concret. ' +
    'Si tu n’es pas sûr, dis-le. N’invente ni norme ni prix : signale « à vérifier ». ';

  I.reglages = function () {
    return Object.assign({cle: '', modele: 'gemini-2.5-flash', plafondJour: 200}, S.stock.lire('ia', {}));
  };
  I.regler = function (r) { S.stock.ecrire('ia', Object.assign(I.reglages(), r)); };

  /* Le logiciel dit ce qui est affiché : Socle.ia.contexte({type:'chantier', nom:'Apt', donnees:{…}}) */
  I.contexte = function (c) { I._contexte = c; };
  /* Règles hors ligne : fn(question, contexte) → texte ou null */
  I.regle = function (fn) { I._regles.push(fn); };

  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function compteur() {
    var c = S.stock.lire('ia-compteur', {jour: '', n: 0});
    if (c.jour !== S.u.jour()) c = {jour: S.u.jour(), n: 0};
    return c;
  }
  I.restantAujourdhui = function () { return Math.max(0, I.reglages().plafondJour - compteur().n); };

  I.construirePrompt = function (question, opts) {
    var ctx = (opts && opts.contexte) || I._contexte;
    var p = STYLE.replace('{logiciel}', S.conf.logiciel);
    if (ctx) p += '\nContexte (écran ouvert) : ' + JSON.stringify(ctx).slice(0, 6000);
    return p + '\nQuestion : ' + question;
  };

  async function gemini(prompt, image, json) {
    var r = I.reglages();
    var parts = [{text: prompt}];
    if (image) parts.push({inline_data: {mime_type: image.type || 'image/jpeg', data: image.base64}});
    var corps = {contents: [{parts: parts}]};
    if (json) corps.generationConfig = {response_mime_type: 'application/json'};
    var rep = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(r.modele) + ':generateContent', {
      method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': r.cle}, body: JSON.stringify(corps)
    });
    if (!rep.ok) throw new Error('Gemini a répondu ' + rep.status + (rep.status === 400 || rep.status === 403 ? ' (clé à vérifier dans Réglages)' : rep.status === 429 ? ' (trop de demandes, réessayez plus tard)' : ''));
    var j = await rep.json();
    var c0 = ((j.candidates || [])[0] || {}).content;
    if (!c0 || !c0.parts) throw new Error('Gemini n’a pas donné de réponse (contenu bloqué ou vide)');
    return c0.parts.map(function (x) { return x.text || ''; }).join('');
  }

  /* Demande principale → {texte, source:'gemini'|'claude'|'règles'|'cache', estimation:true} */
  I.demander = async function (question, opts) {
    opts = opts || {};
    var prompt = I.construirePrompt(question, opts);
    var cleCache = hash(prompt + (opts.image ? opts.image.base64.length : ''));
    var cache = S.stock.lire('ia-cache', {});
    if (cache[cleCache] && !opts.sansCache) return Object.assign({}, cache[cleCache], {source: 'cache'});

    var res = null;
    var enLigne = !S.horsligne || S.horsligne.enLigne();
    try {
      if (enLigne && typeof racine.claude !== 'undefined' && racine.claude.complete && !I.reglages().cle) {
        res = {texte: await racine.claude.complete(prompt), source: 'claude'};
      } else if (enLigne && I.reglages().cle) {
        var c = compteur();
        if (c.n >= I.reglages().plafondJour) throw new Error('Plafond IA du jour atteint (' + I.reglages().plafondJour + ' demandes) — modifiable dans Réglages');
        c.n++; S.stock.ecrire('ia-compteur', c);
        res = {texte: await gemini(prompt, opts.image, opts.json), source: 'gemini'};
      }
    } catch (e) {
      res = {erreur: e.message};
    }
    if (!res || res.erreur) {
      var ctx = opts.contexte || I._contexte;
      for (var i = 0; i < I._regles.length; i++) {
        var t = null; try { t = I._regles[i](question, ctx); } catch (e2) { t = null; }
        if (t) { res = {texte: t, source: 'règles', remarque: res && res.erreur}; break; }
      }
    }
    if (!res || res.erreur) throw new Error((res && res.erreur) || 'Pas d’IA disponible : ajoutez une clé Gemini dans Réglages, ou connectez-vous à Internet');
    res.estimation = res.source !== 'règles';
    res.etiquette = res.source === 'règles' ? '📚 règle du logiciel' : '🤖 estimation IA (' + res.source + ') — à vérifier';
    res.quand = S.u.maintenant();
    if (res.source !== 'règles') {
      cache[cleCache] = res;
      var k = Object.keys(cache); if (k.length > 300) delete cache[k[0]];
      S.stock.ecrire('ia-cache', cache);
    }
    return res;
  };

  I.resumer = function (objet, consigne) {
    return I.demander((consigne || 'Fais un résumé en 5 points maximum de ce dossier, avec ce qui reste à faire.') + '\n' + JSON.stringify(objet).slice(0, 12000), {contexte: null});
  };
  /* Photo → identification (plante, animal, pièce, carte, défaut d'ouvrage…) */
  I.identifier = function (image, quoi) {
    return I.demander('Identifie sur cette photo : ' + (quoi || 'l’objet principal') + '. Réponds en JSON {"nom":"","confiance":0-100,"details":"","a_verifier":""}.', {image: image, json: true, sansCache: false});
  };

  /* Suggestions proactives (sans IA, instantanées) :
     Socle.ia.suggestion(function(ctx){ if (ctx.bache && !ctx.geotextile) return 'Ce bassin n’a pas de géotextile'; }) */
  I.suggestion = function (fn) { I._suggestions.push(fn); };
  I.suggestions = function (ctx) {
    ctx = ctx || (I._contexte && I._contexte.donnees) || {};
    var t = [];
    I._suggestions.forEach(function (fn) { try { var r = fn(ctx); if (r) t = t.concat(r); } catch (e) { /* rien */ } });
    return t;
  };

  /* Comparaison avant/après de deux photos (point 35) */
  I.comparer = function (avant, apres, sujet) {
    return I.demander('Compare ces deux photos (avant puis après) de : ' + (sujet || 'ce lieu') + '. Liste les changements visibles et ce qui reste à faire.', {image: avant, sansCache: true})
      .then(function (r1) { return I.demander('Voici la photo « après ». Changements par rapport à cette description de l’avant : ' + r1.texte, {image: apres, sansCache: true}); });
  };

  I.ouvrir = function () {
    if (!S.aDom) return;
    S.ui.panneau('Assistant', '<div class="sc-ia"><div class="sc-ia-fil"></div>' +
      (I.suggestions().length ? '<div class="sc-ia-sugg">' + I.suggestions().map(function (s) { return '<p>💡 ' + S.u.esc(s) + '</p>'; }).join('') + '</div>' : '') +
      '<textarea rows="3" placeholder="Votre question…"></textarea><button class="sc-btn sc-prim">Demander</button>' +
      '<p class="sc-note">' + I.restantAujourdhui() + ' demandes restantes aujourd’hui</p></div>', {apres: function (p) {
      var ta = p.querySelector('.sc-ia textarea'), fil = p.querySelector('.sc-ia-fil'), b = p.querySelector('.sc-ia button');
      async function go() {
        var q = ta.value.trim(); if (!q) return;
        fil.insertAdjacentHTML('beforeend', '<p class="sc-q">' + S.u.esc(q) + '</p>'); ta.value = ''; b.disabled = true;
        try { var r = await I.demander(q); fil.insertAdjacentHTML('beforeend', '<div class="sc-r">' + S.u.esc(r.texte).replace(/\n/g, '<br>') + '<small>' + S.u.esc(r.etiquette) + '</small></div>'); }
        catch (e) { fil.insertAdjacentHTML('beforeend', '<div class="sc-r sc-bad">' + S.u.esc(e.message) + '</div>'); }
        b.disabled = false;
      }
      b.onclick = go; ta.onkeydown = function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go(); }; ta.focus();
    }});
  };
  I._init = function () {
    S.raccourci('Ctrl+I', 'Assistant IA', I.ouvrir);
    if (S.recherche) S.recherche.commande('Demander à l’assistant IA', I.ouvrir, 'Ctrl+I');
  };

  S.ia = I;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== exports.js ===== */
/*
 * Socle 2.0 — Exports pro partout : PDF à en-tête, Excel, CSV (Excel français),
 * JSON (format ouvert), impression, envoi par mail. Points 6, 57, 62.
 * PDF : jsPDF si présent (déjà dans les logiciels), sinon impression du navigateur.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var E = {};
  var ENTETES = {chantier: 'Compagnie des Forestiers — Ressource en eau'};

  E.telecharger = function (nom, contenu, type) {
    if (S.conf.pont && S.conf.pont.enregistrerSous) {
      /* Electron : un Blob ne passe pas tel quel vers l'ordinateur → octets */
      if (typeof Blob !== 'undefined' && contenu instanceof Blob) return contenu.arrayBuffer().then(function (b) { return S.conf.pont.enregistrerSous(nom, new Uint8Array(b)); });
      return S.conf.pont.enregistrerSous(nom, contenu);
    }
    if (!S.aDom) return nom;
    var blob = contenu instanceof Blob ? contenu : new Blob([contenu], {type: type || 'application/octet-stream'});
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return nom;
  };

  /* lignes = [{col: val}], colonnes = [{cle, titre}] (facultatif) */
  function colonnesDe(lignes, colonnes) {
    if (colonnes) return colonnes.map(function (c) { return typeof c === 'string' ? {cle: c, titre: c} : c; });
    var k = []; lignes.forEach(function (l) { Object.keys(l).forEach(function (x) { if (k.indexOf(x) < 0) k.push(x); }); });
    return k.map(function (x) { return {cle: x, titre: x}; });
  }
  /* CSV lisible directement par Excel en français : « ; », virgule décimale, BOM UTF-8 */
  E.csv = function (lignes, colonnes) {
    var cols = colonnesDe(lignes, colonnes);
    function cell(v) {
      if (v == null) return '';
      if (typeof v === 'number') return String(v).replace('.', ',');
      var s = String(v);
      return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    return '﻿' + [cols.map(function (c) { return cell(c.titre); }).join(';')].concat(
      lignes.map(function (l) { return cols.map(function (c) { return cell(l[c.cle]); }).join(';'); })).join('\r\n');
  };
  E.exporterCSV = function (nom, lignes, colonnes) { return E.telecharger(nom.replace(/\.csv$/, '') + '.csv', E.csv(lignes, colonnes), 'text/csv;charset=utf-8'); };
  E.exporterJSON = function (nom, donnees) { return E.telecharger(nom.replace(/\.json$/, '') + '.json', JSON.stringify(donnees, null, 2), 'application/json'); };
  E.exporterExcel = function (nom, feuilles) {
    /* feuilles = {'Nom feuille': {lignes, colonnes}} */
    if (!racine.XLSX) { var p = Object.keys(feuilles)[0]; return E.exporterCSV(nom, feuilles[p].lignes, feuilles[p].colonnes); }
    var wb = racine.XLSX.utils.book_new();
    Object.keys(feuilles).forEach(function (n) {
      var f = feuilles[n], cols = colonnesDe(f.lignes, f.colonnes);
      var aoa = [cols.map(function (c) { return c.titre; })].concat(f.lignes.map(function (l) { return cols.map(function (c) { return l[c.cle]; }); }));
      racine.XLSX.utils.book_append_sheet(wb, racine.XLSX.utils.aoa_to_sheet(aoa), n.slice(0, 31));
    });
    var buf = racine.XLSX.write(wb, {bookType: 'xlsx', type: 'array'});
    return E.telecharger(nom.replace(/\.xlsx$/, '') + '.xlsx', new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  };

  E.entete = function () { return S.conf.entete || ENTETES[S.conf.suite] || S.conf.logiciel; };

  /* PDF simple et pro : titre, blocs de texte et tableaux, en-tête et numéros de page.
     blocs = [{titre:'…'}, {texte:'…'}, {tableau:{lignes, colonnes}}] */
  E.pdf = function (titre, blocs) {
    var J = racine.jspdf && racine.jspdf.jsPDF;
    if (!J) return E.imprimerHtml(titre, blocs);
    var doc = new J({unit: 'mm', format: 'a4'}), y = 30, L = 210, M = 15;
    var accent = S.conf.couleur || '#1F7A52';
    function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
    function place(h) { if (y + h > 280) { doc.addPage(); y = 30; } }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(titre, M, y); y += 9;
    blocs.forEach(function (b) {
      if (b.titre) { place(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor.apply(doc, rgb(accent)); doc.text(b.titre, M, y); doc.setTextColor(0); y += 7; }
      if (b.texte) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
        doc.splitTextToSize(String(b.texte), L - 2 * M).forEach(function (l) { place(5); doc.text(l, M, y); y += 5; }); y += 2;
      }
      if (b.tableau) {
        var cols = colonnesDe(b.tableau.lignes, b.tableau.colonnes), w = (L - 2 * M) / cols.length;
        place(8); doc.setFontSize(9); doc.setFont('helvetica', 'bold');
        doc.setFillColor(238, 241, 237); doc.rect(M, y - 4.5, L - 2 * M, 6.5, 'F');
        cols.forEach(function (c, i) { doc.text(String(c.titre).slice(0, 28), M + i * w + 1, y); }); y += 6;
        doc.setFont('helvetica', 'normal');
        b.tableau.lignes.forEach(function (l) {
          place(6);
          cols.forEach(function (c, i) { var v = l[c.cle]; doc.text(typeof v === 'number' ? v.toLocaleString('fr-FR') : String(v == null ? '' : v).slice(0, 34), M + i * w + 1, y); });
          y += 5.5;
        });
        y += 3;
      }
    });
    var n = doc.getNumberOfPages(), date = new Date().toLocaleDateString('fr-FR');
    for (var p = 1; p <= n; p++) {
      doc.setPage(p); doc.setFontSize(8); doc.setFont('helvetica', 'normal');
      doc.setFillColor.apply(doc, rgb(accent)); doc.rect(0, 0, L, 3, 'F');
      doc.setTextColor(90); doc.text(E.entete(), M, 12); doc.text(date, L - M, 12, {align: 'right'});
      doc.text(S.conf.logiciel + ' ' + S.conf.version, M, 290); doc.text('Page ' + p + ' / ' + n, L - M, 290, {align: 'right'});
      doc.setTextColor(0);
    }
    return doc;
  };
  E.exporterPDF = function (nom, titre, blocs) {
    var d = E.pdf(titre, blocs);
    if (d && d.output) return E.telecharger(nom.replace(/\.pdf$/, '') + '.pdf', d.output('blob'));
    return null;
  };
  /* Repli : page imprimable (« Enregistrer en PDF » du système) */
  E.imprimerHtml = function (titre, blocs) {
    if (!S.aDom) return null;
    var h = '<h1>' + S.u.esc(titre) + '</h1>' + blocs.map(function (b) {
      if (b.titre) return '<h2>' + S.u.esc(b.titre) + '</h2>';
      if (b.texte) return '<p>' + S.u.esc(b.texte) + '</p>';
      if (b.tableau) { var c = colonnesDe(b.tableau.lignes, b.tableau.colonnes); return '<table><tr>' + c.map(function (x) { return '<th>' + S.u.esc(x.titre) + '</th>'; }).join('') + '</tr>' + b.tableau.lignes.map(function (l) { return '<tr>' + c.map(function (x) { return '<td>' + S.u.esc(l[x.cle]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; }
      return '';
    }).join('');
    var w = racine.open('', '_blank');
    if (!w) return null;
    w.document.write('<!doctype html><meta charset="utf-8"><title>' + S.u.esc(titre) + '</title><style>body{font:11pt system-ui;margin:15mm}h1{font-size:18pt}h2{color:' + S.conf.couleur + '}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px;text-align:left}header{display:flex;justify-content:space-between;color:#666;font-size:9pt;border-top:4px solid ' + S.conf.couleur + ';padding-top:6px}</style><header><span>' + S.u.esc(E.entete()) + '</span><span>' + new Date().toLocaleDateString('fr-FR') + '</span></header>' + h);
    w.document.close(); w.focus(); w.print();
    return w;
  };
  /* Prépare un mail avec le fichier à joindre (le fichier est d'abord téléchargé) */
  E.parMail = function (sujet, corps) {
    var url = 'mailto:?subject=' + encodeURIComponent(sujet) + '&body=' + encodeURIComponent(corps || '');
    if (S.conf.pont && S.conf.pont.ouvrirExterne) return S.conf.pont.ouvrirExterne(url);
    if (S.aDom) racine.location.href = url;
    return url;
  };

  S.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== famille.js ===== */
/*
 * Socle 2.0 — Profils et droits, mode enfant, contrôle parental (temps d'écran),
 * badges et récompenses, carnet de progression. Points 7, 36, 38, 40.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;

  /* ---------- Profils ---------- */
  var DROITS = {
    admin: {modifier: true, supprimer: true, reglages: true, sensible: true},
    adulte: {modifier: true, supprimer: true, reglages: false, sensible: true},
    enfant: {modifier: true, supprimer: false, reglages: false, sensible: false},
    invite: {modifier: false, supprimer: false, reglages: false, sensible: false}
  };
  var P = {DROITS: DROITS};
  P.liste = function () {
    var l = S.stock.lire('profils', null);
    if (!l) { l = [{id: 'didier', nom: 'Didier', role: 'admin', couleur: '#1F7A52', avatar: '🧔'}]; S.stock.ecrire('profils', l); }
    return l;
  };
  P.ajouter = function (p) {
    if (!p.nom) throw new Error('Nom obligatoire');
    var l = P.liste();
    var n = Object.assign({id: S.u.norm(p.nom).replace(/ /g, '-') || S.u.id(), role: 'adulte', avatar: '🙂'}, p);
    if (l.some(function (x) { return x.id === n.id; })) n.id += '-' + S.u.id().slice(-3);
    l.push(n); S.stock.ecrire('profils', l); return n;
  };
  P.modifier = function (id, champs) {
    var l = P.liste().map(function (x) { return x.id === id ? Object.assign(x, champs) : x; });
    S.stock.ecrire('profils', l);
  };
  P.retirer = function (id) {
    var l = P.liste();
    if (l.filter(function (x) { return x.role === 'admin'; }).length === 1 && (l.find(function (x) { return x.id === id; }) || {}).role === 'admin') throw new Error('Il faut garder au moins un profil administrateur');
    S.stock.ecrire('profils', l.filter(function (x) { return x.id !== id; }));
  };
  P.actif = function () { var id = S.stock.lire('profil-actif', null), l = P.liste(); return l.find(function (x) { return x.id === id; }) || l[0]; };
  P.choisir = function (id) {
    S.stock.ecrire('profil-actif', id);
    var p = P.actif();
    if (S.aDom) {
      document.documentElement.dataset.profil = p.role;
      document.documentElement.classList.toggle('sc-mode-simple', p.role === 'enfant' && (p.age || 99) <= 6);
    }
    S.emettre('profil', p);
    return p;
  };
  P.peut = function (droit) { var p = P.actif(); return !!(DROITS[p.role] || DROITS.invite)[droit]; };
  /* Contenu adapté à l'âge : élément.ageMin comparé à l'âge du profil */
  P.adapte = function (element) { var p = P.actif(); return p.role !== 'enfant' || !element.ageMin || (p.age || 0) >= element.ageMin; };
  P._init = function () { P.choisir(P.actif().id); };

  /* ---------- Temps d'écran (enfants) ---------- */
  var T = {};
  T.limite = function (idProfil) { var p = P.liste().find(function (x) { return x.id === idProfil; }); return p && p.minutesParJour || 0; };
  T.utilise = function (idProfil) { var u = S.stock.lire('ecran', {}); var k = idProfil + ':' + S.u.jour(); return u[k] || 0; };
  T.ajouter = function (idProfil, minutes) {
    var u = S.stock.lire('ecran', {}), k = idProfil + ':' + S.u.jour();
    u[k] = (u[k] || 0) + minutes;
    Object.keys(u).forEach(function (x) { if (x.split(':')[1] < S.u.jour(new Date(Date.now() - 30 * 864e5))) delete u[x]; });
    S.stock.ecrire('ecran', u);
    return u[k];
  };
  T.depasse = function (idProfil) { var l = T.limite(idProfil); return l > 0 && T.utilise(idProfil) >= l; };
  T._init = function () {
    if (!S.aDom) return;
    setInterval(function () {
      var p = P.actif(); if (p.role !== 'enfant' || document.hidden) return;
      T.ajouter(p.id, 1);
      if (T.depasse(p.id) && !document.querySelector('.sc-pause')) {
        var f = S.ui.el('<div class="sc-verrou sc-pause"><div class="sc-boite"><div class="sc-cadenas">⏰</div><h2>C’est l’heure de faire une pause !</h2><p>Le temps d’écran du jour est terminé. Demande à un parent.</p><button class="sc-btn">Changer de profil</button></div></div>');
        f.querySelector('button').onclick = function () { S.famille.choisirProfilAvecCode(function () { f.remove(); }); };
        document.body.appendChild(f);
      }
    }, 60000);
  };

  /* ---------- Badges et progression ---------- */
  var Bd = {_defs: []};
  /* Socle.badges.definir({id:'quiz10', nom:'10 quiz réussis', icone:'🏅', compteur:'quiz-reussi', seuil:10}) */
  Bd.definir = function (d) { Bd._defs = Bd._defs.filter(function (x) { return x.id !== d.id; }); Bd._defs.push(d); };
  function etat() { return S.stock.lire('progression', {}); }
  Bd.progression = function (idProfil) { var e = etat()[idProfil || P.actif().id] || {points: 0, compteurs: {}, badges: {}, journal: []}; return e; };
  /* Note un exploit : points + compteur ; renvoie les nouveaux badges */
  Bd.gagner = function (compteur, points, libelle) {
    var all = etat(), id = P.actif().id;
    var e = all[id] || {points: 0, compteurs: {}, badges: {}, journal: []};
    e.points += points || 0;
    e.compteurs[compteur] = (e.compteurs[compteur] || 0) + 1;
    e.journal.unshift({quand: S.u.maintenant(), quoi: libelle || compteur, points: points || 0, logiciel: S.conf.logiciel});
    if (e.journal.length > 300) e.journal.length = 300;
    var nouveaux = [];
    Bd._defs.forEach(function (d) {
      if (e.badges[d.id]) return;
      var ok = d.compteur ? (e.compteurs[d.compteur] || 0) >= (d.seuil || 1) : d.points ? e.points >= d.points : false;
      if (ok) { e.badges[d.id] = S.u.maintenant(); nouveaux.push(d); }
    });
    all[id] = e; S.stock.ecrire('progression', all);
    nouveaux.forEach(function (d) { S.notifications && S.notifications.toast((d.icone || '🏅') + ' Nouveau badge : ' + d.nom, 'ok'); S.emettre('badge', d); });
    return nouveaux;
  };
  Bd.niveau = function (points) { return 1 + Math.floor(Math.sqrt((points || 0) / 50)); };
  Bd.carnet = function (idProfil) {
    var e = Bd.progression(idProfil);
    return {points: e.points, niveau: Bd.niveau(e.points), badges: Bd._defs.filter(function (d) { return e.badges[d.id]; }), aGagner: Bd._defs.filter(function (d) { return !e.badges[d.id]; }), recents: e.journal.slice(0, 20)};
  };
  Bd._init = function () {
    Bd.definir({id: 'premiers-pas', nom: 'Premiers pas', icone: '👣', points: 10});
    Bd.definir({id: 'curieux', nom: 'Curieux', icone: '🔎', points: 100});
    Bd.definir({id: 'expert', nom: 'Expert', icone: '🎓', points: 1000});
  };

  /* Changer de profil (code demandé pour quitter un profil enfant si un code existe) */
  function choisirProfilAvecCode(apres) {
    var l = P.liste();
    S.ui.panneau('Qui utilise le logiciel ?', '<div class="sc-profils">' + l.map(function (p) {
      return '<button class="sc-profil" data-id="' + S.u.esc(p.id) + '"><span>' + S.u.esc(p.avatar || '🙂') + '</span>' + S.u.esc(p.nom) + '</button>';
    }).join('') + '</div>', {apres: function (pan) {
      pan.querySelectorAll('.sc-profil').forEach(function (b) {
        b.onclick = async function () {
          var cible = l.find(function (x) { return x.id === b.dataset.id; });
          if (cible.role !== 'enfant' && P.actif().role === 'enfant' && S.securite && S.securite.aUnCode()) {
            var c = racine.prompt ? racine.prompt('Code parent :') : '';
            if (!(await S.securite.verifier(c))) { S.notifications.toast('Code incorrect', 'bad'); return; }
          }
          P.choisir(cible.id); S.ui.fermerPanneau(); if (apres) apres();
        };
      });
    }});
  }

  S.profils = P;
  S.ecran = T;
  S.badges = Bd;
  S.famille = {choisirProfilAvecCode: choisirProfilAvecCode};
  /* noms attendus par le noyau */
  var defsInit = Bd._init;
  Bd._init = function () { defsInit(); T._init(); };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== confort.js ===== */
/*
 * Socle 2.0 — Confort : thèmes (clair, sombre, saisonniers), taille du texte,
 * densité, contraste, lecture à voix haute, visite guidée et bulles d'aide,
 * traduction. Points 9, 14, 45, 58.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;

  /* ---------- Accessibilité et thèmes ---------- */
  var A = {};
  var DEFAUT = {theme: 'auto', saison: 'auto', texte: 100, densite: 'confort', contraste: false, animations: true, voix: 1};
  A.reglages = function () { return Object.assign({}, DEFAUT, S.stock.lire('confort', {})); };
  /* Saison du moment (thèmes saisonniers) */
  A.saisonDu = function (d) {
    d = d || new Date();
    var m = d.getMonth() + 1, j = d.getDate();
    if (m === 12 || (m === 1 && j <= 6)) return 'noel';
    if (m === 10 && j >= 20 || m === 11 && j <= 2) return 'halloween';
    if (m >= 3 && m <= 5) return 'printemps';
    if (m >= 6 && m <= 8) return 'ete';
    if (m >= 9 && m <= 11) return 'automne';
    return 'hiver';
  };
  A.appliquer = function (r) {
    r = r || A.reglages();
    if (!S.aDom) return r;
    var h = document.documentElement;
    /* le thème du logiciel n'est touché que si on l'a choisi dans le socle */
    if (r.theme !== 'auto') { h.setAttribute('data-theme', r.theme === 'sombre' ? 'dark' : 'light'); A._themePose = true; }
    else if (A._themePose) { h.removeAttribute('data-theme'); A._themePose = false; }
    var saison = r.saison === 'auto' ? A.saisonDu() : r.saison;
    if (saison && saison !== 'aucune') h.dataset.saison = saison; else delete h.dataset.saison;
    if (r.texte !== 100 || h.style.fontSize) h.style.fontSize = r.texte === 100 ? '' : r.texte + '%';
    h.dataset.densite = r.densite;
    h.classList.toggle('sc-contraste', !!r.contraste);
    h.classList.toggle('sc-sans-anim', !r.animations);
    return r;
  };
  A.regler = function (champs) { var r = Object.assign(A.reglages(), champs); S.stock.ecrire('confort', r); A.appliquer(r); S.emettre('confort', r); return r; };
  A.grossir = function (pas) { var r = A.reglages(); return A.regler({texte: Math.max(80, Math.min(160, r.texte + pas))}); };

  /* Lecture à voix haute (texte sélectionné, ou texte donné) */
  A.lire = function (texte) {
    var syn = racine.speechSynthesis; if (!syn) { S.notifications && S.notifications.toast('Lecture à voix haute indisponible sur cet ordinateur', 'warn'); return false; }
    texte = texte || (racine.getSelection && String(racine.getSelection())) || '';
    if (!texte.trim()) { S.notifications && S.notifications.toast('Sélectionnez d’abord un texte à lire', 'info'); return false; }
    syn.cancel();
    var u = new racine.SpeechSynthesisUtterance(texte.slice(0, 4000));
    u.lang = 'fr-FR'; u.rate = A.reglages().voix;
    var v = syn.getVoices().find(function (x) { return /^fr/i.test(x.lang); }); if (v) u.voice = v;
    syn.speak(u); return true;
  };
  A.stopLecture = function () { if (racine.speechSynthesis) racine.speechSynthesis.cancel(); };

  A._init = function () {
    A.appliquer();
    S.raccourci('Ctrl+=', 'Agrandir le texte', function () { A.grossir(10); });
    S.raccourci('Ctrl++', 'Agrandir le texte', function () { A.grossir(10); });
    S.raccourci('Ctrl+-', 'Réduire le texte', function () { A.grossir(-10); });
    S.raccourci('Ctrl+0', 'Taille de texte normale', function () { A.regler({texte: 100}); });
    S.raccourci('Ctrl+Maj+D', 'Basculer clair / sombre', function () {
      var r = A.reglages(), sombre = r.theme === 'sombre' || (r.theme === 'auto' && racine.matchMedia && racine.matchMedia('(prefers-color-scheme: dark)').matches);
      A.regler({theme: sombre ? 'clair' : 'sombre'});
    });
    S.raccourci('Ctrl+Maj+V', 'Lire la sélection à voix haute', function () { A.lire(); });
  };

  /* ---------- Aide : visite guidée et bulles ---------- */
  var G = {_etapes: [], _pages: []};
  /* Socle.aide.visite([{selecteur:'#nouveau', texte:'Créez ici votre premier chantier'}]) */
  G.visite = function (etapes) { G._etapes = etapes || []; };
  /* Pages d'aide (avec vidéo facultative) : {titre, texte, video:'https://…'} */
  G.page = function (p) { G._pages.push(p); };
  G.lancerVisite = function () {
    if (!S.aDom || !G._etapes.length) return;
    var i = 0, bulle = null;
    function fin() { if (bulle) bulle.remove(); document.querySelectorAll('.sc-cible').forEach(function (x) { x.classList.remove('sc-cible'); }); S.stock.ecrire('visite-faite-' + S.conf.version.split('.')[0], true); }
    function montrer() {
      if (bulle) bulle.remove();
      document.querySelectorAll('.sc-cible').forEach(function (x) { x.classList.remove('sc-cible'); });
      var e = G._etapes[i]; if (!e) return fin();
      var cible = e.selecteur && document.querySelector(e.selecteur);
      bulle = S.ui.el('<div class="sc-bulle sc-visite"><p></p><div class="sc-actions"><small>' + (i + 1) + ' / ' + G._etapes.length + '</small><button class="sc-btn">Passer</button><button class="sc-btn sc-prim">' + (i === G._etapes.length - 1 ? 'Terminer' : 'Suivant') + '</button></div></div>');
      bulle.querySelector('p').textContent = e.texte;
      var b = bulle.querySelectorAll('button'); b[0].onclick = fin; b[1].onclick = function () { i++; montrer(); };
      document.body.appendChild(bulle);
      if (cible) {
        cible.classList.add('sc-cible'); cible.scrollIntoView && cible.scrollIntoView({block: 'center'});
        var r = cible.getBoundingClientRect();
        bulle.style.top = Math.min(racine.innerHeight - 160, r.bottom + 10) + 'px';
        bulle.style.left = Math.max(10, Math.min(racine.innerWidth - 330, r.left)) + 'px';
      } else { bulle.style.top = '40%'; bulle.style.left = 'calc(50% - 160px)'; }
    }
    montrer();
  };
  G.ouvrir = function () {
    S.ui.panneau('Aide — ' + S.conf.logiciel,
      '<p><button class="sc-btn sc-prim sc-revoir">Revoir la visite guidée</button> <button class="sc-btn sc-rac">Raccourcis clavier</button></p>' +
      G._pages.map(function (p) {
        return '<details><summary>' + S.u.esc(p.titre) + '</summary><p>' + S.u.esc(p.texte) + '</p>' +
          (p.video ? '<p><a href="' + S.u.esc(p.video) + '" target="_blank" rel="noopener">▶ Voir le tutoriel vidéo</a></p>' : '') + '</details>';
      }).join('') + '<p class="sc-note">Socle ' + S.version + ' · ' + S.u.esc(S.conf.logiciel) + ' ' + S.u.esc(S.conf.version) + '</p>',
      {apres: function (p) {
        p.querySelector('.sc-revoir').onclick = function () { S.ui.fermerPanneau(); G.lancerVisite(); };
        p.querySelector('.sc-rac').onclick = function () { S.recherche.feuilleRaccourcis(); };
      }});
  };
  /* Bulles : tout élément avec data-aide="texte" montre une bulle au survol prolongé */
  G._init = function () {
    if (!S.aDom) return;
    var minuteur = null, bulle = null;
    document.addEventListener('mouseover', function (e) {
      var t = e.target.closest && e.target.closest('[data-aide]'); clearTimeout(minuteur);
      if (bulle) { bulle.remove(); bulle = null; }
      if (!t) return;
      minuteur = setTimeout(function () {
        bulle = S.ui.el('<div class="sc-bulle sc-infobulle"></div>'); bulle.textContent = t.dataset.aide;
        var r = t.getBoundingClientRect(); bulle.style.top = (r.bottom + 6) + 'px'; bulle.style.left = Math.max(6, Math.min(racine.innerWidth - 290, r.left)) + 'px';
        document.body.appendChild(bulle);
      }, 600);
    });
    setTimeout(function () { if (G._etapes.length && !S.stock.lire('visite-faite-' + S.conf.version.split('.')[0], false)) G.lancerVisite(); }, 1500);
  };

  /* ---------- Traduction (français par défaut) ---------- */
  var TR = {langue: 'fr', dicos: {
    en: {'Rechercher': 'Search', 'Sauvegarde faite': 'Backup done', 'Annulé': 'Undone', 'Rétabli': 'Redone', 'Notifications': 'Notifications', 'Aide': 'Help', 'Réglages': 'Settings', 'Corbeille': 'Bin', 'Profil': 'Profile', 'Assistant': 'Assistant', 'Hors ligne': 'Offline', 'En ligne': 'Online'},
    es: {'Rechercher': 'Buscar', 'Sauvegarde faite': 'Copia hecha', 'Annulé': 'Deshecho', 'Rétabli': 'Rehecho', 'Notifications': 'Notificaciones', 'Aide': 'Ayuda', 'Réglages': 'Ajustes', 'Corbeille': 'Papelera', 'Profil': 'Perfil', 'Assistant': 'Asistente', 'Hors ligne': 'Sin conexión', 'En ligne': 'En línea'}
  }};
  TR.t = function (texte) { var d = TR.dicos[TR.langue]; return (d && d[texte]) || texte; };
  TR.ajouter = function (langue, dico) { TR.dicos[langue] = Object.assign(TR.dicos[langue] || {}, dico); };
  TR.choisir = function (l) { TR.langue = l; S.stock.ecrire('langue', l); S.emettre('langue', l); };
  TR._init = function () { TR.langue = S.stock.lire('langue', 'fr'); };

  S.accessibilite = A;
  S.aide = G;
  S.traduction = TR;
  S.t = TR.t;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== suivi.js ===== */
/*
 * Socle 2.0 — Hors connexion d'abord (file d'attente), statistiques d'usage locales,
 * rapports de plantage, performances (démarrage, listes longues), mode démo
 * (données fictives / anonymisées), dictée et commandes vocales.
 * Points 2, 10, 15, 27, 53, 54, 59.
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;

  /* ---------- Hors ligne ---------- */
  var O = {_rejoueurs: {}};
  O.enLigne = function () { return !(racine.navigator && racine.navigator.onLine === false); };
  /* Une action qui a besoin d'Internet : faite tout de suite si possible, sinon gardée et rejouée au retour du réseau */
  O.quandRejouer = function (type, fn) { O._rejoueurs[type] = fn; };
  O.faire = async function (type, donnees) {
    if (O.enLigne() && O._rejoueurs[type]) {
      try { return await O._rejoueurs[type](donnees); } catch (e) { if (O.enLigne()) throw e; }
    }
    var f = S.stock.lire('file-attente', []);
    f.push({id: S.u.id(), type: type, donnees: donnees, quand: S.u.maintenant()});
    S.stock.ecrire('file-attente', f);
    S.emettre('file-attente', f.length);
    return {enAttente: true};
  };
  O.enAttente = function () { return S.stock.lire('file-attente', []); };
  O.rejouer = async function () {
    var f = O.enAttente(), restants = [], faits = 0;
    for (var i = 0; i < f.length; i++) {
      var fn = O._rejoueurs[f[i].type];
      try { if (!fn) throw new Error('pas de rejoueur'); await fn(f[i].donnees); faits++; } catch (e) { restants.push(f[i]); }
    }
    S.stock.ecrire('file-attente', restants);
    if (faits && S.notifications) S.notifications.toast(faits + ' action(s) synchronisée(s) au retour du réseau', 'ok');
    S.emettre('file-attente', restants.length);
    return {faits: faits, restants: restants.length};
  };
  O._init = function () {
    if (!S.aDom) return;
    function maj() {
      document.documentElement.classList.toggle('sc-hors-ligne', !O.enLigne());
      var b = document.querySelector('.sc-etat-reseau'); if (b) b.textContent = O.enLigne() ? '● En ligne' : '○ Hors ligne';
      S.emettre('reseau', O.enLigne());
    }
    racine.addEventListener('online', function () { maj(); O.rejouer(); });
    racine.addEventListener('offline', maj);
    maj();
  };

  /* ---------- Statistiques d'usage (restent sur l'ordinateur) ---------- */
  var U = {};
  U.noter = function (quoi) {
    var s = S.stock.lire('usage', {}), k = String(quoi).slice(0, 80);
    s[k] = s[k] || {n: 0, dernier: ''}; s[k].n++; s[k].dernier = S.u.jour();
    S.stock.ecrire('usage', s);
  };
  U.compte = function (quoi) { var s = S.stock.lire('usage', {}); return s[quoi] ? s[quoi].n : 0; };
  U.classement = function (n) {
    var s = S.stock.lire('usage', {});
    return Object.keys(s).map(function (k) { return {quoi: k, n: s[k].n, dernier: s[k].dernier}; }).sort(function (a, b) { return b.n - a.n; }).slice(0, n || 20);
  };
  /* Écrans jamais ou peu utilisés : à simplifier ou à retirer */
  U.peuUtilises = function (ecrans) { return ecrans.filter(function (e) { return U.compte('ecran:' + e) < 3; }); };
  U.effacer = function () { S.stock.ecrire('usage', {}); };
  U._init = function () {
    U.noter('lancement');
    if (!S.aDom) return;
    /* compte les clics sur les éléments qui ont un data-ecran ou un id */
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-ecran],button[id],a[id]');
      if (t) U.noter(t.dataset.ecran ? 'ecran:' + t.dataset.ecran : 'clic:' + t.id);
    }, true);
  };

  /* ---------- Plantages ---------- */
  var C = {};
  C.liste = function () { return S.stock.lire('plantages', []); };
  C.noter = function (err, ou) {
    var l = C.liste();
    var e = {quand: S.u.maintenant(), ou: ou || '', message: String(err && err.message || err), pile: String(err && err.stack || '').split('\n').slice(0, 6).join('\n'),
      logiciel: S.conf.logiciel, version: S.conf.version, socle: S.version};
    if (l[0] && l[0].message === e.message && l[0].ou === e.ou) { l[0].fois = (l[0].fois || 1) + 1; l[0].quand = e.quand; }
    else l.unshift(e);
    if (l.length > 50) l.length = 50;
    S.stock.ecrire('plantages', l);
    S.emettre('plantage', e);
    return e;
  };
  /* Lien GitHub pré-rempli (signalement) */
  C.lienGitHub = function (e) {
    e = e || C.liste()[0]; if (!e || !S.conf.depot) return '';
    var titre = '[Plantage] ' + e.message.slice(0, 80);
    var corps = 'Logiciel : ' + e.logiciel + ' ' + e.version + ' (socle ' + e.socle + ')\nQuand : ' + e.quand + '\nOù : ' + e.ou + '\n\n```\n' + e.message + '\n' + e.pile + '\n```\n\nCe que je faisais : ';
    return 'https://github.com/' + S.conf.depot + '/issues/new?title=' + encodeURIComponent(titre) + '&body=' + encodeURIComponent(corps) + '&labels=plantage';
  };
  C._init = function () {
    if (!S.aDom) return;
    racine.addEventListener('error', function (ev) { C.noter(ev.error || ev.message, ev.filename ? ev.filename.split('/').pop() + ':' + ev.lineno : 'page'); });
    racine.addEventListener('unhandledrejection', function (ev) { C.noter(ev.reason, 'promesse'); });
  };

  /* ---------- Performances ---------- */
  var F = {_marques: []};
  F.marquer = function (nom) { F._marques.push({nom: nom, ms: Math.round(Date.now() - (S._debut || Date.now()))}); };
  F.demarrage = function () { return F._marques; };
  /* Fait un gros travail par morceaux sans figer l'écran */
  F.parMorceaux = function (elements, fn, taille) {
    taille = taille || 200;
    return new Promise(function (ok) {
      var i = 0;
      (function suite() {
        var fin = Math.min(elements.length, i + taille);
        for (; i < fin; i++) fn(elements[i], i);
        if (i < elements.length) setTimeout(suite, 0); else ok(elements.length);
      })();
    });
  };
  /* Liste de milliers de lignes : seules les lignes visibles sont dessinées */
  F.listeVirtuelle = function (conteneur, elements, dessiner, hauteurLigne) {
    hauteurLigne = hauteurLigne || 36;
    conteneur.style.overflowY = 'auto'; conteneur.style.position = 'relative';
    var plein = document.createElement('div'); plein.style.height = (elements.length * hauteurLigne) + 'px';
    var vue = document.createElement('div'); vue.style.position = 'absolute'; vue.style.left = 0; vue.style.right = 0;
    conteneur.innerHTML = ''; conteneur.appendChild(plein); conteneur.appendChild(vue);
    function rendre() {
      var debut = Math.max(0, Math.floor(conteneur.scrollTop / hauteurLigne) - 5);
      var fin = Math.min(elements.length, debut + Math.ceil(conteneur.clientHeight / hauteurLigne) + 10);
      vue.style.top = (debut * hauteurLigne) + 'px';
      vue.innerHTML = '';
      for (var i = debut; i < fin; i++) { var l = dessiner(elements[i], i); l.style.height = hauteurLigne + 'px'; vue.appendChild(l); }
    }
    conteneur.onscroll = rendre; rendre();
    return {rafraichir: function (nouv) { elements = nouv || elements; plein.style.height = (elements.length * hauteurLigne) + 'px'; rendre(); }};
  };
  F._init = function () {
    if (S.aDom && racine.addEventListener) racine.addEventListener('load', function () { F.marquer('page chargée'); });
  };

  /* ---------- Mode démo / anonymisation ---------- */
  var D = {};
  var NOMS = ['Martin', 'Bernard', 'Petit', 'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Michel', 'Garcia'];
  var VILLES = ['Villeneuve', 'Saint-Martin', 'Montclar', 'Beaulieu', 'Roquefort', 'Fontaine'];
  function hashN(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  /* Remplace noms, mails, téléphones, adresses et (option) prix par des valeurs fictives stables */
  D.anonymiser = function (donnees, opts) {
    opts = opts || {};
    var champsNom = opts.noms || ['nom', 'client', 'contact', 'prenom', 'responsable', 'chef', 'maitre_ouvrage'];
    var champsVille = opts.villes || ['ville', 'commune', 'adresse', 'lieu'];
    var champsPrix = opts.prix || [];
    function marche(o, cle) {
      if (Array.isArray(o)) return o.map(function (x) { return marche(x, cle); });
      if (o && typeof o === 'object') { var r = {}; Object.keys(o).forEach(function (k) { r[k] = marche(o[k], k); }); return r; }
      if (typeof o === 'string') {
        var k = String(cle || '').toLowerCase();
        if (/mail/.test(k) || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(o)) return 'contact' + (hashN(o) % 100) + '@exemple.fr';
        if (/tel|phone|portable/.test(k) || /^(\+33|0)[\d .-]{8,}$/.test(o)) return '06 00 00 ' + String(hashN(o) % 100).padStart(2, '0') + ' 00';
        if (champsNom.indexOf(k) >= 0) return NOMS[hashN(o) % NOMS.length] + (o.indexOf(' ') > 0 ? ' ' + 'ABCDEFGHJK'[hashN(o + 'x') % 10] + '.' : '');
        if (champsVille.indexOf(k) >= 0) return VILLES[hashN(o) % VILLES.length];
        if (/siret|iban|bic/.test(k)) return '•••';
      }
      if (typeof o === 'number' && champsPrix.indexOf(String(cle)) >= 0) return Math.round(o * (0.8 + (hashN(cle + o) % 40) / 100) * 100) / 100;
      return o;
    }
    return marche(donnees);
  };
  /* Mode démo : les vraies données sont mises de côté, remplacées par une copie anonymisée ou des données d'exemple */
  D.actif = function () { return !!S.stock.lire('demo', null); };
  D.activer = function (exemple, opts) {
    if (D.actif()) return;
    var vraies = {};
    S.clesDonnees().forEach(function (k) { vraies[k] = S.brut.get(k); });
    S.stock.ecrire('demo', {vraies: vraies, depuis: S.u.maintenant()});
    var H = S.historique; if (H) H._enCours = true;
    try {
      Object.keys(vraies).forEach(function (k) {
        var v; try { v = JSON.parse(vraies[k]); } catch (e) { return; }
        var nv = exemple && exemple[k] !== undefined ? exemple[k] : D.anonymiser(v, opts);
        S.brut.set(k, JSON.stringify(nv));
      });
    } finally { if (H) H._enCours = false; }
    if (S.aDom) document.documentElement.classList.add('sc-demo');
    S.emettre('demo', true);
  };
  D.desactiver = function () {
    var d = S.stock.lire('demo', null); if (!d) return;
    var H = S.historique; if (H) H._enCours = true;
    try {
      S.clesDonnees().forEach(function (k) { if (!(k in d.vraies)) S.brut.del(k); });
      Object.keys(d.vraies).forEach(function (k) { S.brut.set(k, d.vraies[k]); });
    } finally { if (H) H._enCours = false; }
    S.stock.effacer('demo');
    if (S.aDom) document.documentElement.classList.remove('sc-demo');
    S.emettre('demo', false);
  };
  D._init = function () { if (S.aDom && D.actif()) document.documentElement.classList.add('sc-demo'); };

  /* ---------- Voix : dictée et commandes ---------- */
  var V = {_commandes: []};
  var NOMBRES = {un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, cinquante: 50, cent: 100};
  /* Socle.voix.commande(/ajoute (\S+) (.+?) au chantier (.+)/, (m) => …, 'ajoute 12 gabions au chantier d’Apt') */
  V.commande = function (motif, fn, exemple) { V._commandes.push({motif: motif, fn: fn, exemple: exemple}); };
  V.nombre = function (mot) { var m = String(mot).toLowerCase().replace(',', '.'); return isFinite(+m) ? +m : NOMBRES[m]; };
  V.comprendre = function (phrase) {
    var p = String(phrase).trim().replace(/\s+/g, ' ');
    for (var i = 0; i < V._commandes.length; i++) {
      var m = V._commandes[i].motif.exec(p);
      if (m) return {commande: V._commandes[i], morceaux: m};
    }
    return null;
  };
  V.executer = function (phrase) {
    var c = V.comprendre(phrase);
    if (!c) { S.notifications && S.notifications.toast('Commande non comprise : « ' + phrase + ' »', 'warn'); return false; }
    c.commande.fn(c.morceaux); return true;
  };
  V.disponible = function () { return !!(racine.SpeechRecognition || racine.webkitSpeechRecognition) && !(S.conf.pont && S.conf.pont.electron); };
  V.ecouter = function (surTexte) {
    var R = racine.SpeechRecognition || racine.webkitSpeechRecognition;
    if (!V.disponible()) { S.notifications && S.notifications.toast('Dictée indisponible ici : utilisez la dictée du système (Mac : touche Fn deux fois · Windows : touche Windows + H)', 'info'); return null; }
    var r = new R(); r.lang = 'fr-FR'; r.interimResults = false;
    r.onresult = function (e) { var t = e.results[0][0].transcript; (surTexte || V.executer)(t); };
    r.start(); return r;
  };

  S.horsligne = O;
  S.usage = U;
  S.plantages = C;
  S.perf = F;
  S.demo = D;
  S.voix = V;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== interface.js ===== */
/*
 * Socle 2.0 — Interface commune : barre d'état (enregistré, réseau, profil, version,
 * recherche, assistant, notifications) et panneau « Réglages communs »
 * (sauvegardes, profils, affichage, sécurité, IA, historique, corbeille, usage, démo, plantages).
 *
 *   Socle.ui.installer({barre: true});   // barre en bas, si le logiciel n'a pas déjà la sienne
 *   Socle.ui.reglages();                  // ouvre le panneau (aussi : Ctrl+,)
 */
(function (racine) {
  'use strict';
  var S = racine.Socle;
  var e = function (s) { return S.u.esc(s); };

  S.ui.installer = function (opts) {
    opts = opts || {};
    if (!S.aDom) return;
    function poser() {
      if (opts.barre !== false && !document.querySelector('.sc-barre')) {
        var b = S.ui.el('<footer class="sc-barre" role="status">' +
          '<span class="sc-enreg">● Enregistré</span><span class="sc-etat-reseau"></span><span class="sc-profil-nom"></span>' +
          '<span class="sc-demo-badge">MODE DÉMO</span><span class="sc-esp"></span>' +
          '<button data-aide="Recherche universelle (Ctrl+K)" class="sc-b-rech">🔍 Rechercher <kbd>Ctrl K</kbd></button>' +
          '<button data-aide="Assistant IA (Ctrl+I)" class="sc-b-ia">💡</button>' +
          '<button data-aide="Notifications" class="sc-b-cloche">🔔<span class="sc-cloche-n" hidden></span></button>' +
          '<button data-aide="Réglages communs (Ctrl+,)" class="sc-b-reg">⚙</button>' +
          '<span class="sc-version">' + e(S.conf.logiciel) + ' ' + e(S.conf.version) + '</span></footer>');
        b.querySelector('.sc-b-rech').onclick = function () { S.recherche.ouvrir(); };
        b.querySelector('.sc-b-ia').onclick = function () { S.ia.ouvrir(); };
        b.querySelector('.sc-b-cloche').onclick = function () { S.notifications.ouvrirCentre(); };
        b.querySelector('.sc-b-reg').onclick = function () { S.ui.reglages(); };
        b.querySelector('.sc-profil-nom').onclick = function () { S.famille.choisirProfilAvecCode(); };
        document.body.appendChild(b);
        document.documentElement.classList.add('sc-avec-barre');
      }
      majBarre();
      S.notifications._badge();
      S.sur('profil', majBarre);
      S.sur('modification', function () { var x = document.querySelector('.sc-enreg'); if (x) { x.textContent = '◌ Modifié'; x.classList.add('sc-modif'); } });
      S.sur('sauvegarde', function () { var x = document.querySelector('.sc-enreg'); if (x) { x.textContent = '● Enregistré'; x.classList.remove('sc-modif'); } });
      S.horsligne._init && S.emettre('reseau', S.horsligne.enLigne());
      var r = document.querySelector('.sc-etat-reseau'); if (r) r.textContent = S.horsligne.enLigne() ? '● En ligne' : '○ Hors ligne';
    }
    if (document.body) poser(); else document.addEventListener('DOMContentLoaded', poser);
    S.raccourci('Ctrl+,', 'Réglages communs', S.ui.reglages);
    S.recherche.commande('Réglages communs', S.ui.reglages, 'Ctrl+,');
    S.recherche.commande('Sauvegarder maintenant', function () { S.sauvegarde.sauvegarder('manuelle').then(function () { S.notifications.toast('Sauvegarde faite', 'ok'); }); }, 'Ctrl+Maj+S');
    S.recherche.commande('Restaurer une sauvegarde', function () { S.ui.reglages('sauvegardes'); });
    S.recherche.commande('Ouvrir la corbeille', function () { S.ui.reglages('historique'); });
    S.recherche.commande('Changer de profil', function () { S.famille.choisirProfilAvecCode(); });
    S.recherche.commande('Mode sombre / clair', function () { var r = S.accessibilite.reglages(); S.accessibilite.regler({theme: r.theme === 'sombre' ? 'clair' : 'sombre'}); }, 'Ctrl+Maj+D');
    S.recherche.commande('Aide et visite guidée', function () { S.aide.ouvrir(); }, 'F1');
    S.recherche.commande('Verrouiller', function () { S.securite.verrouiller(); }, 'Ctrl+Maj+L');
  };
  function majBarre() {
    var p = S.profils.actif(), x = document.querySelector('.sc-profil-nom');
    if (x) x.textContent = (p.avatar || '🙂') + ' ' + p.nom;
  }

  /* ---------- Panneau Réglages communs ---------- */
  var ONGLETS = [
    ['sauvegardes', 'Sauvegardes'], ['profils', 'Profils'], ['affichage', 'Affichage'], ['securite', 'Sécurité'],
    ['ia', 'Assistant IA'], ['historique', 'Historique et corbeille'], ['usage', 'Statistiques'], ['avance', 'Avancé']
  ];
  S.ui.reglages = function (onglet) {
    onglet = typeof onglet === 'string' ? onglet : 'sauvegardes';
    var p = S.ui.panneau('Réglages communs', '<nav class="sc-onglets">' + ONGLETS.map(function (o) {
      return '<button data-o="' + o[0] + '" class="' + (o[0] === onglet ? 'sc-on' : '') + '">' + o[1] + '</button>';
    }).join('') + '</nav><div class="sc-contenu">Chargement…</div>');
    p.classList.add('sc-large');
    p.querySelectorAll('.sc-onglets button').forEach(function (b) { b.onclick = function () { S.ui.reglages(b.dataset.o); }; });
    var c = p.querySelector('.sc-contenu');
    Promise.resolve(VUES[onglet](c)).catch(function (err) { c.innerHTML = '<p class="sc-bad">' + e(err.message) + '</p>'; });
  };
  function q(c, s) { return c.querySelector(s); }
  function admin(c) { if (!S.profils.peut('reglages')) { c.innerHTML = '<p class="sc-vide">Réservé au profil administrateur.</p>'; return false; } return true; }

  var VUES = {
    sauvegardes: async function (c) {
      var l = await S.sauvegarde.liste(), d = S.stock.lire('sauvegarde-dossier2', '');
      var ou = S.sauvegarde._cible() === undefined ? '' : (S.conf.pont && S.conf.pont.ecrireSauvegarde ? 'Dans Documents/Didail/Sauvegardes' : 'Dans ce navigateur (5 dernières) — exportez un fichier pour la garder ailleurs');
      c.innerHTML = '<p>' + e(ou) + '</p><p><button class="sc-btn sc-prim sc-sv">Sauvegarder maintenant</button> <button class="sc-btn sc-ex">Exporter un fichier…</button> <label class="sc-btn">Importer un fichier…<input type="file" accept=".json" hidden></label></p>' +
        (S.conf.pont && S.conf.pont.choisirDossier ? '<p>2ᵉ copie (NAS, Google Drive…) : <b>' + e(d || 'aucune') + '</b> <button class="sc-btn sc-d2">Choisir…</button></p>' : '') +
        '<table class="sc-table"><tr><th>Date</th><th>Type</th><th>Version</th><th></th></tr>' + l.map(function (s) {
          return '<tr><td>' + e(S.u.dateFr(s.date)) + '</td><td>' + e(s.raison) + '</td><td>' + e(s.version) + '</td><td><button class="sc-lien" data-id="' + e(s.id) + '">Restaurer</button></td></tr>';
        }).join('') + '</table>' + (l.length ? '' : '<p class="sc-vide">Pas encore de sauvegarde.</p>');
      q(c, '.sc-sv').onclick = function () { S.sauvegarde.sauvegarder('manuelle').then(function () { S.notifications.toast('Sauvegarde faite', 'ok'); S.ui.reglages('sauvegardes'); }); };
      q(c, '.sc-ex').onclick = function () {
        var mdp = racine.prompt('Mot de passe pour chiffrer le fichier (laisser vide = non chiffré) :', '');
        if (mdp === null) return;
        S.sauvegarde.exporterFichier(mdp || null).then(function (n) { S.notifications.toast('Fichier exporté : ' + n, 'ok'); });
      };
      q(c, 'input[type=file]').onchange = function (ev) {
        var f = ev.target.files[0]; if (!f) return;
        f.text().then(function (t) {
          return S.sauvegarde.importerTexte(t).catch(function (err) {
            if (err.motDePasse) return S.sauvegarde.importerTexte(t, racine.prompt('Mot de passe du fichier :'));
            throw err;
          });
        }).then(function () { S.notifications.toast('Données importées', 'ok'); if (S.conf.recharger) S.conf.recharger(); else racine.location.reload(); })
          .catch(function (err) { S.notifications.toast(err.message, 'bad'); });
      };
      var d2 = q(c, '.sc-d2'); if (d2) d2.onclick = async function () { var x = await S.conf.pont.choisirDossier(); if (x) { S.stock.ecrire('sauvegarde-dossier2', x); S.ui.reglages('sauvegardes'); } };
      c.querySelectorAll('[data-id]').forEach(function (b) {
        b.onclick = function () { S.ui.confirmer('Remettre les données de cette sauvegarde ? (L’état actuel est sauvegardé avant, vous pourrez revenir en arrière.)', function () { S.sauvegarde.restaurer(b.dataset.id); }); };
      });
    },
    profils: function (c) {
      var l = S.profils.liste(), act = S.profils.actif();
      c.innerHTML = '<table class="sc-table"><tr><th></th><th>Nom</th><th>Rôle</th><th>Âge</th><th>Écran / jour</th><th>Points</th><th></th></tr>' + l.map(function (p) {
        var cn = S.badges.carnet(p.id);
        return '<tr><td>' + e(p.avatar) + '</td><td>' + e(p.nom) + (p.id === act.id ? ' <small>(actif)</small>' : '') + '</td><td>' + e(p.role) + '</td><td>' + e(p.age || '') + '</td><td>' + (p.minutesParJour ? p.minutesParJour + ' min (' + S.ecran.utilise(p.id) + ' utilisées)' : '—') + '</td><td>' + cn.points + ' · niv. ' + cn.niveau + ' · ' + cn.badges.length + ' 🏅</td><td><button class="sc-lien" data-c="' + e(p.id) + '">Choisir</button>' + (S.profils.peut('reglages') && p.id !== act.id ? ' <button class="sc-lien" data-r="' + e(p.id) + '">Retirer</button>' : '') + '</td></tr>';
      }).join('') + '</table>' + (S.profils.peut('reglages') ? '<h3>Ajouter un profil</h3><p class="sc-form"><input class="n" placeholder="Prénom"> <select class="r"><option value="adulte">Adulte</option><option value="enfant">Enfant</option><option value="admin">Administrateur</option><option value="invite">Invité (lecture seule)</option></select> <input class="a" type="number" min="1" max="99" placeholder="Âge" style="width:5em"> <input class="m" type="number" min="0" placeholder="Min/jour" style="width:6em"> <input class="v" placeholder="🙂" style="width:3em"> <button class="sc-btn sc-prim sc-aj">Ajouter</button></p><p class="sc-note">Les enfants de 6 ans et moins ont le mode simple (grosses images). « Min/jour » = temps d’écran maximum (0 = sans limite).</p>' : '');
      c.querySelectorAll('[data-c]').forEach(function (b) { b.onclick = function () { S.profils.choisir(b.dataset.c); S.ui.reglages('profils'); }; });
      c.querySelectorAll('[data-r]').forEach(function (b) { b.onclick = function () { try { S.profils.retirer(b.dataset.r); S.ui.reglages('profils'); } catch (err) { S.notifications.toast(err.message, 'bad'); } }; });
      var aj = q(c, '.sc-aj'); if (aj) aj.onclick = function () {
        try { S.profils.ajouter({nom: q(c, '.n').value.trim(), role: q(c, '.r').value, age: +q(c, '.a').value || null, minutesParJour: +q(c, '.m').value || 0, avatar: q(c, '.v').value || '🙂'}); S.ui.reglages('profils'); }
        catch (err) { S.notifications.toast(err.message, 'bad'); }
      };
    },
    affichage: function (c) {
      var r = S.accessibilite.reglages();
      function sel(nom, opts) { return '<select data-k="' + nom + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(r[nom]) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; }
      c.innerHTML = '<p class="sc-form"><label>Thème ' + sel('theme', [['auto', 'Comme le système'], ['clair', 'Clair'], ['sombre', 'Sombre']]) + '</label></p>' +
        '<p class="sc-form"><label>Décor de saison ' + sel('saison', [['auto', 'Automatique (' + S.accessibilite.saisonDu() + ')'], ['aucune', 'Aucun'], ['noel', 'Noël'], ['printemps', 'Printemps'], ['ete', 'Été'], ['automne', 'Automne'], ['halloween', 'Halloween'], ['hiver', 'Hiver']]) + '</label></p>' +
        '<p class="sc-form"><label>Taille du texte <input data-k="texte" type="range" min="80" max="160" step="10" value="' + r.texte + '"> <span>' + r.texte + ' %</span></label></p>' +
        '<p class="sc-form"><label>Densité ' + sel('densite', [['confort', 'Confort'], ['compacte', 'Compacte'], ['gros', 'Gros boutons (gants, chantier)']]) + '</label></p>' +
        '<p class="sc-form"><label><input data-k="contraste" type="checkbox"' + (r.contraste ? ' checked' : '') + '> Contraste renforcé</label> <label><input data-k="animations" type="checkbox"' + (r.animations ? ' checked' : '') + '> Animations</label></p>' +
        '<p class="sc-form"><label>Vitesse de lecture à voix haute <input data-k="voix" type="range" min="0.6" max="1.6" step="0.1" value="' + r.voix + '"></label> <button class="sc-btn sc-essai">Essayer</button></p>' +
        '<p class="sc-form"><label>Langue <select class="sc-lg"><option value="fr">Français</option><option value="en">English</option><option value="es">Español</option></select></label> <small>(textes communs ; le reste du logiciel reste en français pour l’instant)</small></p>';
      c.querySelectorAll('[data-k]').forEach(function (i) {
        i.onchange = i.oninput = function () {
          var v = i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value;
          var o = {}; o[i.dataset.k] = v; S.accessibilite.regler(o);
          if (i.dataset.k === 'texte') i.nextElementSibling.textContent = v + ' %';
        };
      });
      q(c, '.sc-essai').onclick = function () { S.accessibilite.lire('Bonjour, voici la lecture à voix haute de ' + S.conf.logiciel + '.'); };
      var lg = q(c, '.sc-lg'); lg.value = S.traduction.langue; lg.onchange = function () { S.traduction.choisir(lg.value); };
    },
    securite: function (c) {
      if (!admin(c)) return;
      var v = S.stock.lire('verrou', null);
      c.innerHTML = '<p>' + (v ? '🔒 Un code de verrouillage est actif. Verrouillage automatique après <input class="dl" type="number" min="0" value="' + (v.minutes || 0) + '" style="width:4em"> min d’inactivité (0 = jamais).' : 'Aucun code de verrouillage.') + '</p>' +
        '<p class="sc-form"><input class="cd" type="password" inputmode="numeric" maxlength="8" placeholder="Nouveau code (4 à 8 chiffres)"> <button class="sc-btn sc-prim sc-def">' + (v ? 'Changer le code' : 'Définir un code') + '</button>' + (v ? ' <button class="sc-btn sc-ret">Retirer le code</button>' : '') + '</p>' +
        '<p class="sc-note">Conseillé pour Le Carnet de Bourse, Le Carnet de Comptes et la gestion d’affaires. Le code sert aussi de « code parent » pour quitter un profil enfant. Les fichiers exportés peuvent être chiffrés (AES-256) par mot de passe.</p>';
      q(c, '.sc-def').onclick = function () { S.securite.definirCode(q(c, '.cd').value).then(function () { S.notifications.toast('Code enregistré', 'ok'); S.ui.reglages('securite'); }).catch(function (err) { S.notifications.toast(err.message, 'bad'); }); };
      var r = q(c, '.sc-ret'); if (r) r.onclick = function () { S.securite.retirerCode(); S.ui.reglages('securite'); };
      var dl = q(c, '.dl'); if (dl) dl.onchange = function () { S.securite.delai(+dl.value); };
    },
    ia: function (c) {
      if (!admin(c)) return;
      var r = S.ia.reglages();
      c.innerHTML = '<p class="sc-form"><label>Clé Gemini <input class="k" type="password" value="' + e(r.cle) + '" style="width:22em"></label> <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Obtenir une clé gratuite</a></p>' +
        '<p class="sc-form"><label>Modèle <input class="m" value="' + e(r.modele) + '"></label> <label>Plafond par jour <input class="p" type="number" min="1" value="' + r.plafondJour + '" style="width:5em"></label></p>' +
        '<p>Restant aujourd’hui : <b>' + S.ia.restantAujourdhui() + '</b> demandes. Les réponses déjà données sont gardées en mémoire (pas de nouvelle demande pour la même question).</p>' +
        '<p><button class="sc-btn sc-prim sc-ok">Enregistrer</button> <button class="sc-btn sc-test">Tester</button> <button class="sc-btn sc-vc">Vider le cache</button></p><p class="sc-res"></p>';
      q(c, '.sc-ok').onclick = function () { S.ia.regler({cle: q(c, '.k').value.trim(), modele: q(c, '.m').value.trim() || 'gemini-2.5-flash', plafondJour: +q(c, '.p').value || 200}); S.notifications.toast('Réglages IA enregistrés', 'ok'); };
      q(c, '.sc-test').onclick = function () { q(c, '.sc-res').textContent = '…'; S.ia.demander('Réponds seulement « OK ».', {sansCache: true, contexte: null}).then(function (x) { q(c, '.sc-res').textContent = '✅ ' + x.texte + ' (' + x.source + ')'; }).catch(function (err) { q(c, '.sc-res').textContent = '❌ ' + err.message; }); };
      q(c, '.sc-vc').onclick = function () { S.stock.ecrire('ia-cache', {}); S.notifications.toast('Cache vidé', 'ok'); };
    },
    historique: function (c) {
      var j = S.historique.journal().slice(0, 40), co = S.corbeille.liste();
      c.innerHTML = '<p><button class="sc-btn sc-an">↶ Annuler (Ctrl+Z)</button> <button class="sc-btn sc-re">↷ Rétablir (Ctrl+Maj+Z)</button></p>' +
        '<h3>Corbeille (' + co.length + ') — vidée automatiquement après 30 jours</h3>' + (co.length ? '<table class="sc-table">' + co.map(function (x) {
          return '<tr><td>' + e(x.libelle) + '</td><td>' + e(x.type) + '</td><td>' + e(S.u.dateFr(x.quand)) + '</td><td><button class="sc-lien" data-id="' + e(x.id) + '">Restaurer</button></td></tr>';
        }).join('') + '</table>' + (S.profils.peut('supprimer') ? '<p><button class="sc-btn sc-vd">Vider la corbeille</button></p>' : '') : '<p class="sc-vide">La corbeille est vide.</p>') +
        '<h3>Dernières modifications</h3>' + (j.length ? '<table class="sc-table">' + j.map(function (x) {
          return '<tr><td>' + e(S.u.dateFr(x.quand)) + '</td><td>' + e(x.qui) + '</td><td>' + e(x.libelle || x.cle) + '</td></tr>';
        }).join('') + '</table>' : '<p class="sc-vide">Aucune modification notée.</p>');
      q(c, '.sc-an').onclick = function () { S.historique.annuler(); S.ui.reglages('historique'); };
      q(c, '.sc-re').onclick = function () { S.historique.retablir(); S.ui.reglages('historique'); };
      c.querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { S.corbeille.restaurer(b.dataset.id); S.notifications.toast('Restauré', 'ok'); S.ui.reglages('historique'); }; });
      var vd = q(c, '.sc-vd'); if (vd) vd.onclick = function () { S.ui.confirmer('Vider définitivement la corbeille ?', function () { S.corbeille.vider(); S.ui.reglages('historique'); }); };
    },
    usage: function (c) {
      var t = S.usage.classement(25), dm = S.perf.demarrage();
      c.innerHTML = '<p class="sc-note">Ces chiffres restent sur cet ordinateur. Ils servent à savoir quels écrans servent vraiment.</p>' +
        '<table class="sc-table"><tr><th>Écran / action</th><th>Fois</th><th>Dernière</th></tr>' + t.map(function (x) { return '<tr><td>' + e(x.quoi) + '</td><td>' + x.n + '</td><td>' + e(x.dernier) + '</td></tr>'; }).join('') + '</table>' +
        '<h3>Démarrage</h3><p>' + dm.map(function (m) { return e(m.nom) + ' : ' + m.ms + ' ms'; }).join(' · ') + '</p><p><button class="sc-btn sc-ef">Remettre à zéro</button></p>';
      q(c, '.sc-ef').onclick = function () { S.usage.effacer(); S.ui.reglages('usage'); };
    },
    avance: function (c) {
      var pl = S.plantages.liste().slice(0, 10), fa = S.horsligne.enAttente();
      c.innerHTML = '<h3>Mode démo</h3><p>' + (S.demo.actif() ? 'Le mode démo est <b>actif</b> : les données affichées sont fictives, vos vraies données sont mises de côté. <button class="sc-btn sc-prim sc-dm">Revenir à mes données</button>' : 'Pour montrer le logiciel (au groupe, à des collègues) sans dévoiler noms, téléphones, adresses et prix. <button class="sc-btn sc-dm">Activer le mode démo</button>') + '</p>' +
        '<h3>Actions en attente de réseau (' + fa.length + ')</h3>' + (fa.length ? '<p><button class="sc-btn sc-rj">Réessayer maintenant</button></p>' : '<p class="sc-vide">Rien en attente.</p>') +
        '<h3>Plantages notés (' + pl.length + ')</h3>' + (pl.length ? '<table class="sc-table">' + pl.map(function (x, i) { return '<tr><td>' + e(S.u.dateFr(x.quand)) + '</td><td>' + e(x.message) + (x.fois > 1 ? ' (×' + x.fois + ')' : '') + '</td><td>' + (S.conf.depot ? '<a href="' + e(S.plantages.lienGitHub(x)) + '" target="_blank" rel="noopener">Signaler</a>' : '') + '</td></tr>'; }).join('') + '</table>' : '<p class="sc-vide">Aucun plantage. 👍</p>') +
        '<h3>À propos</h3><p>' + e(S.conf.logiciel) + ' ' + e(S.conf.version) + ' · socle ' + S.version + ' · suite ' + e((S.SUITES[S.conf.suite] || {}).nom || S.conf.suite) + '</p>';
      q(c, '.sc-dm').onclick = function () {
        S.ui.fermerPanneau();
        if (S.demo.actif()) { S.demo.desactiver(); S.notifications.toast('Vos vraies données sont revenues', 'ok'); } else { S.demo.activer(null, S.conf.demo); S.notifications.toast('Mode démo : données fictives', 'warn'); }
        if (S.conf.recharger) S.conf.recharger(); else racine.location.reload();
      };
      var rj = q(c, '.sc-rj'); if (rj) rj.onclick = function () { S.horsligne.rejouer().then(function () { S.ui.reglages('avance'); }); };
    }
  };
  S.ui._vues = VUES;
})(typeof window !== 'undefined' ? window : globalThis);
