'use strict';
/*
 * Socle 2.0 — partie « ordinateur » (processus principal Electron).
 * Dans main.js :   require('./socle-main.js').installer({app, ipcMain, shell, dialog, Notification, PKG, fenetre: () => win});
 * Dans preload.js : require('./socle-preload.js');
 *
 * Donne à la page (window.socleDisque) :
 *  - sauvegardes dans Documents/Didail/Sauvegardes/<logiciel> (+ copie vers un 2e dossier : NAS, Drive…)
 *  - base commune partagée : Documents/Didail/base-commune.json
 *  - « Enregistrer sous… », ouverture de liens externes et mails, notifications système
 *  - liens entre logiciels : didail://<logiciel>/<type>/<id>
 */
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');

function nomSur(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'logiciel'; }
function fichierSur(s) { const b = path.basename(String(s || '')); if (!/^[\w.-]+\.json$/.test(b)) throw new Error('Nom de fichier refusé'); return b; }
async function ecrireSur(p, data) { await fs.mkdir(path.dirname(p), {recursive: true}); const t = p + '.tmp'; await fs.writeFile(t, data); await fs.rename(t, p); }

function installer({app, ipcMain, shell, dialog, Notification, PKG, fenetre}) {
  const BANC = process.argv.includes('--banc-essai');
  const racine = () => BANC ? path.join(os.tmpdir(), 'didail-banc-' + process.pid) : path.join(app.getPath('documents'), 'Didail');
  const dossierSv = (logiciel) => path.join(racine(), 'Sauvegardes', nomSur(logiciel));
  const SCHEMA = 'didail-' + nomSur(PKG.name).toLowerCase().replace(/_/g, '-');

  ipcMain.handle('socle:listerSauvegardes', async (ev, logiciel) => {
    const d = dossierSv(logiciel);
    const noms = await fs.readdir(d).catch(() => []);
    const metas = [];
    for (const n of noms.filter((x) => x.endsWith('.meta'))) {
      try { metas.push(JSON.parse(await fs.readFile(path.join(d, n), 'utf8'))); } catch (e) { /* méta abîmée : ignorée */ }
    }
    return metas;
  });
  ipcMain.handle('socle:ecrireSauvegarde', async (ev, logiciel, fichier, texte, meta) => {
    const d = dossierSv(logiciel), f = fichierSur(fichier);
    await ecrireSur(path.join(d, f), String(texte));
    await ecrireSur(path.join(d, f.replace(/\.json$/, '.meta')), String(meta));
    return true;
  });
  ipcMain.handle('socle:lireSauvegarde', async (ev, logiciel, id) => fs.readFile(path.join(dossierSv(logiciel), fichierSur(id + '.json')), 'utf8').catch(() => null));
  ipcMain.handle('socle:supprimerSauvegarde', async (ev, logiciel, id) => {
    const p = path.join(dossierSv(logiciel), fichierSur(id + '.json'));
    await fs.rm(p, {force: true}); await fs.rm(p.replace(/\.json$/, '.meta'), {force: true});
    return true;
  });
  ipcMain.handle('socle:copierVers', async (ev, dossier, logiciel, fichier, texte) => {
    if (typeof dossier !== 'string' || !path.isAbsolute(dossier)) throw new Error('Dossier invalide');
    await ecrireSur(path.join(dossier, 'Sauvegardes Didail', nomSur(logiciel), fichierSur(fichier)), String(texte));
    return true;
  });
  ipcMain.handle('socle:choisirDossier', async () => {
    const r = await dialog.showOpenDialog(fenetre(), {title: 'Choisir le dossier de la 2e copie (NAS, Google Drive…)', properties: ['openDirectory', 'createDirectory']});
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('socle:lireBase', async () => fs.readFile(path.join(racine(), 'base-commune.json'), 'utf8').catch(() => null));
  ipcMain.handle('socle:ecrireBase', async (ev, texte) => { JSON.parse(texte); await ecrireSur(path.join(racine(), 'base-commune.json'), String(texte)); return true; });
  ipcMain.handle('socle:enregistrerSous', async (ev, nom, contenu) => {
    const r = await dialog.showSaveDialog(fenetre(), {defaultPath: path.join(app.getPath('documents'), path.basename(String(nom)))});
    if (r.canceled || !r.filePath) return null;
    await fs.writeFile(r.filePath, typeof contenu === 'string' ? contenu : Buffer.from(contenu));
    return r.filePath;
  });
  ipcMain.handle('socle:ouvrirExterne', async (ev, url) => { if (/^(https?|mailto):/i.test(String(url))) await shell.openExternal(url); return true; });
  ipcMain.handle('socle:notifier', async (ev, titre, texte) => { if (Notification && Notification.isSupported()) new Notification({title: String(titre), body: String(texte)}).show(); return true; });
  ipcMain.handle('socle:ouvrirLien', async (ev, url) => {
    const m = /^didail:\/\/([^/]+)\/(.+)$/.exec(String(url));
    if (!m) return false;
    const cible = 'didail-' + nomSur(decodeURIComponent(m[1])).toLowerCase().replace(/_/g, '-') + '://' + m[2];
    try { await shell.openExternal(cible); return true; } catch (e) { return false; }
  });

  /* Liens reçus : didail-<logiciel>://type/id → la page reçoit didail://<logiciel>/type/id */
  if (!BANC) { try { app.setAsDefaultProtocolClient(SCHEMA); } catch (e) { /* refusé par le système */ } }
  const transmettre = (url) => {
    const m = new RegExp('^' + SCHEMA + '://(.+)$').exec(String(url || ''));
    const w = fenetre();
    if (m && w) { w.webContents.send('socle:lien', 'didail://' + encodeURIComponent(PKG.productName || PKG.name) + '/' + m[1]); if (w.isMinimized()) w.restore(); w.focus(); }
  };
  app.on('open-url', (e, url) => { e.preventDefault(); transmettre(url); });
  app.on('second-instance', (e, argv) => { argv.forEach(transmettre); });
  return {schema: SCHEMA};
}

module.exports = {installer};
