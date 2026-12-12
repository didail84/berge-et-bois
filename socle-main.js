'use strict';
/*
 * Socle 3.0 — partie « ordinateur » (processus principal Electron).
 * Dans main.js :   require('./socle-main.js').installer({app, ipcMain, shell, dialog, Notification, PKG, fenetre: () => win});
 * Dans preload.js : require('./socle-preload.js');
 *
 * Donne à la page (window.socleDisque) :
 *  - sauvegardes dans Documents/Didail/Sauvegardes/<logiciel> (+ copie vers un 2e dossier : NAS, Drive…)
 *  - base commune partagée : Documents/Didail/base-commune.json
 *  - « Enregistrer sous… », ouverture de liens externes et mails, notifications système
 *  - liens entre logiciels : didail://<logiciel>/<type>/<id>
 *  - (3.0) le Carrefour : fichiers communs (réglages, registre des logiciels, activité, presse-papiers
 *    chantier, idées), boîtes d'envoi entre logiciels, lancement d'un autre logiciel, rangement de la
 *    fenêtre (moitiés, quarts, plein écran), dernière version publiée, espace disque, « tout copier ».
 *  - (3.3) Partager : PDF de la vue, impression avec en-tête et mention, envois (WhatsApp, mail avec pièce
 *    jointe .eml), numérisation (outil du système + repérage des nouveaux documents), pièces jointes.
 */
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const fsSync = require('node:fs');
const {spawn} = require('node:child_process');

function nomSur(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'logiciel'; }
function fichierSur(s) { const b = path.basename(String(s || '')); if (!/^[\w.-]+\.json$/.test(b)) throw new Error('Nom de fichier refusé'); return b; }
async function ecrireSur(p, data) { await fs.mkdir(path.dirname(p), {recursive: true}); const t = p + '.tmp'; await fs.writeFile(t, data); await fs.rename(t, p); }

