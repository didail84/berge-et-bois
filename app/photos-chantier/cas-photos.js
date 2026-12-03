/*
 * Photos chantier — cas du banc d'essai (contrôle qualité du socle)
 * Les exports WhatsApp ci-dessous reproduisent le format réel iPhone et Android.
 */
(function () {
  'use strict';
  var Q = window.Qualite, PC = window.PhotosChantier;
  if (!Q || !PC) return;
  var I = PC._interne, G = 'Photos chantier (WhatsApp)';

  var IOS = [
    '[01/12/2026 07:02:11] Chantier – Apt Raille: ‎Les messages et les appels sont chiffrés de bout en bout.',
    '[01/12/2026 08:15:40] Didier: ‎<pièce jointe : 00000003-PHOTO-2026-12-01-08-15-40.jpg>',
    '[01/12/2026 08:15:52] Didier: état des lieux avant travaux',
    '[02/12/2026 14:32:05] ~ Kévin: ‎<pièce jointe : 00000005-PHOTO-2026-12-02-14-32-05.jpg>',
    '[03/12/2026 09:11:00] Sam: image absente'
  ].join('\r\n');
  var ANDROID = [
    '28/11/2026 07:31 - Didier a créé le groupe "Chantier Gabions Pertuis"',
    '28/11/2026 08:05 - Didier: IMG-20261128-WA0001.jpg (fichier joint)',
    'pose des cages gabion',
    '29/11/2026 16:20 - Jo: IMG-20261129-WA0002.jpg (fichier joint)'
  ].join('\n');

  Q.cas('Export iPhone : groupe, auteur, date, légende', function (t) {
    var d = I.analyserDiscussion(IOS);
    t.egal(d.groupe, 'Chantier – Apt Raille', 'nom du groupe');
    var m = d.medias['00000003-PHOTO-2026-12-01-08-15-40.jpg'];
    t.egal(m.auteur, 'Didier', 'auteur'); t.egal(m.date, '2026-12-01T08:15:40', 'date');
    t.egal(m.legende, 'état des lieux avant travaux', 'légende');
    t.egal(d.medias['00000005-PHOTO-2026-12-02-14-32-05.jpg'].auteur, 'Kévin', 'auteur avec « ~ »');
    t.egal(d.omis, 1, 'médias absents repérés');
  }, {groupe: G});

  Q.cas('Export Android : groupe, légende sur la ligne suivante', function (t) {
    var d = I.analyserDiscussion(ANDROID);
    t.egal(d.groupe, 'Chantier Gabions Pertuis', 'nom du groupe');
    t.egal(d.medias['IMG-20261128-WA0001.jpg'].legende, 'pose des cages gabion', 'légende');
    t.egal(d.medias['IMG-20261129-WA0002.jpg'].date, '2026-11-29T16:20:00', 'date');
  }, {groupe: G});

  Q.cas('Groupe → chantier (nom, alias, ressemblance)', function (t) {
    var chs = [{id: 'a', nom: 'Apt Raille', alias: []}, {id: 'b', nom: 'Pertuis gabions', alias: ['Les gars Pertuis']}];
    t.egal(I.trouverChantier('Chantier – Apt Raille', chs).chantier.id, 'a', 'nom identique');
    t.egal(I.trouverChantier('Les gars Pertuis', chs).chantier.id, 'b', 'alias retenu');
    t.egal(I.trouverChantier('Chantier Cavaillon', chs).chantier, null, 'chantier inconnu : on demande');
  }, {groupe: G});

  Q.cas('Étape devinée d’après la légende', function (t) {
    t.egal(I.etapeDevinee('fouille terminée côté nord'), 'Terrassement');
    t.egal(I.etapeDevinee('pose de la bâche'), 'Pose');
    t.egal(I.etapeDevinee('PV de réception signé'), 'Réception');
  }, {groupe: G});

  Q.cas('Rappel d’export après 7 jours', function (t) {
    var idx = I.indexVide();
    idx.chantiers.push({id: 'a', nom: 'Apt Raille', alias: []});
    idx.groupes.push({nom: 'Chantier – Apt Raille', chantierId: 'a', dernierExport: '2026-12-01T08:00:00', dernierMessage: '2026-12-01T07:00:00'});
    t.egal(I.rappels(idx, '2026-12-06T08:00:00').length, 0, 'à 5 jours');
    t.egal(I.rappels(idx, '2026-12-08T08:00:00').length, 1, 'à 7 jours');
  }, {groupe: G});

  Q.cas('Rangement : Chantier/date et dossiers Vidéos / Documents', function (t) {
    t.egal(I.cheminRange('Apt Raille', {type: 'photo', date: '2026-12-01T08:15:40', auteur: 'Didier', nomOrigine: 'a.jpg'}), 'Apt Raille/2026-12-01/2026-12-01_08h15_Didier_a.jpg');
    t.egal(I.cheminRange('Apt Raille', {type: 'video', date: '2026-12-01T08:15:40', auteur: '', nomOrigine: 'v.mp4'}), 'Apt Raille/Vidéos/2026-12-01_08h15_v.mp4');
    t.egal(I.cheminRange('A: B', {type: 'document', date: '2026-12-01T08:15:40', auteur: '', nomOrigine: 'bon.pdf'}), 'A B/Documents/2026-12-01_08h15_bon.pdf');
  }, {groupe: G});

  Q.cas('Fichier .zip : écriture puis relecture', function (t) {
    var z = I.ecrireZip([{nom: 'phototheque.json', donnees: new TextEncoder().encode('{}')}, {nom: 'Apt/x.jpg', donnees: new Uint8Array([1, 2, 3])}]);
    var r = I.lireZip(z);
    t.egal(r.entrees.map(function (e) { return e.nom; }), ['phototheque.json', 'Apt/x.jpg'], 'fichiers du .zip');
    t.egal(I.crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'CRC-32 de contrôle');
  }, {groupe: G});
})();
