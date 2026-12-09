import { byId, isSamsungTV } from "./systems.js";
import * as db from "./db.js";
import { applyToEmulator, openControlsDialog, openMenu } from "./controls.js";
import { filesForGame, convertStoredZip, BIG } from "./gamefiles.js";
import { crc32, canUnzip, listZip, extractEntry } from "./unzip.js";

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
        if (plan.light) await lightenDisc(plan);
        for (let i = 0; i < plan.files.length; i++) {
          const f = plan.files[i];
          emu.textElem.innerText = plan.files.length > 1 ? `Chargement du jeu… ${i + 1} / ${plan.files.length}` : "Chargement du jeu…";
          if (plan.cueText && f.path === plan.boot) {
            FS.writeFile("/" + f.path, plan.cueText);
            continue;
          }
          const blob = await db.getFile(f.key);
          if (!blob) throw new Error("fichier manquant : " + f.path);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          console.log(`Fichier ${f.path} : ${bytes.length} octets` + (f.size ? ` (attendu ${f.size})` : ""));
          if (f.size && bytes.length !== f.size) throw new Error("taille incorrecte : " + f.path);
          // Vérification d'intégrité (jeux importés depuis la version 12 ; ignorée pour les très gros fichiers)
          if (typeof f.crc === "number" && bytes.length < 400 * 1024 * 1024) {
            const c = crc32(bytes);
            if (c !== f.crc) throw new Error(`contenu abîmé : ${f.path} (crc ${c.toString(16)} au lieu de ${f.crc.toString(16)})`);
          }
          const dir = f.path.split("/").slice(0, -1).join("/");
          if (dir) FS.mkdirTree("/" + dir);
          // Sans copie seulement pour les gros jeux (CD) : c'est là que la mémoire manque.
          FS.writeFile("/" + f.path, bytes, { canOwn: plan.total >= BIG });
        }
        emu.fileName = plan.boot;
        console.log("Démarrage sur " + plan.boot);
      })().catch((e) => {
        console.error(e);
        showMessage("Fichier du jeu abîmé ou introuvable.<br>Supprimez ce jeu puis réimportez-le.<br><small>" + escapeText(e.message) + "</small>");
        return new Promise(() => {}); // on n'essaie pas de démarrer
      });
    };
    return true;
  };
  whenEmulatorReady(patch);
}

// Mode « mémoire réduite » des gros CD PlayStation : on ne charge que les pistes de données,
// pas les pistes de musique (souvent les trois quarts du CD). Le jeu tourne, sans la musique du CD.
export const LIGHT_DISC = 300 * 1024 * 1024;
async function lightenDisc(plan) {
  const cueFile = plan.files.find((f) => f.path === plan.boot);
  const text = await (await db.getFile(cueFile.key)).text();
  const dir = plan.boot.split("/").slice(0, -1).join("/");
  // Découpe le .cue en blocs « FILE … » avec leurs pistes
  const blocks = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*FILE\s/i.test(line)) blocks.push({ lines: [line], file: (line.match(/FILE\s+"([^"]+)"/i) || [])[1], audio: true });
    else if (blocks.length) {
      blocks[blocks.length - 1].lines.push(line);
      if (/^\s*TRACK\s+\d+\s+(?!AUDIO)/i.test(line)) blocks[blocks.length - 1].audio = false;
    }
  }
  const keep = blocks.filter((b) => !b.audio);
  if (!keep.length || keep.length === blocks.length) return; // rien à alléger
  let n = 0;
  plan.cueText = keep.map((b) => b.lines.map((l) => l.replace(/^(\s*TRACK\s+)\d+/i, (m, a) => a + String(++n).padStart(2, "0"))).join("\n")).join("\n") + "\n";
  const wanted = new Set(keep.map((b) => (dir ? dir + "/" : "") + b.file));
  const before = plan.files.length;
  plan.files = plan.files.filter((f) => f.path === plan.boot || wanted.has(f.path));
  plan.skipped = before - plan.files.length;
  console.log(`Mémoire réduite : ${plan.skipped} pistes de musique non chargées`);
}

// Applique une modification à EmulatorJS dès que son code est chargé.
function whenEmulatorReady(patch) {
  if (!patch()) {
    const t = setInterval(() => patch() && clearInterval(t), 5);
  }
}

