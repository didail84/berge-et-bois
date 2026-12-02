/*
 * Contrôle qualité — module commun du socle (didail84/socle)
 * ------------------------------------------------------------------
 * Le même fichier est copié tel quel dans chaque logiciel (app/qualite/).
 * Une correction ici doit être reportée partout (voir SOCLE_QUALITE_VERSION).
 *
 * Ce qu'il apporte :
 *  1. Banc d'essai   — cas de référence (résultat connu à l'avance) relancés
 *                      à chaque version ; un seul échec bloque la livraison.
 *  2. Garde-fous     — valeurs hors limites et résultats incohérents signalés
 *                      dans l'appli, au moment où ils se produisent.
 *  3. Double calcul  — deux méthodes indépendantes comparées, alerte si écart.
 *  4. Fiabilité      — badges « vérifié / source / IA / à confirmer ».
 *  5. Fraîcheur      — date de dernière vérification de chaque source.
 *  6. Signaler       — rapport d'erreur prêt à envoyer (GitHub ou copier-coller).
 *  7. Journal        — historique des versions lisible dans l'appli.
 *
 * Fonctionne dans la page (appli installée et page Claude) et sous Node.
 */
(function (racine) {
  'use strict';

  var SOCLE_QUALITE_VERSION = '1.0.0';
  var CLE_ALERTES = 'qualite-alertes';
  var CLE_ERREURS = 'qualite-erreurs';
  var CLE_BOUTON = 'qualite-bouton';
  var MAX_JOURNAL = 200;

  var Q = {
    version: SOCLE_QUALITE_VERSION,
    conf: {logiciel: 'Logiciel', version: '', depot: '', couleur: '#1F7A52', sources: [], journal: [], exempleErreur: ''},
    _cas: [],
    _alertes: [],
    _erreurs: [],
    dernierRapport: null
  };

  /* ---------- Utilitaires ---------- */
  var aDom = typeof document !== 'undefined' && typeof window !== 'undefined';
  function maintenant() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
  function nombre(v) { return typeof v === 'number' && isFinite(v); }
  function fr(n, d) {
    if (!nombre(n)) return String(n);
    d = d == null ? 3 : d;
    return Number(n).toLocaleString('fr-FR', {maximumFractionDigits: d});
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function lire(cle, defaut) {
    try { var v = racine.localStorage && racine.localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch (e) { return defaut; }
  }
  function ecrire(cle, val) {
    try { if (racine.localStorage) racine.localStorage.setItem(cle, JSON.stringify(val)); } catch (e) { /* stockage plein ou interdit */ }
  }
  function EchecControle(message) { this.name = 'EchecControle'; this.message = message; }
  EchecControle.prototype = Object.create(Error.prototype);

  /* ---------- Réglages du logiciel ----------
     Qualite.config({logiciel, version, depot:'didail84/xxx', couleur, sources:[...], journal:[...]})
     sources : [{nom, type:'verifie'|'source'|'ia'|'a-confirmer', origine, verifieLe:'AAAA-MM-JJ', revoirApres: jours}]
     journal : [{version, date, lignes:[...]}] (le plus récent en premier) */
  Q.config = function (c) {
    for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) Q.conf[k] = c[k];
    return Q;
  };

  /* ==================================================================
     1. BANC D'ESSAI
     ================================================================== */
  /* Qualite.cas('Nom lisible', function (t) { t.proche(...); }, {groupe:'Calculs', etat:false})
     etat:true = le cas touche aux données en mémoire : lancé seulement par le banc complet
     (GitHub, ou bouton « Banc complet »), jamais en silence au démarrage. */
  Q.cas = function (nom, fn, opts) {
    opts = opts || {};
    Q._cas.push({nom: nom, fn: fn, groupe: opts.groupe || 'Général', etat: !!opts.etat});
    return Q;
  };

  function Testeur(nom) { this.nom = nom; this.controles = 0; this.notes = []; }
  Testeur.prototype.vrai = function (cond, message) {
    this.controles++;
    if (!cond) throw new EchecControle(message || 'condition fausse');
  };
  Testeur.prototype.egal = function (val, attendu, libelle) {
    this.controles++;
    var a = JSON.stringify(val), b = JSON.stringify(attendu);
    if (a !== b) throw new EchecControle((libelle || 'valeur') + ' : obtenu ' + a + ', attendu ' + b);
  };
  /* tolérance relative (0.01 = 1 %) ; tolAbs pour les valeurs proches de zéro */
  Testeur.prototype.proche = function (val, attendu, tolRel, libelle, tolAbs) {
    this.controles++;
    tolRel = tolRel == null ? 0.01 : tolRel;
    tolAbs = tolAbs == null ? 1e-9 : tolAbs;
    if (!nombre(val)) throw new EchecControle((libelle || 'valeur') + ' : pas un nombre (' + val + ')');
    var ecart = Math.abs(val - attendu), lim = Math.max(Math.abs(attendu) * tolRel, tolAbs);
    if (ecart > lim) {
      var pct = attendu ? (ecart / Math.abs(attendu) * 100) : Infinity;
      throw new EchecControle((libelle || 'valeur') + ' : obtenu ' + fr(val, 4) + ', attendu ' + fr(attendu, 4) +
        ' (écart ' + (isFinite(pct) ? fr(pct, 2) + ' %' : fr(ecart, 4)) + ', toléré ' + fr(tolRel * 100, 2) + ' %)');
    }
  };
  Testeur.prototype.entre = function (val, min, max, libelle) {
    this.controles++;
    if (!nombre(val) || val < min || val > max) throw new EchecControle((libelle || 'valeur') + ' : ' + fr(val, 4) + ' hors de [' + fr(min) + ' ; ' + fr(max) + ']');
  };
  Testeur.prototype.fini = function (val, libelle) {
    this.controles++;
    if (!nombre(val)) throw new EchecControle((libelle || 'valeur') + ' : ' + val + ' (calcul impossible)');
  };
  Testeur.prototype.note = function (txt) { this.notes.push(String(txt)); };

  /* Lance les cas. opts.complet = aussi les cas « etat ». Renvoie le rapport. */
  Q.lancer = function (opts) {
    opts = opts || {};
    var debut = Date.now(), resultats = [];
    Q._cas.forEach(function (c) {
      if (c.etat && !opts.complet) { resultats.push({nom: c.nom, groupe: c.groupe, statut: 'ignore', message: 'lancé seulement par le banc complet'}); return; }
      var t = new Testeur(c.nom), t0 = Date.now();
      try {
        c.fn(t);
        resultats.push({nom: c.nom, groupe: c.groupe, statut: 'ok', controles: t.controles, notes: t.notes, ms: Date.now() - t0});
      } catch (e) {
        resultats.push({nom: c.nom, groupe: c.groupe, statut: 'echec', controles: t.controles,
          message: e && e.name === 'EchecControle' ? e.message : 'Erreur du programme : ' + (e && e.message ? e.message : e),
          pile: e && e.stack && e.name !== 'EchecControle' ? String(e.stack).split('\n').slice(0, 4).join('\n') : '', ms: Date.now() - t0});
      }
    });
    var r = {
      logiciel: Q.conf.logiciel, version: Q.conf.version, socleQualite: SOCLE_QUALITE_VERSION,
      date: maintenant(), duree_ms: Date.now() - debut, complet: !!opts.complet,
      total: resultats.filter(function (x) { return x.statut !== 'ignore'; }).length,
      reussis: resultats.filter(function (x) { return x.statut === 'ok'; }).length,
      echecs: resultats.filter(function (x) { return x.statut === 'echec'; }).length,
      controles: resultats.reduce(function (s, x) { return s + (x.controles || 0); }, 0),
      resultats: resultats
    };
    r.ok = r.echecs === 0 && r.total > 0;
    Q.dernierRapport = r;
    if (aDom) majBouton();
    return r;
  };

  /* Texte lisible du rapport (console GitHub, presse-papiers) */
  Q.texteRapport = function (r) {
    r = r || Q.dernierRapport;
    if (!r) return 'Banc d’essai pas encore lancé.';
    var l = [];
    l.push('Banc d’essai — ' + r.logiciel + ' ' + r.version + ' — ' + r.date);
    l.push((r.ok ? 'RÉUSSI' : 'ÉCHEC') + ' : ' + r.reussis + '/' + r.total + ' cas, ' + r.controles + ' contrôles, ' + r.duree_ms + ' ms');
    var groupe = '';
    r.resultats.forEach(function (x) {
      if (x.groupe !== groupe) { groupe = x.groupe; l.push(''); l.push('[' + groupe + ']'); }
      var s = x.statut === 'ok' ? '  ✔ ' : x.statut === 'echec' ? '  ✘ ' : '  – ';
      l.push(s + x.nom + (x.statut === 'ok' ? ' (' + x.controles + ' contrôles)' : x.message ? ' — ' + x.message : ''));
      if (x.pile) l.push('      ' + x.pile.replace(/\n/g, '\n      '));
    });
    return l.join('\n');
  };

  /* ==================================================================
     2. GARDE-FOUS
     ================================================================== */
  /* Signale un problème à l'utilisateur, sans bloquer l'appli. */
  Q.alerte = function (message, details) {
    var a = {date: maintenant(), message: String(message), details: details ? String(details) : ''};
    var der = Q._alertes[Q._alertes.length - 1];
    if (der && der.message === a.message) return a; // pas de répétition
    Q._alertes.push(a);
    if (Q._alertes.length > MAX_JOURNAL) Q._alertes.shift();
    ecrire(CLE_ALERTES, Q._alertes.slice(-50));
    if (aDom) { notifier('⚠️ ' + a.message, 'alerte'); majBouton(); }
    else if (typeof console !== 'undefined') console.warn('[Qualité] ' + a.message);
    return a;
  };

  /* Vérifie qu'une valeur est dans ses limites ; la renvoie telle quelle.
     Qualite.borne(v, {min, max, libelle, unite}) */
  Q.borne = function (v, o) {
    o = o || {};
    var lib = o.libelle || 'Valeur', u = o.unite ? ' ' + o.unite : '';
    if (!nombre(v)) Q.alerte(lib + ' : calcul impossible (' + v + ').');
    else if (o.min != null && v < o.min) Q.alerte(lib + ' = ' + fr(v) + u + ' : en dessous du minimum plausible (' + fr(o.min) + u + ').');
    else if (o.max != null && v > o.max) Q.alerte(lib + ' = ' + fr(v) + u + ' : au-dessus du maximum plausible (' + fr(o.max) + u + ').');
    return v;
  };

  /* ==================================================================
     3. DOUBLE CALCUL
     ================================================================== */
  /* Compare deux résultats obtenus par deux méthodes différentes.
     Renvoie true si l'écart est dans la tolérance, sinon alerte et false. */
  Q.doubleCalcul = function (libelle, a, b, tolRel) {
    tolRel = tolRel == null ? 0.02 : tolRel;
    if (!nombre(a) || !nombre(b)) { Q.alerte(libelle + ' : un des deux calculs est impossible.'); return false; }
    var ecart = Math.abs(a - b), ref = Math.max(Math.abs(a), Math.abs(b));
    if (ref > 1e-9 && ecart / ref > tolRel) {
      Q.alerte(libelle + ' : les deux méthodes ne donnent pas le même résultat (' + fr(a) + ' contre ' + fr(b) + ', écart ' + fr(ecart / ref * 100, 1) + ' %). Vérifie avant d’utiliser ce chiffre.');
      return false;
    }
    return true;
  };

  /* Ajoute un contrôle automatique après une fonction globale existante,
     sans toucher à son code : Qualite.surveiller('computeCore', function (resultat, args) {...})
     La fonction de contrôle appelle Qualite.alerte() si quelque chose cloche. */
  Q.surveiller = function (nomFonction, controle) {
    var g = racine;
    var origine = g[nomFonction];
    if (typeof origine !== 'function' || origine.__qualite) return false;
    var enveloppe = function () {
      var res = origine.apply(this, arguments);
      try { controle(res, arguments); } catch (e) { Q.alerte('Contrôle de ' + nomFonction + ' impossible : ' + (e && e.message)); }
      return res;
    };
    enveloppe.__qualite = true;
    enveloppe.origine = origine;
    try { g[nomFonction] = enveloppe; } catch (e) { return false; }
    return g[nomFonction] === enveloppe;
  };

  /* ==================================================================
     4 & 5. FIABILITÉ ET FRAÎCHEUR DES DONNÉES
     ================================================================== */
  var BADGES = {
    'verifie': {ico: '✅', txt: 'Vérifié', coul: '#1F7A52'},
    'source': {ico: '📚', txt: 'Source', coul: '#2C5DA8'},
    'ia': {ico: '🤖', txt: 'Estimation IA', coul: '#6A45A8'},
    'a-confirmer': {ico: '⚠️', txt: 'À confirmer', coul: '#C2571A'}
  };
  /* HTML d'un petit badge : Qualite.badge('ia') ou Qualite.badge('source', {origine:'INPN', date:'2026-11-01'}) */
  Q.badge = function (type, o) {
    o = o || {};
    var b = BADGES[type] || BADGES['a-confirmer'];
    var titre = b.txt + (o.origine ? ' — ' + o.origine : '') + (o.date ? ' (vérifié le ' + o.date.split('-').reverse().join('/') + ')' : '');
    return '<span class="qlt-badge" title="' + esc(titre) + '" style="--qlt-b:' + b.coul + '">' + b.ico + (o.court ? '' : ' ' + esc(b.txt)) + '</span>';
  };

  /* Âge (en jours) d'une source et état : 'ok' | 'a-revoir' | 'inconnu' */
  Q.fraicheur = function (src, aujourdhui) {
    if (!src || !src.verifieLe) return {etat: 'inconnu', jours: null};
    var j = Math.floor(((aujourdhui ? new Date(aujourdhui) : new Date()) - new Date(src.verifieLe)) / 86400000);
    var max = src.revoirApres || 365;
    return {etat: j > max ? 'a-revoir' : 'ok', jours: j, max: max};
  };
  Q.sourcesARevoir = function () {
    return (Q.conf.sources || []).filter(function (s) { return Q.fraicheur(s).etat !== 'ok'; });
  };

  /* ==================================================================
     6. JOURNAL D'ERREURS ET SIGNALEMENT
     ================================================================== */
  function noterErreur(message, ou) {
    Q._erreurs.push({date: maintenant(), message: String(message).slice(0, 500), ou: ou ? String(ou).slice(0, 300) : ''});
    if (Q._erreurs.length > MAX_JOURNAL) Q._erreurs.shift();
    ecrire(CLE_ERREURS, Q._erreurs.slice(-50));
  }
  Q.noterErreur = noterErreur;

  Q.texteSignalement = function (description) {
    var l = [];
    l.push('## ' + Q.conf.logiciel + ' ' + Q.conf.version);
    l.push('');
    l.push('**Ce qui ne va pas :**');
    l.push(description ? String(description) : '(à décrire : écran, valeurs saisies, résultat obtenu, résultat attendu)');
    l.push('');
    l.push('**Ordinateur :** ' + (typeof navigator !== 'undefined' ? navigator.userAgent : 'inconnu'));
    l.push('**Date :** ' + maintenant());
    var r = Q.dernierRapport;
    if (r) l.push('**Banc d’essai :** ' + (r.ok ? 'réussi' : 'ÉCHEC') + ' (' + r.reussis + '/' + r.total + ')');
    if (Q._alertes.length) { l.push(''); l.push('**Dernières alertes :**'); Q._alertes.slice(-8).forEach(function (a) { l.push('- ' + a.date + ' — ' + a.message); }); }
    if (Q._erreurs.length) { l.push(''); l.push('**Dernières erreurs du programme :**'); Q._erreurs.slice(-8).forEach(function (e) { l.push('- ' + e.date + ' — ' + e.message + (e.ou ? ' (' + e.ou + ')' : '')); }); }
    return l.join('\n');
  };

  /* Ouvre un signalement pré-rempli sur GitHub et copie le texte (pour le coller dans Claude) */
  Q.signaler = function (description) {
    var txt = Q.texteSignalement(description);
    copier(txt);
    if (Q.conf.depot && aDom) {
      var titre = 'Erreur signalée — ' + Q.conf.logiciel + ' ' + Q.conf.version;
      var corps = txt.length > 6000 ? txt.slice(0, 6000) + '\n…' : txt;
      var url = 'https://github.com/' + Q.conf.depot + '/issues/new?labels=' + encodeURIComponent('erreur signalée') +
        '&title=' + encodeURIComponent(titre) + '&body=' + encodeURIComponent(corps);
      try { racine.open(url, '_blank', 'noopener'); } catch (e) { /* page sans fenêtres : le texte est copié */ }
    }
    return txt;
  };

  function copier(txt) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(function () { copierSecours(txt); });
        return;
      }
    } catch (e) { /* on tente la méthode de secours */ }
    copierSecours(txt);
  }
  function copierSecours(txt) {
    if (!aDom) return;
    var z = document.createElement('textarea');
    z.value = txt; z.style.position = 'fixed'; z.style.opacity = '0';
    document.body.appendChild(z); z.select();
    try { document.execCommand('copy'); } catch (e) { /* rien */ }
    z.remove();
  }

  /* ==================================================================
     7. INTERFACE : bouton discret + panneau « Contrôle qualité »
     ================================================================== */
  var CSS = '' +
    '.qlt-btn{position:fixed;left:10px;bottom:10px;z-index:2147483000;width:34px;height:34px;border-radius:50%;border:0;cursor:pointer;' +
    'font:16px/34px system-ui,sans-serif;text-align:center;color:#fff;background:#6b7280;box-shadow:0 2px 8px rgba(0,0,0,.25);opacity:.55;transition:opacity .2s}' +
    '.qlt-btn:hover,.qlt-btn:focus{opacity:1}.qlt-btn.ok{background:#1F7A52}.qlt-btn.ko{background:#B42318;opacity:1}.qlt-btn.al{background:#C2571A;opacity:.9}' +
    '.qlt-btn i{position:absolute;top:-4px;right:-4px;min-width:16px;height:16px;border-radius:8px;background:#B42318;font:700 10px/16px system-ui;font-style:normal}' +
    '.qlt-voile{position:fixed;inset:0;z-index:2147483001;background:rgba(10,14,20,.45);display:flex;align-items:center;justify-content:center}' +
    '.qlt-pan{width:min(860px,94vw);max-height:88vh;display:flex;flex-direction:column;background:#fff;color:#1d2330;border-radius:12px;' +
    'box-shadow:0 20px 60px rgba(0,0,0,.35);font:14px/1.45 Inter,system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden}' +
    '.qlt-tete{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #e5e7eb}.qlt-tete b{font-size:16px;flex:1}' +
    '.qlt-x{border:0;background:none;font-size:20px;cursor:pointer;color:#6b7280}' +
    '.qlt-ong{display:flex;gap:2px;padding:0 12px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap}' +
    '.qlt-ong button{border:0;background:none;padding:10px 12px;cursor:pointer;color:#4b5563;border-bottom:2px solid transparent;font:inherit}' +
    '.qlt-ong button[aria-selected=true]{color:var(--qlt-acc);border-bottom-color:var(--qlt-acc);font-weight:600}' +
    '.qlt-corps{padding:16px 18px;overflow:auto}.qlt-corps h4{margin:14px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#6b7280}' +
    '.qlt-l{display:flex;gap:8px;padding:5px 0;border-bottom:1px solid #f1f2f4}.qlt-l span:first-child{width:18px;flex:none}.qlt-l small{color:#6b7280;display:block}' +
    '.qlt-res{padding:10px 12px;border-radius:8px;margin-bottom:8px;font-weight:600}.qlt-res.ok{background:#e8f5ee;color:#14532d}.qlt-res.ko{background:#fdecea;color:#7f1d1d}' +
    '.qlt-act{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.qlt-act button{border:1px solid #d1d5db;background:#fff;border-radius:7px;padding:7px 12px;cursor:pointer;font:inherit}' +
    '.qlt-act button.p{background:var(--qlt-acc);border-color:var(--qlt-acc);color:#fff}' +
    '.qlt-corps textarea{width:100%;min-height:90px;box-sizing:border-box;border:1px solid #d1d5db;border-radius:8px;padding:8px;font:inherit;background:#fff;color:#1d2330}' +
    '.qlt-badge{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;padding:1px 7px;border-radius:10px;border:1px solid var(--qlt-b);color:var(--qlt-b);white-space:nowrap}' +
    '.qlt-note{position:fixed;left:54px;bottom:12px;z-index:2147483002;max-width:min(520px,80vw);padding:10px 14px;border-radius:8px;background:#7c2d12;color:#fff;' +
    'font:13.5px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3)}' +
    '@media (prefers-color-scheme:dark){.qlt-pan{background:#161b22;color:#e6edf3}.qlt-tete,.qlt-ong{border-color:#30363d}.qlt-l{border-color:#21262d}' +
    '.qlt-act button{background:#21262d;color:#e6edf3;border-color:#30363d}.qlt-corps textarea{background:#0d1117;color:#e6edf3;border-color:#30363d}' +
    '.qlt-res.ok{background:#0f2e1d;color:#a7f3c5}.qlt-res.ko{background:#3b1212;color:#fecaca}}';

  var bouton = null, voile = null, ongletActif = 'banc';

  function installerStyle() {
    if (document.getElementById('qlt-style')) return;
    var s = document.createElement('style'); s.id = 'qlt-style'; s.textContent = CSS;
    document.head.appendChild(s);
  }
  function installerBouton() {
    if (bouton || lire(CLE_BOUTON, 'visible') === 'cache') return;
    bouton = document.createElement('button');
    bouton.className = 'qlt-btn'; bouton.type = 'button';
    bouton.setAttribute('aria-label', 'Contrôle qualité (Ctrl+Maj+Q)');
    bouton.title = 'Contrôle qualité (Ctrl+Maj+Q)';
    bouton.textContent = '🛡';
    bouton.addEventListener('click', function () { Q.ouvrir(); });
    document.body.appendChild(bouton);
    majBouton();
  }
  function majBouton() {
    if (!bouton) return;
    var r = Q.dernierRapport, n = Q._alertes.length;
    bouton.className = 'qlt-btn' + (r && !r.ok ? ' ko' : n ? ' al' : r ? ' ok' : '');
    bouton.innerHTML = '🛡' + (r && !r.ok ? '<i>' + r.echecs + '</i>' : n ? '<i>' + Math.min(n, 99) + '</i>' : '');
    bouton.title = r && !r.ok ? 'Contrôle qualité : ' + r.echecs + ' cas en échec' : n ? 'Contrôle qualité : ' + n + ' alerte(s)' : 'Contrôle qualité : tout est bon';
  }
  var minuterieNote = null;
  function notifier(txt) {
    if (!document.body) return;
    var n = document.querySelector('.qlt-note');
    if (!n) { n = document.createElement('div'); n.className = 'qlt-note'; n.setAttribute('role', 'status'); document.body.appendChild(n); n.addEventListener('click', function () { Q.ouvrir('alertes'); }); }
    n.textContent = txt;
    clearTimeout(minuterieNote);
    minuterieNote = setTimeout(function () { n.remove(); }, 9000);
  }

  function ligne(ico, titre, sous) {
    return '<div class="qlt-l"><span>' + ico + '</span><div>' + esc(titre) + (sous ? '<small>' + esc(sous) + '</small>' : '') + '</div></div>';
  }
  function pageBanc() {
    var r = Q.dernierRapport, h = '';
    if (!r) h += '<p>Le banc d’essai n’a pas encore tourné.</p>';
    else {
      h += '<div class="qlt-res ' + (r.ok ? 'ok' : 'ko') + '">' + (r.ok ? '✔ Tous les cas de référence sont justes' : '✘ ' + r.echecs + ' cas en échec — résultats à ne pas utiliser sans vérification') +
        ' · ' + r.reussis + '/' + r.total + ' cas, ' + r.controles + ' contrôles</div>';
      h += '<small>Lancé le ' + esc(r.date) + (r.complet ? ' (banc complet)' : ' (contrôle rapide au démarrage)') + ' — socle qualité ' + esc(r.socleQualite) + '</small>';
      var g = '';
      r.resultats.forEach(function (x) {
        if (x.groupe !== g) { g = x.groupe; h += '<h4>' + esc(g) + '</h4>'; }
        h += ligne(x.statut === 'ok' ? '✅' : x.statut === 'echec' ? '❌' : '➖', x.nom, x.statut === 'ok' ? x.controles + ' contrôles' + (x.notes && x.notes.length ? ' · ' + x.notes.join(' · ') : '') : x.message);
      });
    }
    h += '<div class="qlt-act"><button class="p" data-q="relancer">Relancer le contrôle rapide</button><button data-q="complet">Banc complet</button><button data-q="copier">Copier le rapport</button></div>';
    return h;
  }
  function pageAlertes() {
    var h = '<p>Les garde-fous surveillent les résultats pendant que tu travailles : valeur impossible, total incohérent, deux méthodes de calcul en désaccord…</p>';
    if (!Q._alertes.length) h += ligne('✅', 'Aucune alerte depuis l’ouverture.');
    Q._alertes.slice().reverse().forEach(function (a) { h += ligne('⚠️', a.message, a.date + (a.details ? ' — ' + a.details : '')); });
    if (Q._erreurs.length) { h += '<h4>Erreurs du programme</h4>'; Q._erreurs.slice().reverse().slice(0, 30).forEach(function (e) { h += ligne('🐞', e.message, e.date + (e.ou ? ' — ' + e.ou : '')); }); }
    h += '<div class="qlt-act"><button data-q="vider">Effacer la liste</button></div>';
    return h;
  }
  function pageSources() {
    var s = Q.conf.sources || [];
    var h = '<p>D’où viennent les données et quand elles ont été vérifiées pour la dernière fois.</p>';
    h += '<p>' + Q.badge('verifie') + ' contrôlé par le banc d’essai · ' + Q.badge('source') + ' base reconnue citée · ' + Q.badge('ia') + ' estimation, à vérifier · ' + Q.badge('a-confirmer') + ' donnée à revoir</p>';
    if (!s.length) h += ligne('ℹ️', 'Aucune source déclarée.');
    s.forEach(function (src) {
      var f = Q.fraicheur(src);
      var etat = f.etat === 'ok' ? (f.jours < 1 ? 'vérifiée aujourd’hui' : 'vérifiée il y a ' + f.jours + ' j') : f.etat === 'a-revoir' ? 'À REVOIR : vérifiée il y a ' + f.jours + ' j (max ' + f.max + ' j)' : 'date de vérification inconnue';
      h += '<div class="qlt-l"><span>' + (f.etat === 'ok' ? '🟢' : '🟠') + '</span><div>' + esc(src.nom) + ' ' + Q.badge(src.type || 'source', {court: true}) +
        '<small>' + esc(src.origine || '') + (src.origine ? ' — ' : '') + esc(etat) + '</small></div></div>';
    });
    return h;
  }
  function pageJournal() {
    var j = Q.conf.journal || [];
    var h = '';
    if (!j.length) h += '<p>Pas d’historique disponible.</p>';
    j.forEach(function (v) {
      h += '<h4>Version ' + esc(v.version) + (v.date ? ' — ' + esc(v.date.split('-').reverse().join('/')) : '') + '</h4>';
      (v.lignes || []).forEach(function (t) { h += ligne('•', t); });
    });
    return h;
  }
  function pageSignaler() {
    return '<p>Un résultat te paraît faux ? Décris-le ici (écran, valeurs saisies, ce que tu obtiens, ce que tu attendais). ' +
      'Le rapport est <b>copié</b> (à coller dans Claude) et, si tu es connecté à GitHub, un signalement s’ouvre sur le dépôt ' + esc(Q.conf.depot || '') + '.</p>' +
      '<textarea id="qlt-desc" placeholder="' + esc(Q.conf.exempleErreur || 'Ex. : écran, valeurs saisies, résultat obtenu, résultat attendu…') + '"></textarea>' +
      '<div class="qlt-act"><button class="p" data-q="signaler">Signaler l’erreur</button><button data-q="copiersig">Copier seulement</button></div>' +
      '<h4>Bouton 🛡</h4><div class="qlt-act"><button data-q="bouton">' + (lire(CLE_BOUTON, 'visible') === 'cache' ? 'Afficher le bouton 🛡' : 'Masquer le bouton 🛡 (Ctrl+Maj+Q reste actif)') + '</button></div>';
  }
  var PAGES = {banc: ['Banc d’essai', pageBanc], alertes: ['Garde-fous', pageAlertes], sources: ['Sources', pageSources], journal: ['Versions', pageJournal], signaler: ['Signaler une erreur', pageSignaler]};

  function dessiner() {
    if (!voile) return;
    var arevoir = Q.sourcesARevoir().length;
    var ong = Object.keys(PAGES).map(function (k) {
      var badge = k === 'alertes' && Q._alertes.length ? ' (' + Q._alertes.length + ')' : k === 'sources' && arevoir ? ' (' + arevoir + ')' : '';
      return '<button role="tab" data-o="' + k + '" aria-selected="' + (k === ongletActif) + '">' + PAGES[k][0] + badge + '</button>';
    }).join('');
    voile.innerHTML = '<div class="qlt-pan" role="dialog" aria-modal="true" aria-label="Contrôle qualité" style="--qlt-acc:' + esc(Q.conf.couleur) + '">' +
      '<div class="qlt-tete"><span>🛡</span><b>Contrôle qualité — ' + esc(Q.conf.logiciel) + ' ' + esc(Q.conf.version) + '</b><button class="qlt-x" data-q="fermer" aria-label="Fermer">×</button></div>' +
      '<div class="qlt-ong" role="tablist">' + ong + '</div><div class="qlt-corps">' + PAGES[ongletActif][1]() + '</div></div>';
  }
  Q.ouvrir = function (onglet) {
    if (!aDom) return;
    installerStyle();
    if (onglet && PAGES[onglet]) ongletActif = onglet;
    if (!voile) {
      voile = document.createElement('div'); voile.className = 'qlt-voile';
      voile.addEventListener('click', function (ev) {
        var t = ev.target;
        if (t === voile) return Q.fermer();
        var o = t.closest && t.closest('[data-o]'); if (o) { ongletActif = o.getAttribute('data-o'); return dessiner(); }
        var b = t.closest && t.closest('[data-q]'); if (!b) return;
        var q = b.getAttribute('data-q'), d = document.getElementById('qlt-desc');
        if (q === 'fermer') Q.fermer();
        else if (q === 'relancer') { Q.lancer(); dessiner(); }
        else if (q === 'complet') { Q.lancer({complet: true}); dessiner(); }
        else if (q === 'copier') { copier(Q.texteRapport()); notifier('Rapport copié.'); }
        else if (q === 'vider') { Q._alertes = []; Q._erreurs = []; ecrire(CLE_ALERTES, []); ecrire(CLE_ERREURS, []); majBouton(); dessiner(); }
        else if (q === 'signaler') { Q.signaler(d && d.value); notifier('Rapport copié. Colle-le dans Claude ou complète le signalement GitHub.'); }
        else if (q === 'copiersig') { copier(Q.texteSignalement(d && d.value)); notifier('Rapport copié : colle-le dans Claude.'); }
        else if (q === 'bouton') {
          var cache = lire(CLE_BOUTON, 'visible') === 'cache';
          ecrire(CLE_BOUTON, cache ? 'visible' : 'cache');
          if (cache) installerBouton(); else if (bouton) { bouton.remove(); bouton = null; }
          dessiner();
        }
      });
      document.body.appendChild(voile);
    }
    dessiner();
  };
  Q.fermer = function () { if (voile) { voile.remove(); voile = null; } };

  /* ---------- Démarrage dans la page ---------- */
  function demarrer() {
    Q._alertes = lire(CLE_ALERTES, []) || [];
    Q._erreurs = lire(CLE_ERREURS, []) || [];
    installerStyle();
    installerBouton();
    document.addEventListener('keydown', function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === 'Q' || ev.key === 'q')) { ev.preventDefault(); voile ? Q.fermer() : Q.ouvrir(); }
      else if (ev.key === 'Escape' && voile) Q.fermer();
    });
    /* Contrôle rapide au démarrage (cas sans effet sur les données), un peu après l'affichage */
    setTimeout(function () {
      if (racine.__BANC_ESSAI__) return; // le banc complet est lancé par le programme d'essai
      var r = Q.lancer();
      if (!r.ok && r.total) notifier('⚠️ Contrôle qualité : ' + r.echecs + ' cas de référence en échec. Clique sur 🛡 pour le détail avant d’utiliser les résultats.');
      var arevoir = Q.sourcesARevoir();
      if (arevoir.length) Q.alerte(arevoir.length + ' source(s) de données à revérifier (onglet Sources).');
    }, 2500);
  }
  if (aDom) {
    racine.addEventListener('error', function (ev) {
      if (ev && ev.message) noterErreur(ev.message, (ev.filename || '').split('/').pop() + ':' + (ev.lineno || ''));
    });
    racine.addEventListener('unhandledrejection', function (ev) {
      var r = ev && ev.reason; noterErreur(r && r.message ? r.message : String(r), 'promesse');
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = Q;
  racine.Qualite = Q;
})(typeof window !== 'undefined' ? window : globalThis);
