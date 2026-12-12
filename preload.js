'use strict';
/* Pont entre la page et l'ordinateur : seulement les quelques fonctions dont l'appli a besoin. */
const {contextBridge, ipcRenderer} = require('electron');

const arg = process.argv.find((a) => a.startsWith('--desk-api='));
const name = arg ? arg.slice('--desk-api='.length) : '';

if (/^[A-Za-z_$][\w$]*$/.test(name)) {
  contextBridge.exposeInMainWorld(name, {
    fetchJson: (url) => ipcRenderer.invoke('desk:fetchJson', url),
    readFile: (p) => ipcRenderer.invoke('desk:readFile', p),
    writeFile: (p, data) => ipcRenderer.invoke('desk:writeFile', p, data),
    chooseFolder: () => ipcRenderer.invoke('desk:chooseFolder'),
    pageShow: (url) => ipcRenderer.invoke('desk:pageShow', url),
    pageEval: (url, code) => ipcRenderer.invoke('desk:pageEval', url, code)
  });
}

/* Photos chantier (socle) : photothèque partagée sur l'ordinateur */
contextBridge.exposeInMainWorld('photosDisque', {
  etat: () => ipcRenderer.invoke('pc:etat'),
  choisirDossier: () => ipcRenderer.invoke('pc:choisirDossier'),
  lireIndex: () => ipcRenderer.invoke('pc:lireIndex'),
  ecrireIndex: (txt) => ipcRenderer.invoke('pc:ecrireIndex', txt),
  ecrire: (rel, data) => ipcRenderer.invoke('pc:ecrire', rel, data),
  lire: (rel) => ipcRenderer.invoke('pc:lire', rel),
  supprimer: (rel) => ipcRenderer.invoke('pc:supprimer', rel),
  listerExports: () => ipcRenderer.invoke('pc:listerExports'),
  lireExport: (nom) => ipcRenderer.invoke('pc:lireExport', nom),
  rangerExport: (nom) => ipcRenderer.invoke('pc:rangerExport', nom),
  ouvrir: (rel) => ipcRenderer.invoke('pc:ouvrir', rel)
});

/* Socle 2.0 : sauvegardes sur le disque, base commune, liens entre logiciels */

contextBridge.exposeInMainWorld('socleDisque', {
  electron: true,
  listerSauvegardes: (l) => ipcRenderer.invoke('socle:listerSauvegardes', l),
  ecrireSauvegarde: (l, f, t, m) => ipcRenderer.invoke('socle:ecrireSauvegarde', l, f, t, m),
  lireSauvegarde: (l, id) => ipcRenderer.invoke('socle:lireSauvegarde', l, id),
  supprimerSauvegarde: (l, id) => ipcRenderer.invoke('socle:supprimerSauvegarde', l, id),
  copierVers: (d, l, f, t) => ipcRenderer.invoke('socle:copierVers', d, l, f, t),
  choisirDossier: () => ipcRenderer.invoke('socle:choisirDossier'),
  lireBase: () => ipcRenderer.invoke('socle:lireBase'),
  ecrireBase: (t) => ipcRenderer.invoke('socle:ecrireBase', t),
  enregistrerSous: (n, c) => ipcRenderer.invoke('socle:enregistrerSous', n, c),
  ouvrirExterne: (u) => ipcRenderer.invoke('socle:ouvrirExterne', u),
  notifier: (t, x) => ipcRenderer.invoke('socle:notifier', t, x),
  ouvrirLien: (u) => ipcRenderer.invoke('socle:ouvrirLien', u),
  surLien: (fn) => ipcRenderer.on('socle:lien', (e, url) => fn(url)),
  lireCommun: (n) => ipcRenderer.invoke('socle:lireCommun', n),
  ecrireCommun: (n, t) => ipcRenderer.invoke('socle:ecrireCommun', n, t),
  deposer: (d, f, t) => ipcRenderer.invoke('socle:deposer', d, f, t),
  relever: (d) => ipcRenderer.invoke('socle:relever', d),
  jeter: (d, f) => ipcRenderer.invoke('socle:jeter', d, f),
  infoAppli: () => ipcRenderer.invoke('socle:infoAppli'),
  lancer: (e) => ipcRenderer.invoke('socle:lancer', e),
  ranger: (o) => ipcRenderer.invoke('socle:ranger', o),
  bornes: () => ipcRenderer.invoke('socle:bornes'),
  placer: (b) => ipcRenderer.invoke('socle:placer', b),
  derniereVersion: (d) => ipcRenderer.invoke('socle:derniereVersion', d),
  espaceDisque: () => ipcRenderer.invoke('socle:espaceDisque'),
  toutCopier: () => ipcRenderer.invoke('socle:toutCopier'),
  plateforme: process.platform,
  pagePDF: (o) => ipcRenderer.invoke('socle:pagePDF', o),
  imprimer: (o) => ipcRenderer.invoke('socle:imprimer', o),
  enregistrerEnvoi: (l, n, c) => ipcRenderer.invoke('socle:enregistrerEnvoi', l, n, c),
  montrerFichier: (p) => ipcRenderer.invoke('socle:montrerFichier', p),
  ouvrirFichier: (p) => ipcRenderer.invoke('socle:ouvrirFichier', p),
  mailAvecPJ: (l, m) => ipcRenderer.invoke('socle:mailAvecPJ', l, m),
  lancerScanner: () => ipcRenderer.invoke('socle:lancerScanner'),
  nouveauxFichiers: (t) => ipcRenderer.invoke('socle:nouveauxFichiers', t),
  lireFichier: (p) => ipcRenderer.invoke('socle:lireFichier', p),
  piecesDossiers: (l) => ipcRenderer.invoke('socle:piecesDossiers', l),
  piecesLister: (l, d) => ipcRenderer.invoke('socle:piecesLister', l, d),
  pieceAjouter: (l, d, n, c) => ipcRenderer.invoke('socle:pieceAjouter', l, d, n, c),
  pieceSupprimer: (l, d, n) => ipcRenderer.invoke('socle:pieceSupprimer', l, d, n)
});
