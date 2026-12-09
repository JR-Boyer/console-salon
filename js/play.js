import { byId, isSamsungTV } from "./systems.js";
import * as db from "./db.js";
import { applyToEmulator, openControlsDialog, openMenu } from "./controls.js";
import { filesForGame, convertStoredZip } from "./gamefiles.js";

// Remplace le chargement du jeu d'EmulatorJS : chaque fichier est lu depuis l'iPad et confié
// directement à l'émulateur (« canOwn » : sans copie), au lieu de charger une archive entière,
// la décompresser puis la recopier. Un jeu sur CD occupe ainsi environ une fois sa taille en mémoire, au lieu de trois.
function installDirectLoader(plan) {
  const patch = () => {
    if (typeof EmulatorJS === "undefined") return false;
    EmulatorJS.prototype.downloadRom = function () {
      const emu = this;
      return (async () => {
        const FS = emu.gameManager.FS;
        for (let i = 0; i < plan.files.length; i++) {
          const f = plan.files[i];
          emu.textElem.innerText = plan.files.length > 1 ? `Chargement du jeu… ${i + 1} / ${plan.files.length}` : "Chargement du jeu…";
          const blob = await db.getFile(f.key);
          if (!blob) throw new Error("fichier manquant : " + f.path);
          const dir = f.path.split("/").slice(0, -1).join("/");
          if (dir) FS.mkdirTree("/" + dir);
          FS.writeFile("/" + f.path, new Uint8Array(await blob.arrayBuffer()), { canOwn: true });
        }
        emu.fileName = plan.boot;
      })().catch((e) => {
        console.error(e);
        emu.startGameError("Fichier du jeu introuvable ou illisible : réimportez-le.");
        return new Promise(() => {}); // on n'essaie pas de démarrer
      });
    };
    return true;
  };
  if (!patch()) {
    const t = setInterval(() => patch() && clearInterval(t), 5);
  }
}

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const id = params.get("id");

function showMessage(html, withBack = true) {
  const m = $("#msg");
  m.hidden = false;
  m.innerHTML = `<div>${html}${withBack ? '<br><button id="back">Retour aux jeux</button>' : ""}</div>`;
  const b = $("#back");
  if (b) b.onclick = goBack;
}

let leaving = false;
function goBack() {
  if (leaving) return;
  leaving = true;
  location.href = "index.html";
}

// Quitter proprement : EmulatorJS enregistre la sauvegarde du jeu puis on revient au menu.
function exitGame() {
  const emu = window.EJS_emulator;
  if (emu && emu.started) {
    try { emu.callEvent("exit"); } catch (e) { console.warn(e); }
    setTimeout(goBack, 900);
  } else {
    goBack();
  }
}

function tvMode() {
  return isSamsungTV() || localStorage.getItem("tvMode") === "1";
}

function padKind() {
  for (const p of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (p && p.connected) return !/xbox|045e/i.test(p.id) && /dualsense|dualshock|playstation|054c/i.test(p.id) ? "ps" : "xbox";
  }
  return null;
}

function flashHint(text, ms = 4500) {
  const h = $("#exit-hint");
  h.textContent = text;
  h.classList.remove("hide");
  clearTimeout(flashHint.t);
  flashHint.t = setTimeout(() => h.classList.add("hide"), ms);
}

// Consoles sans joystick analogique : le stick gauche y sert de croix directionnelle.
const STICK_AS_DPAD = new Set(["nes", "sms", "md", "snes", "gb", "gba", "saturn", "psx"]);
// Index EmulatorJS des directions : 4 haut, 5 bas, 6 gauche, 7 droite.
const DIRS = [[4, (x, y) => y < -0.5], [5, (x, y) => y > 0.5], [6, (x, y) => x < -0.5], [7, (x, y) => x > 0.5]];

// ---------- Menu de pause ----------
let current = null; // { game, system }
let menuOpen = false;

function stateName(emu) {
  return emu.getBaseFileName() + ".state";
}

