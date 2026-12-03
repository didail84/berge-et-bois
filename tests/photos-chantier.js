/* Tests du module Photos chantier sous Node : node tests.js */
'use strict';
const zlib = require('zlib');
const assert = require('assert');
const PC = require('../app/photos-chantier/photos-chantier.js');
const I = PC._interne;

/* Fabrique un .zip compressé (méthode 8) comme ceux de WhatsApp */
function zipDeflate(fichiers) {
  const parts = [], centre = []; let off = 0;
  for (const f of fichiers) {
    const nom = Buffer.from(f.nom, 'utf8'), data = Buffer.from(f.donnees), comp = zlib.deflateRawSync(data), crc = I.crc32(new Uint8Array(data));
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nom.length, 26);
    parts.push(h, nom, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nom.length, 28); c.writeUInt32LE(off, 42);
    centre.push(c, nom); off += 30 + nom.length + comp.length;
  }
  const tc = centre.reduce((s, b) => s + b.length, 0), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(fichiers.length, 8); e.writeUInt16LE(fichiers.length, 10); e.writeUInt32LE(tc, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, ...centre, e]));
}
const faux = (n) => Buffer.from('JPEG-factice-' + n + '-' + 'x'.repeat(200 + n));

const CHAT_IOS = [
  '[01/12/2026 07:02:11] Chantier – Apt Raille: ‎Les messages et les appels sont chiffrés de bout en bout.',
  '[01/12/2026 07:02:11] Didier: ‎Didier a créé le groupe « Chantier – Apt Raille »',
  '[01/12/2026 08:15:40] Didier: ‎<pièce jointe : 00000003-PHOTO-2026-12-01-08-15-40.jpg>',
  '[01/12/2026 08:15:52] Didier: état des lieux avant travaux',
  '[02/12/2026 14:32:05] ~ Kévin: ‎<pièce jointe : 00000005-PHOTO-2026-12-02-14-32-05.jpg>',
  '[02/12/2026 14:40:00] ~ Kévin: fouille terminée côté nord',
  '[02/12/2026 15:01:09] Didier: ‎<pièce jointe : 00000006-VIDEO-2026-12-02-15-01-09.mp4>',
  '[03/12/2026 09:10:00] Sam: ‎<pièce jointe : 00000007-Bon de livraison.pdf>',
  '[03/12/2026 09:11:00] Sam: image absente',
  '[03/12/2026 10:00:00] Sam: ‎<pièce jointe : 00000008-STICKER.webp>',
  'ligne de suite sans date'
].join('\r\n');

const CHAT_ANDROID = [
  '28/11/2026 07:30 - Les messages et les appels sont chiffrés de bout en bout.',
  '28/11/2026 07:31 - Didier a créé le groupe "Chantier Gabions Pertuis"',
  '28/11/2026 08:05 - Didier: IMG-20261128-WA0001.jpg (fichier joint)',
  'pose des cages gabion',
  'deuxième ligne de légende',
  '29/11/2026 16:20 - Jo: IMG-20261129-WA0002.jpg (fichier joint)',
  '29/11/2026 16:21 - Jo: <Médias omis>',
  '30/11/2026 11:00 - Jo: PTT-20261130-WA0003.opus (fichier joint)'
].join('\n');

let ok = 0, ko = 0;
async function cas(nom, fn) {
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message); }
}

