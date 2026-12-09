/* Série de tests commune à tous les logiciels de Didier — socle 3.1
   « node tests/commun/serie-commune.js » (ou « npm run test:commun »)

   Ouvre le logiciel dans un vrai navigateur (Chromium, sans fenêtre), comme le ferait Didier, et vérifie :
     2. Visite automatique : chaque rubrique s'ouvre sans plantage ni erreur
     3. Sauvegardes : export → réimport sans perte, anciennes sauvegardes (tests/sauvegardes/*.json) relues
     4. Saisies pièges : vide, négatif, texte dans un chiffre, virgule, énorme, accents → jamais de plantage ni de « NaN »
     5. Exports : CSV pour Excel français (BOM, « ; », virgule décimale), PDF et JSON disponibles
     6. Hors ligne : tout Internet coupé, le logiciel s'ouvre et chaque rubrique marche
     7. Grosse charge : démarrage rapide, recherche Ctrl+K sur 10 000 éléments, 1 Mo de données
     9. Liens entre logiciels : nom, version et dépôt déclarés, Carrefour présent

   Réglages facultatifs dans tests/serie.json : { "page": "app/index.html", "exclure": ["texte de bouton"],
   "naviguer": ["sélecteur css"], "sansSocle": false, "attendre": 2500 }
   Un seul cas faux = code de sortie 1. SERIE_FAUX=1 fausse volontairement un cas (test du test). */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const RACINE = process.env.SERIE_RACINE || path.join(__dirname, '..', '..');
const CONF = Object.assign({attendre: 2500, exclure: [], naviguer: [], maxChamps: 30}, lireJSON(path.join(RACINE, 'tests', 'serie.json')) || {});
const PKG = lireJSON(path.join(RACINE, 'package.json')) || {};
const DEPOT = (CONF.depot || (process.env.GITHUB_REPOSITORY) || ('didail84/' + path.basename(RACINE))).toLowerCase();
const FAUX = process.env.SERIE_FAUX === '1';

function lireJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }

function trouverPage() {
  if (CONF.page) return CONF.page;
  for (const p of ['app/index.html', 'index.html', 'src/index.html', 'renderer/index.html']) if (fs.existsSync(path.join(RACINE, p))) return p;
  throw new Error('Page du logiciel introuvable (préciser "page" dans tests/serie.json)');
}

/* ---------- Petit serveur local (comme la page Claude : pas d'Internet, pas de Node) ---------- */
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.geojson': 'application/json', '.csv': 'text/csv', '.txt': 'text/plain', '.mp3': 'audio/mpeg'};
function serveur() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      let f = path.join(RACINE, p);
      if (!f.startsWith(RACINE)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end('introuvable'); }
      res.writeHead(200, {'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream'});
      fs.createReadStream(f).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => ok(s));
  });
}

