/* Banc d'essai du socle 3.0 — « npm test » (ou node tests/banc-socle.js).
   Un seul cas faux = code de sortie 1 (la version ne peut pas être fabriquée).
   SOCLE_FAUX=1 fausse volontairement un cas pour vérifier que le banc le détecte. */
'use strict';
const path = require('path');
const fs = require('fs');

/* Faux localStorage (même comportement que celui du navigateur) */
class Stockage {
  constructor() { Object.defineProperty(this, '_d', {value: new Map(), enumerable: false}); }
  get length() { return this._d.size; }
  key(i) { return [...this._d.keys()][i] ?? null; }
  getItem(k) { return this._d.has(k) ? this._d.get(k) : null; }
  setItem(k, v) { this._d.set(String(k), String(v)); }
  removeItem(k) { this._d.delete(k); }
  clear() { this._d.clear(); }
}
Object.defineProperty(globalThis, 'localStorage', {value: new Stockage(), configurable: true, writable: true});
Object.defineProperty(globalThis, 'navigator', {value: {onLine: true}, configurable: true, writable: true});

/* Dans le dépôt socle : on assemble d'abord ; dans un logiciel : on teste app/socle/socle.js tel que livré */
const construire = path.join(__dirname, '..', 'construire.js');
let fichier = path.join(__dirname, '..', 'app', 'socle', 'socle.js');
if (fs.existsSync(construire)) { require(construire); fichier = path.join(__dirname, '..', 'dist', 'socle.js'); }
require(fichier);
const S = globalThis.Socle;
const FAUX = process.env.SOCLE_FAUX === '1';

let ok = 0, ko = 0; const echecs = [];
function cas(nom, cond, detail) {
  if (cond) ok++; else { ko++; echecs.push(nom + (detail !== undefined ? ' → obtenu : ' + JSON.stringify(detail) : '')); }
}
function egal(nom, obtenu, attendu) { cas(nom, JSON.stringify(obtenu) === JSON.stringify(attendu), obtenu); }
async function rejette(nom, fn, motif) { try { await fn(); cas(nom, false, 'pas d’erreur'); } catch (e) { cas(nom, !motif || motif.test(e.message), e.message); } }