// Le BIOS doit porter son nom exact (ex. scph5501.bin) à côté du jeu, sinon l'émulateur ne le trouve pas
// et démarre sans (écran noir sur beaucoup de jeux). EmulatorJS lui donnait un nom aléatoire : on l'écrit nous-mêmes.
function installBiosLoader(blob, fileName) {
  whenEmulatorReady(() => {
    if (typeof EmulatorJS === "undefined") return false;
    EmulatorJS.prototype.downloadBios = async function () {
      try {
        // BIOS importé en .zip : on prend le plus gros fichier qu'il contient
        const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
        if (head[0] === 0x50 && head[1] === 0x4b && canUnzip()) {
          const entries = (await listZip(blob)) || [];
          const best = entries.sort((a, b) => b.size - a.size)[0];
          if (best) blob = await extractEntry(blob, best);
        }
        this.gameManager.FS.writeFile("/" + fileName, new Uint8Array(await blob.arrayBuffer()));
        console.log(`BIOS installé : /${fileName} (${blob.size} octets)`);
        this.config.biosUrl = fileName;
      } catch (e) {
        console.error("BIOS illisible", e);
      }
    };
    return true;
  });
}

const $ = (s) => document.querySelector(s);

// ---------- Son ----------
// Safari n'autorise le son qu'à la suite d'un toucher d'écran. Or l'émulateur crée son lecteur de son
// une dizaine de secondes après le toucher sur « Jouer » : Safari le laisse alors bloqué, et l'émulateur,
// qui attend que le son avance, se fige. On garde la liste des lecteurs de son pour les débloquer à chaque toucher.
// Parade : au premier toucher (« Jouer »), on prépare un lecteur de son autorisé, que l'on donne ensuite à l'émulateur.
const AUDIO = new Set();
const OrigAudio = window.AudioContext || window.webkitAudioContext;
let primedAudio = null;
function primeAudio() {
  if (primedAudio || !OrigAudio) return;
  try {
    primedAudio = new OrigAudio();
    primedAudio.resume().catch(() => {});
    // un son vide, joué pendant le toucher, finit de convaincre Safari
    const b = primedAudio.createBuffer(1, 1, 22050);
    const src = primedAudio.createBufferSource();
    src.buffer = b;
    src.connect(primedAudio.destination);
    src.start(0);
    AUDIO.add(primedAudio);
  } catch (e) {
    primedAudio = null;
  }
}
for (const name of ["AudioContext", "webkitAudioContext"]) {
  const Orig = window[name];
  if (typeof Orig !== "function" || Orig.__wrapped) continue;
  const Wrapped = class extends Orig {
    constructor(...args) {
      if (primedAudio && !primedAudio.__given && !(args[0] && args[0].sampleRate && args[0].sampleRate !== primedAudio.sampleRate)) {
        primedAudio.__given = true;
        return primedAudio;
      }
      super(...args);
      AUDIO.add(this);
    }
  };
  Wrapped.__wrapped = true;
  window[name] = Wrapped;
}
for (const ev of ["touchend", "pointerup", "click", "keydown"]) document.addEventListener(ev, primeAudio, true);

// L'émulateur ne doit pas attendre le son : sinon, son bloqué = jeu figé. (réglage RetroArch audio_sync)
function installNoAudioWait() {
  whenEmulatorReady(() => {
    if (typeof window.EJS_GameManager !== "function") return false;
    const orig = window.EJS_GameManager.prototype.getRetroArchCfg;
    if (orig.__patched) return true;
    const patched = function () {
      return orig.call(this) + "audio_sync = false\n";
    };
    patched.__patched = true;
    window.EJS_GameManager.prototype.getRetroArchCfg = patched;
    return true;
  });
}
const audioBlocked = () => [...AUDIO].some((c) => c.state !== "running" && c.state !== "closed");
function unlockAudio() {
  for (const c of AUDIO) if (c.state !== "running" && c.state !== "closed") c.resume().catch(() => {});
}
for (const ev of ["touchend", "pointerup", "click", "keydown"]) document.addEventListener(ev, unlockAudio, true);
const escapeText = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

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

