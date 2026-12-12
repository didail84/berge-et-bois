/*
 * Berge & Bois — branchement du socle 2.0
 * ------------------------------------------------------------------
 * Données suivies (sauvegarde, historique, Ctrl+Z, mode démo) : toutes les clés « structubois.* ».
 * Recherche Ctrl+K : projets, onglets, articles du stock, chantiers de la base commune.
 * Alertes du jour : articles du stock sous le seuil, projet sans nom.
 * Assistant (Ctrl+I) : connaît le projet ouvert ; règles hors ligne pour les questions courantes.
 */
(function () {
  'use strict';
  var S = window.Socle;
  if (!S) return;
  var V = (window.QUALITE_JOURNAL && window.QUALITE_JOURNAL[0] && window.QUALITE_JOURNAL[0].version) || '1.5.0';

  function ouvrirOnglet(t) { var b = document.querySelector('.tab[data-tab="' + t + '"]'); if (b) b.click(); }
  function projets() { try { return lsGet(LS_PROJ) || {}; } catch (e) { return {}; } }
  function ouvrirProjet(nom) {
    var d = projets()[nom]; if (!d) return;
    try { setProject(Object.assign({}, DEFAULT_PROJECT, d)); fillSelects(); V3.fitted = false; VARIANTS = null; run(); S.notifications.toast('Projet « ' + nom + ' » ouvert', 'ok'); }
    catch (e) { S.plantages.noter(e, 'ouvrir projet'); }
  }

  S.init({
    logiciel: 'Berge & Bois', version: V, suite: 'chantier', prefixe: 'structubois.',
    depot: 'didail84/berge-et-bois',
    recharger: function (cle) {
      /* Ctrl+Z sur le projet ouvert : on recharge le projet sans recharger la page */
      if (cle === 'structubois.courant') {
        try { setProject(Object.assign({}, DEFAULT_PROJECT, lsGet(LS_CUR) || {})); fillSelects(); V3.fitted = false; VARIANTS = null; run(); return; } catch (e) { /* sinon rechargement complet */ }
      }
      location.reload();
    },
    demo: {noms: ['nom', 'client', 'contact', 'responsable', 'maitreOuvrage', 'moa'], villes: ['ville', 'commune', 'adresse', 'lieu'], prix: ['prix', 'pu', 'prixUnitaire', 'montant']}
  });
  S.ui.installer({barre: true});

  /* ---------- Recherche universelle ---------- */
  S.recherche.source('Projets', function () {
    return Object.keys(projets()).map(function (n) { var p = projets()[n] || {}; return {titre: n, sous: (p.type || 'projet') + (p.L && p.W ? ' · ' + p.L + ' × ' + p.W + ' m' : ''), type: 'projet', id: n, ouvrir: function () { ouvrirProjet(n); }}; });
  });
  var ONGLETS = {structure: 'Structure', editeur: 'Éditeur', plan: 'Plan', site: 'Site', v3d: 'Vue 3D', assemblages: 'Assemblages', fondations: 'Fondations', debit: 'Débit', devis: 'Devis', chantier: 'Chantier', suivi: 'Suivi de chantier', stock: 'Stock', analyses: 'Analyses', regles: 'Règles', outils: 'Outils', note: 'Note de calcul', phototheque: 'Photothèque', whatsapp: 'Photos WhatsApp', photo: 'Photo', fiches: 'Fiches', biblio: 'Bibliothèque'};
  S.recherche.source('Onglets', function () {
    return Object.keys(ONGLETS).filter(function (t) { return document.querySelector('.tab[data-tab="' + t + '"]'); })
      .map(function (t) { return {titre: ONGLETS[t], sous: 'Aller à l’onglet', mots: t, ouvrir: function () { ouvrirOnglet(t); S.usage.noter('ecran:' + t); }}; });
  });
  S.recherche.source('Stock', function () {
    try { return STK.S.articles.map(function (a) { return {titre: a.designation || a.code, sous: 'Stock · ' + a.code + (a.emplacement ? ' · ' + a.emplacement : ''), mots: a.categorie, ouvrir: function () { ouvrirOnglet('stock'); }}; }); }
    catch (e) { return []; }
  });
  S.recherche.commande('Nouveau projet', function () { var b = document.getElementById('btn-new'); if (b) b.click(); });

  /* ---------- Alertes du jour ---------- */
  S.alertes.source(function () {
    var t = [];
    try {
      var st = stkStocks();
      STK.S.articles.forEach(function (a) { if (a.seuil > 0 && (st[a.code] || 0) <= a.seuil) t.push({texte: 'Stock bas : ' + (a.designation || a.code) + ' (' + (st[a.code] || 0) + ' ' + (a.unite || '') + ')', niveau: 'warn', ouvrir: function () { ouvrirOnglet('stock'); }}); });
    } catch (e) { /* stock pas chargé */ }
    try { if (/^Nouveau projet|^Terrasse sur pilotis — jardin$/.test(PROJ.nom)) t.push({texte: 'Le projet ouvert n’a pas encore de nom', niveau: 'info'}); } catch (e) { /* rien */ }
    return t;
  });
  setTimeout(function () {
    var a = S.alertes.du_jour().filter(function (x) { return x.niveau === 'warn' || x.niveau === 'bad'; });
    if (a.length) S.notifications.ajouter(a.length + ' alerte(s) aujourd’hui : ' + a[0].texte + (a.length > 1 ? '…' : ''), 'warn');
  }, 4000);

  /* ---------- Assistant ---------- */
  function majContexte() {
    try { S.ia.contexte({type: 'projet Berge & Bois', nom: PROJ.nom, donnees: {type: PROJ.type, longueur_m: PROJ.L, largeur_m: PROJ.W, hauteur_m: PROJ.H, modules: (PROJ.modules || []).length}}); } catch (e) { /* rien */ }
  }
  majContexte(); setInterval(majContexte, 5000);
  S.ia.regle(function (q) {
    if (/classe d.emploi|classe 4|autoclave/i.test(q)) return 'Bois en contact avec le sol ou l’eau douce : classe d’emploi 4 (EN 335). Au-dessus du sol mais exposé : classe 3. Vérifiez la classe indiquée par le fournisseur.';
    if (/entraxe/i.test(q)) return 'Les entraxes de lambourdes et solives sont calculés dans l’onglet Structure (Eurocode 5). Ouvrez la Note de calcul pour le détail.';
    return null;
  });
  S.ia.suggestion(function () {
    try { if (PROJ.type === 'ponton' && !(PROJ.modules || []).length) return 'Ponton sans module : pensez aux fondations et aux garde-corps.'; } catch (e) { /* rien */ }
    return null;
  });

  /* ---------- Base commune : les projets deviennent des chantiers partagés ---------- */
  S.base.charger().then(function (b) {
    var deja = {}; b.chantier.forEach(function (c) { deja[S.u.norm(c.nom)] = true; });
    Object.keys(projets()).forEach(function (n) {
      if (n && n !== 'Sans nom' && !deja[S.u.norm(n)]) S.base.enregistrer('chantier', {nom: n, source: 'Berge & Bois'}, true);
    });
  }).catch(function () {});
  S.sur('ouvrir', function (o) { if (o && o.type === 'chantier' && o.id) { S.base.liste('chantier').then(function (l) { var c = l.find(function (x) { return x.id === o.id; }); if (c && projets()[c.nom]) ouvrirProjet(c.nom); }); } });

  /* ---------- Aide et visite guidée ---------- */
  S.aide.visite([
    {selecteur: '#btn-new', texte: 'Créez un nouveau projet ici (terrasse, ponton, passerelle, berge…).'},
    {selecteur: '.tab[data-tab="structure"]', texte: 'Les onglets en haut : structure, plan, 3D, devis, chantier, stock…'},
    {selecteur: '.sc-b-rech', texte: 'Nouveau : Ctrl+K cherche partout (projets, onglets, articles du stock).'},
    {selecteur: '.sc-b-reg', texte: 'Nouveau : sauvegardes automatiques, profils, mode sombre, code de verrouillage, mode démo.'}
  ]);
  S.aide.page({titre: 'Annuler une erreur', texte: 'Ctrl+Z annule la dernière modification enregistrée, Ctrl+Maj+Z la rétablit. L’historique complet est dans Réglages communs › Historique.'});
  S.aide.page({titre: 'Retrouver une ancienne version de mes données', texte: 'Réglages communs › Sauvegardes : une copie par jour, une toutes les 30 minutes en cas de modification, et une avant chaque mise à jour. « Restaurer » remet les données (l’état actuel est sauvegardé avant).'});
  S.aide.page({titre: 'Montrer le logiciel sans dévoiler mes chantiers', texte: 'Réglages communs › Avancé › Mode démo : noms, téléphones, adresses et prix sont remplacés par des valeurs fictives. Vos vraies données reviennent quand vous quittez le mode démo.'});

  /* ---------- Badges ---------- */
  S.badges.definir({id: 'bb-10-projets', nom: '10 projets enregistrés', icone: '🏗', compteur: 'projet-enregistre', seuil: 10});
  try {
    var save0 = Store.save.bind(Store);
    Store.save = function (P) { S.badges.gagner('projet-enregistre', 5, 'Projet « ' + (P.nom || '') + ' » enregistré'); return save0(P); };
    var rem0 = Store.remove.bind(Store);
    Store.remove = function (nom) { var d = projets()[nom]; if (d) S.corbeille.jeter('projet', d, nom, function (o) { Store.save(o); }); return rem0(nom); };
    S.corbeille.quandRestaurer('projet', function (o) { Store.save(o); });
  } catch (e) { /* Store absent */ }

  /* ---------- Socle 3.0 : Le Carrefour — nouveautés, prochainement, liens avec les autres logiciels ---------- */
  var SC = window.Socle;
  SC.conf.nouveautes = [{version: '1.5.0', date: '2026-12-12', lignes: [
    "Envoyer (📤 en bas de la fenêtre, Ctrl+Maj+E) : par WhatsApp ou par mail, avec le PDF de l’écran affiché ; carnet de contacts commun à tous les logiciels.",
    "Imprimer (🖨, Ctrl+P) : avec l’en-tête de la société, la date, les numéros de page et la mention © DIDIER BELTRAN en pied de page.",
    "Documents et photos (📎, Ctrl+Maj+J) : pièces jointes rangées par dossier ; Numériser avec le scanner de l’ordinateur, la caméra ou une photo — recadrée, contrastée, plusieurs pages réunies en un seul PDF."
  ]}, {version: '1.4.1', date: '2026-12-09', lignes: [
    'Mention de propriété en bas de la fenêtre : © DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite.',
    'Fiabilité : une dimension impossible (infinie ou démesurée) arrête le calcul avec un message clair au lieu de figer la fenêtre.',
    'Catalogue et options du devis : recalcul regroupé après une série de saisies (plus de saccades), quantités et prix négatifs ou illisibles ignorés (bibliothèque de prix comprise).'
  ]}, {version: '1.4.0', date: '2026-12-05', lignes: [
    {texte: 'Le Carrefour (Ctrl+Maj+K) : tous vos logiciels en tuiles, « Reprendre » là où vous en étiez, chercher dans tous les logiciels, santé de l’ensemble, copie de toutes les sauvegardes sur clé USB ou NAS.', aller: function () { window.Socle.carrefour.ouvrir(); }},
    {texte: 'Réglages communs : thème, taille du texte, densité, langue, niveau d’affichage, clé de l’assistant IA, code de verrouillage, profils et en-tête société (PDF, devis) — changés une fois, appliqués dans tous les logiciels.', aller: function () { window.Socle.ui.reglages('communs'); }},
    {texte: 'Fenêtre : Ctrl+Alt+← → ↑ ↓ rangent la fenêtre sur une moitié de l’écran (Ctrl+Alt+Entrée : grande), bords des panneaux à tirer à la souris, dispositions mémorisées, mode chantier à gros boutons (Ctrl+Alt+M).', aller: function () { window.Socle.fenetre.ouvrirDispositions(); }},
    'Passer d’un logiciel à l’autre : Ctrl+Maj+1 à 9 pour vos favoris, « Côte à côte » pour en ouvrir un à droite de celui-ci, fiche chantier commune, presse-papiers chantier.',
    'Niveau d’affichage des calculs : Simple (la réponse en clair), Détail ou Expert (Réglages communs › Affichage).',
    {texte: 'Prochainement : votez pour les nouveautés qui vous serviraient et notez vos idées (Ctrl+K › « Mon idée »).', aller: function () { window.Socle.carrefour.ouvrirProchainement(); }}
  ]}].concat(SC.conf.nouveautes || []);
  SC.conf.prochainement = [
    {id: "fleche", titre: "Flèche et vibrations des planchers", texte: "Vérification Eurocode 5 des planchers et pontons (confort au pas)."},
    {id: "plans", titre: "Plans de détail cotés", texte: "Assemblages et fondations en PDF A3."},
    {id: "vegetal", titre: "Génie végétal chiffré", texte: "Fascines, boutures et lits de plants dans le devis."}
  ];

  if (typeof Store !== 'undefined' && Store.save) { var sv3 = Store.save; Store.save = function (P) { try { SC.carrefour.noter({type: 'projet', titre: 'Projet ' + ((P && P.nom) || ''), chantier: P && P.nom}); } catch (e) { /* rien */ } return sv3.apply(Store, arguments); }; }
})();