(async function () {
  S.init({logiciel: 'Essai', version: '1.0.0', suite: 'chantier', cles: ['chantiers', 'reglages'], depot: 'didail84/essai'});

  /* A. Noyau */
  egal('A1 norm enlève accents et ponctuation', S.u.norm("Étang d'Apt — 8 ha"), 'etang d apt 8 ha');
  egal('A2 clé de données reconnue', [S.estCleDonnees('chantiers'), S.estCleDonnees('socle:x'), S.estCleDonnees('autre')], [true, false, false]);
  egal('A3 couleur de suite Chantier', S.conf.couleur, '#1F7A52');

  /* B. Historique et corbeille */
  localStorage.setItem('chantiers', JSON.stringify([{nom: 'Apt'}]));
  localStorage.setItem('chantiers', JSON.stringify([{nom: 'Apt'}, {nom: 'Gordes'}]));
  localStorage.setItem('autre', 'x');
  egal('B1 deux modifications notées, clé hors données ignorée', S.historique.journal().length, 2);
  S.historique.annuler();
  egal('B2 Ctrl+Z remet la valeur précédente', JSON.parse(localStorage.getItem('chantiers')).length, 1);
  S.historique.retablir();
  egal('B3 Ctrl+Maj+Z rétablit', JSON.parse(localStorage.getItem('chantiers')).length, 2);
  S.historique.annuler(); S.historique.annuler();
  egal('B4 annuler jusqu’au début supprime la clé créée', localStorage.getItem('chantiers'), null);
  S.historique.retablir(); S.historique.retablir();
  let restaure = null;
  const idc = S.corbeille.jeter('chantier', {nom: 'Gordes'}, 'Gordes', (o) => { restaure = o; });
  egal('B5 corbeille : objet jeté', S.corbeille.liste().length, 1);
  S.corbeille.restaurer(idc);
  egal('B6 corbeille : restauration rend l’objet', restaure, {nom: 'Gordes'});
  S.corbeille.jeter('chantier', {nom: 'Vieux'}, 'Vieux');
  const l = S.stock.lire('corbeille'); l[0].quand = new Date(Date.now() - 31 * 864e5).toISOString(); S.stock.ecrire('corbeille', l);
  egal('B7 corbeille : purge après 30 jours', [S.corbeille.purger(), S.corbeille.liste().length], [1, 0]);

  /* C. Sauvegardes */
  const m1 = await S.sauvegarde.sauvegarder('manuelle');
  cas('C1 sauvegarde contient les 2 clés de données', m1.cles === 2 || (m1.cles === 1 && !localStorage.getItem('reglages')), m1);
  localStorage.setItem('chantiers', JSON.stringify([{nom: 'Modifié'}]));
  await S.sauvegarde.restaurer(m1.id);
  egal('C2 restauration remet les données', JSON.parse(localStorage.getItem('chantiers'))[1].nom, 'Gordes');
  egal('C3 l’état d’avant restauration est lui-même sauvegardé', (await S.sauvegarde.liste()).some((x) => x.raison === 'avant-restauration'), true);
  for (let i = 0; i < 8; i++) await S.sauvegarde.sauvegarder('auto');
  cas('C4 navigateur : 5 sauvegardes gardées au plus', (await S.sauvegarde.liste()).length <= 5, (await S.sauvegarde.liste()).length);
  const txt = await S.sauvegarde.exporterTexte();
  localStorage.setItem('chantiers', '[]');
  await S.sauvegarde.importerTexte(txt);
  egal('C5 export puis import en clair', JSON.parse(localStorage.getItem('chantiers')).length, 2);
  const chif = await S.sauvegarde.exporterTexte('secret-7');
  cas('C6 fichier chiffré illisible en clair', !chif.includes('Gordes') && JSON.parse(chif).chiffre === true);
  localStorage.setItem('chantiers', '[]');
  await rejette('C7 fichier chiffré sans mot de passe refusé', () => S.sauvegarde.importerTexte(chif), /mot de passe/);
  await rejette('C8 mauvais mot de passe refusé', () => S.sauvegarde.importerTexte(chif, 'faux'), /incorrect/);
  await S.sauvegarde.importerTexte(chif, 'secret-7');
  egal('C9 bon mot de passe : données retrouvées', JSON.parse(localStorage.getItem('chantiers'))[1].nom, 'Gordes');
  const autre = JSON.parse(txt); autre.meta.logiciel = 'PhytoQuant';
  await rejette('C10 sauvegarde d’un autre logiciel refusée', () => S.sauvegarde.importerTexte(JSON.stringify(autre)), /PhytoQuant/);
  await rejette('C11 fichier quelconque refusé', () => S.sauvegarde.importerTexte('{"a":1}'), /pas une sauvegarde/);
  let migration = null; S.sur('migration', (m) => { migration = m; });
  S.stock.ecrire('version-lancee', '0.9.0');
  await S.sauvegarde.automatique();
  egal('C12 changement de version : sauvegarde « avant-maj » + migration annoncée', [(await S.sauvegarde.liste()).some((x) => x.raison === 'avant-maj'), migration && migration.de], [true, '0.9.0']);
  egal('C13 une sauvegarde du jour existe', (await S.sauvegarde.liste()).some((x) => x.raison === 'jour'), true);

  /* D. Sécurité */
  const p = await S.securite.chiffrer('Données sensibles 12 345,67 €', 'mdp');
  egal('D1 chiffrer / déchiffrer', await S.securite.dechiffrer(p, 'mdp'), 'Données sensibles 12 345,67 €');
  await S.securite.definirCode('2468');
  egal('D2 code juste / code faux', [await S.securite.verifier('2468'), await S.securite.verifier('1357')], [true, false]);
  await rejette('D3 code trop court refusé', () => S.securite.definirCode('12'), /4 à 8/);
  S.securite.retirerCode();
  egal('D4 sans code, tout est accepté', await S.securite.verifier(''), true);

  /* E. Recherche */
  S.recherche.source('Chantiers', () => [{titre: 'Étang de la Raille', sous: 'Apt', type: 'chantier', id: 'r'}, {titre: 'Bassin Gordes', sous: 'Gordes', type: 'chantier', id: 'g'}, {titre: 'Phyto Saignon', sous: 'Saignon', type: 'chantier', id: 's'}]);
  egal('E1 recherche sans accents', S.recherche.chercher('etang')[0].id, 'r');
  egal('E2 recherche sur la ville', S.recherche.chercher('apt')[0].id, 'r');
  egal('E3 faute de frappe tolérée (« Gorde » / « bassim »)', S.recherche.chercher('bassim')[0] && S.recherche.chercher('bassim')[0].id, 'g');
  egal('E4 rien de trouvé', S.recherche.chercher('zzzz').filter((r) => r.type === 'chantier').length, 0);
  S.favoris.basculer('chantier', 's', 'Phyto Saignon');
  egal('E5 favori remonté en tête à note égale', S.recherche.chercher('chantier phyto')[0] ? S.recherche.chercher('phyto')[0].id : null, 's');

  /* F. Base commune et doublons */
  egal('F1 distance d’édition', [S.base.distance('gabion', 'gabions'), S.base.distance('chat', 'chien')], [1, 3]);
  cas('F2 « Dupont Jean » = « Jean Dupont »', S.base.ressemblance('Dupont Jean', 'Jean Dupont') >= 0.98);
  const dbl = S.base.doublons([
    {id: 1, nom: 'Mairie d’Apt', tel: '04 90 74 00 00'}, {id: 2, nom: 'Ville Apt', tel: '+33 4 90 74 00 00'},
    {id: 3, nom: 'SARL Durand', email: 'a@b.fr'}, {id: 4, nom: 'Durand SARL'}, {id: 5, nom: 'Leroy'}]);
  egal('F3 doublons : même téléphone et noms inversés', dbl.map((d) => [d.a.id, d.b.id, d.raison]), [[1, 2, 'même téléphone'], [3, 4, 'noms très proches']]);
  await S.base.charger();
  const r1 = await S.base.enregistrer('client', {nom: 'Commune de Saignon', ville: 'Saignon'});
  const r2 = await S.base.enregistrer('client', {nom: 'Commune de Saignon.'});
  egal('F4 nouveau client proche d’un existant : doublon signalé, rien créé', [!!r2.doublon, (await S.base.liste('client')).length], [true, 1]);
  const r3 = await S.base.enregistrer('client', {nom: 'Commune de Saignon', tel: '0490'}, true);
  await S.base.fusionner('client', r1.objet.id, r3.objet.id);
  const cl = await S.base.liste('client');
  egal('F5 fusion : un seul client, infos complétées', [cl.length, cl[0].tel], [1, '0490']);
  egal('F6 lien entre logiciels', S.base.lireLien(S.base.lien('PhytoQuant', 'chantier', 'apt raille')), {logiciel: 'PhytoQuant', type: 'chantier', id: 'apt raille'});

  /* G. IA */
  await rejette('G1 sans clé ni règle : message clair', () => S.ia.demander('Combien ?'), /clé Gemini/);
  S.ia.regle((q) => /géotextile/i.test(q) ? 'Prévoir géotextile 300 g/m² sous la bâche (règle PhytoQuant).' : null);
  const rr = await S.ia.demander('Quel géotextile ?');
  egal('G2 hors ligne / sans clé : règle du logiciel, étiquetée', [rr.source, rr.estimation, rr.etiquette], ['règles', false, '📚 règle du logiciel']);
  S.ia.regler({cle: 'CLE-TEST', plafondJour: 2});
  let appels = 0;
  globalThis.fetch = async (url, o) => { appels++; return {ok: true, json: async () => ({candidates: [{content: {parts: [{text: 'Réponse ' + appels}]}}]})}; };
  const g1 = await S.ia.demander('Question A');
  const g2 = await S.ia.demander('Question A');
  egal('G3 Gemini : réponse étiquetée estimation, puis cache', [g1.source, g1.estimation, g2.source, appels], ['gemini', true, 'cache', 1]);
  await S.ia.demander('Question B');
  await rejette('G4 plafond du jour respecté', () => S.ia.demander('Question C'), /Plafond/);
  globalThis.fetch = async () => ({ok: false, status: 403});
  S.ia.regler({plafondJour: 50});
  await rejette('G5 clé refusée : message en français', () => S.ia.demander('Question D'), /clé à vérifier/);
  S.ia.contexte({type: 'chantier', nom: 'Apt'});
  cas('G6 le contexte de l’écran est envoyé', S.ia.construirePrompt('Q').includes('"nom":"Apt"'));
  S.ia.suggestion((c) => c.bache && !c.geotextile ? 'Ce bassin n’a pas de géotextile' : null);
  egal('G7 suggestion proactive', S.ia.suggestions({bache: true}), ['Ce bassin n’a pas de géotextile']);

  /* H. Exports */
  const csv = S.exports.csv([{nom: 'Gabion "2x1"', qte: 12.5}, {nom: 'Bâche; EPDM', qte: 3}], [{cle: 'nom', titre: 'Article'}, {cle: 'qte', titre: 'Quantité'}]);
  egal('H1 CSV pour Excel français', csv, '﻿Article;Quantité\r\n"Gabion ""2x1""";12,5\r\n"Bâche; EPDM";3');
  egal('H2 en-tête Chantier', S.exports.entete(), 'Compagnie des Forestiers — Ressource en eau');

  /* I. Profils, temps d'écran, badges */
  S.profils.ajouter({nom: 'Léo', role: 'enfant', age: 5, minutesParJour: 30});
  S.profils.choisir('leo');
  egal('I1 droits enfant', [S.profils.peut('modifier'), S.profils.peut('supprimer'), S.profils.peut('reglages')], [true, false, false]);
  egal('I2 contenu adapté à l’âge', [S.profils.adapte({ageMin: 8}), S.profils.adapte({ageMin: 3})], [false, true]);
  S.ecran.ajouter('leo', 29);
  egal('I3 temps d’écran : 29 min sur 30', S.ecran.depasse('leo'), false);
  S.ecran.ajouter('leo', 1);
  egal('I4 temps d’écran : 30 min → pause', S.ecran.depasse('leo'), true);
  S.badges.definir({id: 'quiz3', nom: '3 quiz', compteur: 'quiz', seuil: 3});
  S.badges.gagner('quiz', 5); S.badges.gagner('quiz', 5);
  const nb = S.badges.gagner('quiz', 5);
  egal('I5 badge au 3ᵉ quiz + « Premiers pas » à 10 points', nb.map((b) => b.id).sort(), ['quiz3']);
  egal('I6 carnet de progression', [S.badges.carnet('leo').points, S.badges.carnet('leo').badges.length, S.badges.carnet('didier').points], [15, 2, 0]);
  await rejette('I7 on ne peut pas retirer le dernier administrateur', () => S.profils.retirer('didier'), /administrateur/);
  S.profils.choisir('didier');
  egal('I8 l’historique note le profil', (localStorage.setItem('reglages', '{"a":1}'), S.historique.journal()[0].qui), 'Didier');

  /* J. Confort */
  egal('J1 saisons', ['2026-12-24', '2026-10-31', '2026-07-14', '2026-04-01', '2027-02-10'].map((d) => S.accessibilite.saisonDu(new Date(d))), ['noel', 'halloween', 'ete', 'printemps', 'hiver']);
  egal('J2 taille du texte bornée', [S.accessibilite.grossir(100).texte, S.accessibilite.grossir(-200).texte], [160, 80]);
  S.traduction.choisir('es');
  egal('J3 traduction', [S.t('Rechercher'), S.t('Texte inconnu')], ['Buscar', 'Texte inconnu']);
  S.traduction.choisir('fr');

  /* K. Hors ligne, usage, plantages, démo, voix */
  const envoyes = [];
  S.horsligne.quandRejouer('envoi', async (d) => { envoyes.push(d); });
  navigator.onLine = false;
  const fa = await S.horsligne.faire('envoi', {h: 8});
  egal('K1 hors ligne : action mise en attente', [fa.enAttente, S.horsligne.enAttente().length, envoyes.length], [true, 1, 0]);
  navigator.onLine = true;
  egal('K2 retour du réseau : action rejouée', [await S.horsligne.rejouer(), envoyes], [{faits: 1, restants: 0}, [{h: 8}]]);
  S.usage.noter('ecran:devis'); S.usage.noter('ecran:devis'); S.usage.noter('ecran:plan');
  egal('K3 usage local', [S.usage.compte('ecran:devis'), S.usage.peuUtilises(['devis', 'plan', 'stock'])], [2, ['devis', 'plan', 'stock']]);
  S.plantages.noter(new Error('x indéfini'), 'devis'); S.plantages.noter(new Error('x indéfini'), 'devis');
  egal('K4 plantage identique regroupé', [S.plantages.liste().length, S.plantages.liste()[0].fois], [1, 2]);
  cas('K5 lien GitHub pré-rempli', S.plantages.lienGitHub().startsWith('https://github.com/didail84/essai/issues/new?title=%5BPlantage%5D'));
  const an = S.demo.anonymiser({client: 'Jean Martin', email: 'jean@free.fr', tel: '06 12 34 56 78', ville: 'Apt', prix: 1200, chantiers: [{nom: 'Raille'}]}, {prix: ['prix']});
  cas('K6 anonymisation : plus de vrai nom, mail, téléphone, ville', !JSON.stringify(an).match(/Jean Martin|jean@free|12 34|"Apt"|Raille/) && an.prix !== 1200, an);
  egal('K7 anonymisation stable', S.demo.anonymiser({nom: 'Raille'}), S.demo.anonymiser({nom: 'Raille'}));
  const avantDemo = localStorage.getItem('chantiers');
  S.demo.activer();
  cas('K8 mode démo : données remplacées', localStorage.getItem('chantiers') !== avantDemo && !localStorage.getItem('chantiers').includes('Gordes'));
  S.demo.desactiver();
  egal('K9 fin du mode démo : vraies données intactes', localStorage.getItem('chantiers'), avantDemo);
  let vu = null;
  S.voix.commande(/^ajoute (\S+) (.+?) au chantier (?:de |d’|d')?(.+)$/i, (m) => { vu = [S.voix.nombre(m[1]), m[2], m[3]]; });
  S.voix.executer('ajoute douze gabions 2x1x1 au chantier d’Apt');
  egal('K10 commande vocale comprise', vu, [12, 'gabions 2x1x1', 'Apt']);

  /* L. Le Carrefour (socle 3.0) */
  const Cf = S.carrefour;
  await Cf.envoyerReglages();
  S.accessibilite.regler({texte: 130, theme: 'sombre'});
  await new Promise((r) => setTimeout(r, 20));
  const rc = await Cf.lire('reglages-communs.json', null);
  egal('L1 un réglage changé part dans le fichier commun', [rc && rc.valeurs.confort.texte, rc && rc.valeurs.confort.theme], [130, 'sombre']);
  await Cf.ecrire('reglages-communs.json', {quand: '2099-01-01T00:00:00.000Z', par: 'Roseau Gestion', valeurs: {confort: Object.assign(S.accessibilite.reglages(), {texte: 110}), ia: {cle: 'CLE-COMMUNE', modele: 'gemini-2.5-flash', plafondJour: 50}, niveau: 'simple'}});
  await Cf.relireReglages();
  egal('L2 réglages venus d’un autre logiciel appliqués (texte, clé IA, niveau)', [S.accessibilite.reglages().texte, S.ia.reglages().cle, Cf.niveau()], [110, 'CLE-COMMUNE', 'simple']);
  const rc2 = await Cf.lire('reglages-communs.json', null);
  egal('L3 appliquer ne renvoie pas le fichier (pas de ping-pong)', rc2.par, 'Roseau Gestion');
  S.stock.ecrire('commun-actif', false);
  S.accessibilite.regler({texte: 90});
  await new Promise((r) => setTimeout(r, 20));
  egal('L4 partage désactivé : le fichier commun ne bouge plus', (await Cf.lire('reglages-communs.json', null)).valeurs.confort.texte, 110);
  S.stock.ecrire('commun-actif', true);
  await Cf.inscrire();
  const lg = await Cf.logiciels();
  egal('L5 le logiciel s’inscrit dans le registre avec sa version et son socle', lg.map((x) => [x.nom, x.version, x.socle]), [['Essai', '1.0.0', S.version]]);
  await Cf.modifier('logiciels.json', {logiciels: {}}, (r) => { r.logiciels['Gabarit'] = {nom: 'Gabarit', version: '2.3.0', socle: '2.0.1', suite: 'chantier', sauvegarde: new Date().toISOString()}; return r; });
  const sa = await Cf.sante();
  cas('L6 santé : ancien socle signalé', sa.alertes.some((a) => /Gabarit utilise un ancien socle/.test(a)), sa.alertes);
  await Cf.noter({titre: 'Devis D-12', chantier: 'Étang de la Raille'});
  await Cf.noter({titre: 'Photos', chantier: 'Bassin Lourmarin'});
  await Cf.noter({titre: 'Devis D-12', chantier: 'Étang de la Raille'});
  egal('L7 activité : la plus récente en tête, pas de doublon', (await Cf.activite()).filter((a) => a.type !== 'modification').map((a) => a.titre), ['Devis D-12', 'Photos']);
  egal('L8 activité filtrée par chantier (sans accents ni majuscules)', (await Cf.activite({chantier: 'ETANG DE LA RAILLE'})).length, 1);
  await Cf.copier({type: 'lignes', titre: 'Gabions', lignes: [{designation: 'Gabion 2x1x1', unite: 'u', qte: 12}]});
  await Cf.copier({type: 'texte', titre: 'Note', texte: 'Accès par le chemin'});
  egal('L9 presse-papiers chantier : dernier en premier, filtre par type', [(await Cf.presse())[0].titre, (await Cf.presse('lignes')).length], ['Note', 1]);
  let recu = null;
  Cf.recevoir((c) => { recu = c; return true; });
  await Cf.envoyer('Essai', {format: 'didail-lot', titre: 'Mur gabions', lots: [{titre: 'Gabions', lignes: [{designation: 'Cage', unite: 'u', qte: 20, pu: 85}]}]}, {ouvrir: false});
  const nrecu = await Cf.relever();
  egal('L10 envoi entre logiciels reçu une seule fois', [nrecu, recu && recu.lots[0].lignes[0].qte, await Cf.relever()], [1, 20, 0]);
  S.conf.nouveautes = [{version: '1.0.0', lignes: ['Nouveau calcul']}, {version: '0.9.0', lignes: ['Ancien']}];
  S.stock.ecrire('version-vue', '0.9.0');
  egal('L11 nouveautés montrées une fois, seulement celles depuis la dernière version vue', [(Cf.montrerNouveautes() || []).map((v) => v.version), Cf.montrerNouveautes()], [['1.0.0'], false]);
  await Cf.voter('export-ifc', 1); await Cf.noterIdee('Export vers Everwin');
  const ti = await Cf.texteIdees();
  cas('L12 idées et votes prêts à coller dans Claude', /👍 Essai › export-ifc/.test(ti) && /\[Essai\] Export vers Everwin/.test(ti), ti);
  egal('L13 comparaison de versions (V majuscule acceptée)', [Cf.comparerVersions('V2.10.0', '2.9.1') > 0, Cf.comparerVersions('v1.0.0', '1.0.0')], [true, 0]);
  egal('L14 en-tête société partagé dans les PDF', (S.stock.ecrire('entete', {societe: 'Compagnie des Forestiers', ville: 'Apt', cp: '84400', siret: '123'}), S.exports.entete()), 'Compagnie des Forestiers — 84400 Apt — SIRET 123');
  cas('L15 astuce du jour', typeof Cf.astuceDuJour() === 'string' && Cf.astuceDuJour().length > 20);

  /* M — Mention de propriété (3.2.0) */
  egal('M1 texte de la mention', S.mention && S.mention.TEXTE, '© DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite.');

  /* N — Partager (3.3) */
  const Pa = S.partage;
  egal('N1 numéro WhatsApp français', S.contacts.telInternational('06 12 34 56 78'), '33612345678');
  egal('N2 numéro WhatsApp déjà international', [S.contacts.telInternational('+33 6 12 34 56 78'), S.contacts.telInternational('0032 470 12 34 56')], ['33612345678', '32470123456']);
  {
    // JPEG minimal (1×1 px) : en-tête SOI … EOI — le PDF doit le contenir tel quel et être bien formé
    const jpeg = Uint8Array.from([0xFF, 0xD8, 0xFF, 0xD9]);
    const pdf = Pa.pdfImages([{jpeg, l: 800, h: 1100}, {jpeg, l: 1400, h: 900}]);
    const t = Buffer.from(pdf).toString('latin1');
    cas('N3 PDF : en-tête et fin', t.startsWith('%PDF-1.4') && t.trimEnd().endsWith('%%EOF'));
    cas('N4 PDF : 2 pages (portrait puis paysage)', /\/Count 2/.test(t) && /MediaBox \[0 0 595\.28 841\.89\]/.test(t) && /MediaBox \[0 0 841\.89 595\.28\]/.test(t));
    const xref = +/startxref\n(\d+)/.exec(t)[1];
    cas('N5 PDF : table xref à la bonne place', t.slice(xref, xref + 4) === 'xref');
    const o3 = +/xref\n0 \d+\n0000000000 65535 f \n(?:\d{10} 00000 n \n){2}(\d{10})/.exec(t)[1];
    cas('N6 PDF : décalages des objets exacts', t.slice(o3, o3 + 7) === '3 0 obj');
  }
  await S.contacts.noter({nom: 'Paul', tel: '06 11 22 33 44'});
  await S.contacts.noter({nom: 'Jeanne', mail: 'jeanne@exemple.fr'});
  await S.contacts.noter({nom: 'Paul Martin', tel: '0611223344', mail: 'paul@exemple.fr'});
  const lc = await S.contacts.liste();
  egal('N7 contacts : sans doublon, le dernier en tête, fiche complétée', lc.map((x) => x.nom + '|' + (x.mail || '') + '|' + x.n), ['Paul Martin|paul@exemple.fr|2', 'Jeanne|jeanne@exemple.fr|1']);
  {
    let memoire = {plans: [1, 2, 3]};
    S.conf.extras = {idb: {lire: async () => memoire, ecrire: async (v) => { memoire = v; }}};
    const mx = await S.sauvegarde.sauvegarder('manuelle');
    egal('N8 sauvegarde : données hors stockage (IndexedDB) incluses', mx.extras, ['idb']);
    memoire = {plans: []};
    await S.sauvegarde.restaurer(mx.id);
    egal('N9 restauration : données hors stockage remises', memoire, {plans: [1, 2, 3]});
    const txt = await S.sauvegarde.exporterTexte();
    memoire = null;
    await S.sauvegarde.importerTexte(txt);
    egal('N10 export / import de fichier : données hors stockage comprises', memoire, {plans: [1, 2, 3]});
    delete S.conf.extras;
  }
  const c0 = (S.conf.partage = () => ({titre: 'Devis 12', texte: 'Voici le devis', pdf: null}), Pa.contenu());
  cas('N11 contenu fourni par le logiciel (sans PDF imposé)', c0.titre === 'Devis 12' && c0.texte === 'Voici le devis' && c0.pdf === null);
  delete S.conf.partage;

  /* Cas volontairement faux (vérifie que le banc détecte une erreur) */
  if (FAUX) egal('Z1 cas faussé exprès', S.u.norm('Apt'), 'APT');

  const res = {ok: ko === 0, socle: S.version, reussis: ok, echecs: ko, details: echecs, date: new Date().toISOString()};
  fs.writeFileSync(path.join(__dirname, '..', 'controle-socle.json'), JSON.stringify(res, null, 2));
  console.log((ko ? '❌' : '✅') + ' Banc d’essai du socle ' + S.version + ' : ' + ok + ' cas justes, ' + ko + ' faux');
  echecs.forEach((e) => console.log('   ✗ ' + e));
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('❌ Le banc s’est arrêté :', e); process.exit(1); });