// Choix musique du CD / mémoire réduite, pour les gros CD PlayStation
function discToggle() {
  const plan = current.plan;
  if (!plan || current.system.id !== "psx" || plan.total < LIGHT_DISC) return [];
  return plan.skipped
    ? [{ label: "🎵 Relancer avec la musique du CD (plus de mémoire)", action: "fullDisc" }]
    : [{ label: "🪶 Relancer sans la musique du CD (moins de mémoire)", action: "lightDisc" }];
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
      ...discToggle(),
      { label: "🔧 Infos techniques", action: "info" },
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
    if (choice === "info") await showTechInfo(emu);
    if (choice === "fullDisc" || choice === "lightDisc") {
      const key = "fullDisc:" + current.game.id;
      if (choice === "fullDisc") localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
      flashHint("Sauvegarde et redémarrage du jeu…");
      try { emu.gameManager.saveSaveFiles(); } catch (e) {}
      setTimeout(() => location.reload(), 600);
      return;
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

function biosStatus(emu) {
  if (!current.system.bios) return "inutile";
  try {
    return `oui (${current.system.bios.file}, ${Math.round(emu.gameManager.FS.stat("/" + current.system.bios.file).size / 1024)} Ko)`;
  } catch (e) {
    return "non";
  }
}

// Vérifie un CD : fichiers cités par le .cue présents, et données PlayStation lisibles au début de la piste 1.
function checkDisc(FS, boot) {
  if (!/\.cue$/i.test(boot || "")) return [];
  const out = [];
  const cue = FS.readFile("/" + boot, { encoding: "utf8" });
  const refs = [...cue.matchAll(/FILE\s+"([^"]+)"/gi)].map((m) => m[1]);
  const missing = refs.filter((r) => !FS.analyzePath("/" + r).exists);
  const mode = (cue.match(/TRACK\s+0?1\s+(\S+)/i) || [])[1] || "?";
  out.push(`CD : ${refs.length} fichiers cités dans le .cue, ${missing.length} introuvable(s) · piste 1 : ${mode}`);
  for (const m of missing.slice(0, 3)) out.push(`  ✗ manque : ${m}`);
  if (refs[0] && !missing.includes(refs[0])) {
    const st = FS.open("/" + refs[0], "r");
    const buf = new Uint8Array(40000);
    FS.read(st, buf, 0, buf.length, 0);
    FS.close(st);
    const text = String.fromCharCode(...buf.subarray(16 * 2352, 16 * 2352 + 64));
    const sync = buf[0] === 0 && buf[1] === 0xff && buf[11] === 0;
    out.push(`Piste 1 : ${text.includes("CD001") ? "données PlayStation OK" : "données NON reconnues"} · en-tête ${sync ? "OK" : "absent"}`);
  }
  return out;
}

async function showTechInfo(emu) {
  const fmt = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + " Mo" : Math.round(n / 1e3) + " Ko");
  const lines = [];
  lines.push(`Version ${(await import("./version.js")).VERSION} · cœur ${current.system.core} · ${navigator.userAgent.match(/OS [\d_]+/) || ""}`);
  lines.push(`Démarré : ${emu.started ? "oui" : "non"} · en pause : ${emu.paused ? "oui" : "non"} · BIOS : ${biosStatus(emu)}`);
  let f1 = 0;
  try { f1 = emu.gameManager.getFrameNum(); } catch (e) {}
  if (!emu.paused) emu.togglePlaying();
  emu.togglePlaying(); // relance 1 s pour mesurer
  await new Promise((r) => setTimeout(r, 1000));
  let f2 = 0;
  try { f2 = emu.gameManager.getFrameNum(); } catch (e) {}
  emu.togglePlaying();
  lines.push(`Images par seconde : ${f2 - f1} (compteur ${f2}) · relances automatiques : ${kicks}`);
  lines.push(`Son : ${[...AUDIO].map((c) => c.state).join(", ") || "aucun lecteur"}`);
  lines.push(`Fichier de démarrage : ${emu.fileName}`);
  const plan = current.plan;
  if (plan && plan.skipped) lines.push(`Mode mémoire réduite : ${plan.skipped} pistes de musique non chargées`);
  const FS = emu.gameManager.FS;
  try {
    lines.push(...checkDisc(FS, emu.fileName));
  } catch (e) {
    lines.push("Vérification du CD impossible : " + e.message);
  }
  try {
    const files = FS.readdir("/").filter((n) => n !== "." && n !== ".." && !FS.isDir(FS.stat("/" + n).mode));
    const shown = files.length > 8 ? files.filter((n) => !/\(Track \d+\)/i.test(n) || /\(Track 0?[12]\)/i.test(n)) : files;
    for (const name of shown) lines.push(`  · ${name} — ${fmt(FS.stat("/" + name).size)}`);
    if (shown.length < files.length) lines.push(`  · … et ${files.length - shown.length} autres pistes`);
  } catch (e) {
    lines.push("Fichiers : illisibles (" + e.message + ")");
  }
  if (current.game.parts) lines.push(`Fichiers importés : ${current.game.parts.length}, ${fmt(current.game.size)} au total`);
  else lines.push(`Importé tel quel : ${current.game.fileName} (${fmt(current.game.size)})`);
  await openMenu("Infos techniques", [{ label: "Fermer", action: "close" }], "Prenez une photo de cet écran.\n\n" + lines.join("\n"));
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
  if (params.get("coi") !== "1") {
    // Le service worker n'isole la page que si l'adresse le demande
    const u = new URL(location.href);
    u.searchParams.set("coi", "1");
    location.replace(u.href);
    return new Promise(() => {});
  }
  await navigator.serviceWorker.register("sw.js");
  await navigator.serviceWorker.ready;
  if (!sessionStorage.getItem("coiReload")) {
    sessionStorage.setItem("coiReload", "1");
    location.reload();
    return new Promise(() => {});
  }
  return false;
}

// Sur iPad, la boucle de l'émulateur s'arrête parfois juste après le démarrage (le jeu semble « en pause »).
// Si l'image n'avance plus alors que le jeu n'est pas en pause, on la relance (pause puis reprise).
let kicks = 0;
function startWatchdog(emu) {
  let last = -1;
  // Son bloqué : on demande un toucher d'écran (la manette ne suffit pas pour Safari)
  const tap = document.createElement("div");
  tap.id = "tap-to-play";
  tap.hidden = true;
  tap.innerHTML = "🔇 Touchez l'écran pour activer le son";
  tap.style.cssText = "position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:3000;" +
    "display:flex;padding:12px 22px;border-radius:999px;background:rgba(20,22,30,.85);color:#fff;font:600 18px system-ui,sans-serif;";
  tap.style.display = "none";
  document.body.appendChild(tap);
  const release = () => {
    unlockAudio();
    tap.hidden = true;
    tap.style.display = "none";
    if (emu.started && !emu.paused) {
      emu.togglePlaying(true);
      emu.togglePlaying(true);
    }
  };
  tap.addEventListener("touchend", (e) => { e.preventDefault(); release(); });
  tap.addEventListener("click", release);
  setInterval(() => {
    const blocked = audioBlocked() && !menuOpen && !window.__overlayOpen && !document.hidden;
    if (blocked && tap.hidden) {
      tap.hidden = false;
      tap.style.display = "flex";
    } else if (!blocked && !tap.hidden) {
      tap.hidden = true;
      tap.style.display = "none";
    }
  }, 500);
  setInterval(() => {
    if (emu.paused || menuOpen || window.__overlayOpen || document.hidden) {
      last = -1;
      return;
    }
    let n;
    try { n = emu.gameManager.getFrameNum(); } catch (e) { return; }
    if (n === last) {
      emu.togglePlaying(true);
      emu.togglePlaying(true);
      kicks++;
      console.log("Boucle de l'émulateur relancée (" + kicks + ")");
    }
    last = n;
  }, 1000);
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
  if (!game.parts && /\.zip$/i.test(game.fileName) && game.size >= BIG) {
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
    plan.light = system.id === "psx" && /\.cue$/i.test(plan.boot) && plan.total >= LIGHT_DISC && localStorage.getItem("fullDisc:" + game.id) !== "1";
    current.plan = plan;
    installDirectLoader(plan);
    gameUrl = "blob:console-salon"; // non utilisé : le chargement est fait par installDirectLoader
  } else {
    const file = await db.getFile(id);
    if (!file) return showMessage("Le fichier du jeu est introuvable sur cet appareil. Réimportez-le.");
    gameUrl = URL.createObjectURL(file);
  }
  const bios = system.bios ? await db.getBios(system.id) : null;
  if (bios) installBiosLoader(bios.blob, system.bios.file);
  installNoAudioWait();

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
    EJS_biosUrl: "", // écrit par installBiosLoader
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
      startWatchdog(emu);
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