async function openPauseMenu() {
  const emu = window.EJS_emulator;
  if (menuOpen || !emu || !emu.started || !current) return;
  menuOpen = true;
  const wasPaused = emu.paused;
  if (!wasPaused) emu.togglePlaying();
  // Relâche toutes les touches du joueur 1, pour qu'aucune ne reste « bloquée » pendant la pause.
  for (let i = 0; i < 16; i++) emu.gameManager.simulateInput(0, i, 0);
  try {
    const choice = await openMenu("Pause", [
      { label: "▶ Reprendre", action: "resume" },
      { label: "💾 Sauvegarder la partie", action: "save" },
      { label: "📂 Charger la partie sauvegardée", action: "load" },
      { label: "🎮 Configurer les touches", action: "controls" },
      { label: "⏏ Quitter le jeu", action: "quit", danger: true },
    ], current.game.name);
    if (choice === "quit") {
      flashHint("Sauvegarde et retour au menu…");
      exitGame();
      return;
    }
    if (choice === "save") {
      try {
        await emu.storage.states.put(stateName(emu), emu.gameManager.getState());
        flashHint("Partie sauvegardée ✓", 2500);
      } catch (e) {
        console.error(e);
        flashHint("La sauvegarde a échoué.", 3500);
      }
    }
    if (choice === "load") {
      const st = await emu.storage.states.get(stateName(emu));
      if (st) {
        emu.gameManager.loadState(st);
        flashHint("Partie chargée ✓", 2500);
      } else {
        flashHint("Aucune partie sauvegardée pour ce jeu.", 3500);
      }
    }
    if (choice === "controls") {
      const saved = await openControlsDialog({ game: current.game, systemName: current.system.name });
      if (saved) {
        applyToEmulator(emu, current.game);
        flashHint("Touches enregistrées ✓", 2500);
      }
    }
  } finally {
    menuOpen = false;
    if (!wasPaused && emu.paused) emu.togglePlaying();
  }
}