(async () => {
  console.log('Photos chantier — tests');

  await cas('Discussion iPhone : groupe, auteurs, légendes, médias', () => {
    const d = I.analyserDiscussion(CHAT_IOS);
    assert.strictEqual(d.groupe, 'Chantier – Apt Raille');
    const m = d.medias['00000003-PHOTO-2026-12-01-08-15-40.jpg'];
    assert.strictEqual(m.auteur, 'Didier'); assert.strictEqual(m.date, '2026-12-01T08:15:40');
    assert.strictEqual(m.legende, 'état des lieux avant travaux');
    const k = d.medias['00000005-PHOTO-2026-12-02-14-32-05.jpg'];
    assert.strictEqual(k.auteur, 'Kévin');
    assert.strictEqual(k.legende, '', 'message à 8 min d\'écart : pas une légende');
    assert.strictEqual(d.omis, 1);
  });

  await cas('Discussion Android : légende sur plusieurs lignes, groupe entre guillemets', () => {
    const d = I.analyserDiscussion(CHAT_ANDROID);
    assert.strictEqual(d.groupe, 'Chantier Gabions Pertuis');
    const m = d.medias['IMG-20261128-WA0001.jpg'];
    assert.strictEqual(m.auteur, 'Didier'); assert.strictEqual(m.date, '2026-11-28T08:05:00');
    assert.strictEqual(m.legende, 'pose des cages gabion\ndeuxième ligne de légende');
    assert.strictEqual(d.medias['PTT-20261130-WA0003.opus'].auteur, 'Jo');
  });

  await cas('Ordre mois/jour (export anglais US) et AM/PM', () => {
    const d = I.analyserDiscussion('12/25/26, 3:05 PM - Bob: IMG-20261225-WA0001.jpg (file attached)\n12/26/26, 9:00 AM - Bob: ok');
    assert.strictEqual(d.medias['IMG-20261225-WA0001.jpg'].date, '2026-12-25T15:05:00');
  });

  await cas('Nom du groupe tiré du nom du .zip', () => {
    assert.strictEqual(I.groupeDuNomFichier('Discussion WhatsApp avec Chantier – Apt Raille.zip'), 'Chantier – Apt Raille');
    assert.strictEqual(I.groupeDuNomFichier('WhatsApp Chat - Chantier Lauris (2).zip'), 'Chantier Lauris');
    assert.strictEqual(I.groupeDuNomFichier('_chat.txt'), '');
  });

  await cas('Date tirée du nom de fichier', () => {
    assert.strictEqual(I.dateDuNom('00000012-PHOTO-2026-12-03-14-32-05.jpg'), '2026-12-03T14:32:05');
    assert.strictEqual(I.dateDuNom('IMG-20261203-WA0001.jpg'), '2026-12-03T12:00:00');
  });

  await cas('Étape devinée d\'après la légende', () => {
    assert.strictEqual(I.etapeDevinee('état des lieux avant travaux'), 'Avant travaux');
    assert.strictEqual(I.etapeDevinee('fouille terminée côté nord'), 'Terrassement');
    assert.strictEqual(I.etapeDevinee('pose de la bâche'), 'Pose');
    assert.strictEqual(I.etapeDevinee('PV de réception signé'), 'Réception');
    assert.strictEqual(I.etapeDevinee(''), '');
  });

  await cas('Rattachement groupe → chantier', () => {
    const chs = [{id: 'a', nom: 'Apt Raille', alias: []}, {id: 'b', nom: 'Pertuis gabions', alias: ['Les gars Pertuis']}, {id: 'c', nom: 'Lauris STEP', alias: []}];
    assert.strictEqual(I.trouverChantier('Chantier – Apt Raille', chs).chantier.id, 'a');
    assert.ok(I.trouverChantier('Chantier – Apt Raille', chs).certain);
    assert.strictEqual(I.trouverChantier('Les gars Pertuis', chs).chantier.id, 'b');
    assert.strictEqual(I.trouverChantier('Chantier Lauris', chs).chantier.id, 'c');
    assert.strictEqual(I.trouverChantier('Chantier Cavaillon', chs).chantier, null);
    assert.strictEqual(I.nomChantierDuGroupe('Chantier – Apt Raille'), 'Apt Raille');
  });

  await cas('Lecture d\'un .zip compressé et écriture d\'un .zip stocké', async () => {
    const z = zipDeflate([{nom: 'a.txt', donnees: 'bonjour é'}, {nom: 'dossier/b.jpg', donnees: faux(1)}]);
    const r = I.lireZip(z);
    assert.strictEqual(r.entrees.length, 2);
    assert.strictEqual(Buffer.from(await r.contenu(r.entrees[0])).toString(), 'bonjour é');
    const z2 = I.ecrireZip([{nom: 'x/y.jpg', donnees: new Uint8Array(faux(2))}]);
    const r2 = I.lireZip(z2);
    assert.deepStrictEqual(Buffer.from(await r2.contenu(r2.entrees[0])), faux(2));
  });

  const zipIos = zipDeflate([
    {nom: '_chat.txt', donnees: CHAT_IOS},
    {nom: '00000003-PHOTO-2026-12-01-08-15-40.jpg', donnees: faux(3)},
    {nom: '00000005-PHOTO-2026-12-02-14-32-05.jpg', donnees: faux(5)},
    {nom: '00000006-VIDEO-2026-12-02-15-01-09.mp4', donnees: faux(6)},
    {nom: '00000007-Bon de livraison.pdf', donnees: faux(7)},
    {nom: '00000008-STICKER.webp', donnees: faux(8)},
    {nom: 'STK-20261203-WA0009.webp', donnees: faux(9)}
  ]);
  const stock = I.StockMemoire();
  const ph = I.Phototheque(stock);
  await ph.charger();
  ph.ajouterChantiersHote(['Apt Raille', 'Pertuis gabions']);

  await cas('Import iPhone : chantier reconnu, rangement, vidéos et PDF à part', async () => {
    const b = await ph.importerExport(zipIos, 'Discussion WhatsApp avec Chantier – Apt Raille.zip', {logiciel: 'Test'});
    assert.strictEqual(b.chantier, 'Apt Raille');
    assert.strictEqual(b.nouvelles, 5, 'photos (3, 5, sticker image), vidéo, PDF ; autocollant STK- ignoré');
    assert.strictEqual(b.videos, 1); assert.strictEqual(b.documents, 1);
    const p = ph.photos({}).find(x => x.nomOrigine === '00000003-PHOTO-2026-12-01-08-15-40.jpg');
    assert.strictEqual(p.fichier, 'Apt Raille/2026-12-01/2026-12-01_08h15_Didier_00000003-PHOTO-2026-12-01-08-15-40.jpg');
    assert.strictEqual(p.etape, 'Avant travaux');
    assert.ok(stock.fichiers[p.fichier]);
    const v = ph.photos({type: 'video'})[0];
    assert.ok(v.fichier.startsWith('Apt Raille/Vidéos/'));
    const d = ph.photos({type: 'document'})[0];
    assert.ok(d.fichier.startsWith('Apt Raille/Documents/'));
    assert.ok(ph.chantierParNom('Chantier – Apt Raille'), 'le nom du groupe devient un alias');
  });

  await cas('Même export réimporté : ignoré', async () => {
    const b = await ph.importerExport(zipIos, 'Discussion WhatsApp avec Chantier – Apt Raille.zip', {});
    assert.ok(b.ignore);
    assert.strictEqual(ph.photos({}).length, 5);
  });

  await cas('Export de la semaine suivante : seules les nouvelles photos', async () => {
    const z = zipDeflate([
      {nom: '_chat.txt', donnees: CHAT_IOS + '\n[08/12/2026 10:00:00] Didier: ‎<pièce jointe : 00000020-PHOTO-2026-12-08-10-00-00.jpg>\n[08/12/2026 10:00:30] Didier: pose de la bâche'},
      {nom: '00000003-PHOTO-2026-12-01-08-15-40.jpg', donnees: faux(3)},
      {nom: '00000005-PHOTO-2026-12-02-14-32-05.jpg', donnees: faux(5)},
      {nom: '00000020-PHOTO-2026-12-08-10-00-00.jpg', donnees: faux(20)}
    ]);
    const b = await ph.importerExport(z, 'Discussion WhatsApp avec Chantier – Apt Raille.zip', {});
    assert.strictEqual(b.nouvelles, 1); assert.strictEqual(b.deja, 2);
    const p = ph.photos({}).find(x => x.nomOrigine.startsWith('00000020'));
    assert.strictEqual(p.etape, 'Pose');
  });

  await cas('Groupe inconnu : on demande le chantier ; choix retenu', async () => {
    const z = zipDeflate([{nom: 'Discussion WhatsApp avec Chantier Gabions Pertuis.txt', donnees: CHAT_ANDROID}, {nom: 'IMG-20261128-WA0001.jpg', donnees: faux(30)}, {nom: 'IMG-20261129-WA0002.jpg', donnees: faux(31)}, {nom: 'PTT-20261130-WA0003.opus', donnees: faux(32)}]);
    let demande = 0;
    const id = ph.chantierParNom('Pertuis gabions').id;
    const b = await ph.importerExport(z, 'Discussion WhatsApp avec Chantier Gabions Pertuis.zip', {auto: false, choisirChantier: (g) => { demande++; assert.strictEqual(g, 'Chantier Gabions Pertuis'); return Promise.resolve(id); }});
    assert.strictEqual(demande, 1); assert.strictEqual(b.chantier, 'Pertuis gabions'); assert.strictEqual(b.nouvelles, 3);
    assert.ok(ph.photos({type: 'audio'})[0].fichier.startsWith('Pertuis gabions/Notes vocales/'));
    const r = I.trouverChantier('Chantier Gabions Pertuis', ph.chantiers());
    assert.ok(r.certain, 'le groupe est maintenant connu');
  });

  await cas('Rappel : groupe actif pas exporté depuis 7 jours', () => {
    const idx = JSON.parse(JSON.stringify(ph.index));
    idx.groupes.forEach(g => { g.dernierExport = '2026-12-01T08:00:00'; g.dernierMessage = '2026-11-30T08:00:00'; });
    assert.strictEqual(I.rappels(idx, '2026-12-05T08:00:00').length, 0);
    assert.strictEqual(I.rappels(idx, '2026-12-09T08:00:00').length, 2);
    assert.strictEqual(I.rappels(idx, '2027-03-01T08:00:00').length, 0, 'groupe inactif depuis longtemps : pas de rappel');
    idx.chantiers.forEach(c => { c.termine = true; });
    assert.strictEqual(I.rappels(idx, '2026-12-09T08:00:00').length, 0, 'chantier terminé : pas de rappel');
  });

  await cas('Fusion de deux index (deux logiciels en même temps)', () => {
    const a = I.indexVide(), b = I.indexVide();
    a.chantiers.push({id: 'x', nom: 'A', alias: ['g1'], modifie: '2026-01-01'});
    b.chantiers.push({id: 'x', nom: 'A bis', alias: ['g2'], modifie: '2026-02-01'});
    a.photos.push({id: 'p1', modifie: '1'}); b.photos.push({id: 'p2', modifie: '1'});
    const f = I.fusionnerIndex(a, b);
    assert.strictEqual(f.photos.length, 2);
    assert.strictEqual(f.chantiers[0].nom, 'A bis');
    assert.deepStrictEqual(f.chantiers[0].alias.sort(), ['g1', 'g2']);
  });

  await cas('Sauvegarde .zip d\'une page → photothèque de l\'appli, sans doublons', async () => {
    const z = await ph.exporterSauvegarde(ph.chantierParNom('Apt Raille').id);
    assert.ok(ph.estSauvegarde(z));
    const ph2 = I.Phototheque(I.StockMemoire()); await ph2.charger();
    ph2.creerChantier('Apt Raille');
    const n = await ph2.importerSauvegarde(z);
    assert.strictEqual(n, 6);
    assert.strictEqual(ph2.chantiers().length, 1);
    assert.strictEqual(await ph2.importerSauvegarde(z), 0);
  });

  await cas('Noms de fichiers sûrs', () => {
    assert.strictEqual(I.nomSur('Chantier: A/B "test"?'), 'Chantier A B test');
    assert.strictEqual(I.nomSur('...'), 'Sans nom');
  });

  console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
  process.exit(ko ? 1 : 0);
})();
