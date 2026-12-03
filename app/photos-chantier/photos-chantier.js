/*
 * Photos chantier — module commun du socle (suite Chantier)
 * ------------------------------------------------------------------
 * Le même fichier est copié tel quel dans chaque logiciel de la suite
 * Chantier (app/photos-chantier/ dans les applis de bureau, intégré dans
 * les pages Claude). Une correction ici doit être reportée partout
 * (voir PC_VERSION).
 *
 * Ce qu'il apporte :
 *   1. Import des exports WhatsApp (.zip « avec médias », iPhone et Android)
 *      — nom du groupe = chantier, auteur, date et heure, légende.
 *   2. Photothèque chantier partagée : un seul stockage pour tous les
 *      logiciels (dossier sur l'ordinateur dans les applis de bureau,
 *      mémoire du navigateur dans les pages Claude).
 *   3. Pas de doublons : empreinte SHA-256 de chaque fichier ; un groupe
 *      réexporté n'ajoute que les nouvelles photos.
 *   4. Rattachement des groupes aux chantiers (liste commune, alias retenus).
 *   5. Vidéos, PDF, documents et notes vocales rangés à part.
 *   6. Étapes : Avant travaux, Terrassement, Pose, Finition, Réception.
 *   7. Rappel d'export : groupe actif pas exporté depuis 7 jours.
 *   8. Rapport photo PDF par chantier, étape et période.
 *   9. Panneau « Photos » filtré sur le chantier ouvert dans le logiciel.
 *
 * Fonctionne dans la page (appli installée et page Claude) et sous Node
 * (tests : lecture des .zip, analyse des discussions, rattachement).
 * Aucune photo n'est envoyée en ligne.
 */
