'use strict';
/*
 * Banc d'essai complet — lancé par « npm test » (et par GitHub avant chaque version).
 * Ouvre l'appli dans une fenêtre cachée, avec un dossier de données vide et temporaire
 * (tes vraies données ne sont jamais touchées), lance tous les cas de référence,
 * écrit le rapport dans controle-qualite.json et rend la main :
 *   code 0 = tout est juste ; code 1 = au moins un cas faux ; code 2 = l'appli n'a pas démarré.
 * « npm run figer » (option --figer) enregistre les résultats actuels comme nouvelle référence.
 */
const {app} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ATTENTE_DEMARRAGE_MS = 4000;
const DELAI_MAX_MS = 120000;

module.exports = function lancerBanc(win, PKG) {
  const erreursPage = [];
  const fin = (code) => { setTimeout(() => app.exit(code), 50); };
  const garde = setTimeout(() => { console.error('✘ Banc d’essai : délai dépassé (' + DELAI_MAX_MS / 1000 + ' s).'); fin(2); }, DELAI_MAX_MS);

  win.webContents.on('console-message', (ev) => {
    const lvl = ev.level, msg = ev.message;
    if (lvl === 3 || lvl === 'error') erreursPage.push(String(msg).slice(0, 400));
  });
  win.webContents.once('dom-ready', () => {
    win.webContents.executeJavaScript('window.__BANC_ESSAI__ = true;').catch(() => {});
  });
  win.webContents.once('did-fail-load', (ev, code, desc) => { console.error('✘ La page ne se charge pas : ' + desc); clearTimeout(garde); fin(2); });
  win.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, ATTENTE_DEMARRAGE_MS));
    try {
      const present = await win.webContents.executeJavaScript('!!window.Qualite');
      if (!present) { console.error('✘ Module de contrôle qualité absent de la page.'); clearTimeout(garde); return fin(2); }
      if (process.argv.includes('--figer')) {
        /* npm run figer : les résultats actuels deviennent la référence (à faire seulement après vérification) */
        const f = await win.webContents.executeJavaScript('window.QUALITE_FIGER ? QUALITE_FIGER() : null');
        if (!f) { console.error('✘ Ce logiciel n’a pas de référence à figer.'); clearTimeout(garde); return fin(2); }
        const dest = path.join(__dirname, '..', 'app', 'qualite', 'reference-figee.js');
        fs.writeFileSync(dest, '/* Référence figée — générée par « npm run figer » le ' + new Date().toISOString().slice(0, 10) +
          ' (version ' + PKG.version + '). Ne pas modifier à la main. */\nwindow.' + f.variable + ' = ' + JSON.stringify(f.valeur, null, 1) + ';\n');
        console.log('✔ Référence figée enregistrée : ' + dest);
        clearTimeout(garde); return fin(0);
      }
      const rapport = await win.webContents.executeJavaScript('Qualite.lancer({complet: true})');
      const texte = await win.webContents.executeJavaScript('Qualite.texteRapport()');
      /* Erreurs non rattrapées au démarrage = défaut du programme */
      const bloquantes = erreursPage.filter((m) => /Uncaught|is not defined|is not a function|Cannot read prop/i.test(m));
      rapport.erreursDemarrage = bloquantes;
      if (bloquantes.length) { rapport.ok = false; }
      fs.writeFileSync(path.join(process.cwd(), 'controle-qualite.json'), JSON.stringify(rapport, null, 2));
      console.log(texte);
      if (bloquantes.length) { console.log('\nErreurs du programme au démarrage :'); bloquantes.forEach((m) => console.log('  ✘ ' + m)); }
      console.log('\n' + (rapport.ok ? '✔ BANC D’ESSAI RÉUSSI' : '✘ BANC D’ESSAI EN ÉCHEC — la version ne doit pas être livrée') + ' — ' + (PKG.productName || PKG.name) + ' ' + PKG.version);
      clearTimeout(garde);
      fin(rapport.ok ? 0 : 1);
    } catch (e) {
      console.error('✘ Banc d’essai impossible : ' + (e && e.message ? e.message : e));
      clearTimeout(garde);
      fin(2);
    }
  });
};