/* ---------- Résultats ---------- */
let justes = 0, faux = 0; const echecs = [], infos = [], groupes = {};
function cas(groupe, nom, cond, detail) {
  groupes[groupe] = groupes[groupe] || {justes: 0, faux: 0};
  if (cond) { justes++; groupes[groupe].justes++; }
  else { faux++; groupes[groupe].faux++; echecs.push(groupe + ' · ' + nom + (detail !== undefined ? ' → ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 300) : '')); }
}
function info(t) { infos.push(t); }
const accueils = new Set();
const T0 = Date.now();
function trace(t) { if (process.env.SERIE_BAVARD) console.log('   … ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s ' + t); }

const BLOQUANT = /Uncaught|is not defined|is not a function|Cannot read prop|Cannot set prop|undefined is not|null is not|Maximum call stack|SyntaxError|TypeError|ReferenceError|RangeError/i;
const DANGER = /suppr|effac|vider|r[ée]initial|quitter|d[ée]connex|import|ouvrir un fichier|choisir un fichier|imprimer|par mail|envoyer|t[ée]l[ée]charger|exporter|sauvegarder sous|verrouill|code d|mise à jour|installer|r[ée]initialiser|purger|restaurer|fusionner|corbeille|tout effacer|démo|demo/i;
const AFFICHAGE_CASSE = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]/g;

async function navigateur() {
  let pw;
  try { pw = require('playwright'); } catch (e) {
    try { pw = require(path.join(RACINE, 'node_modules', 'playwright')); } catch (e2) { throw new Error('Playwright manquant : « npm i -D playwright && npx playwright install chromium »'); }
  }
  const opts = {headless: true};
  const exe = process.env.CHROME || ['/usr/bin/google-chrome'].find((c) => process.env.SERIE_CHROME_SYSTEME && fs.existsSync(c));
  if (exe) opts.executablePath = exe;
  return pw.chromium.launch(opts);
}

async function nouvellePage(nav, url, {horsLigne = false} = {}) {
  const ctx = await nav.newContext({viewport: {width: 1366, height: 820}, acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris'});
  const origine = new URL(url).origin;
  let externes = 0;
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(origine) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
    externes++;
    if (horsLigne) return r.abort('internetdisconnected');
    return r.fulfill({status: 503, body: ''}); // les tests ne dépendent jamais d'Internet
  });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push('Plantage : ' + (e && e.message || e) + (e && e.stack ? ' @ ' + String(e.stack).split('\n').slice(1, 4).map((l) => l.trim().replace(/https?:\/\/127\.0\.0\.1:\d+\//, '')).join(' < ') : '')));
  if (process.env.SERIE_BAVARD) { page.on('console', (m) => { if (m.text().startsWith('[serie]')) trace(m.text()); }); page.addInitScript(() => { window.__SERIE_BAVARD__ = true; }); }
  page.on('console', (m) => { if (m.type() === 'error' && BLOQUANT.test(m.text())) erreurs.push('Console : ' + m.text()); });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  page.on('popup', (p) => p.close().catch(() => {}));
  await page.addInitScript(() => { window.open = function () { return null; }; window.print = function () {}; });
  for (const f of [].concat(CONF.avant || [])) await page.addInitScript({path: path.join(RACINE, f)}); // ex. adaptateur de la page Claude
  const t0 = Date.now();
  await page.goto(url, {waitUntil: 'load', timeout: 30000});
  await page.waitForTimeout(CONF.attendre);
  /* Écran de bienvenue (première ouverture) : choisir les exemples / commencer, comme Didier le ferait */
  for (let i = 0; i < 3; i++) {
    const clique = await page.evaluate((voulu) => {
      const boutons = [...document.querySelectorAll('.modal-bg button, .modal button, [role="dialog"] button, .sc-fenetre button, .bienvenue button, dialog[open] button')].filter((b) => b.getBoundingClientRect().width && !b.disabled);
      if (!boutons.length) return null;
      const t = (b) => (b.innerText || '').trim();
      const b = (voulu && boutons.find((x) => t(x).toLowerCase().includes(voulu.toLowerCase()))) || boutons.find((x) => /exemple|d[ée]mo/i.test(t(x))) ||
        boutons.find((x) => /^(commencer|d[ée]marrer|continuer|ok|valider|c.est parti|passer|plus tard|fermer|j.ai compris)/i.test(t(x))) || boutons.find((x) => /pri|prim|primary/.test(x.className));
      if (!b) return null; b.click(); return t(b);
    }, CONF.accueil || '').catch(() => null);
    if (!clique) break;
    accueils.add(clique);
    await page.waitForTimeout(1200);
  }
  return {ctx, page, erreurs, demarrage: Date.now() - t0 - CONF.attendre, externes: () => externes};
}

/* Repère les boutons de navigation (rubriques, onglets) sans toucher à ce qui supprime ou ouvre une fenêtre système */
async function rubriques(page) {
  return page.evaluate(({danger, exclure, naviguer}) => {
    const sel = ['nav button', 'nav a', '[data-vue]', '[data-tab]', '[data-view]', '[data-rub]', '[data-onglet]', '[data-page]', '[role="tab"]', '.tabs button', '.onglets button'].concat(naviguer).join(',');
    const vus = new Set(); const liste = [];
    document.querySelectorAll(sel).forEach((el) => {
      if (el.closest('.sc-panneau, .sc-fenetre, [role="dialog"]')) return;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      const href = el.getAttribute('href') || '';
      if (/^(https?:|mailto:|tel:)/.test(href)) return;
      const texte = (el.innerText || el.getAttribute('aria-label') || el.title || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      const cle = texte + '|' + (el.dataset.vue || el.dataset.tab || el.dataset.view || el.dataset.rub || el.dataset.onglet || '');
      if (vus.has(cle)) return; vus.add(cle);
      if (new RegExp(danger, 'i').test(texte) || exclure.some((x) => texte.toLowerCase().includes(x.toLowerCase()))) return;
      const id = 'r' + liste.length; el.setAttribute('data-serie', id);
      liste.push({id, texte: texte || cle});
    });
    return liste;
  }, {danger: DANGER.source, exclure: CONF.exclure, naviguer: CONF.naviguer});
}

async function cliquer(page, id) {
  trace('clic ' + id);
  const ok = await avecDelai(page.evaluate((i) => { const el = document.querySelector('[data-serie="' + i + '"]'); if (!el || !el.isConnected) return false; el.click(); return true; }, id), 8000, false);
  trace('  cliqué');
  await page.waitForTimeout(350);
  await avecDelai(page.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); }), 3000);
  trace('  échap');
  return ok;
}
function avecDelai(promesse, ms, defaut) { return Promise.race([promesse.catch(() => defaut), new Promise((r) => setTimeout(() => r(defaut), ms))]); }

function compterCasse(t) { return (String(t).match(AFFICHAGE_CASSE) || []).length; }
async function texteVisible(page) {
  return page.evaluate(() => {
    const c = document.body.cloneNode(true);
    c.querySelectorAll('script,style,input,textarea,select,template,noscript').forEach((n) => n.remove());
    return c.innerText || c.textContent || '';
  });
}

const PIEGES = ['', '-5', 'abc', '12,5', '0', '99999999999', '1e309', '  7  ', 'Étang d’Apt <b>"\'&</b> 🐢'];

async function pieger(page) {
  return page.evaluate(({pieges, max}) => {
    const champs = [...document.querySelectorAll('input, textarea')].filter((el) => {
      const t = (el.type || 'text').toLowerCase();
      if (!['text', 'number', 'search', 'textarea', 'tel', 'email', 'url', ''].includes(t)) return false;
      if (el.disabled || el.readOnly || el.closest('.sc-panneau, [role="dialog"]')) return false;
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
    }).slice(0, max);
    let n = 0, pire = 0, ou = '';
    for (const el of champs) {
      for (const v of pieges) {
        const t0 = performance.now();
        try {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          if (window.__SERIE_BAVARD__) console.log('[serie] ' + (el.id || el.name || el.dataset.k || el.outerHTML.slice(0, 160)) + ' = ' + v);
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
          el.dispatchEvent(new Event('input', {bubbles: true}));
          el.dispatchEvent(new Event('change', {bubbles: true}));
          n++;
        } catch (e) { /* un champ qui refuse la valeur, c'est permis */ }
        const dt = performance.now() - t0;
        if (dt > pire) { pire = dt; ou = (el.getAttribute('aria-label') || el.id || el.name || el.placeholder || el.tagName) + ' = « ' + v + ' »'; }
      }
      el.dispatchEvent(new Event('blur', {bubbles: true}));
    }
    return {champs: champs.length, saisies: n, max: Math.round(pire), ou};
  }, {pieges: PIEGES, max: CONF.maxChamps});
}

(async function principal() {
  const page0 = trouverPage();
  const srv = await serveur();
  const url = 'http://127.0.0.1:' + srv.address().port + '/' + page0.replace(/\\/g, '/');
  const nav = await navigateur();
  const nomLogiciel = CONF.logiciel || PKG.productName || PKG.name || path.basename(RACINE);
  console.log('Série commune — ' + nomLogiciel + ' ' + (PKG.version || '') + ' (' + page0 + ')');

  try {
    /* ===== 2. Visite automatique ===== */
    let v = await nouvellePage(nav, url);
    let p = v.page;
    cas('2 Visite', 'la page s’ouvre sans plantage', v.erreurs.length === 0, v.erreurs);
    const titre = await p.title();
    cas('2 Visite', 'la page a un titre', !!titre.trim(), titre);
    const aSocle = await p.evaluate(() => !!(window.Socle && window.Socle.conf));

    /* ===== 1. Banc propre au logiciel (module Contrôle qualité), lancé dans la page ===== */
    const bq = await avecDelai(p.evaluate(() => {
      if (!window.Qualite || !Qualite.lancer) return null;
      window.__BANC_ESSAI__ = true;
      const r = Qualite.lancer({complet: true});
      return {total: r.total, reussis: r.reussis, echecs: (r.resultats || []).filter((x) => x.statut === 'echec').map((x) => x.nom + ' : ' + x.message), controles: r.controles};
    }), 120000, {erreur: 'délai dépassé'});
    if (bq) {
      cas('1 Banc du logiciel', 'banc interne : ' + (bq.reussis || 0) + '/' + (bq.total || 0) + ' cas justes (' + (bq.controles || 0) + ' contrôles)', bq.total > 0 && !(bq.echecs || []).length && !bq.erreur, bq.echecs || bq);
      info('Banc interne : ' + bq.total + ' cas, ' + bq.controles + ' contrôles');
    } else info('1 Banc du logiciel : pas de module Contrôle qualité dans la page (banc lancé à part)');
    const liste = await rubriques(p);
    cas('2 Visite', 'au moins une rubrique trouvée', liste.length > 0 || CONF.rubriqueUnique === true, liste.length);
    info(liste.length + ' rubriques visitées : ' + liste.map((r) => r.texte).join(' · ').slice(0, 400));
    for (const r of liste) {
      const avant = v.erreurs.length;
      await cliquer(p, r.id);
      cas('2 Visite', 'rubrique « ' + r.texte + ' » sans erreur', v.erreurs.length === avant, v.erreurs.slice(avant));
    }
    if (aSocle) {
      const pl = await p.evaluate(() => Socle.plantages ? Socle.plantages.liste().length : 0);
      cas('2 Visite', 'aucun plantage noté par le socle', pl === 0, pl);
    }

    /* ===== 4. Saisies pièges ===== */
    const casseDepart = compterCasse(await texteVisible(p));
    let totalChamps = 0;
    const cibles = liste.length ? liste : [{id: null, texte: 'page'}];
    const BLOQUE = {bloque: true};
    for (const r of cibles) {
      if (r.id && !(await cliquer(p, r.id))) {
        const m = (await avecDelai(rubriques(p), 10000, [])).find((x) => x.texte === r.texte);
        if (!m || !(await cliquer(p, m.id))) continue;
      }
      const avant = v.erreurs.length;
      if (process.env.SERIE_BAVARD) trace('mémoire ' + Math.round((await avecDelai(p.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0), 5000, 0)) / 1e6) + ' Mo');
      trace('pièges ' + r.texte);
      const etape = async () => {
        let res = await pieger(p);
        /* ouvrir aussi les formulaires « + Nouveau / Ajouter / Créer » de la rubrique, puis les piéger */
        const nouveaux = await p.evaluate(() => {
          const l = [...document.querySelectorAll('button, a[role="button"]')].filter((b) => {
            const t = (b.innerText || b.title || '').trim();
            const r = b.getBoundingClientRect();
            return r.width && r.height && !b.disabled && /^(\+|nouveau|nouvelle|ajouter|cr[ée]er)/i.test(t) && !b.closest('.sc-panneau, [role="dialog"], nav');
          }).slice(0, 2);
          l.forEach((b, i) => b.setAttribute('data-serie-nouveau', String(i)));
          return l.length;
        });
        for (let i = 0; i < nouveaux; i++) {
          trace('  formulaire nouveau ' + i);
          await p.evaluate((k) => { const b = document.querySelector('[data-serie-nouveau="' + k + '"]'); if (b) b.click(); }, i);
          await p.waitForTimeout(400);
          const r2 = await pieger(p); res = {champs: res.champs + r2.champs, saisies: res.saisies + r2.saisies, max: Math.max(res.max, r2.max), ou: r2.max > res.max ? r2.ou : res.ou};
          await p.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); });
        }
        await p.waitForTimeout(250);
        return {res, texte: await texteVisible(p)};
      };
      const t0 = Date.now();
      const sortie = await avecDelai(etape(), CONF.delaiRubrique || 300000, BLOQUE);
      if (sortie === BLOQUE || !sortie) {
        cas('4 Saisies pièges', '« ' + r.texte + ' » : le logiciel répond encore après les saisies (bloqué plus de ' + Math.round((CONF.delaiRubrique || 300000) / 1000) + ' s)', false, v.erreurs.slice(avant).concat(['fenêtre figée ou plantée']));
        await v.ctx.close().catch(() => {});
        v = await nouvellePage(nav, url); p = v.page; await rubriques(p);
        continue;
      }
      totalChamps += sortie.res.champs;
      trace('  fait en ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
      const casse = compterCasse(sortie.texte);
      cas('4 Saisies pièges', '« ' + r.texte + ' » : ' + sortie.res.champs + ' champ(s) piégé(s) sans plantage', v.erreurs.length === avant, v.erreurs.slice(avant));
      cas('4 Saisies pièges', '« ' + r.texte + ' » : pas de NaN / undefined affiché', casse <= casseDepart, sortie.texte.match(AFFICHAGE_CASSE));
      const delaiSaisie = CONF.delaiSaisie || 3000;
      cas('4 Saisies pièges', '« ' + r.texte + ' » : aucune saisie ne fige le logiciel plus de ' + delaiSaisie / 1000 + ' s (pire : ' + (sortie.res.max / 1000).toFixed(1) + ' s)', sortie.res.max < delaiSaisie, sortie.res.ou);
    }
    info(totalChamps + ' champs piégés avec ' + PIEGES.length + ' valeurs chacun');

    /* ===== 3. Sauvegardes ===== */
    if (aSocle) {
      const r3 = await p.evaluate(async () => {
        const t1 = await Socle.sauvegarde.exporterTexte();
        const o1 = JSON.parse(t1);
        await Socle.sauvegarde.importerTexte(t1);
        const o2 = JSON.parse(await Socle.sauvegarde.exporterTexte());
        const chiffre = await Socle.sauvegarde.exporterTexte('essai-serie');
        await Socle.sauvegarde.importerTexte(chiffre, 'essai-serie');
        const o3 = JSON.parse(await Socle.sauvegarde.exporterTexte());
        return {cles: Object.keys(o1.donnees || {}).length, egal: JSON.stringify(o1.donnees) === JSON.stringify(o2.donnees), egalChiffre: JSON.stringify(o1.donnees) === JSON.stringify(o3.donnees), meta: o1.meta};
      }).catch((e) => ({erreur: String(e)}));
      cas('3 Sauvegardes', 'export puis réimport : données identiques', r3.egal === true, r3);
      cas('3 Sauvegardes', 'export chiffré puis réimport : données identiques', r3.egalChiffre === true, r3);
      cas('3 Sauvegardes', 'la sauvegarde porte le nom et la version du logiciel', r3.meta && !!r3.meta.logiciel && !!r3.meta.version, r3.meta);
      const dossier = path.join(RACINE, 'tests', 'sauvegardes');
      const anciennes = fs.existsSync(dossier) ? fs.readdirSync(dossier).filter((f) => f.endsWith('.json')).sort() : [];
      for (const f of anciennes) {
        const texte = fs.readFileSync(path.join(dossier, f), 'utf8');
        const w = await nouvellePage(nav, url);
        const r = await w.page.evaluate(async (t) => {
          const avant = JSON.parse(t).donnees || {};
          await Socle.sauvegarde.importerTexte(t);
          const apres = JSON.parse(await Socle.sauvegarde.exporterTexte()).donnees || {};
          const perdues = Object.keys(avant).filter((k) => avant[k] != null && (apres[k] == null || String(apres[k]).length < String(avant[k]).length * 0.5));
          return {cles: Object.keys(avant).length, perdues};
        }, texte).catch((e) => ({erreur: String(e)}));
        cas('3 Sauvegardes', 'ancienne sauvegarde ' + f + ' relue sans perte', !r.erreur && r.perdues.length === 0, r);
        await w.page.reload({waitUntil: 'load'}); await w.page.waitForTimeout(CONF.attendre);
        const l2 = await rubriques(w.page);
        for (const x of l2.slice(0, 12)) await cliquer(w.page, x.id);
        cas('3 Sauvegardes', 'logiciel utilisable après ouverture de ' + f, w.erreurs.length === 0, w.erreurs);
        await w.ctx.close();
      }
      info(anciennes.length + ' ancienne(s) sauvegarde(s) relue(s)');
      if (process.argv.includes('--figer-sauvegarde')) {
        fs.mkdirSync(dossier, {recursive: true});
        const t = await p.evaluate(() => Socle.sauvegarde.exporterTexte());
        const nom = 'v' + (PKG.version || '0') + '.json';
        fs.writeFileSync(path.join(dossier, nom), t);
        info('Sauvegarde figée : tests/sauvegardes/' + nom);
      }
    } else info('3 Sauvegardes : socle 3 pas encore branché, testé par le banc propre au logiciel');

    /* ===== 5. Exports ===== */
    if (aSocle) {
      const r5 = await p.evaluate(() => {
        const csv = Socle.exports.csv([{nom: 'Gabion 2×1×1', prix: 1234.5, note: 'a;b "c"'}]);
        return {bom: csv.charCodeAt(0) === 0xFEFF, pointVirgule: csv.includes('nom;prix;note') || csv.split('\r\n')[0].split(';').length === 3, virgule: csv.includes('1234,5'), guillemets: csv.includes('"a;b ""c"""'),
          pdf: typeof Socle.exports.exporterPDF === 'function', json: typeof Socle.exports.exporterJSON === 'function', excel: typeof Socle.exports.exporterExcel === 'function', entete: !!Socle.exports.entete};
      });
      cas('5 Exports', 'CSV avec BOM (accents justes dans Excel)', r5.bom);
      cas('5 Exports', 'CSV séparé par « ; » (Excel français)', r5.pointVirgule);
      cas('5 Exports', 'CSV avec virgule décimale', r5.virgule);
      cas('5 Exports', 'CSV : « ; » et guillemets protégés', r5.guillemets);
      cas('5 Exports', 'exports PDF, Excel et JSON disponibles', r5.pdf && r5.json && r5.excel, r5);
      const dl = await p.evaluate(() => new Promise((ok) => {
        const orig = URL.createObjectURL; let blob = null;
        URL.createObjectURL = function (b) { blob = b; return orig.call(URL, b); };
        try { Socle.exports.exporterJSON('essai-serie', {a: 1, texte: 'Étang'}); } catch (e) { ok({erreur: String(e)}); }
        setTimeout(async () => { URL.createObjectURL = orig; ok(blob ? {taille: blob.size, texte: await blob.text()} : {aucun: true}); }, 400);
      }));
      cas('5 Exports', 'fichier JSON exporté puis relu', !!(dl.texte && JSON.parse(dl.texte).texte === 'Étang'), dl);
    } else info('5 Exports : socle 3 pas encore branché, testé par le banc propre au logiciel');

    /* ===== 7. Grosse charge ===== */
    cas('7 Charge', 'démarrage en moins de 12 s (' + v.demarrage + ' ms)', v.demarrage < 12000, v.demarrage);
    if (aSocle) {
      const r7 = await p.evaluate(() => {
        const items = []; for (let i = 0; i < 10000; i++) items.push({titre: 'Chantier n°' + i + ' — Étang de la Raille', sous: 'Apt ' + (i % 97)});
        Socle.recherche.source('Essai charge', () => items.map((x) => Object.assign({groupe: 'Essai'}, x)));
        const t0 = performance.now(); const res = Socle.recherche.chercher('raille 9876', 20); const t = performance.now() - t0;
        const gros = 'x'.repeat(1024 * 1024); let stocke = false;
        try { localStorage.setItem('__serie_charge', gros); stocke = localStorage.getItem('__serie_charge').length === gros.length; localStorage.removeItem('__serie_charge'); } catch (e) { stocke = false; }
        Socle.recherche._sources = Socle.recherche._sources.filter((s) => s.nom !== 'Essai charge');
        return {ms: Math.round(t), trouve: res.some((x) => /9876/.test(x.titre)), stocke};
      });
      cas('7 Charge', 'recherche sur 10 000 éléments en moins de 500 ms (' + r7.ms + ' ms)', r7.ms < 500, r7);
      cas('7 Charge', 'la recherche trouve le bon élément parmi 10 000', r7.trouve, r7);
      cas('7 Charge', '1 Mo de données stockées et relues', r7.stocke, r7);
    }

    /* ===== 9. Liens entre logiciels ===== */
    if (aSocle) {
      const c = await p.evaluate(() => ({logiciel: Socle.conf.logiciel, version: Socle.conf.version, suite: Socle.conf.suite, depot: Socle.conf.depot, carrefour: !!Socle.carrefour, moi: (() => { try { return Socle.carrefour.moi(); } catch (e) { return String(e); } })(), socle: Socle.version}));
      cas('9 Liens', 'nom du logiciel déclaré', !!c.logiciel, c);
      cas('9 Liens', 'suite déclarée (chantier, trail, famille, savoirs)', ['chantier', 'trail', 'famille', 'savoirs'].includes(c.suite), c.suite);
      if (PKG.version) cas('9 Liens', 'version affichée = version du paquet (' + PKG.version + ')', c.version === PKG.version, c.version);
      cas('9 Liens', 'dépôt GitHub déclaré = ' + DEPOT, String(c.depot || '').toLowerCase() === DEPOT, c.depot);
      cas('9 Liens', 'Carrefour présent (liens entre logiciels)', c.carrefour && !!c.moi, c);
      info('Socle ' + c.socle);
    } else info('9 Liens : socle 3 pas encore branché');
    await v.ctx.close();

    /* ===== 6. Hors ligne ===== */
    const h = await nouvellePage(nav, url, {horsLigne: true});
    cas('6 Hors ligne', 'le logiciel s’ouvre sans Internet', h.erreurs.length === 0, h.erreurs);
    const lh = await rubriques(h.page);
    for (const r of lh) { const avant = h.erreurs.length; await cliquer(h.page, r.id); cas('6 Hors ligne', '« ' + r.texte + ' » marche sans Internet', h.erreurs.length === avant, h.erreurs.slice(avant)); }
    info(h.externes() + ' appel(s) vers Internet coupé(s) pendant le test hors ligne');
    await h.ctx.close();

    if (FAUX) cas('Test du test', 'cas faussé exprès (SERIE_FAUX=1)', false, 'doit être détecté');
  } catch (e) {
    cas('Série', 'déroulement complet', false, e.stack || String(e));
  } finally {
    await nav.close().catch(() => {});
    srv.close();
  }

  if (accueils.size) info('Écran d’accueil : « ' + [...accueils].join(' », « ') + ' »');
  infos.forEach((t) => console.log('  · ' + t));
  Object.keys(groupes).forEach((g) => console.log('  ' + (groupes[g].faux ? '✘' : '✔') + ' ' + g + ' : ' + groupes[g].justes + ' juste(s), ' + groupes[g].faux + ' faux'));
  echecs.forEach((e) => console.log('  ✘ ' + e));
  const rapport = {serie: 'commune', socle: '3.1.0', logiciel: nomLogiciel, version: PKG.version || null, date: new Date().toISOString(), justes, faux, ok: faux === 0, groupes, echecs};
  try { fs.writeFileSync(path.join(RACINE, 'controle-serie.json'), JSON.stringify(rapport, null, 2)); } catch (e) { /* lecture seule */ }
  console.log((faux ? '❌' : '✅') + ' Série commune de ' + nomLogiciel + ' : ' + justes + ' cas justes, ' + faux + ' faux');
  process.exit(faux ? 1 : 0);
})();
