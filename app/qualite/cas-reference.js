/*
 * Berge & Bois — cas de référence du contrôle qualité
 * ------------------------------------------------------------------
 * Trois niveaux :
 *  A. Tables normatives : les valeurs du logiciel comparées aux normes,
 *     recopiées ici À LA MAIN et séparément (EN 338, EN 14080, EC5, NF EN 1991).
 *  B. Double calcul : poutre et poteau recalculés ici par les formules
 *     du cours (méthode indépendante), comparés à checkBeam / checkPost.
 *  C. Tous les ouvrages : chaque type calculé avec ses valeurs par défaut,
 *     sans valeur impossible, devis cohérent, et résultats identiques à la
 *     version de référence figée (toute modification devient visible).
 *  D. Cas réels de chantier (à compléter avec Didier).
 *
 * Les mêmes garde-fous surveillent aussi chaque calcul pendant l'utilisation.
 */
(function () {
  'use strict';
  var Q = window.Qualite;
  if (!Q) return;

  Q.config({
    logiciel: 'Berge & Bois',
    version: '1.1.0',
    depot: 'didail84/berge-et-bois',
    couleur: '#1F7A52',
    sources: [
      {nom: 'Classes de résistance des bois massifs', type: 'verifie', origine: 'NF EN 338 (résineux C : éd. 2016 ; feuillus D : éd. 2009)', verifieLe: '2026-12-02', revoirApres: 730},
      {nom: 'Bois lamellé-collé GL24h / GL28h', type: 'verifie', origine: 'NF EN 14080:2013', verifieLe: '2026-12-02', revoirApres: 730},
      {nom: 'Coefficients kmod, kdef, γM, kh', type: 'verifie', origine: 'NF EN 1995-1-1 (Eurocode 5) et annexe nationale', verifieLe: '2026-12-02', revoirApres: 730},
      {nom: 'Neige (zones, altitude) et vent (zones)', type: 'verifie', origine: 'NF EN 1991-1-3 et 1-4 + annexes nationales', verifieLe: '2026-12-02', revoirApres: 730},
      {nom: 'Prix de base des matériaux', type: 'a-confirmer', origine: 'Prix indicatifs intégrés — à remplacer par tes relevés fournisseurs (Bibliothèque › Prix)', verifieLe: '2026-11-24', revoirApres: 180},
      {nom: 'Règles DTU et réglementation urbanisme', type: 'source', origine: 'DTU 51.4, 43.4, code de l’urbanisme — textes résumés dans l’appli', verifieLe: '2026-11-24', revoirApres: 365}
    ],
    journal: window.QUALITE_JOURNAL || [],
    exempleErreur: 'Ex. : terrasse 4 × 3 m en pin, le devis donne 12 m³ de bois, c’est beaucoup trop…'
  });

  /* ================================================================
     A. TABLES NORMATIVES (valeurs saisies indépendamment du logiciel)
     ================================================================ */
  // fm, fc0, fc90, fv, E0,mean, E0,05, ρk, ρmean
  var EN338 = {
    C18: [18, 18, 2.2, 3.4, 9000, 6000, 320, 380],
    C24: [24, 21, 2.5, 4.0, 11000, 7400, 350, 420],
    C30: [30, 24, 2.7, 4.0, 12000, 8000, 380, 460],
    D30: [30, 23, 8.0, 3.0, 10000, 8000, 530, 640],
    D40: [40, 26, 8.3, 3.8, 11000, 9400, 590, 700],
    D50: [50, 29, 9.3, 4.6, 14000, 11800, 650, 780],
    D60: [60, 32, 10.5, 5.3, 17000, 14300, 700, 840],
    D70: [70, 34, 13.5, 6.0, 20000, 16800, 900, 1080],
    GL24h: [24, 24, 2.5, 3.5, 11500, 9600, 385, 420],
    GL28h: [28, 28, 2.5, 3.5, 12600, 10500, 425, 460]
  };
  var CHAMPS = ['fm', 'fc0', 'fc90', 'fv', 'E', 'E05', 'rk', 'rm'];

  Q.cas('Classes de résistance (EN 338 / EN 14080)', function (t) {
    Object.keys(EN338).forEach(function (cl) {
      t.vrai(MAT[cl], 'classe ' + cl + ' absente');
      CHAMPS.forEach(function (c, i) { t.proche(MAT[cl][c], EN338[cl][i], 0, cl + '.' + c); });
    });
  }, {groupe: 'A. Tables normatives'});

  Q.cas('Coefficients kmod et kdef (EC5 tableaux 3.1 et 3.2)', function (t) {
    var k12 = {perm: 0.60, long: 0.70, moyen: 0.80, court: 0.90, inst: 1.10}, k3 = {perm: 0.50, long: 0.55, moyen: 0.65, court: 0.70, inst: 0.90};
    [1, 2].forEach(function (sc) { Object.keys(k12).forEach(function (d) { t.proche(KMOD[sc][d], k12[d], 0, 'kmod SC' + sc + ' ' + d); }); });
    Object.keys(k3).forEach(function (d) { t.proche(KMOD[3][d], k3[d], 0, 'kmod SC3 ' + d); });
    t.proche(KDEF[1], 0.6, 0, 'kdef SC1'); t.proche(KDEF[2], 0.8, 0, 'kdef SC2'); t.proche(KDEF[3], 2.0, 0, 'kdef SC3');
  }, {groupe: 'A. Tables normatives'});

  Q.cas('γM et effet de hauteur kh (EC5 §2.4.1, §3.2, §3.3)', function (t) {
    t.proche(gammaM('C24'), 1.3, 0, 'γM bois massif'); t.proche(gammaM('GL24h'), 1.25, 0, 'γM lamellé-collé');
    t.proche(khOf('C24', 100), Math.min(Math.pow(150 / 100, 0.2), 1.3), 1e-9, 'kh massif h=100');
    t.proche(khOf('C24', 50), Math.pow(3, 0.2), 1e-9, 'kh massif h=50');
    t.proche(khOf('C24', 30), 1.3, 1e-9, 'kh massif plafonné à 1,3');
    t.proche(khOf('C24', 200), 1, 0, 'kh massif h≥150');
    t.proche(khOf('GL24h', 300), Math.min(Math.pow(600 / 300, 0.1), 1.1), 1e-9, 'kh lamellé h=300');
  }, {groupe: 'A. Tables normatives'});

  Q.cas('Neige et vent (Eurocode 1, annexes nationales)', function (t) {
    var sk = {A1: 0.45, A2: 0.45, B1: 0.55, B2: 0.55, C1: 0.65, C2: 0.65, D: 0.90, E: 1.40};
    Object.keys(sk).forEach(function (z) { t.proche(NEIGE[z], sk[z], 0, 'sk200 zone ' + z); t.proche(snowK(z, 150), sk[z], 1e-9, 'sk zone ' + z + ' à 150 m'); });
    // altitude, zones A à D : Δs = A/1000 − 0,20 (200–500 m) ; 1,5A/1000 − 0,45 (500–1000 m) ; 3,5A/1000 − 2,45 (1000–2000 m)
    // zone E : Δs = 1,5A/1000 − 0,30 ; 3,5A/1000 − 1,30 ; 7A/1000 − 4,80
    t.proche(snowK('A2', 400), 0.45 + 0.20, 1e-9, 'zone A2 à 400 m');
    t.proche(snowK('C1', 800), 0.65 + 0.75, 1e-9, 'zone C1 à 800 m');
    t.proche(snowK('D', 1200), 0.90 + 1.75, 1e-9, 'zone D à 1200 m');
    t.proche(snowK('E', 400), 1.40 + 0.30, 1e-9, 'zone E à 400 m');
    t.proche(snowK('E', 800), 1.40 + 1.50, 1e-9, 'zone E à 800 m');
    t.proche(snowK('E', 1500), 1.40 + 5.70, 1e-9, 'zone E à 1500 m');
    var vb = {'1': 22, '2': 24, '3': 26, '4': 28};
    Object.keys(vb).forEach(function (z) { t.proche(VENT[z], vb[z], 0, 'vb0 zone ' + z); });
  }, {groupe: 'A. Tables normatives'});

  /* ================================================================
     B. DOUBLE CALCUL — formules du cours, écrites ici séparément
     ================================================================ */
  // Poutre sur deux appuis, charge répartie : M = wL²/8, V = wL/2, f = 5wL⁴/384EI
  function poutreManuelle(o) {
    var m = EN338[o.cl], fm = m[0], fv = m[3], E = m[4], rm = m[7];
    var A = o.b * o.h, W = o.b * o.h * o.h / 6, I = o.b * Math.pow(o.h, 3) / 12, L = o.L * 1000;
    var poidsPropre = rm * 9.81 * A * 1e-9;                       // N/mm
    var g = o.g + poidsPropre, gM = 1.3;
    var kh = o.h < 150 ? Math.min(Math.pow(150 / o.h, 0.2), 1.3) : 1;
    var kmod = o.sc === 3 ? {perm: 0.5, moyen: 0.65} : {perm: 0.6, moyen: 0.8};
    var kdef = o.sc === 3 ? 2 : o.sc === 2 ? 0.8 : 0.6;
    function taux(w, k) {
      var M = w * L * L / 8, V = w * L / 2;
      return {flexion: (M / W) / (k * kh * fm / gM), cisaillement: (1.5 * V / (0.67 * A)) / (k * fv / gM)};
    }
    var c1 = taux(1.35 * g, kmod.perm), c2 = taux(1.35 * g + 1.5 * o.q, kmod.moyen);
    var fl = function (w) { return 5 * w * Math.pow(L, 4) / (384 * E * I); };
    var wfin = fl(g) * (1 + kdef) + fl(o.q) * (1 + o.psi2 * kdef);
    return {
      flexion: Math.max(c1.flexion, c2.flexion), cisaillement: Math.max(c1.cisaillement, c2.cisaillement),
      flecheInst: fl(o.q) / (L / o.lim.inst), flecheFin: wfin / (L / o.lim.fin)
    };
  }
  var POUTRES = [
    {nom: 'Solive C24 75×225, portée 4 m, terrasse', o: {b: 75, h: 225, shape: 'rect', L: 4, cant: 0, nSpans: 1, cl: 'C24', sc: 2, g: 0.5, q: 1.0, s: 0, Q: 0, wup: 0, ksys: 1, durq: 'moyen', psi2: 0.3, lim: {inst: 300, fin: 200}}},
    {nom: 'Lambourde chêne D30 45×70, portée 0,6 m, classe 3', o: {b: 45, h: 70, shape: 'rect', L: 0.6, cant: 0, nSpans: 1, cl: 'D30', sc: 3, g: 0.2, q: 1.5, s: 0, Q: 0, wup: 0, ksys: 1, durq: 'moyen', psi2: 0.3, lim: {inst: 300, fin: 200}}},
    {nom: 'Poutre C24 100×250, portée 5 m, très chargée', o: {b: 100, h: 250, shape: 'rect', L: 5, cant: 0, nSpans: 1, cl: 'C24', sc: 2, g: 1.2, q: 2.5, s: 0, Q: 0, wup: 0, ksys: 1, durq: 'moyen', psi2: 0.3, lim: {inst: 300, fin: 200}}}
  ];
  POUTRES.forEach(function (P) {
    Q.cas('Poutre — ' + P.nom, function (t) {
      var r = checkBeam(P.o), m = poutreManuelle(P.o);
      t.proche(r.r.flexion, m.flexion, 0.005, 'taux de flexion');
      t.proche(r.r.cisaillement, m.cisaillement, 0.005, 'taux de cisaillement');
      t.proche(r.r.flecheInst, m.flecheInst, 0.005, 'flèche instantanée');
      t.proche(r.r.flecheFin, m.flecheFin, 0.005, 'flèche finale');
      t.egal(r.ok, Math.max(m.flexion, m.cisaillement, m.flecheInst, m.flecheFin) <= 1.0001, 'verdict OK / pas OK');
      t.note('taux maxi ' + Math.round(r.max * 100) + ' %');
    }, {groupe: 'B. Double calcul (méthode indépendante)'});
  });
  // Valeur calculée à la main, pour ancrer la méthode elle-même (solive C24 75×225, 4 m)
  Q.cas('Poutre — valeur calculée à la main (σm = 7,17 MPa, taux 48,6 %)', function (t) {
    var r = checkBeam(POUTRES[0].o);
    t.proche(r.d.gov.sig, 7.17, 0.005, 'contrainte de flexion σm,d (MPa)');
    t.proche(r.r.flexion, 0.486, 0.005, 'taux de flexion');
  }, {groupe: 'B. Double calcul (méthode indépendante)'});

  // Poteau : flambement EC5 §6.3.2
  function poteauManuel(o) {
    var m = EN338[o.cl], fc0 = m[1], E05 = m[5], rm = m[7];
    var A = o.a * o.a, i = o.a / Math.sqrt(12), Lf = o.beta * o.H * 1000;
    var lrel = (Lf / i) / Math.PI * Math.sqrt(fc0 / E05);
    var k = 0.5 * (1 + 0.2 * (lrel - 0.3) + lrel * lrel);
    var kc = lrel <= 0.3 ? 1 : Math.min(1, 1 / (k + Math.sqrt(k * k - lrel * lrel)));
    var NG = o.NG + rm * 9.81 * A * 1e-9 * o.H;   // kN : poids propre (A en mm², H en m)
    var kmod = {perm: 0.6, moyen: 0.8};
    var r1 = (1.35 * NG * 1000 / A) / (kc * kmod.perm * fc0 / 1.3);
    var r2 = (1.35 * NG + 1.5 * o.NQ) * 1000 / A / (kc * kmod.moyen * fc0 / 1.3);
    return {taux: Math.max(r1, r2), kc: kc};
  }
  [{nom: 'Poteau C24 120×120, 2,5 m, 10 + 10 kN', o: {shape: 'carre', a: 120, H: 2.5, beta: 1, cl: 'C24', sc: 2, NG: 10, NQ: 10, NS: 0, Mw: 0, NW: 0, durQ: 'moyen'}},
   {nom: 'Poteau C24 90×90, 3 m, élancé', o: {shape: 'carre', a: 90, H: 3, beta: 1, cl: 'C24', sc: 2, NG: 4, NQ: 6, NS: 0, Mw: 0, NW: 0, durQ: 'moyen'}}
  ].forEach(function (P) {
    Q.cas(P.nom, function (t) {
      var r = checkPost(P.o), m = poteauManuel(P.o);
      t.proche(r.d.kc, m.kc, 0.002, 'coefficient de flambement kc');
      t.proche(r.r.flambement, m.taux, 0.005, 'taux de compression-flambement');
      t.note('taux ' + Math.round(r.r.flambement * 100) + ' %');
    }, {groupe: 'B. Double calcul (méthode indépendante)'});
  });

  /* ================================================================
     C. TOUS LES OUVRAGES : cohérence + comparaison à la version figée
     ================================================================ */
  var calculer = function (P) { return (window.computeCore.origine || window.computeCore)(P); };   // sans le garde-fou
  function projetType(type) {
    return Object.assign({}, DEFAULT_PROJECT, TYPES[type].defaults || {}, {type: type});
  }
  /* Vérifie un résultat de calcul ; renvoie la liste des anomalies (vide = bon) */
  function anomalies(R) {
    var pb = [];
    if (!R) return ['aucun résultat'];
    var fini = function (v) { return typeof v === 'number' && isFinite(v); };
    if (!fini(R.maxRatio)) pb.push('taux de travail maxi impossible (' + R.maxRatio + ')');
    ['volBois', 'poids', 'beton'].forEach(function (k) {
      var v = R.summary && R.summary[k];
      if (v != null && (!fini(v) || v < 0)) pb.push('résumé « ' + k + ' » = ' + v);
    });
    (R.elements || []).forEach(function (e) {
      if (e.res && !fini(e.res.max)) pb.push('élément « ' + e.nom + ' » : taux impossible');
    });
    (R.beton || []).forEach(function (b) { if (!fini(b.vol) || b.vol < 0) pb.push('béton « ' + b.des + ' » : volume ' + b.vol); });
    var D = R.devis;
    if (D) {
      (D.lines || []).forEach(function (l) {
        if (!fini(l.total)) pb.push('devis « ' + l.des + ' » : total impossible');
        else if (l.total < -0.005 && !/remise|réduction|déduction/i.test(l.des + ' ' + (l.cat || ''))) pb.push('devis « ' + l.des + ' » : total négatif');
        if (fini(l.qte) && l.qte < 0) pb.push('devis « ' + l.des + ' » : quantité négative');
      });
      var somme = (D.lines || []).reduce(function (s, l) { return s + (fini(l.total) ? l.total : 0); }, 0);
      var tol = function (a, b) { return Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 1e-6); };
      if (!tol(somme, D.fourn + D.mo)) pb.push('devis : la somme des lignes (' + somme.toFixed(2) + ' €) ≠ fournitures + main-d’œuvre (' + (D.fourn + D.mo).toFixed(2) + ' €)');
      if (!tol(D.ht, D.fourn + D.mo + D.marge)) pb.push('devis : total HT incohérent');
      if (!tol(D.ttc, D.ht + D.tva)) pb.push('devis : TTC ≠ HT + TVA');
      if (!fini(D.ttc) || D.ttc < 0) pb.push('devis : total TTC = ' + D.ttc);
    }
    return pb;
  }

  function empreinte(R) {
    var r2 = function (v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 1e4) / 1e4 : v; };
    return {
      maxRatio: r2(R.maxRatio), volBois: r2(R.summary.volBois || 0), beton: r2(R.summary.beton || 0),
      nElements: (R.elements || []).length, nQuinc: (R.quinc || []).length, ttc: r2(R.devis ? R.devis.ttc : 0), statut: R.status
    };
  }
  /* « npm run figer » : enregistre les résultats actuels comme nouvelle référence (après vérification !) */
  window.QUALITE_FIGER = function () {
    var o = {}; Object.keys(TYPES).forEach(function (ty) { o[ty] = empreinte(calculer(projetType(ty))); });
    return {variable: 'BB_REFERENCE_FIGEE', valeur: o};
  };

  Object.keys(TYPES).forEach(function (type) {
    Q.cas('Ouvrage « ' + TYPES[type].nom + ' » par défaut', function (t) {
      var R = calculer(projetType(type));
      var pb = anomalies(R);
      t.vrai(pb.length === 0, pb.join(' ; '));
      var ref = (window.BB_REFERENCE_FIGEE || {})[type];
      if (!ref) { t.note('pas encore de référence figée'); return; }
      var e = empreinte(R);
      t.proche(e.maxRatio, ref.maxRatio, 0.005, 'taux de travail maxi', 1e-4);
      t.proche(e.volBois, ref.volBois, 0.005, 'volume de bois (m³)', 1e-4);
      t.proche(e.beton, ref.beton, 0.005, 'volume de béton (m³)', 1e-4);
      t.egal(e.nElements, ref.nElements, 'nombre d’éléments calculés');
      t.egal(e.nQuinc, ref.nQuinc, 'nombre de lignes de quincaillerie');
      t.proche(e.ttc, ref.ttc, 0.005, 'total du devis TTC (€)', 0.01);
      t.egal(e.statut, ref.statut, 'verdict de l’ouvrage');
    }, {groupe: 'C. Tous les ouvrages (cohérence et non-régression)'});
  });

  /* ================================================================
     D. CAS RÉELS DE CHANTIER
     Pour chaque chantier réalisé : les données saisies + les quantités
     réellement posées. Tolérance conseillée 5 à 10 % (chutes, ajustements).
     ================================================================ */
  (window.BB_CAS_REELS || []).forEach(function (c) {
    Q.cas('Chantier réel — ' + c.nom, function (t) {
      var R = calculer(Object.assign(projetType(c.projet.type || 'terrasse'), c.projet));
      var pb = anomalies(R); t.vrai(pb.length === 0, pb.join(' ; '));
      var tol = c.tolerance == null ? 0.08 : c.tolerance;
      if (c.reel.volBois != null) t.proche(R.summary.volBois, c.reel.volBois, tol, 'volume de bois posé (m³)');
      if (c.reel.beton != null) t.proche(R.summary.beton, c.reel.beton, tol, 'volume de béton coulé (m³)');
      if (c.reel.ttc != null) t.proche(R.devis.ttc, c.reel.ttc, c.toleranceDevis == null ? 0.15 : c.toleranceDevis, 'montant facturé TTC (€)');
    }, {groupe: 'D. Chantiers réels'});
  });

  /* ================================================================
     GARDE-FOUS PENDANT L'UTILISATION : chaque calcul est contrôlé
     ================================================================ */
  Q.surveiller('computeCore', function (R) {
    var pb = anomalies(R);
    if (pb.length) Q.alerte('Résultat suspect pour « ' + ((R && R.P && R.P.nom) || 'ce projet') + ' » : ' + pb.slice(0, 2).join(' ; ') + (pb.length > 2 ? ' (+' + (pb.length - 2) + ')' : '') + '. Vérifie avant d’envoyer le devis.');
  });
  window.BB_ANOMALIES = anomalies;
})();
