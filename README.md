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
- **Importer des jeux** : ouvrir une console, puis « Importer des jeux » (app Fichiers : iCloud Drive, OneDrive, « Sur mon iPad »…).
- **Manette dans les menus** : A / ✕ choisir, B / ○ retour, X / □ options, Y / △ favori.
- **Menu pause en jeu** : appuyer ensemble sur **View + Menu** (Xbox) ou **Create + Options** (PS5), ou toucher ☰ en haut à gauche.
  On y trouve : Reprendre, Sauvegarder la partie, Charger la partie, Configurer les touches, Quitter le jeu.
- **Configurer les touches** : depuis le menu pause, ou dans la bibliothèque (X / □ sur un jeu → « Configurer les touches »).
  Réglage enregistré pour ce jeu seulement, ou pour toute la console.
- **Stick gauche** : sert de croix directionnelle sur les consoles sans joystick (tout sauf N64 et PSP).
- **BIOS** (PlayStation, Saturn) : facultatif, bouton « BIOS » dans la console concernée.
- **Afficher sur la TV** : bouton dans l'app, qui explique la recopie AirPlay vers la Samsung ; activer ensuite le **Mode TV**.

Formats conseillés pour la PlayStation et la Saturn : un fichier par jeu (`.chd`, `.pbp`, ou `.zip` contenant `.cue` + `.bin`).

## Technique
- Pages statiques : `index.html` (bibliothèque) et `play.html` (jeu).
- Émulation : [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) 4.2.3 (cœurs libretro), copié dans `emulatorjs/` (licence GPL-3.0).
- `sw.js` : fonctionnement hors ligne et en-têtes COOP/COEP sur `play.html` (nécessaires à la PSP).
- Jaquettes : [libretro-thumbnails](https://github.com/libretro-thumbnails), trouvées d'après le nom du fichier (noms No-Intro / Redump).
- Tester en local : `python3 -m http.server 8000` puis http://localhost:8000. Ajouter `?tv=1` pour simuler la TV.

Jeux de démo inclus (bouton « 🎁 Jeu de démo » dans la console concernée) :
- NES : « Full Game » de Doug Fraker, licence MIT ([source](https://github.com/nesdoug/26_Full_Game)).
- Game Boy Color : « µCity » d'Antonio Niño Díaz, licence GPL-3.0 ([source](https://codeberg.org/SkyLyrac/ucity)).
- GBA : « µCity Advance » d'Antonio Niño Díaz, code GPL-3.0, graphismes et sons CC-BY-NC-SA-4.0, musiques sous licence Mod Archive ([source](https://codeberg.org/SkyLyrac/ucity-advance)).

Les licences complètes sont dans `homebrew/`.

Les jeux commerciaux ne sont pas fournis : utilisez les copies de vos propres jeux ou des jeux homebrew libres.