(function (racine) {
  'use strict';

  var PC_VERSION = '1.0.0';
  var FORMAT = 'photos-chantier';
  var ETAPES = ['Avant travaux', 'Terrassement', 'Pose', 'Finition', 'Réception'];
  var JOURS_RAPPEL = 7;          // rappel si pas d'export depuis 7 jours
  var JOURS_ACTIF = 45;          // un groupe est « actif » s'il a reçu un message depuis 45 jours
  var SEUIL_RESSEMBLANCE = 0.72; // rattachement automatique groupe → chantier

  var aDom = typeof document !== 'undefined' && typeof window !== 'undefined';

  /* ==================================================================
     0. UTILITAIRES
     ================================================================== */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoLocal(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function maintenantIso() { return isoLocal(new Date()); }
  function jourDe(iso) { return String(iso || '').slice(0, 10); }
  function dateFr(iso) {
    var m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(iso || '');
    if (!m) return '';
    return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[4] + 'h' + m[5] : '');
  }
  function joursEntre(isoA, isoB) {
    var a = Date.parse(String(isoA).slice(0, 10)), b = Date.parse(String(isoB).slice(0, 10));
    if (isNaN(a) || isNaN(b)) return Infinity;
    return Math.round((b - a) / 86400000);
  }
  function sansAccents(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  /* Nettoie les caractères invisibles que WhatsApp glisse dans ses exports */
  function propre(s) {
    return String(s || '').replace(/[‎‏‪-‮⁦-⁩﻿]/g, '').replace(/[  ]/g, ' ').trim();
  }
  function idNouveau(prefixe) {
    return (prefixe || 'pc') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  /* Nom de fichier ou de dossier sûr sur Windows, Mac et Linux */
  function nomSur(s, max) {
    var r = propre(s).replace(/[\\/:*?"<>|#%&{}$!'@`=+]/g, ' ').replace(/[\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
    r = r.slice(0, max || 80).trim();
    return r || 'Sans nom';
  }
  function extension(nom) { var m = /\.([a-z0-9]{1,5})$/i.exec(nom || ''); return m ? m[1].toLowerCase() : ''; }
  function typeDe(nom) {
    var e = extension(nom);
    if (/^(jpe?g|png|heic|heif|webp|gif)$/.test(e)) return 'photo';
    if (/^(mp4|mov|3gp|m4v|avi|mkv)$/.test(e)) return 'video';
    if (/^(opus|ogg|m4a|mp3|aac|amr|wav)$/.test(e)) return 'audio';
    if (/^(pdf|docx?|xlsx?|pptx?|odt|ods|txt|csv|dwg|dxf|zip)$/.test(e)) return 'document';
    return '';
  }
  var DOSSIER_TYPE = {video: 'Vidéos', audio: 'Notes vocales', document: 'Documents'};
  var MIME = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
    mp4: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', m4v: 'video/mp4', pdf: 'application/pdf', opus: 'audio/ogg', ogg: 'audio/ogg', m4a: 'audio/mp4', mp3: 'audio/mpeg'};
  function mimeDe(nom) { return MIME[extension(nom)] || 'application/octet-stream'; }

  function octets(x) {
    if (x instanceof Uint8Array) return x;
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    if (x && x.buffer instanceof ArrayBuffer) return new Uint8Array(x.buffer, x.byteOffset || 0, x.byteLength);
    return new Uint8Array(0);
  }
  var decUtf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  function texteDe(u8) {
    if (decUtf8) return decUtf8.decode(u8);
    return Buffer.from(u8).toString('utf8');
  }
  function octetsDeTexte(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }

  /* Empreinte SHA-256 (doublons exacts, quel que soit le nom du fichier) */
  function sha256(u8) {
    u8 = octets(u8);
    if (racine.crypto && racine.crypto.subtle) {
      return racine.crypto.subtle.digest('SHA-256', u8).then(function (h) { return hex(new Uint8Array(h)); });
    }
    var c = require('crypto');
    return Promise.resolve(c.createHash('sha256').update(Buffer.from(u8)).digest('hex'));
  }
  function hex(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += (u8[i] < 16 ? '0' : '') + u8[i].toString(16); return s; }

  /* ==================================================================
     1. LECTURE ET ÉCRITURE DES .ZIP (sans bibliothèque)
     ================================================================== */
  function inflateRaw(u8) {
    if (typeof DecompressionStream !== 'undefined') {
      var ds = new DecompressionStream('deflate-raw');
      var flux = new Blob([u8]).stream().pipeThrough(ds);
      return new Response(flux).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    var z = require('zlib');
    return Promise.resolve(new Uint8Array(z.inflateRawSync(Buffer.from(u8))));
  }
  function lireZip(donnees) {
    var u8 = octets(donnees);
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var fin = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error('Ce fichier n\'est pas un .zip valide.');
    var nb = dv.getUint16(fin + 10, true);
    var taille = dv.getUint32(fin + 12, true);
    var debut = dv.getUint32(fin + 16, true);
    if (debut === 0xffffffff || nb === 0xffff) {
      /* Zip64 : très gros export */
      var loc = fin - 20;
      if (loc >= 0 && dv.getUint32(loc, true) === 0x07064b50) {
        var off64 = Number(dv.getBigUint64(loc + 8, true));
        if (dv.getUint32(off64, true) === 0x06064b50) {
          nb = Number(dv.getBigUint64(off64 + 32, true));
          taille = Number(dv.getBigUint64(off64 + 40, true));
          debut = Number(dv.getBigUint64(off64 + 48, true));
        }
      }
    }
    var entrees = [], p = debut;
    for (var k = 0; k < nb; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var methode = dv.getUint16(p + 10, true);
      var dosTime = dv.getUint16(p + 12, true), dosDate = dv.getUint16(p + 14, true);
      var tComp = dv.getUint32(p + 20, true), tReel = dv.getUint32(p + 24, true);
      var lNom = dv.getUint16(p + 28, true), lExtra = dv.getUint16(p + 30, true), lCom = dv.getUint16(p + 32, true);
      var offLocal = dv.getUint32(p + 42, true);
      var nom = texteDe(u8.subarray(p + 46, p + 46 + lNom));
      /* Champ extra Zip64 */
      var x = p + 46 + lNom, xFin = x + lExtra;
      while (x + 4 <= xFin) {
        var idx = dv.getUint16(x, true), lx = dv.getUint16(x + 2, true);
        if (idx === 0x0001) {
          var q = x + 4;
          if (tReel === 0xffffffff) { tReel = Number(dv.getBigUint64(q, true)); q += 8; }
          if (tComp === 0xffffffff) { tComp = Number(dv.getBigUint64(q, true)); q += 8; }
          if (offLocal === 0xffffffff) { offLocal = Number(dv.getBigUint64(q, true)); }
        }
        x += 4 + lx;
      }
      if (!/\/$/.test(nom)) {
        entrees.push({
          nom: nom, base: nom.split('/').pop(), methode: methode, tComp: tComp, tReel: tReel, offLocal: offLocal,
          date: dosDate ? isoLocal(new Date(1980 + (dosDate >> 9), ((dosDate >> 5) & 15) - 1, dosDate & 31, dosTime >> 11, (dosTime >> 5) & 63, (dosTime & 31) * 2)) : ''
        });
      }
      p += 46 + lNom + lExtra + lCom;
    }
    function contenu(e) {
      var l = e.offLocal;
      if (dv.getUint32(l, true) !== 0x04034b50) return Promise.reject(new Error('Fichier abîmé dans le .zip : ' + e.nom));
      var d = l + 30 + dv.getUint16(l + 26, true) + dv.getUint16(l + 28, true);
      var brut = u8.subarray(d, d + e.tComp);
      if (e.methode === 0) return Promise.resolve(brut);
      if (e.methode === 8) return inflateRaw(brut);
      return Promise.reject(new Error('Compression non prise en charge (' + e.methode + ') : ' + e.nom));
    }
    return {entrees: entrees, contenu: contenu};
  }

  var TABLE_CRC = null;
  function crc32(u8) {
    if (!TABLE_CRC) {
      TABLE_CRC = new Uint32Array(256);
      for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE_CRC[n] = c >>> 0; }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < u8.length; i++) crc = TABLE_CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  /* .zip « stocké » (sans compression : les photos sont déjà compressées) */
  function ecrireZip(fichiers) {
    var parts = [], centre = [], offset = 0;
    fichiers.forEach(function (f) {
      var nom = octetsDeTexte(f.nom), data = octets(f.donnees), crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nom.length, true);
      parts.push(new Uint8Array(h.buffer), nom, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nom.length, true);
      c.setUint32(42, offset, true);
      centre.push(new Uint8Array(c.buffer), nom);
      offset += 30 + nom.length + data.length;
    });
    var tCentre = centre.reduce(function (s, x) { return s + x.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
    e.setUint32(12, tCentre, true); e.setUint32(16, offset, true);
    var tout = parts.concat(centre, [new Uint8Array(e.buffer)]);
    var total = tout.reduce(function (s, x) { return s + x.length; }, 0), res = new Uint8Array(total), o = 0;
    tout.forEach(function (x) { res.set(x, o); o += x.length; });
    return res;
  }

  /* ==================================================================
     2. ANALYSE D'UNE DISCUSSION WHATSAPP EXPORTÉE
     ================================================================== */
  /* Lignes iPhone : [03/12/2026 14:32:05] Didier : ‎<pièce jointe : 00000012-PHOTO-2026-12-03-14-32-05.jpg>
     Lignes Android : 03/12/2026 14:32 - Didier: IMG-20261203-WA0001.jpg (fichier joint) */
  var RX_IOS = /^\[(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]\s*(.*)$/;
  var RX_AND = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4}),?\s+(?:à\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\s+[-–]\s+(.*)$/;
  var RX_PJ_IOS = /<\s*(?:pi[eè]ce jointe|attached|adjunto|anexo|allegato|angeh[aä]ngt|bijlage)\s*:\s*([^>]+?)\s*>/i;
  var RX_PJ_AND = /^(.+?\.[A-Za-z0-9]{2,5})\s+\((?:fichier joint|file attached|archivo adjunto|arquivo anexado|file allegato|Datei angehängt|bestand bijgevoegd)\)\s*(.*)$/i;
  var RX_OMIS = /<\s*(?:m[ée]dias? omis|media omitted|multimedia omitido|m[ée]dia oculto|media omessi)\s*>|(?:image|photo|vidéo|video) absente|(?:image|video) omitted/i;
  var RX_GROUPE_CREE = /(?:a créé le groupe|created group|creó el grupo|criou o grupo|ha creato il gruppo|hat die Gruppe)\s*[«"“']\s*(.+?)\s*[»"”']/i;
  var RX_GROUPE_RENOMME = /(?:a modifié le nom du groupe|a changé le sujet|changed the (?:group name|subject)|cambió el (?:asunto|nombre)|alterou o nome)\s*(?:de|from)?.*?(?:en|à|to|a|para)\s*[«"“']\s*(.+?)\s*[»"”']\s*$/i;

  function heure24(h, ampm) {
    h = +h;
    if (!ampm) return h;
    var pm = /^p/i.test(ampm);
    if (pm && h < 12) return h + 12;
    if (!pm && h === 12) return 0;
    return h;
  }
  /* Ordre jour/mois : les exports français sont jour/mois ; on bascule si
     le premier nombre ne peut pas être un jour (> 12 pour le second). */
  function choisirOrdre(lignes) {
    var jm = 0, mj = 0;
    lignes.forEach(function (m) {
      if (+m[1] > 31) return; // année en premier : AAAA-MM-JJ
      if (+m[1] > 12) jm++;
      if (+m[2] > 12) mj++;
    });
    return mj > jm ? 'mj' : 'jm';
  }
  function dateDe(m, ordre) {
    var a = +m[1], b = +m[2], c = +m[3], j, mo, an;
    if (a > 31) { an = a; mo = b; j = c; } else if (ordre === 'mj') { mo = a; j = b; an = c; } else { j = a; mo = b; an = c; }
    if (an < 100) an += 2000;
    var h = heure24(m[4], m[7]);
    return an + '-' + pad(mo) + '-' + pad(j) + 'T' + pad(h) + ':' + m[5] + ':' + (m[6] || '00');
  }

  /* Date tirée du nom du fichier : IMG-20261203-WA0001.jpg, 00000012-PHOTO-2026-12-03-14-32-05.jpg, PHOTO-2026-12-03-14-32-05.jpg */
  function dateDuNom(nom) {
    var m = /(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)/.exec(nom);
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6];
    m = /(?:IMG|VID|PTT|AUD|DOC|STK)-(\d{4})(\d\d)(\d\d)-WA/i.exec(nom);
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + 'T12:00:00';
    return '';
  }

  /* Nom du groupe tiré du nom du .zip ou du .txt */
  function groupeDuNomFichier(nom) {
    var n = propre(String(nom || '').split(/[\\/]/).pop()).replace(/\.(zip|txt)$/i, '').replace(/\s*\(\d+\)$/, '');
    var m = /^(?:Discussion WhatsApp(?: avec)?|WhatsApp Chat(?: with)?|Chat de WhatsApp con|Conversa do WhatsApp com|Chat WhatsApp con|WhatsApp-Chat mit)\s*[-–:]?\s*(.+)$/i.exec(n);
    if (m) return propre(m[1]);
    if (/^_?chat$/i.test(n)) return '';
    return '';
  }

  /* Analyse le texte d'une discussion exportée.
     Renvoie {groupe, messages:[{date, auteur, texte, piece}], medias:{nomFichier: {date, auteur, legende}}, omis:n, auteurs:[...]} */
  function analyserDiscussion(texte) {
    var lignes = String(texte || '').replace(/\r\n?/g, '\n').split('\n');
    var entetes = [];
    lignes.forEach(function (l) {
      var p = propre(l), m = RX_IOS.exec(p) || RX_AND.exec(p);
      if (m) entetes.push(m);
    });
    var ordre = choisirOrdre(entetes);
    var messages = [], cur = null, premierAuteur = '', groupe = '';
    lignes.forEach(function (brute) {
      var l = propre(brute);
      var m = RX_IOS.exec(l), type = 'ios';
      if (!m) { m = RX_AND.exec(l); type = 'android'; }
      if (m) {
        var reste = m[8], auteur = '', texteMsg = reste;
        /* « Auteur: texte » (le nom peut contenir « : » rarement ; on prend le premier « : » suivi d'un espace) */
        var sep = reste.search(/\s?:\s/);
        if (sep > 0 && sep < 80) { auteur = propre(reste.slice(0, sep)).replace(/^~\s*/, ''); texteMsg = reste.slice(reste.indexOf(':', sep) + 1).trim(); }
        cur = {date: dateDe(m, ordre), auteur: auteur, texte: propre(texteMsg), type: type, systeme: !auteur};
        messages.push(cur);
        if (!premierAuteur && auteur) premierAuteur = auteur;
      } else if (cur && l) {
        cur.texte += (cur.texte ? '\n' : '') + l;
      }
    });
    var medias = {}, omis = 0, auteurs = {};
    messages.forEach(function (msg, i) {
      var t = msg.texte;
      var gc = RX_GROUPE_CREE.exec(t) || RX_GROUPE_RENOMME.exec(t);
      if (gc) groupe = propre(gc[1]);
      if (msg.auteur) auteurs[msg.auteur] = true;
      var pj = RX_PJ_IOS.exec(t), nom = '', legende = '';
      if (pj) {
        nom = propre(pj[1]);
        legende = propre(t.replace(pj[0], ''));
      } else {
        var premiere = t.split('\n')[0], suite = t.split('\n').slice(1).join('\n');
        var pa = RX_PJ_AND.exec(premiere);
        if (pa) { nom = propre(pa[1]); legende = propre((pa[2] || '') + (suite ? '\n' + suite : '')); }
      }
      if (nom) {
        /* iPhone : la légende arrive parfois juste après, même auteur, même minute */
        if (!legende && msg.type === 'ios') {
          var sv = messages[i + 1];
          if (sv && sv.auteur === msg.auteur && sv.date.slice(0, 16) === msg.date.slice(0, 16) && !RX_PJ_IOS.exec(sv.texte) && !RX_OMIS.test(sv.texte) && sv.texte.length < 300) {
            legende = sv.texte; sv.estLegende = true;
          }
        }
        msg.piece = nom;
        medias[nom] = {date: msg.date, auteur: msg.auteur, legende: legende};
      } else if (RX_OMIS.test(t)) {
        omis++;
      }
    });
    /* iPhone : le tout premier message (chiffrement) porte le nom du groupe en guise d'auteur */
    if (!groupe && messages.length && messages[0].type === 'ios' && /chiffr|encrypt|cifrad|criptograf|crittograf|verschl/i.test(messages[0].texte)) {
      groupe = messages[0].auteur;
    }
    return {groupe: groupe, messages: messages, medias: medias, omis: omis, auteurs: Object.keys(auteurs), premierAuteur: premierAuteur};
  }

  /* Étape devinée d'après la légende (toujours modifiable) */
  var MOTS_ETAPES = [
    ['Réception', /r[ée]ception|\bpv\b|proc[eè]s.verbal|livraison au client|remise des cl[ée]s|lev[ée]e? des r[ée]serves/i],
    ['Finition', /finition|nettoyage|engazon|semis|paillage|plantation|v[ée]g[ée]talis/i],
    ['Pose', /pose|pos[ée]e?s?\b|montage|b[aâ]che|g[ée]otextile|g[ée]omembrane|soudure|gabion|lame|ossature|platelage|tuyau|regard|drain|massif|filtre|remplissage|coffrage|b[ée]ton/i],
    ['Terrassement', /terrass|fouille|d[ée]blai|remblai|d[ée]capage|tranch[ée]e|pelle|nivellement|compact/i],
    ['Avant travaux', /avant travaux|[ée]tat des lieux|existant|avant\b|repérage|reperage|piquetage|implantation|visite/i]
  ];
  function etapeDevinee(legende) {
    var t = String(legende || '');
    for (var i = 0; i < MOTS_ETAPES.length; i++) if (MOTS_ETAPES[i][1].test(t)) return MOTS_ETAPES[i][0];
    return '';
  }

  /* ==================================================================
     3. RATTACHEMENT DES GROUPES AUX CHANTIERS
     ================================================================== */
  function cleNom(s) {
    return sansAccents(propre(s)).toLowerCase()
      .replace(/\b(chantier|chantiers|ch|groupe|whatsapp|photos?|equipe|projet|site)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function bigrammes(s) { var r = [], t = ' ' + s + ' '; for (var i = 0; i < t.length - 1; i++) r.push(t.slice(i, i + 2)); return r; }
  function ressemblance(a, b) {
    a = cleNom(a); b = cleNom(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length > 3 && b.length > 3 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) return 0.9;
    var A = bigrammes(a), B = bigrammes(b), communs = 0, reste = B.slice();
    A.forEach(function (x) { var k = reste.indexOf(x); if (k >= 0) { communs++; reste.splice(k, 1); } });
    return (2 * communs) / (A.length + B.length);
  }
  /* Renvoie {chantier, score, certain} : certain = alias déjà connu ou nom identique */
  function trouverChantier(nomGroupe, chantiers) {
    var cle = cleNom(nomGroupe), meilleur = null, score = 0;
    for (var i = 0; i < chantiers.length; i++) {
      var c = chantiers[i];
      var noms = [c.nom].concat(c.alias || []);
      for (var k = 0; k < noms.length; k++) {
        if (cleNom(noms[k]) === cle && cle) return {chantier: c, score: 1, certain: true};
        var s = ressemblance(nomGroupe, noms[k]);
        if (s > score) { score = s; meilleur = c; }
      }
    }
    return {chantier: score >= SEUIL_RESSEMBLANCE ? meilleur : null, proche: meilleur, score: score, certain: false};
  }
  /* Nom de chantier proposé à partir du nom du groupe : « Chantier – Apt Raille » → « Apt Raille » */
  function nomChantierDuGroupe(g) {
    return propre(g).replace(/^(?:chantier|ch\.?)\s*[-–:]?\s*/i, '').trim() || propre(g);
  }

  /* ==================================================================
     4. INDEX DE LA PHOTOTHÈQUE (phototheque.json, partagé)
     ================================================================== */
  function indexVide() {
    return {format: FORMAT, version: 1, maj: maintenantIso(), chantiers: [], photos: [], groupes: [], zipsTraites: []};
  }
  function indexValide(o) {
    if (!o || o.format !== FORMAT) return indexVide();
    ['chantiers', 'photos', 'groupes', 'zipsTraites'].forEach(function (k) { if (!Array.isArray(o[k])) o[k] = []; });
    return o;
  }
  /* Fusion de deux index (deux logiciels ont pu écrire en même temps) */
  function fusionnerIndex(a, b) {
    a = indexValide(a); b = indexValide(b);
    var r = indexVide();
    function parId(l1, l2, cle, choisir) {
      var m = {};
      l1.concat(l2).forEach(function (x) { var k = x[cle]; if (!m[k]) m[k] = x; else m[k] = choisir(m[k], x); });
      return Object.keys(m).map(function (k) { return m[k]; });
    }
    var plusRecent = function (x, y) { return String(y.modifie || '') > String(x.modifie || '') ? y : x; };
    r.chantiers = parId(a.chantiers, b.chantiers, 'id', function (x, y) {
      var z = plusRecent(x, y); z.alias = Array.from(new Set((x.alias || []).concat(y.alias || []))); return z;
    });
    r.photos = parId(a.photos, b.photos, 'id', plusRecent);
    r.groupes = parId(a.groupes, b.groupes, 'nom', function (x, y) {
      return {nom: x.nom, chantierId: (String(y.modifie || '') > String(x.modifie || '') ? y : x).chantierId,
        dernierExport: x.dernierExport > y.dernierExport ? x.dernierExport : y.dernierExport,
        dernierMessage: x.dernierMessage > y.dernierMessage ? x.dernierMessage : y.dernierMessage,
        exports: Math.max(x.exports || 0, y.exports || 0), modifie: x.modifie > y.modifie ? x.modifie : y.modifie};
    });
    r.zipsTraites = Array.from(new Set(a.zipsTraites.concat(b.zipsTraites)));
    r.maj = maintenantIso();
    return r;
  }

  /* Rappels : groupes actifs pas exportés depuis JOURS_RAPPEL jours */
  function rappels(index, aujourdhui) {
    aujourdhui = aujourdhui || maintenantIso();
    var res = [];
    indexValide(index).groupes.forEach(function (g) {
      var ch = index.chantiers.find(function (c) { return c.id === g.chantierId; });
      if (ch && ch.termine) return;
      var depuisMsg = joursEntre(g.dernierMessage || g.dernierExport, aujourdhui);
      var depuisExport = joursEntre(g.dernierExport, aujourdhui);
      if (depuisMsg <= JOURS_ACTIF && depuisExport >= JOURS_RAPPEL) {
        res.push({groupe: g.nom, chantier: ch ? ch.nom : '', jours: depuisExport, texte: 'Exporte « ' + g.nom + ' » : dernier export il y a ' + depuisExport + ' jours.'});
      }
    });
    return res.sort(function (x, y) { return y.jours - x.jours; });
  }

  /* Chemin rangé dans la photothèque : Chantier/AAAA-MM-JJ/... ou Chantier/Vidéos/... */
  function cheminRange(chantierNom, p) {
    var d = p.date || maintenantIso();
    var base = d.slice(0, 10) + '_' + d.slice(11, 13) + 'h' + d.slice(14, 16) + (p.auteur ? '_' + nomSur(p.auteur, 30) : '') + '_' + nomSur(p.nomOrigine, 60);
    var sous = p.type === 'photo' ? d.slice(0, 10) : (DOSSIER_TYPE[p.type] || 'Autres');
    return nomSur(chantierNom, 70) + '/' + sous + '/' + base;
  }

  /* ==================================================================
     5. IMPORT D'UN EXPORT WHATSAPP (.zip ou .txt + médias)
     ================================================================== */
  /* Prépare l'import sans rien écrire : lit le .zip, analyse la discussion,
     liste les médias avec date, auteur, légende, empreinte. */
  function preparerExport(donnees, nomZip) {
    var zip = lireZip(donnees);
    var txt = zip.entrees.filter(function (e) { return /\.txt$/i.test(e.base) && (/^_chat\.txt$/i.test(e.base) || /whatsapp|discussion|chat/i.test(e.base)); })[0]
      || zip.entrees.filter(function (e) { return /\.txt$/i.test(e.base); })[0];
    var lectureTxt = txt ? zip.contenu(txt).then(texteDe) : Promise.resolve('');
    return lectureTxt.then(function (texte) {
      var disc = analyserDiscussion(texte);
      var groupe = disc.groupe || groupeDuNomFichier(nomZip) || (txt ? groupeDuNomFichier(txt.base) : '') || '';
      if (!groupe) groupe = propre(String(nomZip || 'Export WhatsApp').replace(/\.zip$/i, ''));
      var medias = zip.entrees.filter(function (e) {
        var t = typeDe(e.base);
        if (!t || e === txt) return false;
        if (/^STK-/i.test(e.base)) return false;                // autocollants
        if (/\.vcf$/i.test(e.base)) return false;
        if (t === 'document' && /\.txt$/i.test(e.base)) return false;
        return true;
      });
      var dernier = '';
      disc.messages.forEach(function (m) { if (m.date > dernier) dernier = m.date; });
      return {
        groupe: groupe, discussion: disc, nomZip: nomZip || '', dernierMessage: dernier,
        medias: medias.map(function (e) {
          var info = disc.medias[e.base] || {};
          return {
            entree: e, nomOrigine: e.base, type: typeDe(e.base),
            date: info.date || dateDuNom(e.base) || e.date || maintenantIso(),
            auteur: info.auteur || '', legende: info.legende || '',
            etape: etapeDevinee(info.legende), taille: e.tReel
          };
        }),
        lire: function (m) { return zip.contenu(m.entree); }
      };
    });
  }

  /* ==================================================================
     6. STOCKAGES
     ------------------------------------------------------------------
     Disque (appli de bureau) : window.photosDisque (voir preload.js)
       etat() → {dossier}, choisirDossier(), lireIndex(), ecrireIndex(txt),
       ecrire(rel, octets), lire(rel), supprimer(rel), listerExports(),
       lireExport(nom), rangerExport(nom), ouvrir(rel)
     Navigateur (page Claude) : IndexedDB « photos-chantier »
     ================================================================== */
  function StockNavigateur() {
    var db = null;
    function ouvrir() {
      if (db) return Promise.resolve(db);
      return new Promise(function (res, rej) {
        try {
          var rq = indexedDB.open('photos-chantier', 1);
          rq.onupgradeneeded = function () { rq.result.createObjectStore('fichiers'); rq.result.createObjectStore('index'); };
          rq.onsuccess = function () { db = rq.result; res(db); };
          rq.onerror = function () { rej(rq.error); };
          rq.onblocked = function () { rej(new Error('Stockage bloqué')); };
        } catch (e) { rej(e); }
      });
    }
    function tx(store, mode, fn) {
      return ouvrir().then(function (d) {
        return new Promise(function (res, rej) {
          var t = d.transaction(store, mode), s = t.objectStore(store), r = fn(s);
          t.oncomplete = function () { res(r && 'result' in r ? r.result : undefined); };
          t.onerror = function () { rej(t.error); };
        });
      });
    }
    return {
      genre: 'navigateur',
      libelle: 'Mémoire de ce navigateur',
      etat: function () { return ouvrir().then(function () { return {pret: true}; }, function () { return {pret: false}; }); },
      lireIndex: function () { return tx('index', 'readonly', function (s) { return s.get('index'); }).then(function (t) { return t || ''; }); },
      ecrireIndex: function (t) { return tx('index', 'readwrite', function (s) { return s.put(t, 'index'); }); },
      ecrire: function (rel, u8) { return tx('fichiers', 'readwrite', function (s) { return s.put(new Blob([octets(u8)], {type: mimeDe(rel)}), rel); }); },
      lire: function (rel) {
        return tx('fichiers', 'readonly', function (s) { return s.get(rel); }).then(function (b) {
          return b ? b.arrayBuffer().then(function (x) { return new Uint8Array(x); }) : null;
        });
      },
      url: function (rel) { return tx('fichiers', 'readonly', function (s) { return s.get(rel); }).then(function (b) { return b ? URL.createObjectURL(b) : ''; }); },
      supprimer: function (rel) { return tx('fichiers', 'readwrite', function (s) { return s.delete(rel); }); }
    };
  }
  function StockDisque(api) {
    var urls = {};
    return {
      genre: 'disque',
      libelle: 'Dossier partagé',
      api: api,
      etat: function () { return api.etat(); },
      lireIndex: function () { return api.lireIndex(); },
      ecrireIndex: function (t) { return api.ecrireIndex(t); },
      ecrire: function (rel, u8) { return api.ecrire(rel, octets(u8)); },
      lire: function (rel) { return api.lire(rel).then(function (x) { return x ? octets(x) : null; }); },
      url: function (rel) {
        if (urls[rel]) return Promise.resolve(urls[rel]);
        return api.lire(rel).then(function (x) { if (!x) return ''; urls[rel] = URL.createObjectURL(new Blob([octets(x)], {type: mimeDe(rel)})); return urls[rel]; });
      },
      supprimer: function (rel) { return api.supprimer(rel); }
    };
  }
  /* Page Claude installée comme appli (capacité « desktop », accès complet) :
     même dossier partagé que les applis de bureau, via desktop.fs */
  function apiBureauClaude(desktop) {
    var fsx = desktop.fs, racineDos = '';
    var EXP = 'Exports WhatsApp';
    function sep() { return racineDos.indexOf('\\') >= 0 && racineDos.indexOf('/') < 0 ? '\\' : '/'; }
    function joindre(rel) {
      var r = String(rel || '');
      if (!r || /(^|[\\/])\.\.([\\/]|$)/.test(r) || /^[\\/]|^[a-z]:/i.test(r)) throw new Error('Chemin non autorisé');
      return racineDos + sep() + r.split('/').join(sep());
    }
    function dossierDe(p) { var i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')); return i > 0 ? p.slice(0, i) : p; }
    function ecrireSur(p, data) {
      var tmp = p + '.tmp-' + Date.now().toString(36);
      return fsx.mkdir(dossierDe(p), {recursive: true}).catch(function () {}).then(function () { return fsx.writeFile(tmp, data); }).then(function () { return fsx.rename(tmp, p); });
    }
    function racine() {
      if (racineDos) return Promise.resolve(racineDos);
      return fsx.readFile('~/.photos-chantier.json', 'utf8').then(function (t) { var r = JSON.parse(t); return r && r.dossier ? r.dossier : ''; }).catch(function () { return ''; })
        .then(function (d) { racineDos = d || '~/Documents/Photothèque chantier'; return fsx.mkdir(joindreBrut(EXP), {recursive: true}).catch(function () {}); })
        .then(function () { return racineDos; });
    }
    function joindreBrut(rel) { return racineDos + sep() + rel; }
    var nonTrouve = function (e) { if (String(e && e.message).indexOf('ENOENT') === 0) return null; throw e; };
    return {
      bureauClaude: true,
      etat: function () { return racine().then(function (d) { return {pret: true, dossier: d}; }); },
      choisirDossier: function () {
        return demanderTexte('Dossier de la photothèque chantier', 'Chemin complet du dossier partagé (le même dans tous tes logiciels). Exemple : ~/Documents/Photothèque chantier', racineDos).then(function (d) {
          d = propre(d || ''); if (!d) return '';
          racineDos = d.replace(/[\\/]+$/, '');
          return fsx.mkdir(joindreBrut(EXP), {recursive: true}).then(function () {
            return fsx.writeFile('~/.photos-chantier.json', JSON.stringify({dossier: racineDos}, null, 1), 'utf8');
          }).then(function () { return racineDos; });
        });
      },
      lireIndex: function () { return racine().then(function () { return fsx.readFile(joindre('phototheque.json'), 'utf8'); }).catch(function (e) { if (String(e && e.message).indexOf('ENOENT') === 0) return ''; throw e; }); },
      ecrireIndex: function (t) { return racine().then(function () { return ecrireSur(joindre('phototheque.json'), String(t)); }); },
      ecrire: function (rel, u8) { return racine().then(function () { return ecrireSur(joindre(rel), octets(u8)); }); },
      lire: function (rel) { return racine().then(function () { return fsx.readFile(joindre(rel)); }).then(octets, nonTrouve); },
      supprimer: function (rel) { return racine().then(function () { return fsx.rm(joindre(rel), {force: true}); }); },
      listerExports: function () {
        return racine().then(function () { return fsx.readdir(joindre(EXP)); }).then(function (l) {
          return Promise.all(l.filter(function (e) { return e.isFile && /\.zip$/i.test(e.name); }).map(function (e) {
            return fsx.stat(joindre(EXP + '/' + e.name)).then(function (st) { return Date.now() - st.mtimeMs > 10000 ? {nom: e.name, taille: st.size} : null; }, function () { return null; });
          }));
        }).then(function (l) { return l.filter(Boolean); }, function () { return []; });
      },
      lireExport: function (nom) { return racine().then(function () { return fsx.readFile(joindre(EXP + '/' + String(nom).split(/[\\/]/).pop())); }).then(octets); },
      rangerExport: function (nom) {
        var base = String(nom).split(/[\\/]/).pop();
        return racine().then(function () { return fsx.mkdir(joindre(EXP + '/Traités'), {recursive: true}); }).then(function () {
          var cible = joindre(EXP + '/Traités/' + base);
          return fsx.exists(cible).then(function (x) { if (x) cible = joindre(EXP + '/Traités/' + base.replace(/\.zip$/i, '') + ' ' + maintenantIso().replace(/[:T]/g, '-') + '.zip'); return fsx.rename(joindre(EXP + '/' + base), cible); });
        });
      },
      ouvrir: function (rel) {
        return racine().then(function () {
          var p = joindre(rel || EXP);
          return fsx.stat(p).then(function (st) { return st.isFile ? desktop.shell.showItemInFolder(p) : desktop.shell.openPath(p); }, function () { return fsx.mkdir(p, {recursive: true}).then(function () { return desktop.shell.openPath(p); }); });
        });
      }
    };
  }

  /* Stockage en mémoire (tests sous Node) */
  function StockMemoire() {
    var f = {}, idx = '';
    return {
      genre: 'memoire', libelle: 'Mémoire', fichiers: f,
      etat: function () { return Promise.resolve({pret: true}); },
      lireIndex: function () { return Promise.resolve(idx); },
      ecrireIndex: function (t) { idx = t; return Promise.resolve(); },
      ecrire: function (rel, u8) { f[rel] = octets(u8); return Promise.resolve(); },
      lire: function (rel) { return Promise.resolve(f[rel] || null); },
      url: function () { return Promise.resolve(''); },
      supprimer: function (rel) { delete f[rel]; return Promise.resolve(); }
    };
  }

  /* ==================================================================
     7. LA PHOTOTHÈQUE (logique, sans interface)
     ================================================================== */
  function Phototheque(stock) {
    var P = {stock: stock, index: indexVide()};
    var file = Promise.resolve();
    function enFile(fn) { var r = file.then(fn); file = r.catch(function () {}); return r; }

    P.charger = function () {
      return stock.lireIndex().then(function (t) {
        try { P.index = indexValide(t ? JSON.parse(t) : null); } catch (e) { P.index = indexVide(); }
        return P.index;
      });
    };
    /* Écriture : relit l'index du disque et fusionne (plusieurs logiciels) */
    P.enregistrer = function () {
      return enFile(function () {
        return stock.lireIndex().then(function (t) {
          var surDisque = null;
          try { surDisque = t ? JSON.parse(t) : null; } catch (e) { surDisque = null; }
          P.index = surDisque ? fusionnerIndex(surDisque, P.index) : indexValide(P.index);
          P.index.maj = maintenantIso();
          return stock.ecrireIndex(JSON.stringify(P.index, null, 1));
        });
      });
    };

    P.chantiers = function () { return P.index.chantiers.filter(function (c) { return !c.supprime; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); }); };
    P.chantier = function (id) { return P.index.chantiers.find(function (c) { return c.id === id; }); };
    P.chantierParNom = function (nom) { var k = cleNom(nom); return P.chantiers().find(function (c) { return cleNom(c.nom) === k || (c.alias || []).some(function (a) { return cleNom(a) === k; }); }); };
    P.creerChantier = function (nom, alias) {
      var exist = P.chantierParNom(nom);
      if (exist) { if (alias && exist.alias.indexOf(alias) < 0) { exist.alias.push(alias); exist.modifie = maintenantIso(); } return exist; }
      var c = {id: idNouveau('ch'), nom: propre(nom), alias: alias ? [alias] : [], cree: maintenantIso(), modifie: maintenantIso()};
      P.index.chantiers.push(c);
      return c;
    };
    /* Synchronise la liste commune avec les chantiers du logiciel hôte */
    P.ajouterChantiersHote = function (noms) {
      var n = 0;
      (noms || []).forEach(function (nom) { nom = propre(nom); if (nom && !P.chantierParNom(nom)) { P.creerChantier(nom); n++; } });
      return n;
    };
    P.lierGroupe = function (nomGroupe, chantierId) {
      var c = P.chantier(chantierId); if (!c) return;
      if (c.alias.indexOf(nomGroupe) < 0) c.alias.push(nomGroupe);
      c.modifie = maintenantIso();
      var g = P.groupe(nomGroupe);
      if (g) { g.chantierId = chantierId; g.modifie = maintenantIso(); }
    };
    P.groupe = function (nom) { return P.index.groupes.find(function (g) { return g.nom === nom; }); };
    P.photos = function (filtre) {
      filtre = filtre || {};
      var q = sansAccents(filtre.q || '').toLowerCase();
      return P.index.photos.filter(function (p) {
        if (p.supprime) return false;
        if (filtre.chantierId && p.chantierId !== filtre.chantierId) return false;
        if (filtre.etape && (filtre.etape === '—' ? p.etape : p.etape !== filtre.etape)) return false;
        if (filtre.auteur && p.auteur !== filtre.auteur) return false;
        if (filtre.type && p.type !== filtre.type) return false;
        if (filtre.du && jourDe(p.date) < filtre.du) return false;
        if (filtre.au && jourDe(p.date) > filtre.au) return false;
        if (q && sansAccents([p.legende, p.auteur, p.nomOrigine, p.groupe].join(' ')).toLowerCase().indexOf(q) < 0) return false;
        return true;
      }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    };
    P.parSha = function (sha) { return P.index.photos.find(function (p) { return p.sha === sha && !p.supprime; }); };

    /* Ajoute un fichier (WhatsApp ou ajout manuel). Renvoie {photo, nouveau} */
    P.ajouterFichier = function (u8, meta) {
      u8 = octets(u8);
      return sha256(u8).then(function (sha) {
        var deja = P.parSha(sha);
        if (deja) return {photo: deja, nouveau: false};
        var ch = P.chantier(meta.chantierId);
        var p = {
          id: idNouveau('ph'), sha: sha, chantierId: meta.chantierId, type: meta.type || typeDe(meta.nomOrigine) || 'document',
          nomOrigine: meta.nomOrigine, date: meta.date || maintenantIso(), auteur: meta.auteur || '', legende: meta.legende || '',
          etape: meta.etape || '', source: meta.source || 'manuel', groupe: meta.groupe || '', taille: u8.length,
          importeLe: maintenantIso(), modifie: maintenantIso(), logiciel: meta.logiciel || ''
        };
        p.fichier = cheminRange(ch ? ch.nom : 'Sans chantier', p);
        return stock.ecrire(p.fichier, u8).then(function () {
          P.index.photos.push(p);
          return {photo: p, nouveau: true};
        });
      });
    };
    P.modifier = function (ids, champs) {
      ids.forEach(function (id) {
        var p = P.index.photos.find(function (x) { return x.id === id; });
        if (p) { Object.keys(champs).forEach(function (k) { p[k] = champs[k]; }); p.modifie = maintenantIso(); }
      });
      return P.enregistrer();
    };
    P.supprimer = function (ids) {
      return Promise.all(ids.map(function (id) {
        var p = P.index.photos.find(function (x) { return x.id === id; });
        if (!p) return null;
        p.supprime = true; p.modifie = maintenantIso();
        return stock.supprimer(p.fichier).catch(function () {});
      })).then(P.enregistrer);
    };

    /* Import complet d'un export WhatsApp.
       choisirChantier(groupe, proposition) → Promise<chantierId|null> est appelé si le groupe n'est pas reconnu. */
    P.importerExport = function (donnees, nomZip, options) {
      options = options || {};
      var u8 = octets(donnees);
      return sha256(u8).then(function (shaZip) {
        var dejaTraite = P.index.zipsTraites.indexOf(shaZip) >= 0;
        return preparerExport(u8, nomZip).then(function (prep) {
          /* Sauvegarde de la photothèque (export d'une page Claude) : fusion directe */
          var bilan = {groupe: prep.groupe, chantier: '', nouvelles: 0, deja: 0, videos: 0, documents: 0, omis: prep.discussion.omis, ignore: false, auteurs: prep.discussion.auteurs};
          if (dejaTraite && !options.forcer) { bilan.ignore = true; bilan.deja = prep.medias.length; return bilan; }
          var r = trouverChantier(prep.groupe, P.chantiers());
          var choix = r.chantier && (r.certain || options.auto !== false) ? Promise.resolve(r.chantier.id)
            : options.choisirChantier ? options.choisirChantier(prep.groupe, r.proche, r.score)
            : Promise.resolve(P.creerChantier(nomChantierDuGroupe(prep.groupe), prep.groupe).id);
          return choix.then(function (chantierId) {
            if (!chantierId) { bilan.annule = true; return bilan; }
            var ch = P.chantier(chantierId);
            P.lierGroupe(prep.groupe, chantierId);
            bilan.chantier = ch.nom; bilan.chantierId = chantierId;
            var i = 0;
            function suivant() {
              if (i >= prep.medias.length) return Promise.resolve();
              var m = prep.medias[i++];
              if (options.progres) options.progres(i, prep.medias.length, m.nomOrigine);
              return prep.lire(m).then(function (data) {
                return P.ajouterFichier(data, {
                  chantierId: chantierId, nomOrigine: m.nomOrigine, type: m.type, date: m.date, auteur: m.auteur,
                  legende: m.legende, etape: m.etape, source: 'whatsapp', groupe: prep.groupe, logiciel: options.logiciel
                }).then(function (res) {
                  if (res.nouveau) {
                    bilan.nouvelles++;
                    if (m.type === 'video') bilan.videos++;
                    if (m.type === 'document' || m.type === 'audio') bilan.documents++;
                    if (options.surNouvelle) return Promise.resolve(options.surNouvelle(res.photo, data)).catch(function () {}).then(suivant);
                  } else bilan.deja++;
                  return suivant();
                });
              }, function (e) { bilan.erreurs = (bilan.erreurs || 0) + 1; return suivant(); });
            }
            return suivant().then(function () {
              var g = P.groupe(prep.groupe);
              var aujourd = maintenantIso();
              if (!g) { g = {nom: prep.groupe, chantierId: chantierId, dernierExport: aujourd, dernierMessage: prep.dernierMessage, exports: 0}; P.index.groupes.push(g); }
              g.chantierId = chantierId; g.dernierExport = aujourd; g.exports = (g.exports || 0) + 1; g.modifie = aujourd;
              if (prep.dernierMessage > (g.dernierMessage || '')) g.dernierMessage = prep.dernierMessage;
              P.index.zipsTraites.push(shaZip);
              return P.enregistrer().then(function () { return bilan; });
            });
          });
        });
      });
    };

    /* Sauvegarde .zip (photothèque d'une page Claude → dossier partagé de l'appli) */
    P.exporterSauvegarde = function (chantierId) {
      var photos = P.photos({chantierId: chantierId});
      var fichiers = [], i = 0;
      function suivant() {
        if (i >= photos.length) return Promise.resolve();
        var p = photos[i++];
        return stock.lire(p.fichier).then(function (d) { if (d) fichiers.push({nom: p.fichier, donnees: d}); return suivant(); });
      }
      return suivant().then(function () {
        var idx = indexVide();
        var ids = {};
        photos.forEach(function (p) { ids[p.chantierId] = true; });
        idx.chantiers = P.index.chantiers.filter(function (c) { return ids[c.id] || c.id === chantierId; });
        idx.photos = photos;
        idx.groupes = P.index.groupes.filter(function (g) { return ids[g.chantierId]; });
        fichiers.unshift({nom: 'phototheque.json', donnees: octetsDeTexte(JSON.stringify(idx, null, 1))});
        return ecrireZip(fichiers);
      });
    };
    P.estSauvegarde = function (u8) {
      try { return lireZip(u8).entrees.some(function (e) { return e.nom === 'phototheque.json'; }); } catch (e) { return false; }
    };
    P.importerSauvegarde = function (u8) {
      var zip = lireZip(u8);
      var e = zip.entrees.find(function (x) { return x.nom === 'phototheque.json'; });
      return zip.contenu(e).then(function (t) {
        var idx = indexValide(JSON.parse(texteDe(t)));
        var n = 0, i = 0;
        idx.chantiers.forEach(function (c) {
          var ex = P.chantierParNom(c.nom);
          if (ex && ex.id !== c.id) {
            idx.photos.forEach(function (p) { if (p.chantierId === c.id) p.chantierId = ex.id; });
            idx.groupes.forEach(function (g) { if (g.chantierId === c.id) g.chantierId = ex.id; });
            (c.alias || []).forEach(function (a) { if (ex.alias.indexOf(a) < 0) ex.alias.push(a); });
          } else if (!ex) P.index.chantiers.push(c);
        });
        function suivant() {
          if (i >= idx.photos.length) return Promise.resolve();
          var p = idx.photos[i++];
          if (P.parSha(p.sha)) return suivant();
          var ent = zip.entrees.find(function (x) { return x.nom === p.fichier; });
          if (!ent) return suivant();
          return zip.contenu(ent).then(function (d) { return stock.ecrire(p.fichier, d); }).then(function () { P.index.photos.push(p); n++; return suivant(); });
        }
        return suivant().then(function () {
          P.index = fusionnerIndex(P.index, {format: FORMAT, chantiers: [], photos: [], groupes: idx.groupes, zipsTraites: []});
          return P.enregistrer().then(function () { return n; });
        });
      });
    };
    P.rappels = function (aujourdhui) { return rappels(P.index, aujourdhui); };
    return P;
  }

  /* ==================================================================
     8. INTERFACE : bouton « Photos » + panneau (onglet) Photos chantier
     ================================================================== */
  var PC = {
    version: PC_VERSION, ETAPES: ETAPES,
    conf: {logiciel: 'Logiciel', couleur: '#B45309', chantiers: null, chantierActif: null, surNouvellePhoto: null, surRappels: null, bouton: true},
    photo: null
  };
  PC.config = function (c) { for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) PC.conf[k] = c[k]; return PC; };

  var CSS =
    '.pcx-btn{position:fixed;left:52px;bottom:10px;z-index:2147482990;height:34px;min-width:34px;padding:0 10px;border-radius:17px;border:0;cursor:pointer;' +
    'background:var(--pcx-acc);color:#fff;font:600 13px/34px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25);display:flex;align-items:center;gap:6px}' +
    '.pcx-btn .pcx-pastille{background:#dc2626;color:#fff;border-radius:9px;font-size:11px;line-height:18px;min-width:18px;padding:0 5px;text-align:center}' +
    '.pcx-voile{position:fixed;inset:0;z-index:2147482995;background:rgba(10,14,20,.4);display:flex;justify-content:flex-end}' +
    '.pcx-pan{background:#fff;color:#1f2937;width:min(980px,100vw);height:100%;display:flex;flex-direction:column;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:-8px 0 30px rgba(0,0,0,.25)}' +
    '.pcx-inline .pcx-pan{width:100%;height:auto;min-height:480px;box-shadow:none;border:1px solid #e5e7eb;border-radius:10px}' +
    '.pcx-pan *,.pcx-dlg *,.pcx-vue *{box-sizing:border-box}.pcx-pan h2,.pcx-pan h3,.pcx-dlg h3{font-family:inherit;color:inherit;letter-spacing:normal;text-transform:none}' +
    '.pcx-pan .pcx-filtres select,.pcx-pan .pcx-filtres input,.pcx-pan .pcx-tete select,.pcx-pan .pcx-barre select,.pcx-pan .pcx-barre input{width:auto;min-width:0;max-width:100%;margin:0;flex:0 1 auto;height:auto;min-height:32px}' +
    '.pcx-pan button,.pcx-dlg button,.pcx-vue button{width:auto;margin:0;text-transform:none;letter-spacing:normal}.pcx-pan table{margin:0}' +
    '.pcx-tete{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap}.pcx-tete h2{font-size:17px;margin:0;flex:1;min-width:160px}' +
    '.pcx-tete select{font:inherit;padding:6px 8px;border:1px solid #d1d5db;border-radius:7px;max-width:260px}' +
    '.pcx-x{border:0;background:#f3f4f6;border-radius:7px;width:32px;height:32px;cursor:pointer;font-size:18px}' +
    '.pcx-ong{display:flex;gap:2px;padding:0 12px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap}' +
    '.pcx-ong button{border:0;background:none;padding:9px 12px;cursor:pointer;color:#4b5563;border-bottom:2px solid transparent;font:inherit}' +
    '.pcx-ong button[aria-selected=true]{color:var(--pcx-acc);border-bottom-color:var(--pcx-acc);font-weight:600}' +
    '.pcx-corps{flex:1;overflow:auto;padding:14px 16px}' +
    '.pcx-barre{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}' +
    '.pcx-b{font:inherit;border:1px solid #d1d5db;background:#fff;border-radius:7px;padding:6px 11px;cursor:pointer;color:#1f2937}.pcx-b:hover{background:#f9fafb}' +
    '.pcx-b.pcx-p{background:var(--pcx-acc);border-color:var(--pcx-acc);color:#fff}.pcx-b[disabled]{opacity:.5;cursor:default}' +
    '.pcx-filtres{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}.pcx-filtres select,.pcx-filtres input{font:inherit;font-size:13px;padding:5px 7px;border:1px solid #d1d5db;border-radius:7px}' +
    '.pcx-puces{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.pcx-puce{font:inherit;font-size:12.5px;border:1px solid #d1d5db;background:#fff;border-radius:14px;padding:3px 10px;cursor:pointer}' +
    '.pcx-puce[aria-pressed=true]{background:var(--pcx-acc);border-color:var(--pcx-acc);color:#fff}' +
    '.pcx-jour{margin:14px 0 6px;font-weight:600;color:#374151;display:flex;gap:8px;align-items:baseline}.pcx-jour small{color:#6b7280;font-weight:400}' +
    '.pcx-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:8px}' +
    '.pcx-vign{position:relative;border-radius:8px;overflow:hidden;background:#f3f4f6;aspect-ratio:1;cursor:pointer;border:2px solid transparent}' +
    '.pcx-vign.pcx-sel{border-color:var(--pcx-acc)}.pcx-vign img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.pcx-vign .pcx-ico{display:flex;align-items:center;justify-content:center;height:100%;font-size:34px}' +
    '.pcx-vign .pcx-leg{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(transparent,rgba(0,0,0,.72));color:#fff;font-size:11px;padding:14px 6px 4px;line-height:1.25}' +
    '.pcx-vign .pcx-et{position:absolute;top:4px;left:4px;background:rgba(255,255,255,.92);color:#111;font-size:10.5px;border-radius:9px;padding:1px 6px}' +
    '.pcx-vign input{position:absolute;top:5px;right:5px;width:17px;height:17px}' +
    '.pcx-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#7c2d12;border-radius:8px;padding:8px 12px;margin-bottom:8px}' +
    '.pcx-ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:8px;padding:8px 12px;margin-bottom:8px}' +
    '.pcx-info{color:#6b7280;font-size:12.5px}.pcx-vide{color:#6b7280;padding:30px 0;text-align:center}' +
    '.pcx-tab{width:100%;border-collapse:collapse;font-size:13.5px}.pcx-tab td,.pcx-tab th{padding:7px 6px;border-bottom:1px solid #f1f2f4;text-align:left;vertical-align:top}' +
    '.pcx-vue{position:fixed;inset:0;z-index:2147482998;background:rgba(0,0,0,.88);display:flex;align-items:stretch}' +
    '.pcx-vue .pcx-media{flex:1;display:flex;align-items:center;justify-content:center;padding:20px;min-width:0}.pcx-vue img,.pcx-vue video{max-width:100%;max-height:100%}' +
    '.pcx-vue aside{width:300px;background:#fff;padding:16px;overflow:auto;font:14px/1.45 system-ui,sans-serif}.pcx-vue aside label{display:block;font-size:12px;color:#6b7280;margin-top:10px}' +
    '.pcx-vue aside select,.pcx-vue aside textarea,.pcx-vue aside input{width:100%;box-sizing:border-box;font:inherit;padding:6px;border:1px solid #d1d5db;border-radius:7px}' +
    '.pcx-dlg{position:fixed;inset:0;z-index:2147482999;background:rgba(10,14,20,.5);display:flex;align-items:center;justify-content:center}' +
    '.pcx-dlg>div{background:#fff;border-radius:12px;padding:18px;width:min(460px,92vw);font:14px/1.45 system-ui,sans-serif;color:#1f2937}' +
    '.pcx-dlg h3{margin:0 0 8px;font-size:16px}.pcx-dlg select,.pcx-dlg input{width:100%;box-sizing:border-box;font:inherit;padding:7px;border:1px solid #d1d5db;border-radius:7px;margin:4px 0 10px}' +
    '.pcx-prog{height:6px;background:#e5e7eb;border-radius:3px;overflow:hidden;margin:6px 0}.pcx-prog i{display:block;height:100%;background:var(--pcx-acc);width:0}' +
    '.pcx-aide ol{padding-left:20px}.pcx-aide li{margin:4px 0}.pcx-aide h3{font-size:15px;margin:14px 0 4px}' +
    '@media (max-width:700px){.pcx-vue{flex-direction:column}.pcx-vue aside{width:auto;max-height:45vh}}' +
    '@media print{body.pcx-impression>*:not(.pcx-rapport){display:none!important}.pcx-rapport{position:static!important;background:#fff!important}.pcx-rapport .pcx-noprint{display:none!important}}' +
    '.pcx-rapport{position:fixed;inset:0;z-index:2147483000;background:#fff;overflow:auto;padding:24px;font:13px/1.4 system-ui,sans-serif;color:#111}' +
    '.pcx-rapport .pcx-rp{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.pcx-rapport figure{margin:0;break-inside:avoid}.pcx-rapport img{width:100%;max-height:300px;object-fit:contain;background:#f3f4f6}' +
    '.pcx-rapport figcaption{font-size:11.5px;color:#374151}.pcx-rapport h1{font-size:20px;margin:0}.pcx-rapport h2{font-size:15px;border-bottom:2px solid var(--pcx-acc);margin:18px 0 8px;break-after:avoid}';

  var E = {ph: null, ouvert: false, onglet: 'photos', chantierId: '', filtre: {etape: '', auteur: '', type: '', du: '', au: '', q: ''}, sel: {}, bouton: null, voile: null, conteneur: null, urls: {}, minis: {}, refus: {}};

  /* Capacités des pages Claude (absentes ailleurs) */
  function capacite(nom) {
    try { if (racine.claude && typeof racine.claude.use === 'function') return Promise.resolve(racine.claude.use(nom)).catch(function () { return null; }); } catch (e) { /* rien */ }
    return Promise.resolve(null);
  }
  /* Téléchargement : appli de bureau (lien), page Claude (capacité downloads), sinon lien */
  function telecharger(nom, donnees) {
    var blob = donnees instanceof Blob ? donnees : new Blob([octets(donnees)], {type: mimeDe(nom)});
    var parLien = function () {
      var u = URL.createObjectURL(blob), a = el('a', {href: u, download: nom});
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      return true;
    };
    if (racine.photosDisque) return Promise.resolve(parLien());
    return capacite('downloads').then(function (d) {
      if (!d || !d.save) return parLien();
      return d.save({filename: nom, data: blob}).then(function () { return true; }, function (e) {
        if (e && e.code === 'declined') return false;
        if (e && e.code === 'rejected_extension') { message('Ce type de fichier ne peut pas être téléchargé depuis une page Claude.', 'ko'); return false; }
        message('Téléchargement impossible ici (' + (e && (e.code || e.message)) + ').', 'ko'); return false;
      });
    });
  }
  /* jsPDF : présent dans les applis de bureau ; chargé depuis cdnjs dans les pages */
  function chargerJsPdf() {
    if (racine.jspdf && racine.jspdf.jsPDF) return Promise.resolve(racine.jspdf.jsPDF);
    return new Promise(function (res) {
      var sc = el('script', {src: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'});
      sc.onload = function () { res(racine.jspdf && racine.jspdf.jsPDF || null); };
      sc.onerror = function () { res(null); };
      document.head.appendChild(sc);
      setTimeout(function () { res(racine.jspdf && racine.jspdf.jsPDF || null); }, 15000);
    });
  }
  /* Dialogues dans la page (confirm et prompt sont bloqués dans les pages Claude) */
  function demanderTexte(titre, explication, defaut) {
    return new Promise(function (res) {
      var d = el('div', {class: 'pcx-dlg', role: 'dialog', 'aria-modal': 'true'});
      d.innerHTML = '<div><h3>' + esc(titre) + '</h3>' + (explication ? '<p class="pcx-info">' + esc(explication) + '</p>' : '') +
        '<input data-x="v" value="' + esc(defaut || '') + '"><div class="pcx-barre" style="justify-content:flex-end"><button class="pcx-b" data-x="n">Annuler</button><button class="pcx-b pcx-p" data-x="o">Valider</button></div></div>';
      document.body.appendChild(d);
      var i = d.querySelector('input'); i.focus(); i.select();
      function fin(v) { d.remove(); res(v); }
      d.querySelector('[data-x=n]').onclick = function () { fin(null); };
      d.querySelector('[data-x=o]').onclick = function () { fin(i.value); };
      i.onkeydown = function (ev) { if (ev.key === 'Enter') fin(i.value); if (ev.key === 'Escape') fin(null); };
    });
  }
  function confirmerDlg(texte, bouton) {
    return new Promise(function (res) {
      var d = el('div', {class: 'pcx-dlg', role: 'dialog', 'aria-modal': 'true'});
      d.innerHTML = '<div><h3>' + esc(texte) + '</h3><div class="pcx-barre" style="justify-content:flex-end"><button class="pcx-b" data-x="n">Annuler</button><button class="pcx-b pcx-p" data-x="o">' + esc(bouton || 'Confirmer') + '</button></div></div>';
      document.body.appendChild(d);
      d.querySelector('[data-x=n]').onclick = function () { d.remove(); res(false); };
      d.querySelector('[data-x=o]').onclick = function () { d.remove(); res(true); };
    });
  }

  function stockChoisi() {
    if (aDom && racine.photosDisque && typeof racine.photosDisque.etat === 'function') return StockDisque(racine.photosDisque);
    return StockNavigateur();
  }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (html != null) e.innerHTML = html;
    return e;
  }
  function message(txt, genre) {
    var t = el('div', {class: genre === 'ko' ? 'pcx-alerte' : 'pcx-ok', role: 'status'}, esc(txt));
    t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:56px;z-index:2147483003;max-width:min(560px,90vw);box-shadow:0 4px 18px rgba(0,0,0,.2)';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 4200);
  }
  function hote(fn, def) { try { var f = PC.conf[fn]; return typeof f === 'function' ? f() : def; } catch (e) { return def; } }

  /* Chantier ouvert dans le logiciel → chantier de la photothèque */
  function chantierDuLogiciel() {
    var nom = hote('chantierActif', '');
    if (!nom || !E.ph) return '';
    var c = E.ph.chantierParNom(nom);
    if (!c) { c = E.ph.creerChantier(nom); E.ph.enregistrer(); }
    return c.id;
  }
  function memoCle() { return 'pcx-chantier-' + PC.conf.logiciel; }

  PC.demarrer = function () {
    if (!aDom) return Promise.resolve(PC);
    if (E.ph) return Promise.resolve(PC);
    var st = el('style', null, CSS); document.head.appendChild(st);
    document.documentElement.style.setProperty('--pcx-acc', PC.conf.couleur);
    E.ph = Phototheque(stockChoisi());
    PC.photo = E.ph;
    return E.ph.stock.etat().then(function (etat) {
      E.etatStock = etat || {};
      return E.ph.charger();
    }).then(function () {
      var noms = hote('chantiers', []) || [];
      if (E.ph.ajouterChantiersHote(noms)) return E.ph.enregistrer();
    }).then(function () {
      if (PC.conf.bouton !== false) creerBouton();
      majPastille();
      if (E.ph.stock.genre === 'disque') demarrerSurveillance();
      else detecterBureauClaude();
      return PC;
    }).catch(function (e) { console.warn('Photos chantier :', e); if (PC.conf.bouton !== false) creerBouton(); return PC; });
  };

  var surveillanceLancee = false;
  function demarrerSurveillance() {
    if (surveillanceLancee) return;
    surveillanceLancee = true;
    surveiller();
    setInterval(surveiller, 30000);
    window.addEventListener('focus', surveiller);
  }
  /* Page Claude installée comme appli : bascule sur le dossier partagé de l'ordinateur */
  function detecterBureauClaude() {
    capacite('desktop').then(function (d) {
      E.bureau = d || null;
      if (!d) return;
      if (!d.fs) {
        return d.install && d.install.state ? d.install.state().then(function (st) { E.installable = st; if (E.ouvert) rendre(); }, function () {}) : null;
      }
      return d.permissions.state('full-access').then(function (st) {
        E.accesBureau = st;
        if (st === 'granted') return basculerSurDossier();
        if (E.ouvert) rendre();
      });
    }).catch(function () {});
  }
  function basculerSurDossier() {
    var ancien = E.ph;
    var api = apiBureauClaude(E.bureau);
    var ph = Phototheque(StockDisque(api));
    return api.etat().then(function (etat) {
      E.etatStock = etat;
      return ph.charger();
    }).then(function () {
      ph.ajouterChantiersHote(hote('chantiers', []) || []);
      E.ancienStock = ancien && ancien.index.photos.length ? ancien : null;
      E.ph = ph; PC.photo = ph; E.minis = {};
      E.chantierId = chantierDuLogiciel() || '';
      return ph.enregistrer();
    }).then(function () {
      demarrerSurveillance(); majPastille(); if (E.ouvert) rendre();
    }).catch(function (e) { message('Dossier partagé inaccessible : ' + (e && e.message ? e.message : e), 'ko'); });
  }
  function verserAncien() {
    var a = E.ancienStock; if (!a) return Promise.resolve();
    return a.exporterSauvegarde('').then(function (z) { return E.ph.importerSauvegarde(z); }).then(function (n) {
      E.ancienStock = null; E.chantierId = chantierDuLogiciel() || E.chantierId; message(n + ' fichier(s) de cette page versé(s) dans le dossier partagé.'); rendre();
    });
  }

  function creerBouton() {
    if (E.bouton) return;
    E.bouton = el('button', {class: 'pcx-btn', type: 'button', title: 'Photos chantier (WhatsApp) — Ctrl+Maj+P', 'aria-label': 'Photos chantier'}, '📷 <span>Photos</span>');
    E.bouton.addEventListener('click', function () { PC.ouvrir(); });
    document.body.appendChild(E.bouton);
    document.addEventListener('keydown', function (ev) { if (ev.ctrlKey && ev.shiftKey && (ev.key === 'P' || ev.key === 'p')) { ev.preventDefault(); PC.ouvrir(); } });
  }
  function majPastille() {
    if (!E.ph) return;
    var n = E.ph.rappels().length;
    if (typeof PC.conf.surRappels === 'function') { try { PC.conf.surRappels(n, E.ph.rappels()); } catch (e) { /* rien */ } }
    if (!E.bouton) return;
    var old = E.bouton.querySelector('.pcx-pastille');
    if (old) old.remove();
    if (n) { var s = el('span', {class: 'pcx-pastille', title: n + ' groupe(s) à exporter'}, String(n)); E.bouton.appendChild(s); }
  }

  /* Dossier surveillé « Exports WhatsApp » (appli de bureau) */
  var surveillanceEnCours = false;
  function surveiller() {
    if (surveillanceEnCours || !E.ph || E.ph.stock.genre !== 'disque') return;
    var api = E.ph.stock.api;
    if (!api.listerExports) return;
    surveillanceEnCours = true;
    api.listerExports().then(function (liste) {
      liste = (liste || []).filter(function (f) { return /\.zip$/i.test(f.nom); });
      var i = 0, bilans = [];
      function suivant() {
        if (i >= liste.length) return Promise.resolve();
        var f = liste[i++];
        if (E.refus[f.nom + f.taille]) return suivant();
        return api.lireExport(f.nom).then(function (u8) {
          return importerDonnees(u8, f.nom, true);
        }).then(function (b) {
          if (b && b.annule) E.refus[f.nom + f.taille] = 1;
          else if (b) { bilans.push(b); return api.rangerExport(f.nom); }
        }).catch(function (e) { console.warn('Export ' + f.nom + ' :', e); }).then(suivant);
      }
      return suivant().then(function () {
        var n = bilans.reduce(function (s, b) { return s + (b.nouvelles || 0); }, 0);
        if (bilans.length) {
          message(n + ' nouvelle(s) photo(s) WhatsApp importée(s) depuis le dossier « Exports WhatsApp » (' + bilans.map(function (b) { return b.chantier; }).filter(Boolean).join(', ') + ').');
          majPastille(); if (E.ouvert) rendre();
        }
      });
    }).catch(function () {}).then(function () { surveillanceEnCours = false; });
  }

  /* ---------- Import (avec choix du chantier si le groupe est inconnu) ---------- */
  function demanderChantier(groupe, proche, score) {
    return new Promise(function (res) {
      var chs = E.ph.chantiers();
      var d = el('div', {class: 'pcx-dlg', role: 'dialog', 'aria-modal': 'true'});
      var opts = chs.map(function (c) { return '<option value="' + esc(c.id) + '"' + (proche && proche.id === c.id && score >= 0.5 ? ' selected' : '') + '>' + esc(c.nom) + '</option>'; }).join('');
      d.innerHTML = '<div><h3>À quel chantier appartient le groupe « ' + esc(groupe) + ' » ?</h3>' +
        '<p class="pcx-info">Le choix est retenu : les prochains exports de ce groupe iront directement au bon chantier.</p>' +
        '<label>Chantier existant<select data-x="ch"><option value="">— Choisir —</option>' + opts + '</select></label>' +
        '<label>… ou nouveau chantier<input data-x="nv" value="' + esc(nomChantierDuGroupe(groupe)) + '"></label>' +
        '<div class="pcx-barre" style="justify-content:flex-end"><button class="pcx-b" data-x="annuler">Annuler</button><button class="pcx-b" data-x="creer">Créer ce chantier</button><button class="pcx-b pcx-p" data-x="ok">Rattacher</button></div></div>';
      document.body.appendChild(d);
      function fin(v) { d.remove(); res(v); }
      d.querySelector('[data-x=annuler]').onclick = function () { fin(null); };
      d.querySelector('[data-x=ok]').onclick = function () {
        var v = d.querySelector('[data-x=ch]').value;
        if (!v) { d.querySelector('[data-x=nv]').focus(); return; }
        fin(v);
      };
      d.querySelector('[data-x=creer]').onclick = function () {
        var nv = propre(d.querySelector('[data-x=nv]').value);
        if (!nv) return;
        fin(E.ph.creerChantier(nv, groupe).id);
      };
    });
  }
  function barreProgres() {
    var b = el('div', {class: 'pcx-dlg'}, '<div><h3>Import en cours…</h3><div class="pcx-prog"><i></i></div><div class="pcx-info" data-x="t"></div></div>');
    document.body.appendChild(b);
    return {
      maj: function (i, n, nom) { b.querySelector('i').style.width = Math.round(100 * i / Math.max(1, n)) + '%'; b.querySelector('[data-x=t]').textContent = i + ' / ' + n + ' — ' + nom; },
      fin: function () { b.remove(); }
    };
  }
  function importerDonnees(u8, nom, silencieux) {
    u8 = octets(u8);
    if (E.ph.estSauvegarde(u8)) {
      return E.ph.importerSauvegarde(u8).then(function (n) { message(n + ' photo(s) ajoutée(s) depuis la sauvegarde « ' + nom + ' ».'); return {nouvelles: n}; });
    }
    var pb = silencieux ? null : barreProgres();
    return E.ph.importerExport(u8, nom, {
      logiciel: PC.conf.logiciel, auto: false,
      choisirChantier: demanderChantier,
      progres: pb ? pb.maj : null,
      surNouvelle: function (p, data) {
        miniature(p, data);
        if (typeof PC.conf.surNouvellePhoto === 'function') return PC.conf.surNouvellePhoto(p, data, E.ph.chantier(p.chantierId));
      }
    }).then(function (b) {
      if (pb) pb.fin();
      if (b.annule) return b;
      if (b.ignore) { if (!silencieux) message('Cet export a déjà été importé : rien de nouveau.'); return b; }
      var t = '« ' + b.groupe + ' » → ' + b.chantier + ' : ' + b.nouvelles + ' nouveau(x) fichier(s)';
      if (b.deja) t += ', ' + b.deja + ' déjà présent(s)';
      if (b.videos) t += ', dont ' + b.videos + ' vidéo(s)';
      if (b.documents) t += ', ' + b.documents + ' document(s)';
      message(t + '.');
      if (b.omis && !b.nouvelles) message('L\'export ne contient pas les photos : refais l\'export en choisissant « Joindre les médias ».', 'ko');
      if (!silencieux) { E.chantierId = b.chantierId; majPastille(); rendre(); }
      return b;
    }, function (e) { if (pb) pb.fin(); message('Import impossible : ' + (e && e.message ? e.message : e), 'ko'); throw e; });
  }
  function choisirFichiers(accept, multiple) {
    return new Promise(function (res) {
      var i = el('input', {type: 'file', accept: accept}); if (multiple) i.multiple = true;
      i.style.display = 'none'; document.body.appendChild(i);
      i.onchange = function () { res(Array.from(i.files || [])); i.remove(); };
      i.click();
    });
  }
  function lireFichier(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  PC.importerFichiers = function (fichiers) {
    var i = 0;
    function suivant() {
      if (i >= fichiers.length) return Promise.resolve();
      var f = fichiers[i++];
      return lireFichier(f).then(function (u8) { return importerDonnees(u8, f.name); }).catch(function () {}).then(suivant);
    }
    return suivant();
  };
  function ajouterPhotosManuelles(fichiers) {
    var chId = E.chantierId;
    if (!chId) { message('Choisis d\'abord un chantier en haut du panneau.', 'ko'); return Promise.resolve(); }
    var n = 0, i = 0;
    function suivant() {
      if (i >= fichiers.length) return Promise.resolve();
      var f = fichiers[i++];
      return lireFichier(f).then(function (u8) {
        return E.ph.ajouterFichier(u8, {chantierId: chId, nomOrigine: f.name, date: isoLocal(new Date(f.lastModified || Date.now())), source: 'manuel', logiciel: PC.conf.logiciel, etape: E.filtre.etape || ''})
          .then(function (r) {
            if (r.nouveau) { n++; miniature(r.photo, u8); if (typeof PC.conf.surNouvellePhoto === 'function') return PC.conf.surNouvellePhoto(r.photo, u8, E.ph.chantier(chId)); }
          });
      }).then(suivant);
    }
    return suivant().then(E.ph.enregistrer).then(function () { message(n + ' fichier(s) ajouté(s).'); rendre(); });
  }

  /* Miniatures (gardées en mémoire et dans la photothèque : .miniatures/) */
  function miniature(p, data) {
    if (p.type !== 'photo' || !aDom || typeof createImageBitmap === 'undefined') return Promise.resolve('');
    var blob = new Blob([octets(data)], {type: mimeDe(p.nomOrigine)});
    return createImageBitmap(blob, {imageOrientation: 'from-image'}).then(function (bmp) {
      var k = 320 / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * Math.min(1, k))); c.height = Math.max(1, Math.round(bmp.height * Math.min(1, k)));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      p.w = bmp.width; p.h = bmp.height;
      return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.72); });
    }).then(function (b) {
      if (!b) return '';
      E.minis[p.id] = URL.createObjectURL(b);
      p.mini = '.miniatures/' + p.id + '.jpg';
      return b.arrayBuffer().then(function (x) { return E.ph.stock.ecrire(p.mini, new Uint8Array(x)); }).then(function () { return E.minis[p.id]; });
    }).catch(function () { return ''; });
  }
  function urlMini(p) {
    if (E.minis[p.id]) return Promise.resolve(E.minis[p.id]);
    var essai = function (rel) { return rel ? E.ph.stock.url(rel).catch(function () { return ''; }) : Promise.resolve(''); };
    return essai(p.mini).then(function (u) { return u || essai(p.fichier); }).then(function (u) { if (u) E.minis[p.id] = u; return u; });
  }

  /* ---------- Panneau ---------- */
  PC.ouvrir = function (opts) {
    opts = opts || {};
    return PC.demarrer().then(function () {
      var actif = chantierDuLogiciel();
      E.chantierId = opts.chantierId || actif || E.chantierId || (function () { try { return localStorage.getItem(memoCle()) || ''; } catch (e) { return ''; } })();
      if (E.chantierId && !E.ph.chantier(E.chantierId)) E.chantierId = '';
      if (opts.conteneur) { E.conteneur = opts.conteneur; E.conteneur.classList.add('pcx-inline'); E.voile = null; }
      else if (!E.voile) {
        E.conteneur = null;
        E.voile = el('div', {class: 'pcx-voile'});
        E.voile.addEventListener('click', function (ev) { if (ev.target === E.voile) PC.fermer(); });
        document.body.appendChild(E.voile);
        document.addEventListener('keydown', echap);
      }
      E.ouvert = true;
      rendre();
    });
  };
  /* Monte le panneau dans un onglet du logiciel (au lieu du volet latéral) */
  PC.monter = function (conteneur) { return PC.ouvrir({conteneur: conteneur}); };
  function echap(ev) { if (ev.key === 'Escape' && !document.querySelector('.pcx-vue,.pcx-dlg,.pcx-rapport')) PC.fermer(); }
  PC.fermer = function () {
    if (E.voile) { E.voile.remove(); E.voile = null; document.removeEventListener('keydown', echap); }
    E.ouvert = !!E.conteneur;
  };
  function cible() { return E.conteneur || E.voile; }

  function rendre() {
    var c = cible(); if (!c || !E.ph) return;
    try { localStorage.setItem(memoCle(), E.chantierId || ''); } catch (e) { /* rien */ }
    var chs = E.ph.chantiers();
    var opts = '<option value="">Tous les chantiers</option>' + chs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === E.chantierId ? ' selected' : '') + '>' + esc(x.nom) + (x.termine ? ' (terminé)' : '') + '</option>'; }).join('');
    var lieu = E.ph.stock.genre === 'disque' ? (E.etatStock && E.etatStock.dossier ? '📁 ' + esc(E.etatStock.dossier) : '📁 Dossier partagé non choisi') : '🌐 Mémoire de cette page';
    var nbRap = E.ph.rappels().length;
    c.innerHTML = '<div class="pcx-pan" role="dialog" aria-label="Photos chantier">' +
      '<div class="pcx-tete"><h2>📷 Photos chantier</h2><select data-x="chantier" aria-label="Chantier">' + opts + '</select>' +
      '<span class="pcx-info" title="Emplacement de la photothèque">' + lieu + '</span>' +
      (E.voile ? '<button class="pcx-x" data-x="fermer" aria-label="Fermer">×</button>' : '') + '</div>' +
      '<div class="pcx-ong" role="tablist">' +
      [['photos', 'Photos'], ['import', 'Import WhatsApp' + (nbRap ? ' (' + nbRap + ')' : '')], ['chantiers', 'Chantiers et groupes'], ['rapport', 'Rapport PDF'], ['aide', 'Mode d\'emploi']].map(function (o) {
        return '<button role="tab" data-ong="' + o[0] + '" aria-selected="' + (E.onglet === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div><div class="pcx-corps" data-x="corps"></div></div>';
    c.querySelector('[data-x=chantier]').onchange = function (ev) { E.chantierId = ev.target.value; E.sel = {}; rendre(); };
    var bf = c.querySelector('[data-x=fermer]'); if (bf) bf.onclick = PC.fermer;
    Array.prototype.forEach.call(c.querySelectorAll('[data-ong]'), function (b) { b.onclick = function () { E.onglet = b.dataset.ong; rendre(); }; });
    var corps = c.querySelector('[data-x=corps]');
    ({photos: vuePhotos, import: vueImport, chantiers: vueChantiers, rapport: vueRapport, aide: vueAide})[E.onglet](corps);
  }

  function vuePhotos(corps) {
    var f = E.filtre, liste = E.ph.photos(Object.assign({chantierId: E.chantierId}, f));
    var tous = E.ph.photos({chantierId: E.chantierId});
    var auteurs = Array.from(new Set(tous.map(function (p) { return p.auteur; }).filter(Boolean))).sort();
    var rap = E.ph.rappels().filter(function (r) { var ch = E.ph.chantier(E.chantierId); return !E.chantierId || (ch && r.chantier === ch.nom); });
    var nbSel = Object.keys(E.sel).length;
    var h = rap.map(function (r) { return '<div class="pcx-alerte">⏰ ' + esc(r.texte) + '</div>'; }).join('') +
      '<div class="pcx-barre"><button class="pcx-b pcx-p" data-x="zip">Importer un export WhatsApp (.zip)</button><button class="pcx-b" data-x="ajout">Ajouter des photos</button>' +
      '<button class="pcx-b" data-x="rap">Rapport PDF</button></div>' +
      '<div class="pcx-puces">' + ['', 'Avant travaux', 'Terrassement', 'Pose', 'Finition', 'Réception', '—'].map(function (e) {
        var n = e === '' ? tous.length : tous.filter(function (p) { return e === '—' ? !p.etape : p.etape === e; }).length;
        return '<button class="pcx-puce" data-et="' + esc(e) + '" aria-pressed="' + (f.etape === e) + '">' + (e === '' ? 'Toutes' : e === '—' ? 'Sans étape' : esc(e)) + ' · ' + n + '</button>';
      }).join('') + '</div>' +
      '<div class="pcx-filtres"><select data-f="auteur"><option value="">Tous les auteurs</option>' + auteurs.map(function (a) { return '<option' + (f.auteur === a ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select>' +
      '<select data-f="type"><option value="">Photos, vidéos et documents</option><option value="photo"' + (f.type === 'photo' ? ' selected' : '') + '>Photos</option><option value="video"' + (f.type === 'video' ? ' selected' : '') + '>Vidéos</option><option value="document"' + (f.type === 'document' ? ' selected' : '') + '>Documents (PDF…)</option><option value="audio"' + (f.type === 'audio' ? ' selected' : '') + '>Notes vocales</option></select>' +
      '<input type="date" data-f="du" value="' + esc(f.du) + '" aria-label="Du"><input type="date" data-f="au" value="' + esc(f.au) + '" aria-label="Au">' +
      '<input type="search" data-f="q" value="' + esc(f.q) + '" placeholder="Rechercher (légende, auteur…)"><button class="pcx-b" data-x="raz">Réinitialiser</button></div>' +
      (nbSel ? '<div class="pcx-barre"><b>' + nbSel + ' sélectionné(s)</b><select data-x="etsel"><option value="">Mettre l\'étape…</option>' + ETAPES.map(function (e) { return '<option>' + e + '</option>'; }).join('') + '<option value="—">Sans étape</option></select>' +
        '<button class="pcx-b" data-x="supsel">Supprimer</button><button class="pcx-b" data-x="desel">Désélectionner</button></div>' : '') +
      '<div class="pcx-info">' + liste.length + ' fichier(s)' + (E.chantierId ? '' : ' — tous chantiers') + '</div><div data-x="liste"></div>';
    corps.innerHTML = h;
    corps.querySelector('[data-x=zip]').onclick = function () { choisirFichiers('.zip,application/zip', true).then(PC.importerFichiers); };
    corps.querySelector('[data-x=ajout]').onclick = function () { choisirFichiers('image/*,video/*,.pdf,.heic,.heif', true).then(ajouterPhotosManuelles); };
    corps.querySelector('[data-x=rap]').onclick = function () { E.onglet = 'rapport'; rendre(); };
    corps.querySelector('[data-x=raz]').onclick = function () { E.filtre = {etape: '', auteur: '', type: '', du: '', au: '', q: ''}; rendre(); };
    Array.prototype.forEach.call(corps.querySelectorAll('[data-et]'), function (b) { b.onclick = function () { f.etape = b.dataset.et; rendre(); }; });
    Array.prototype.forEach.call(corps.querySelectorAll('[data-f]'), function (i) {
      i.addEventListener(i.type === 'search' ? 'change' : 'change', function () { f[i.dataset.f] = i.value; rendre(); });
    });
    var es = corps.querySelector('[data-x=etsel]');
    if (es) {
      es.onchange = function () { var v = es.value === '—' ? '' : es.value; E.ph.modifier(Object.keys(E.sel), {etape: v}).then(function () { E.sel = {}; rendre(); }); };
      corps.querySelector('[data-x=supsel]').onclick = function () {
        confirmerDlg('Supprimer ' + nbSel + ' fichier(s) de la photothèque ?', 'Supprimer').then(function (ok) {
          if (ok) E.ph.supprimer(Object.keys(E.sel)).then(function () { E.sel = {}; rendre(); });
        });
      };
      corps.querySelector('[data-x=desel]').onclick = function () { E.sel = {}; rendre(); };
    }
    var zone = corps.querySelector('[data-x=liste]');
    if (!liste.length) {
      zone.innerHTML = '<div class="pcx-vide">' + (tous.length ? 'Aucun fichier avec ces filtres.' : 'Pas encore de photos pour ce chantier.<br>Importe l\'export WhatsApp du groupe du chantier (bouton ci-dessus), ou dépose le .zip sur ce panneau.') + '</div>';
    } else {
      var parJour = {};
      liste.forEach(function (p) { var j = jourDe(p.date); (parJour[j] = parJour[j] || []).push(p); });
      Object.keys(parJour).sort().reverse().forEach(function (j) {
        var l = parJour[j];
        var t = el('div', {class: 'pcx-jour'}, esc(dateFr(j)) + ' <small>' + l.length + ' fichier(s) · ' + esc(Array.from(new Set(l.map(function (p) { return p.auteur; }).filter(Boolean))).join(', ')) + '</small>');
        var g = el('div', {class: 'pcx-grille'});
        l.forEach(function (p) { g.appendChild(vignette(p, liste)); });
        zone.appendChild(t); zone.appendChild(g);
      });
    }
    /* Glisser-déposer d'un .zip ou de photos */
    var pan = cible().querySelector('.pcx-pan');
    pan.ondragover = function (ev) { ev.preventDefault(); };
    pan.ondrop = function (ev) {
      ev.preventDefault();
      var fs = Array.from(ev.dataTransfer.files || []);
      var zips = fs.filter(function (x) { return /\.zip$/i.test(x.name); }), autres = fs.filter(function (x) { return !/\.zip$/i.test(x.name); });
      PC.importerFichiers(zips).then(function () { if (autres.length) return ajouterPhotosManuelles(autres); });
    };
  }

  function vignette(p, liste) {
    var v = el('div', {class: 'pcx-vign' + (E.sel[p.id] ? ' pcx-sel' : ''), tabindex: '0', title: (p.legende || p.nomOrigine) + (p.auteur ? ' — ' + p.auteur : '')});
    var ico = {video: '🎬', document: '📄', audio: '🎙'}[p.type];
    v.innerHTML = (ico ? '<div class="pcx-ico">' + ico + '</div>' : '<img alt="" loading="lazy">') +
      (p.etape ? '<span class="pcx-et">' + esc(p.etape) + '</span>' : '') +
      '<input type="checkbox" aria-label="Sélectionner"' + (E.sel[p.id] ? ' checked' : '') + '>' +
      '<div class="pcx-leg">' + esc((p.date || '').slice(11, 16)) + (p.auteur ? ' · ' + esc(p.auteur) : '') + (p.legende ? '<br>' + esc(p.legende.slice(0, 60)) : (ico ? '<br>' + esc(p.nomOrigine) : '')) + '</div>';
    if (!ico) urlMini(p).then(function (u) { var im = v.querySelector('img'); if (u && im) im.src = u; });
    var cb = v.querySelector('input');
    cb.onclick = function (ev) { ev.stopPropagation(); if (cb.checked) E.sel[p.id] = 1; else delete E.sel[p.id]; rendre(); };
    v.onclick = function () { visionneuse(p, liste); };
    v.onkeydown = function (ev) { if (ev.key === 'Enter') visionneuse(p, liste); };
    return v;
  }

  function visionneuse(p, liste) {
    var vieille = document.querySelector('.pcx-vue'); if (vieille) vieille.remove();
    var ch = E.ph.chantier(p.chantierId);
    var v = el('div', {class: 'pcx-vue', role: 'dialog', 'aria-modal': 'true'});
    v.innerHTML = '<div class="pcx-media" data-x="m"><span style="color:#fff">Chargement…</span></div><aside>' +
      '<div class="pcx-barre" style="justify-content:space-between"><span><button class="pcx-b" data-x="prec" title="Précédente">◀</button> <button class="pcx-b" data-x="suiv" title="Suivante">▶</button></span><button class="pcx-x" data-x="fermer">×</button></div>' +
      '<b>' + esc(ch ? ch.nom : '') + '</b><div class="pcx-info">' + esc(dateFr(p.date)) + (p.auteur ? ' · ' + esc(p.auteur) : '') + '<br>' + esc(p.nomOrigine) +
      (p.groupe ? '<br>Groupe WhatsApp : ' + esc(p.groupe) : '') + (p.logiciel ? '<br>Importé par ' + esc(p.logiciel) + ' le ' + esc(dateFr(p.importeLe)) : '') + '</div>' +
      '<label>Étape<select data-x="et"><option value="">Sans étape</option>' + ETAPES.map(function (e) { return '<option' + (p.etape === e ? ' selected' : '') + '>' + e + '</option>'; }).join('') + '</select></label>' +
      '<label>Légende<textarea data-x="leg" rows="3">' + esc(p.legende) + '</textarea></label>' +
      '<label>Chantier<select data-x="ch">' + E.ph.chantiers().map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === p.chantierId ? ' selected' : '') + '>' + esc(c.nom) + '</option>'; }).join('') + '</select></label>' +
      '<div class="pcx-barre" style="margin-top:12px"><button class="pcx-b pcx-p" data-x="ok">Enregistrer</button><button class="pcx-b" data-x="dl">Télécharger</button>' +
      (E.ph.stock.genre === 'disque' && E.ph.stock.api.ouvrir ? '<button class="pcx-b" data-x="dos">Dans le dossier</button>' : '') +
      '<button class="pcx-b" data-x="sup">Supprimer</button></div></aside>';
    document.body.appendChild(v);
    var url = '';
    E.ph.stock.url(p.fichier).then(function (u) {
      url = u; var m = v.querySelector('[data-x=m]');
      if (!u) { m.innerHTML = '<span style="color:#fff">Fichier introuvable dans la photothèque.</span>'; return; }
      if (p.type === 'photo') m.innerHTML = '<img alt="" src="' + u + '">';
      else if (p.type === 'video') m.innerHTML = '<video controls src="' + u + '"></video>';
      else if (p.type === 'audio') m.innerHTML = '<audio controls src="' + u + '"></audio>';
      else m.innerHTML = '<div style="color:#fff;text-align:center;font-size:48px">📄<div style="font-size:15px">' + esc(p.nomOrigine) + '</div></div>';
    });
    function fermer() { v.remove(); document.removeEventListener('keydown', touches); }
    function aller(d) { var i = liste.indexOf(p); var q = liste[i + d]; if (q) { fermer(); visionneuse(q, liste); } }
    function touches(ev) { if (ev.key === 'Escape') fermer(); if (ev.key === 'ArrowLeft') aller(-1); if (ev.key === 'ArrowRight') aller(1); }
    document.addEventListener('keydown', touches);
    v.querySelector('[data-x=fermer]').onclick = fermer;
    v.querySelector('[data-x=prec]').onclick = function () { aller(-1); };
    v.querySelector('[data-x=suiv]').onclick = function () { aller(1); };
    v.querySelector('[data-x=ok]').onclick = function () {
      E.ph.modifier([p.id], {etape: v.querySelector('[data-x=et]').value, legende: v.querySelector('[data-x=leg]').value, chantierId: v.querySelector('[data-x=ch]').value})
        .then(function () { fermer(); rendre(); message('Enregistré.'); });
    };
    v.querySelector('[data-x=dl]').onclick = function () { E.ph.stock.lire(p.fichier).then(function (d) { if (d) telecharger(p.nomOrigine, d); }); };
    var bd = v.querySelector('[data-x=dos]'); if (bd) bd.onclick = function () { E.ph.stock.api.ouvrir(p.fichier); };
    v.querySelector('[data-x=sup]').onclick = function () { confirmerDlg('Supprimer ce fichier de la photothèque ?', 'Supprimer').then(function (ok) { if (ok) E.ph.supprimer([p.id]).then(function () { fermer(); rendre(); }); }); };
  }

  function vueImport(corps) {
    var rap = E.ph.rappels();
    var disque = E.ph.stock.genre === 'disque';
    var h = (rap.length ? rap.map(function (r) { return '<div class="pcx-alerte">⏰ ' + esc(r.texte) + (r.chantier ? ' (chantier ' + esc(r.chantier) + ')' : '') + '</div>'; }).join('') : '<div class="pcx-ok">✅ Tous les groupes actifs ont été exportés il y a moins de ' + JOURS_RAPPEL + ' jours.</div>') +
      '<div class="pcx-barre"><button class="pcx-b pcx-p" data-x="zip">Importer un ou plusieurs exports (.zip)</button></div>';
    if (disque && E.ancienStock) h += '<div class="pcx-alerte">Cette page contenait déjà ' + E.ancienStock.index.photos.filter(function (p) { return !p.supprime; }).length + ' fichier(s) dans sa mémoire. <button class="pcx-b pcx-p" data-x="verser">Les verser dans le dossier partagé</button></div>';
    if (disque) {
      h += '<h3>Dossier surveillé</h3>' + (E.etatStock && E.etatStock.dossier
        ? '<p>Dépose (ou enregistre depuis ton téléphone) les .zip dans <b>' + esc(E.etatStock.dossier) + '/Exports WhatsApp</b> : ils sont importés automatiquement toutes les 30 secondes puis rangés dans « Traités ».</p>' +
          '<div class="pcx-barre"><button class="pcx-b" data-x="voir">Ouvrir le dossier « Exports WhatsApp »</button><button class="pcx-b" data-x="maint">Vérifier maintenant</button><button class="pcx-b" data-x="chg">Changer de dossier partagé</button></div>'
        : '<p class="pcx-alerte">Choisis d\'abord le dossier partagé de la photothèque chantier (le même pour tous tes logiciels, plus tard sur le NAS).</p><button class="pcx-b pcx-p" data-x="chg">Choisir le dossier partagé</button>');
    } else if (E.bureau && E.bureau.fs && E.accesBureau !== 'granted') {
      h += '<h3>Dossier partagé de l\'ordinateur</h3><p>Cette page est installée comme appli : elle peut utiliser la même photothèque que tes autres logiciels Chantier (Documents/Photothèque chantier).</p>' +
        '<button class="pcx-b pcx-p" data-x="acces">Utiliser le dossier partagé</button>' + (E.accesBureau === 'denied' ? ' <button class="pcx-b" data-x="perm">Autorisations…</button>' : '');
    } else {
      if (E.installable === 'available' || E.installable === 'installed') h += '<div class="pcx-ok">💡 Installe cette page comme appli (menu de la page dans l\'appli Claude, « Installer comme appli ») : elle partagera alors la même photothèque que tes autres logiciels Chantier, sans manipulation. ' +
        '<button class="pcx-b" data-x="inst">' + (E.installable === 'installed' ? 'Ouvrir l\'appli' : 'Installer comme appli') + '</button></div>';
      h += '<h3>Échanger avec l\'appli installée</h3><p class="pcx-info">Dans une page Claude, les photos restent dans la mémoire de cette page. Pour les verser dans la photothèque partagée de tes applis installées : exporte une sauvegarde ici, puis dépose-la dans le dossier « Exports WhatsApp » de l\'appli (elle est reconnue et fusionnée, sans doublons).</p>' +
        '<div class="pcx-barre"><button class="pcx-b" data-x="sauv">Exporter une sauvegarde (.zip)' + (E.chantierId ? ' de ce chantier' : '') + '</button></div>';
    }
    h += '<h3>Groupes WhatsApp connus</h3>' + tableGroupes();
    corps.innerHTML = '<div class="pcx-aide">' + h + '</div>';
    corps.querySelector('[data-x=zip]').onclick = function () { choisirFichiers('.zip,application/zip', true).then(PC.importerFichiers); };
    var api = disque ? E.ph.stock.api : null;
    var b;
    if ((b = corps.querySelector('[data-x=voir]'))) b.onclick = function () { api.ouvrir('Exports WhatsApp'); };
    if ((b = corps.querySelector('[data-x=maint]'))) b.onclick = function () { surveiller(); message('Vérification du dossier…'); };
    if ((b = corps.querySelector('[data-x=chg]'))) b.onclick = function () {
      api.choisirDossier().then(function (d) {
        if (!d) return;
        E.etatStock = {dossier: d};
        return E.ph.charger().then(function () { E.ph.ajouterChantiersHote(hote('chantiers', [])); return E.ph.enregistrer(); }).then(function () { E.minis = {}; rendre(); surveiller(); });
      });
    };
    if ((b = corps.querySelector('[data-x=sauv]'))) b.onclick = function () {
      E.ph.exporterSauvegarde(E.chantierId).then(function (u8) {
        var ch = E.ph.chantier(E.chantierId);
        return telecharger('Sauvegarde photos chantier' + (ch ? ' - ' + nomSur(ch.nom, 40) : '') + '.zip', new Blob([u8], {type: 'application/zip'}));
      });
    };
    if ((b = corps.querySelector('[data-x=acces]'))) b.onclick = function () {
      E.bureau.permissions.request(['full-access']).then(function (r) {
        E.accesBureau = r['full-access'];
        if (E.accesBureau === 'granted') return basculerSurDossier();
        message('Accès refusé : les photos restent dans la mémoire de cette page.', 'ko'); rendre();
      }, function (e) { message('Demande impossible : ' + e.message, 'ko'); });
    };
    if ((b = corps.querySelector('[data-x=perm]'))) b.onclick = function () { E.bureau.permissions.manage().then(detecterBureauClaude); };
    if ((b = corps.querySelector('[data-x=inst]'))) b.onclick = function () {
      var inst = E.bureau.install;
      (E.installable === 'installed' && inst.open ? inst.open() : inst.request()).then(function () {}, function (e) { message('Installation impossible : ' + e.message, 'ko'); });
    };
    if ((b = corps.querySelector('[data-x=verser]'))) b.onclick = verserAncien;
  }
  function tableGroupes() {
    var gs = E.ph.index.groupes.slice().sort(function (a, b) { return (b.dernierExport || '').localeCompare(a.dernierExport || ''); });
    if (!gs.length) return '<p class="pcx-info">Aucun groupe importé pour l\'instant.</p>';
    return '<table class="pcx-tab"><tr><th>Groupe</th><th>Chantier</th><th>Dernier export</th><th>Dernier message</th><th>Exports</th></tr>' + gs.map(function (g) {
      var ch = E.ph.chantier(g.chantierId), j = joursEntre(g.dernierExport, maintenantIso());
      return '<tr><td>' + esc(g.nom) + '</td><td>' + esc(ch ? ch.nom : '?') + '</td><td>' + esc(dateFr(g.dernierExport).slice(0, 10)) + (j >= JOURS_RAPPEL ? ' <span style="color:#b45309">(' + j + ' j)</span>' : '') + '</td><td>' + esc(dateFr(g.dernierMessage).slice(0, 10)) + '</td><td>' + (g.exports || 0) + '</td></tr>';
    }).join('') + '</table>';
  }

  function vueChantiers(corps) {
    var chs = E.ph.chantiers();
    var h = '<p class="pcx-info">Liste commune à tous les logiciels Chantier. Les noms de groupes WhatsApp rattachés à chaque chantier sont retenus : un export de ce groupe ira toujours au bon chantier.</p>' +
      '<div class="pcx-barre"><input data-x="nv" placeholder="Nouveau chantier" style="font:inherit;padding:6px 8px;border:1px solid #d1d5db;border-radius:7px"><button class="pcx-b pcx-p" data-x="ajout">Ajouter</button></div>' +
      '<table class="pcx-tab"><tr><th>Chantier</th><th>Groupes WhatsApp rattachés</th><th>Fichiers</th><th></th></tr>' + chs.map(function (c) {
        var n = E.ph.photos({chantierId: c.id}).length;
        return '<tr data-id="' + esc(c.id) + '"><td><b>' + esc(c.nom) + '</b>' + (c.termine ? ' <span class="pcx-info">(terminé)</span>' : '') + '</td><td>' + (c.alias.length ? c.alias.map(esc).join('<br>') : '<span class="pcx-info">—</span>') + '</td><td>' + n + '</td>' +
          '<td><button class="pcx-b" data-a="ren">Renommer</button> <button class="pcx-b" data-a="grp">+ Groupe</button> <button class="pcx-b" data-a="fin">' + (c.termine ? 'Réactiver' : 'Terminé') + '</button></td></tr>';
      }).join('') + '</table><h3>Groupes WhatsApp</h3>' + tableGroupes();
    corps.innerHTML = '<div class="pcx-aide">' + h + '</div>';
    corps.querySelector('[data-x=ajout]').onclick = function () {
      var v = propre(corps.querySelector('[data-x=nv]').value); if (!v) return;
      var c = E.ph.creerChantier(v); E.chantierId = c.id; E.ph.enregistrer().then(rendre);
    };
    Array.prototype.forEach.call(corps.querySelectorAll('[data-a]'), function (b) {
      b.onclick = function () {
        var c = E.ph.chantier(b.closest('tr').dataset.id), a = b.dataset.a, q;
        if (a === 'ren') q = demanderTexte('Renommer le chantier', '', c.nom).then(function (v) { if (v && propre(v) && propre(v) !== c.nom) { if (c.alias.indexOf(c.nom) < 0) c.alias.push(c.nom); c.nom = propre(v); c.modifie = maintenantIso(); } });
        else if (a === 'grp') q = demanderTexte('Rattacher un groupe WhatsApp à « ' + c.nom + ' »', 'Nom exact du groupe, tel qu\'il apparaît dans WhatsApp.', 'Chantier – ' + c.nom).then(function (v) { if (v && propre(v)) E.ph.lierGroupe(propre(v), c.id); });
        else { c.termine = !c.termine; c.modifie = maintenantIso(); q = Promise.resolve(); }
        q.then(E.ph.enregistrer).then(function () { majPastille(); rendre(); });
      };
    });
  }

  function vueRapport(corps) {
    var ch = E.ph.chantier(E.chantierId);
    corps.innerHTML = '<div class="pcx-aide">' + (ch ? '' : '<div class="pcx-alerte">Choisis un chantier en haut du panneau.</div>') +
      '<p>Rapport photo du chantier <b>' + esc(ch ? ch.nom : '…') + '</b>, avec date, auteur, étape et légende de chaque photo.</p>' +
      '<div class="pcx-filtres"><select data-r="etape"><option value="">Toutes les étapes</option>' + ETAPES.map(function (e) { return '<option>' + e + '</option>'; }).join('') + '</select>' +
      '<input type="date" data-r="du" aria-label="Du"><input type="date" data-r="au" aria-label="Au">' +
      '<select data-r="par"><option value="etape">Classées par étape</option><option value="date">Classées par date</option></select>' +
      '<label class="pcx-info"><input type="checkbox" data-r="leg" checked> légendes</label></div>' +
      '<div class="pcx-barre"><button class="pcx-b pcx-p" data-x="go"' + (ch ? '' : ' disabled') + '>Créer le rapport</button></div></div>';
    var go = corps.querySelector('[data-x=go]');
    go.onclick = function () {
      var v = function (k) { var i = corps.querySelector('[data-r=' + k + ']'); return i.type === 'checkbox' ? i.checked : i.value; };
      PC.rapport({chantierId: ch.id, etape: v('etape'), du: v('du'), au: v('au'), par: v('par'), legendes: v('leg')});
    };
  }

  /* Rapport photo : PDF direct si jsPDF est présent, sinon page imprimable (Enregistrer en PDF) */
  PC.rapport = function (o) {
    var ch = E.ph.chantier(o.chantierId);
    var photos = E.ph.photos({chantierId: o.chantierId, etape: o.etape, du: o.du, au: o.au, type: 'photo'}).reverse();
    if (!photos.length) { message('Aucune photo pour ce choix.', 'ko'); return Promise.resolve(); }
    var groupes = {}, ordre = [];
    photos.forEach(function (p) {
      var k = o.par === 'date' ? jourDe(p.date) : (p.etape || 'Sans étape');
      if (!groupes[k]) { groupes[k] = []; ordre.push(k); }
      groupes[k].push(p);
    });
    if (o.par !== 'date') ordre.sort(function (a, b) { var ia = ETAPES.indexOf(a), ib = ETAPES.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    var titre = 'Rapport photo — ' + ch.nom;
    var periode = (o.du || o.au) ? 'Période : ' + (o.du ? dateFr(o.du) : 'début') + ' → ' + (o.au ? dateFr(o.au) : 'aujourd\'hui') : 'Du ' + dateFr(photos[0].date).slice(0, 10) + ' au ' + dateFr(photos[photos.length - 1].date).slice(0, 10);
    var pb = barreProgres();
    var images = [], i = 0;
    function suivant() {
      if (i >= photos.length) return Promise.resolve();
      var p = photos[i++]; pb.maj(i, photos.length, p.nomOrigine);
      return E.ph.stock.lire(p.fichier).then(function (d) { return d ? reduire(d, p.nomOrigine) : null; }).then(function (im) { images.push(im); }, function () { images.push(null); }).then(suivant);
    }
    return suivant().then(function () {
      pb.fin();
      return chargerJsPdf().then(function (jsPDF) {
        if (jsPDF) return rapportPdf(jsPDF, titre, periode, ordre, groupes, photos, images, o);
        return rapportImprimable(titre, periode, ordre, groupes, photos, images, o);
      });
    }, function (e) { pb.fin(); message('Rapport impossible : ' + e.message, 'ko'); });
  };
  function reduire(data, nom) {
    var blob = new Blob([octets(data)], {type: mimeDe(nom)});
    return createImageBitmap(blob, {imageOrientation: 'from-image'}).then(function (bmp) {
      var k = 1400 / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * Math.min(1, k)); c.height = Math.round(bmp.height * Math.min(1, k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      return {url: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height};
    }).catch(function () { return null; });
  }
  function legendeDe(p, o) {
    return dateFr(p.date) + (p.auteur ? ' — ' + p.auteur : '') + (p.etape && o.par === 'date' ? ' — ' + p.etape : '') + (o.legendes && p.legende ? ' — ' + p.legende : '');
  }
  function rapportPdf(jsPDF, titre, periode, ordre, groupes, photos, images, o) {
    var doc = new jsPDF({unit: 'mm', format: 'a4'}), W = 210, H = 297, M = 12, y = M;
    var acc = PC.conf.couleur;
    function entete() {
      doc.setFontSize(9); doc.setTextColor(110); doc.text(PC.conf.logiciel + ' · Photos chantier · ' + dateFr(maintenantIso()).slice(0, 10), M, 8);
      doc.text('Page ' + doc.getNumberOfPages(), W - M, 8, {align: 'right'}); doc.setTextColor(0);
    }
    entete();
    doc.setFontSize(17); doc.text(titre, M, y + 8); doc.setFontSize(10.5); doc.text(periode + ' · ' + photos.length + ' photo(s)', M, y + 15); y += 22;
    var colW = (W - 2 * M - 6) / 2, imgH = 62, col = 0;
    function nouvellePage() { doc.addPage(); entete(); y = M + 2; col = 0; }
    ordre.forEach(function (k) {
      if (y > H - M - imgH - 20) nouvellePage();
      if (col === 1) { y += imgH + 14; col = 0; }
      doc.setDrawColor(acc); doc.setLineWidth(0.6); doc.setFontSize(12.5); doc.text(o.par === 'date' ? dateFr(k) : k, M, y + 5); doc.line(M, y + 7, W - M, y + 7); y += 11;
      groupes[k].forEach(function (p) {
        var im = images[photos.indexOf(p)];
        if (y > H - M - imgH - 12) nouvellePage();
        var x = M + col * (colW + 6);
        if (im) {
          var r = Math.min(colW / im.w, imgH / im.h), w = im.w * r, h = im.h * r;
          try { doc.addImage(im.url, 'JPEG', x + (colW - w) / 2, y, w, h); } catch (e) { /* image illisible */ }
        } else { doc.setFontSize(9); doc.text('(image non lisible : ' + p.nomOrigine + ')', x, y + 10); }
        doc.setFontSize(8.5);
        var lignes = doc.splitTextToSize(legendeDe(p, o), colW).slice(0, 3);
        doc.text(lignes, x, y + imgH + 4);
        if (col === 0) col = 1; else { col = 0; y += imgH + 14; }
      });
      if (col === 1) { col = 0; y += imgH + 14; }
    });
    var nom = 'Rapport photo - ' + nomSur(E.ph.chantier(o.chantierId).nom, 50) + ' - ' + maintenantIso().slice(0, 10) + '.pdf';
    return telecharger(nom, doc.output('blob')).then(function (ok) { if (ok) message('Rapport PDF créé : ' + nom); });
  }
  function rapportImprimable(titre, periode, ordre, groupes, photos, images, o) {
    var r = el('div', {class: 'pcx-rapport'});
    r.innerHTML = '<div class="pcx-noprint pcx-barre"><button class="pcx-b pcx-p" data-x="imp">Imprimer / Enregistrer en PDF</button><button class="pcx-b" data-x="f">Fermer</button><span class="pcx-info">Dans la fenêtre d\'impression, choisis « Enregistrer au format PDF ».</span></div>' +
      '<h1>' + esc(titre) + '</h1><div>' + esc(periode) + ' · ' + photos.length + ' photo(s) · ' + esc(PC.conf.logiciel) + '</div>' +
      ordre.map(function (k) {
        return '<h2>' + esc(o.par === 'date' ? dateFr(k) : k) + '</h2><div class="pcx-rp">' + groupes[k].map(function (p) {
          var im = images[photos.indexOf(p)];
          return '<figure>' + (im ? '<img alt="" src="' + im.url + '">' : '') + '<figcaption>' + esc(legendeDe(p, o)) + '</figcaption></figure>';
        }).join('') + '</div>';
      }).join('');
    document.body.appendChild(r);
    r.querySelector('[data-x=f]').onclick = function () { r.remove(); document.body.classList.remove('pcx-impression'); };
    r.querySelector('[data-x=imp]').onclick = function () {
      document.body.classList.add('pcx-impression');
      var imp = E.bureau && E.bureau.window ? E.bureau.window.print() : Promise.resolve(window.print());
      Promise.resolve(imp).catch(function () {}).then(function () { setTimeout(function () { document.body.classList.remove('pcx-impression'); }, 500); });
    };
  }

  function vueAide(corps) {
    corps.innerHTML = '<div class="pcx-aide">' +
      '<h3>Sur le chantier</h3><ol><li>Un groupe WhatsApp par chantier, nommé « Chantier – Nom du chantier ». Toi et l\'équipe en êtes membres.</li>' +
      '<li>Chacun poste ses photos dans le groupe du chantier. Une légende (« pose bâche », « fouille terminée »…) aide : l\'étape est devinée d\'après elle.</li></ol>' +
      '<h3>Exporter le groupe — iPhone</h3><ol><li>Ouvre le groupe, touche son nom en haut.</li><li>Tout en bas : <b>Exporter la discussion</b> → <b>Joindre les médias</b>.</li><li>Choisis <b>Enregistrer dans Fichiers</b> (iCloud Drive) ou envoie-le-toi par AirDrop/mail, puis dépose le .zip dans « Exports WhatsApp » ou sur ce panneau.</li></ol>' +
      '<h3>Exporter le groupe — Android</h3><ol><li>Ouvre le groupe, menu ⋮ → <b>Plus</b> → <b>Exporter la discussion</b>.</li><li>Choisis <b>Inclure les médias</b>, puis Google Drive, mail ou « Enregistrer ».</li></ol>' +
      '<h3>Dans le logiciel</h3><ol><li>Glisse le .zip sur ce panneau, ou bouton « Importer un export WhatsApp ». Dans les applis installées, le dossier « Exports WhatsApp » est surveillé.</li>' +
      '<li>Le nom du groupe donne le chantier (à choisir une seule fois s\'il n\'est pas reconnu). L\'auteur, la date et la légende viennent de la discussion.</li>' +
      '<li>Tu peux réexporter le même groupe chaque semaine : seules les nouvelles photos sont ajoutées.</li><li>Un rappel s\'affiche si un groupe actif n\'a pas été exporté depuis ' + JOURS_RAPPEL + ' jours.</li></ol>' +
      '<h3>Bon à savoir</h3><ul><li>WhatsApp retire la position GPS et la date d\'origine des photos : la date retenue est celle du message.</li><li>WhatsApp compresse les photos. Pour une photo en pleine qualité, envoie-la comme <b>document</b> dans le groupe.</li><li>Aucune photo n\'est envoyée en ligne : tout reste sur l\'ordinateur (ou dans la mémoire de la page).</li></ul>' +
      '<p class="pcx-info">Module Photos chantier ' + PC_VERSION + ' · ' + esc(PC.conf.logiciel) + '</p></div>';
  }

  /* ==================================================================
     9. EXPOSITION
     ================================================================== */
  PC._interne = {
    lireZip: lireZip, ecrireZip: ecrireZip, analyserDiscussion: analyserDiscussion, preparerExport: preparerExport,
    trouverChantier: trouverChantier, ressemblance: ressemblance, cleNom: cleNom, nomChantierDuGroupe: nomChantierDuGroupe,
    groupeDuNomFichier: groupeDuNomFichier, dateDuNom: dateDuNom, etapeDevinee: etapeDevinee, rappels: rappels,
    fusionnerIndex: fusionnerIndex, indexVide: indexVide, cheminRange: cheminRange, nomSur: nomSur, typeDe: typeDe,
    Phototheque: Phototheque, StockMemoire: StockMemoire, sha256: sha256, crc32: crc32
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PC;
  racine.PhotosChantier = PC;
})(typeof window !== 'undefined' ? window : globalThis);
