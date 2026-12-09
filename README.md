# Console Salon

Interface de jeux rétro à jouer à la manette (Xbox Series ou DualSense), sur iPad et TV Samsung.
Tout tourne dans le navigateur, sans serveur : les jeux importés restent sur l'appareil.

| Consoles | iPad | TV Samsung |
|---|---|---|
| NES, Master System, Mega Drive, Super Nintendo, Game Boy / Color, Game Boy Advance | ✅ | ✅ (prévu) |
| PlayStation, Nintendo 64, Saturn, PSP | ✅ | — (iPad, puis recopie AirPlay) |

## Installer sur l'iPad
1. Ouvrir l'adresse du site dans **Safari**.
2. Bouton Partager → **Sur l'écran d'accueil**. L'app s'ouvre ensuite en plein écran.
   Lancée depuis l'icône, elle garde vos jeux et sauvegardes durablement.
3. Connecter la manette : Réglages → Bluetooth (Xbox : bouton d'appairage ; DualSense : PS + Create maintenus).

## Utilisation
- **Importer des jeux** : ouvrir une console, puis « Importer des jeux » (app Fichiers, iCloud Drive, clé USB-C).
- **Manette dans les menus** : A / ✕ choisir, B / ○ retour, X / □ options, Y / △ favori.
- **En jeu** : maintenir **View + Menu** (Xbox) ou **Create + Options** (PS5) pendant 1 s pour sauvegarder et revenir au menu.
- **BIOS** (PlayStation, Saturn) : facultatif, bouton « BIOS » dans la console concernée.
- **Afficher sur la TV** : bouton dans l'app, qui explique la recopie AirPlay vers la Samsung ; activer ensuite le **Mode TV**.

Formats conseillés pour la PlayStation et la Saturn : un fichier par jeu (`.chd`, `.pbp`, ou `.zip` contenant `.cue` + `.bin`).

## Technique
- Pages statiques : `index.html` (bibliothèque) et `play.html` (jeu).
- Émulation : [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) 4.2.3 (cœurs libretro), copié dans `emulatorjs/` (licence GPL-3.0).
- `sw.js` : fonctionnement hors ligne et en-têtes COOP/COEP sur `play.html` (nécessaires à la PSP).
- Jaquettes : [libretro-thumbnails](https://github.com/libretro-thumbnails), trouvées d'après le nom du fichier (noms No-Intro / Redump).
- Tester en local : `python3 -m http.server 8000` puis http://localhost:8000. Ajouter `?tv=1` pour simuler la TV.

Jeu de démo inclus : NES « Full Game » de Doug Fraker (licence MIT, `homebrew/nes/`), bouton « 🎁 Jeu de démo » dans la console NES.

Les jeux commerciaux ne sont pas fournis : utilisez les copies de vos propres jeux ou des jeux homebrew libres.
