# Berge & Bois

Logiciel gratuit pour **concevoir et chiffrer les ouvrages bois et de berge** : terrasse, ponton, passerelle, cheminement, pergola, escalier, tunage de berge, génie végétal, terrassement, arrosage, phyto-épuration…

- **Calcul** des pièces (lames, lambourdes, poutres, poteaux), des fixations (vis, tire-fonds, goujons, tiges filetées) et des fondations, avec verdict clair.
- **Plans** simplifiés (vue de dessus, coupes, 3D), export PDF à l'échelle et DXF (AutoCAD).
- **Débit, plan de coupe, devis** et export Excel.
- **Chantier** : fiche, planning, suivi sur tablette avec photos, stock.
- **Photos WhatsApp** : import des exports des groupes WhatsApp de chantier dans une photothèque partagée avec les autres logiciels Chantier.
- **Tes projets restent sur ton ordinateur** : pas de compte, pas d'abonnement.

> ⚠️ Pré-dimensionnements **indicatifs** : ils ne remplacent pas une note de calcul de bureau d'études.

## Installer

Va dans **[Releases](https://github.com/didail84/berge-et-bois/releases/latest)** et télécharge, dans *Assets*, le fichier qui correspond à ton ordinateur :

| Ordinateur | Fichier |
|---|---|
| Windows 10 ou 11 | `BergeEtBois-x.y.z-win-x64.exe` |
| Mac Intel (macOS 12 Monterey ou plus récent) | `BergeEtBois-x.y.z-mac-x64.dmg` |
| Mac Apple Silicon (M1, M2, M3, M4…) | `BergeEtBois-x.y.z-mac-arm64.dmg` |

N'utilise pas « Source code (zip) » : il ne contient que le code.

### Windows
1. Double-clique sur le `.exe`.
2. Si Windows affiche « Windows a protégé votre ordinateur » : **Informations complémentaires** → **Exécuter quand même** (l'appli n'est pas signée par un certificat payant).
3. Suis l'installation : un raccourci « Berge & Bois » est créé sur le Bureau et dans le menu Démarrer.

### Mac
1. Ouvre le `.dmg` et fais glisser **Berge & Bois** dans **Applications**.
2. La première fois : **clic droit (ou Ctrl-clic) → Ouvrir** → **Ouvrir**.
3. Si macOS dit que l'app est « endommagée » : dans le Terminal, tape
   `xattr -cr "/Applications/Berge & Bois.app"`, puis relance.

### Mises à jour
Au démarrage, l'appli regarde s'il existe une nouvelle version ici et propose de la télécharger. Tes projets sont conservés.

### Reprendre tes projets
Dans l'ancienne version (fichier HTML ou page Claude) : **Exporter → Projet (.json)** pour chaque projet. Dans l'appli : **Exporter → Importer un projet (.json)**.

## Pour les développeurs

L'appli est une page web (`app/index.html`) emballée avec [Electron](https://www.electronjs.org). Les bibliothèques sont dans `app/lib/` pour fonctionner hors ligne.

```bash
npm install          # une seule fois
npm start            # lancer l'appli
npm run dist:win     # installateur Windows
npm run dist:mac     # installateur Mac (sur un Mac)
```

Les installateurs officiels sont fabriqués par GitHub Actions (`.github/workflows/release.yml`) quand une version est publiée (étiquette `v1.0.1`, `V1.0.1`…).

Electron est figé en version 43 : la dernière qui fonctionne encore sur macOS 12.

## Licence

© DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite. Tous droits réservés — voir [LICENSE](LICENSE). Bibliothèques et services tiers : voir [NOTICE.md](NOTICE.md).

## Contrôle qualité

Le logiciel embarque le module **Contrôle qualité** du socle commun (`app/qualite/`).

- **Dans l'appli** : bouton 🛡 en bas à gauche (ou **Ctrl+Maj+Q**). Onglets : banc d'essai, garde-fous (alertes pendant l'utilisation), sources des données avec date de vérification, historique des versions, **Signaler une erreur** (rapport copié pour Claude + signalement GitHub pré-rempli).
- **Banc d'essai complet** : `npm test`. L'appli s'ouvre en caché avec un dossier de données temporaire (tes données ne sont jamais touchées), lance tous les cas de référence et écrit `controle-qualite.json`.
- **Sur GitHub** : le banc tourne à chaque envoi (onglet *Actions*). Pour une version, les installateurs ne sont fabriqués que si **tous** les cas sont justes ; le rapport `controle-qualite.json` est joint à la version (Relais ne distribue une version que si `"ok": true`).
- **Ajouter un cas réel** : `app/qualite/cas-reels.js` (chantier réalisé ou fait vérifié à la main).
- **Après un changement voulu des résultats** : vérifier les nouveaux chiffres, puis `npm run figer` pour en faire la nouvelle référence.

## Photos WhatsApp (photothèque chantier partagée)

Onglet **Photos › Photos WhatsApp**. Module commun du socle (`app/photos-chantier/`), le même dans tous les logiciels Chantier.

1. **Sur le chantier** : un groupe WhatsApp par chantier (« Chantier – Nom du chantier »). Toi et l'équipe y postez les photos, avec une légende si possible.
2. **Exporter le groupe** : iPhone → nom du groupe › *Exporter la discussion* › *Joindre les médias*. Android → ⋮ › *Plus* › *Exporter la discussion* › *Inclure les médias*.
3. **Importer** : glisse le `.zip` sur l'onglet, ou dépose-le dans le dossier `Exports WhatsApp` de la photothèque (surveillé toutes les 30 s, puis rangé dans `Traités`).

- Le **nom du groupe** donne le chantier (à choisir une seule fois s'il n'est pas reconnu), la **discussion** donne l'auteur, la date et la légende.
- **Pas de doublons** (empreinte SHA-256) : réexporter le groupe chaque semaine n'ajoute que les nouvelles photos.
- Rangement : `Photothèque chantier/<Chantier>/<AAAA-MM-JJ>/…`, vidéos dans `Vidéos`, PDF dans `Documents`, notes vocales dans `Notes vocales`. L'index commun est `phototheque.json`.
- **Étapes** : Avant travaux, Terrassement, Pose, Finition, Réception (devinée d'après la légende, modifiable).
- **Rappel** si un groupe actif n'a pas été exporté depuis 7 jours. **Rapport photo PDF** par chantier, étape et période.
- Dossier par défaut : `Documents/Photothèque chantier`, modifiable (*Import WhatsApp › Changer de dossier partagé*) ; le choix est enregistré dans `~/.photos-chantier.json` et vaut pour tous les logiciels installés.
- Les photos WhatsApp sont aussi ajoutées à l'onglet **Photothèque** de Berge & Bois.
- Tests : `npm run test:photos` (et les cas « Photos chantier » du banc d'essai).

WhatsApp retire la position GPS et la date d'origine des photos : la date retenue est celle du message.
