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
