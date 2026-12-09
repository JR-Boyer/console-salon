import { byId, isSamsungTV } from "./systems.js";
import * as db from "./db.js";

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
    if (p && p.connected) return /dualsense|dualshock|playstation|054c|wireless controller/i.test(p.id) ? "ps" : "xbox";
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

// Surveille la manette : A pour démarrer, View + Menu maintenus 1 s pour quitter.
function watchPad() {
  let comboSince = 0;
  let prevA = false;
  const tick = (now) => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected);
    if (pad) {
      const pressed = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      const emu = window.EJS_emulator;
      // Bouton A / Croix : lance la partie si l'écran « Démarrer » est affiché.
      const a = pressed(0);
      if (a && !prevA && emu && !emu.started) {
        const start = document.querySelector(".ejs_start_button");
        if (start) start.click();
      }
      prevA = a;
      if (pressed(8) && pressed(9)) {
        if (!comboSince) {
          comboSince = now;
          flashHint("Continuez à maintenir pour quitter…", 1200);
        } else if (now - comboSince > 1000) {
          comboSince = Infinity;
          flashHint("Sauvegarde et retour au menu…");
          exitGame();
          return;
        }
      } else {
        comboSince = 0;
      }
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

  const file = await db.getFile(id);
  if (!file) return showMessage("Le fichier du jeu est introuvable sur cet appareil. Réimportez-le.");
  const bios = system.bios ? await db.getBios(system.id) : null;

  game.lastPlayed = Date.now();
  db.updateGame(game);

  const hideTouch = tvMode() || !!padKind();

  Object.assign(window, {
    EJS_player: "#game",
    EJS_core: system.core,
    EJS_pathtodata: "emulatorjs/data/",
    EJS_DEBUG_XX: true, // fichiers non minifiés, servis depuis ce site
    EJS_gameUrl: URL.createObjectURL(file),
    EJS_gameName: game.fileName, // garde l'extension : certains cœurs en ont besoin (.cue, .chd…)
    EJS_gameID: game.id,
    EJS_biosUrl: bios ? URL.createObjectURL(new File([bios.blob], system.bios.file)) : "",
    EJS_threads: !!system.threads,
    EJS_color: system.color,
    EJS_backgroundColor: "#000",
    EJS_startOnLoaded: false,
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
      const k = padKind();
      const combo = k === "ps" ? "Create + Options" : "View + Menu";
      flashHint(k ? `Pour revenir au menu : maintenez ${combo}` : "Pour revenir au menu : bouton « Quitter » de la barre du bas");
    });
  }, 100);

  watchPad();
}

main().catch((e) => {
  console.error(e);
  showMessage("Une erreur empêche le lancement du jeu.<br><small>" + String(e.message || e) + "</small>");
});