// Surveille la manette : A pour démarrer, View + Menu pour le menu de pause,
// attribution au joueur 1, stick gauche = croix directionnelle.
function watchPad(systemId) {
  let comboPrev = false;
  let prevA = false;
  const stickState = { 4: false, 5: false, 6: false, 7: false };
  const tick = (now) => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected);
    if (pad && !window.__overlayOpen) {
      const pressed = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      const emu = window.EJS_emulator;
      // Bouton A / Croix : lance la partie si l'écran « Démarrer » est affiché.
      const a = pressed(0);
      if (a && !prevA && emu && !emu.started) {
        const start = document.querySelector(".ejs_start_button");
        if (start) start.click();
      }
      prevA = a;

      if (emu && emu.started && emu.gamepad && Array.isArray(emu.gamepadSelection)) {
        // Si l'émulateur n'a attribué aucune manette au joueur 1, on lui donne la première.
        const known = emu.gamepad.gamepads.find((g) => g && g.index === pad.index);
        if (known && !emu.gamepadSelection[0]) {
          const key = known.id + "_" + known.index;
          if (!emu.gamepadSelection.includes(key)) {
            emu.gamepadSelection[0] = key;
            try { emu.updateGamepadLabels(); } catch (e) {}
          }
        }
        // Stick gauche -> croix directionnelle (sauf N64 / PSP, qui ont un vrai joystick).
        if (STICK_AS_DPAD.has(systemId) && !emu.isPopupOpen() && emu.settingsMenu.style.display === "none") {
          const x = pad.axes[0] || 0;
          const y = pad.axes[1] || 0;
          for (const [idx, test] of DIRS) {
            const on = test(x, y);
            if (on !== stickState[idx]) {
              stickState[idx] = on;
              // On ne relâche pas une direction tenue en même temps sur la croix.
              const dpadHeld = pressed(idx + 8);
              if (on || !dpadHeld) emu.gameManager.simulateInput(0, idx, on ? 1 : 0);
            }
          }
        }
      }

      const combo = pressed(8) && pressed(9);
      if (combo && !comboPrev) openPauseMenu();
      comboPrev = combo;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function ensureIsolation() {
  // La PSP a besoin de SharedArrayBuffer, donc d'une page « isolée ».
  // Le service worker ajoute les en-têtes nécessaires ; s'il ne contrôlait pas encore la page, on recharge une fois.
  if (window.crossOriginIsolated) return true;
  if (!("serviceWorker" in navigator)) return false;
  await navigator.serviceWorker.register("sw.js");
  await navigator.serviceWorker.ready;
  if (!sessionStorage.getItem("coiReload")) {
    sessionStorage.setItem("coiReload", "1");
    location.reload();
    return new Promise(() => {});
  }
  return false;
}

async function main() {
  if (!id) return goBack();
  const game = await db.getGame(id);
  if (!game) return showMessage("Ce jeu n'est plus dans la bibliothèque.");
  const system = byId[game.system];
  current = { game, system };
  document.body.classList.toggle("tv", tvMode());
  document.title = `${game.name} – Console Salon`;

  if (isSamsungTV() && !system.tv) return showMessage(`La ${system.name} est réservée à l'iPad.`);

  if (system.threads) {
    const ok = await ensureIsolation();
    sessionStorage.removeItem("coiReload");
    if (!ok) {
      return showMessage(
        `Ce navigateur ne permet pas de lancer la ${system.name} ici.<br>` +
          `<small>Ouvrez Console Salon depuis l'icône de l'écran d'accueil, ou utilisez l'app PPSSPP de l'App Store.</small>`
      );
    }
  }

  // Jeu en .zip importé avant la version 11 : on range ses fichiers séparément (une seule fois),
  // puis on recharge la page pour démarrer avec une mémoire propre.
  if (!game.parts && /\.zip$/i.test(game.fileName)) {
    showMessage("Préparation du jeu (une seule fois)…", false);
    try {
      const done = await convertStoredZip(game, system, (n, total) =>
        showMessage(`Préparation du jeu (une seule fois)… fichier ${n} sur ${total}`, false));
      if (done) {
        location.reload();
        return;
      }
    } catch (e) {
      console.error(e);
    }
    $("#msg").hidden = true;
  }

  const plan = filesForGame(game, system);
  let gameUrl;
  if (plan) {
    if (!plan.boot) return showMessage("Aucun fichier de jeu reconnu pour cette console dans ce que vous avez importé.");
    installDirectLoader(plan);
    gameUrl = "blob:console-salon"; // non utilisé : le chargement est fait par installDirectLoader
  } else {
    const file = await db.getFile(id);
    if (!file) return showMessage("Le fichier du jeu est introuvable sur cet appareil. Réimportez-le.");
    gameUrl = URL.createObjectURL(file);
  }
  const bios = system.bios ? await db.getBios(system.id) : null;

  game.lastPlayed = Date.now();
  db.updateGame(game);

  const hideTouch = tvMode() || !!padKind();

  Object.assign(window, {
    EJS_player: "#game",
    EJS_core: system.core,
    EJS_pathtodata: "emulatorjs/data/",
    EJS_DEBUG_XX: true, // fichiers non minifiés, servis depuis ce site
    EJS_gameUrl: gameUrl,
    EJS_gameName: game.fileName, // garde l'extension : certains cœurs en ont besoin (.cue, .chd…)
    EJS_gameID: game.id,
    EJS_biosUrl: bios ? URL.createObjectURL(new File([bios.blob], system.bios.file)) : "",
    EJS_threads: !!system.threads,
    EJS_color: system.color,
    EJS_backgroundColor: "#000",
    EJS_startOnLoaded: false,
    EJS_alignStartButton: "center",
    EJS_startButtonName: "▶ Jouer",
    EJS_disableDatabases: false,
    EJS_Buttons: { netplay: false, cacheManager: false },
    EJS_defaultOptions: {
      "save-save-interval": "30", // sauvegarde du jeu toutes les 30 s
      "virtual-gamepad": hideTouch ? "disabled" : "enabled",
    },
  });

  // Sur iPad, quand on quitte l'app, on enregistre.
  document.addEventListener("visibilitychange", () => {
    const emu = window.EJS_emulator;
    if (document.hidden && emu && emu.started) {
      try { emu.gameManager.saveSaveFiles(); } catch (e) {}
    }
  });

  const script = document.createElement("script");
  script.src = "emulatorjs/data/loader.js";
  document.body.appendChild(script);

  // Attache les évènements dès que l'émulateur existe.
  const wait = setInterval(() => {
    const emu = window.EJS_emulator;
    if (!emu || !emu.on) return;
    clearInterval(wait);
    emu.on("exit", () => setTimeout(goBack, 900));
    emu.on("start", () => {
      $("#start-help").hidden = true;
      applyToEmulator(emu, game);
      setTimeout(() => applyToEmulator(emu, game), 300);
      $("#pause-btn").hidden = false;
      const k = padKind();
      const combo = k === "ps" ? "Create + Options" : "View + Menu";
      flashHint(k ? `Menu pause (sauvegarder, touches, quitter) : ${combo}` : "Menu pause : bouton ☰ en haut à gauche");
    });
  }, 100);

  // Titre du jeu et aide au-dessus du bouton « Jouer »
  const help = $("#start-help");
  help.textContent = `${game.name} · ${system.name}` + (padKind() ? " — appuyez sur A pour jouer" : " — touchez « Jouer »");
  help.hidden = false;
  $("#pause-btn").onclick = openPauseMenu;
  watchPad(system.id);
}

main().catch((e) => {
  console.error(e);
  showMessage("Une erreur empêche le lancement du jeu.<br><small>" + String(e.message || e) + "</small>");
});