const COMMUNS = ['reglages-communs.json', 'logiciels.json', 'activite.json', 'presse-papiers.json', 'idees.json', 'a-ouvrir.json', 'contacts.json'];
const MENTION = '© DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite.';
const EXT_DOC = /\.(pdf|jpe?g|png|tiff?|bmp|heic|webp)$/i;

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
  ipcMain.handle('socle:ouvrirExterne', async (ev, url) => { if (/^(https?|mailto|whatsapp):/i.test(String(url))) await shell.openExternal(url); return true; });
  ipcMain.handle('socle:notifier', async (ev, titre, texte) => { if (Notification && Notification.isSupported()) new Notification({title: String(titre), body: String(texte)}).show(); return true; });
  ipcMain.handle('socle:ouvrirLien', async (ev, url) => {
    const m = /^didail:\/\/([^/]+)\/(.+)$/.exec(String(url));
    if (!m) return false;
    const cible = 'didail-' + nomSur(decodeURIComponent(m[1])).toLowerCase().replace(/_/g, '-') + '://' + m[2];
    try { await shell.openExternal(cible); return true; } catch (e) { return false; }
  });

  /* ---------- 3.0 : le Carrefour ---------- */
  const fenDe = (ev) => { try { const {BrowserWindow} = require('electron'); return BrowserWindow.fromWebContents(ev.sender) || fenetre(); } catch (e) { return fenetre(); } };
  ipcMain.handle('socle:lireCommun', async (ev, nom) => { if (!COMMUNS.includes(nom)) throw new Error('Fichier commun inconnu'); return fs.readFile(path.join(racine(), nom), 'utf8').catch(() => null); });
  ipcMain.handle('socle:ecrireCommun', async (ev, nom, texte) => { if (!COMMUNS.includes(nom)) throw new Error('Fichier commun inconnu'); JSON.parse(texte); await ecrireSur(path.join(racine(), nom), String(texte)); return true; });
  const boite = (dest) => path.join(racine(), 'Boite', nomSur(dest));
  ipcMain.handle('socle:deposer', async (ev, dest, fichier, texte) => { JSON.parse(texte); await ecrireSur(path.join(boite(dest), fichierSur(fichier)), String(texte)); return true; });
  ipcMain.handle('socle:relever', async (ev, dest) => {
    const d = boite(dest), noms = (await fs.readdir(d).catch(() => [])).filter((n) => n.endsWith('.json')).sort(), t = [];
    for (const n of noms) { try { t.push({fichier: n, texte: await fs.readFile(path.join(d, n), 'utf8')}); } catch (e) { /* illisible */ } }
    return t;
  });
  ipcMain.handle('socle:jeter', async (ev, dest, fichier) => { await fs.rm(path.join(boite(dest), fichierSur(fichier)), {force: true}); return true; });
  ipcMain.handle('socle:infoAppli', async () => {
    let chemin = process.execPath;
    if (process.platform === 'darwin') { const m = /^(.*?\.app)\//.exec(chemin); if (m) chemin = m[1]; }
    return {chemin, appli: app.isPackaged ? null : app.getAppPath(), systeme: process.platform, emballe: app.isPackaged, nom: PKG.productName || PKG.name};
  });
  ipcMain.handle('socle:lancer', async (ev, entree) => {
    const c = entree && String(entree.chemin || '');
    if (!c || !fsSync.existsSync(c)) return {ok: false, raison: 'Logiciel introuvable sur cet ordinateur : ouvrez-le une fois pour qu’il s’inscrive.'};
    const opts = {detached: true, stdio: 'ignore'};
    try {
      if (entree.python) spawn(c, entree.args || [], opts).unref();
      else if (process.platform === 'darwin' && c.endsWith('.app')) spawn('open', ['-a', c], opts).unref();
      else spawn(c, entree.appli ? [entree.appli] : [], opts).unref();
      return {ok: true};
    } catch (e) { return {ok: false, raison: e.message}; }
  });
  ipcMain.handle('socle:ranger', async (ev, ou) => {
    const w = fenDe(ev); if (!w) return false;
    const {screen} = require('electron');
    const z = screen.getDisplayMatching(w.getBounds()).workArea, d2 = (n) => Math.round(n / 2);
    if (ou === 'plein') { if (w.isFullScreen()) w.setFullScreen(false); else w.setFullScreen(true); return true; }
    if (w.isFullScreen()) w.setFullScreen(false);
    if (w.isMaximized()) w.unmaximize();
    const P = {
      gauche: [z.x, z.y, d2(z.width), z.height], droite: [z.x + d2(z.width), z.y, z.width - d2(z.width), z.height],
      haut: [z.x, z.y, z.width, d2(z.height)], bas: [z.x, z.y + d2(z.height), z.width, z.height - d2(z.height)],
      hg: [z.x, z.y, d2(z.width), d2(z.height)], hd: [z.x + d2(z.width), z.y, z.width - d2(z.width), d2(z.height)],
      bg: [z.x, z.y + d2(z.height), d2(z.width), z.height - d2(z.height)], bd: [z.x + d2(z.width), z.y + d2(z.height), z.width - d2(z.width), z.height - d2(z.height)],
      grand: [z.x, z.y, z.width, z.height], centre: [z.x + Math.round(z.width * 0.1), z.y + Math.round(z.height * 0.08), Math.round(z.width * 0.8), Math.round(z.height * 0.84)]
    }[ou];
    if (!P) return false;
    w.setBounds({x: P[0], y: P[1], width: P[2], height: P[3]}, true);
    return true;
  });
  ipcMain.handle('socle:bornes', async (ev) => { const w = fenDe(ev); return w ? w.getBounds() : null; });
  ipcMain.handle('socle:placer', async (ev, b) => { const w = fenDe(ev); if (w && b && b.width > 200 && b.height > 150) { if (w.isMaximized()) w.unmaximize(); w.setBounds(b, true); } return true; });
  ipcMain.handle('socle:derniereVersion', async (ev, depot) => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(String(depot || ''))) return null;
    try {
      const {net} = require('electron');
      const r = await net.fetch('https://api.github.com/repos/' + depot + '/releases/latest', {headers: {'User-Agent': 'didail-socle', Accept: 'application/vnd.github+json'}});
      if (!r.ok) return null;
      const j = await r.json();
      return {version: String(j.tag_name || '').replace(/^v/i, ''), url: j.html_url, date: j.published_at};
    } catch (e) { return null; }
  });
  ipcMain.handle('socle:espaceDisque', async () => {
    try { const s = await fs.statfs(app.getPath('documents')); return {libre: s.bavail * s.bsize, total: s.blocks * s.bsize}; } catch (e) { return null; }
  });
  ipcMain.handle('socle:toutCopier', async () => {
    const r = await dialog.showOpenDialog(fenetre(), {title: 'Où copier toutes les sauvegardes (clé USB, NAS…) ?', properties: ['openDirectory', 'createDirectory']});
    if (r.canceled || !r.filePaths[0]) return null;
    const dest = path.join(r.filePaths[0], 'Didail ' + new Date().toISOString().slice(0, 10));
    await fs.cp(racine(), dest, {recursive: true, filter: (src) => !/[\\/]Boite([\\/]|$)/.test(src)});
    return dest;
  });


  /* ================= 3.3 « Partager » : envoyer, imprimer, numériser, pièces jointes ================= */
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const sousRacine = (p) => { const r = path.resolve(racine()); const x = path.resolve(String(p || '')); return x === r || x.startsWith(r + path.sep); };
  const jour = () => new Date().toISOString().slice(0, 10);
  const nomFichier = (n) => { const b = path.basename(String(n || 'document')).replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').slice(0, 120); return b || 'document'; };
  async function libre(p) { // évite d'écraser : « nom (2).pdf »
    const e = path.extname(p), b = p.slice(0, p.length - e.length);
    for (let i = 1; i < 500; i++) { const c = i === 1 ? p : b + ' (' + i + ')' + e; try { await fs.access(c); } catch (x) { return c; } }
    return b + ' ' + Date.now() + e;
  }
  const octets = (c) => Buffer.from(c instanceof Uint8Array ? c : (Array.isArray(c) ? Uint8Array.from(c) : String(c)));

  ipcMain.handle('socle:pagePDF', async (ev, opts) => {
    const o = opts || {};
    const tete = '<div style="font:8px Helvetica,Arial,sans-serif;width:100%;padding:0 12mm;display:flex;justify-content:space-between;color:#555"><span>' + esc(o.entete || '') + '</span><span>' + esc(o.titre || '') + '</span><span>' + new Date().toLocaleDateString('fr-FR') + '</span></div>';
    const pied = '<div style="font:7.5px Helvetica,Arial,sans-serif;width:100%;padding:0 12mm;display:flex;justify-content:space-between;color:#555"><span>' + esc(o.logiciel || '') + '</span><span style="font-weight:bold">' + esc(MENTION) + '</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>';
    const data = await ev.sender.printToPDF({printBackground: true, landscape: !!o.paysage, pageSize: 'A4', displayHeaderFooter: true, headerTemplate: tete, footerTemplate: pied, margins: {top: 0.55, bottom: 0.55, left: 0.4, right: 0.4}});
    return new Uint8Array(data);
  });
  ipcMain.handle('socle:imprimer', async (ev, opts) => {
    const o = opts || {};
    return new Promise((ok) => {
      try {
        ev.sender.print({silent: false, printBackground: true, landscape: !!o.paysage, header: String(o.entete || o.titre || ''), footer: (o.logiciel ? o.logiciel + ' — ' : '') + MENTION},
          (reussi, raison) => ok({ok: !!reussi, raison: raison || ''}));
      } catch (e) { ok({ok: false, raison: e.message}); }
    });
  });
  ipcMain.handle('socle:enregistrerEnvoi', async (ev, logiciel, nom, contenu) => {
    const p = await libre(path.join(racine(), 'Envois', nomSur(logiciel), jour(), nomFichier(nom)));
    await ecrireSur(p, octets(contenu));
    return p;
  });
  ipcMain.handle('socle:montrerFichier', async (ev, p) => { if (sousRacine(p)) shell.showItemInFolder(path.resolve(p)); return true; });
  ipcMain.handle('socle:ouvrirFichier', async (ev, p) => { if (!sousRacine(p)) return 'refusé'; return shell.openPath(path.resolve(p)); });
  /* Brouillon de mail avec pièces jointes (.eml « X-Unsent » : s'ouvre en brouillon dans Outlook) */
  ipcMain.handle('socle:mailAvecPJ', async (ev, logiciel, m) => {
    const x = m || {}, front = 'didail-' + Date.now().toString(36);
    const b64 = (t) => Buffer.from(String(t), 'utf8').toString('base64');
    const ligne = (t) => b64(t).replace(/.{1,76}/g, '$&\r\n');
    let eml = 'X-Unsent: 1\r\nTo: ' + String(x.a || '').replace(/[\r\n]/g, '') + '\r\nSubject: =?UTF-8?B?' + b64(x.sujet || '') + '?=\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="' + front + '"\r\n\r\n';
    eml += '--' + front + '\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + ligne(x.corps || '');
    for (const c of (x.chemins || [])) {
      if (!sousRacine(c)) continue;
      const d = await fs.readFile(c), n = path.basename(c);
      eml += '--' + front + '\r\nContent-Type: application/octet-stream; name="=?UTF-8?B?' + b64(n) + '?="\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="=?UTF-8?B?' + b64(n) + '?="\r\n\r\n' + d.toString('base64').replace(/.{1,76}/g, '$&\r\n');
    }
    eml += '--' + front + '--\r\n';
    const p = await libre(path.join(racine(), 'Envois', nomSur(logiciel), jour(), 'Brouillon mail.eml'));
    await ecrireSur(p, eml);
    const err = await shell.openPath(p);
    return {chemin: p, erreur: err || ''};
  });
  /* Numériser : ouvre l'outil du système, puis repère les nouveaux documents */
  const dossiersScan = () => {
    const h = os.homedir(), doc = app.getPath('documents');
    return [path.join(doc, 'Documents numérisés'), path.join(doc, 'Scanned Documents'), path.join(doc, 'Numérisations'), path.join(racine(), 'Numérisations'),
      app.getPath('pictures'), app.getPath('desktop'), app.getPath('downloads'), path.join(h, 'Pictures'), path.join(h, 'Images')];
  };
  const permis = new Set();
  ipcMain.handle('socle:lancerScanner', async () => {
    await fs.mkdir(path.join(racine(), 'Numérisations'), {recursive: true}).catch(() => {});
    const essayer = (cmd, args) => new Promise((ok) => { try { const c = spawn(cmd, args, {detached: true, stdio: 'ignore'}); c.on('error', () => ok(false)); c.unref(); setTimeout(() => ok(true), 700); } catch (e) { ok(false); } });
    if (process.platform === 'win32') {
      const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
      for (const [exe, nom] of [['WFS.exe', 'Télécopie et numérisation Windows'], ['wiaacmgr.exe', 'Assistant de numérisation Windows']]) {
        if (fsSync.existsSync(path.join(sys, exe)) && await essayer(path.join(sys, exe), [])) return {ok: true, outil: nom};
      }
      await shell.openExternal('ms-windows-store://pdp/?productid=9WZDNCRFJ3PV').catch(() => {});
      return {ok: false, outil: 'Scanner Windows (Microsoft Store)'};
    }
    if (process.platform === 'darwin') { if (await essayer('open', ['-a', 'Image Capture'])) return {ok: true, outil: 'Transfert d’images'}; return {ok: false, outil: 'Transfert d’images'}; }
    for (const c of ['simple-scan', 'skanlite', 'xsane']) { if (await essayer(c, [])) return {ok: true, outil: c}; }
    return {ok: false, outil: 'Numériseur de documents'};
  });
  ipcMain.handle('socle:nouveauxFichiers', async (ev, depuis) => {
    const t0 = Number(depuis) || (Date.now() - 600000), r = [];
    for (const d of [...new Set(dossiersScan())]) {
      const noms = await fs.readdir(d).catch(() => []);
      for (const n of noms) {
        if (!EXT_DOC.test(n)) continue;
        const p = path.join(d, n);
        const st = await fs.stat(p).catch(() => null);
        if (st && st.isFile() && Math.max(st.mtimeMs, st.birthtimeMs || 0) >= t0 && st.size > 0 && st.size < 80e6) r.push({chemin: p, nom: n, taille: st.size, date: st.mtimeMs, dossier: path.basename(d)});
      }
    }
    r.sort((a, b) => b.date - a.date);
    r.slice(0, 30).forEach((x) => permis.add(x.chemin));
    return r.slice(0, 30);
  });
  ipcMain.handle('socle:lireFichier', async (ev, p) => { if (!permis.has(p) && !sousRacine(p)) throw new Error('Fichier non autorisé'); return new Uint8Array(await fs.readFile(p)); });
  /* Pièces jointes : Documents/Didail/Pièces jointes/<logiciel>/<dossier>/ */
  const dossierPJ = (logiciel, dossier) => path.join(racine(), 'Pièces jointes', nomSur(logiciel), nomFichier(dossier || 'Général'));
  ipcMain.handle('socle:piecesDossiers', async (ev, logiciel) => {
    const d = path.join(racine(), 'Pièces jointes', nomSur(logiciel));
    const n = await fs.readdir(d, {withFileTypes: true}).catch(() => []);
    return n.filter((x) => x.isDirectory()).map((x) => x.name).sort((a, b) => a.localeCompare(b, 'fr'));
  });
  ipcMain.handle('socle:piecesLister', async (ev, logiciel, dossier) => {
    const d = dossierPJ(logiciel, dossier), r = [];
    for (const n of await fs.readdir(d).catch(() => [])) {
      const st = await fs.stat(path.join(d, n)).catch(() => null);
      if (st && st.isFile() && !n.startsWith('.')) r.push({nom: n, taille: st.size, date: st.mtimeMs, chemin: path.join(d, n)});
    }
    return r.sort((a, b) => b.date - a.date);
  });
  ipcMain.handle('socle:pieceAjouter', async (ev, logiciel, dossier, nom, contenu) => {
    const p = await libre(path.join(dossierPJ(logiciel, dossier), nomFichier(nom)));
    await ecrireSur(p, octets(contenu));
    return p;
  });
  ipcMain.handle('socle:pieceSupprimer', async (ev, logiciel, dossier, nom) => {
    const src = path.join(dossierPJ(logiciel, dossier), nomFichier(nom));
    const dst = await libre(path.join(racine(), 'Pièces jointes', '_Corbeille', nomSur(logiciel), nomFichier(nom)));
    await fs.mkdir(path.dirname(dst), {recursive: true}); await fs.rename(src, dst).catch(async () => { await fs.copyFile(src, dst); await fs.rm(src, {force: true}); });
    return true;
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
