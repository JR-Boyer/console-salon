import { SYSTEMS, byId, visibleSystems, isSamsungTV, coverUrls } from "./systems.js";
import * as db from "./db.js";
import * as nav from "./gamepad-nav.js";
import { openControlsDialog, hasCustom } from "./controls.js";
import { VERSION } from "./version.js";
import { importFile } from "./gamefiles.js";
import { coverFor } from "./covers.js";

const $ = (sel) => document.querySelector(sel);
const state = { screen: "home", system: null, dialog: null, padKind: null };

// ---------- Mode TV ----------
function tvMode() {
  return isSamsungTV() || localStorage.getItem("tvMode") === "1";
}
function applyTvMode() {
  document.body.classList.toggle("tv", tvMode());
  $("#btn-tvmode").textContent = `Mode TV : ${tvMode() ? "oui" : "non"}`;
  $("#btn-tvmode").hidden = isSamsungTV();
  $("#btn-airplay").hidden = isSamsungTV();
  $("#btn-diag").hidden = !isSamsungTV();
}
function setTvMode(on) {
  localStorage.setItem("tvMode", on ? "1" : "0");
  applyTvMode();
  toast(on ? "Mode TV activé : grand affichage, sans commandes tactiles en jeu." : "Mode TV désactivé.");
}

// ---------- Petits utilitaires ----------
let toastTimer;
function toast(msg, ms = 2800, isError = false) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.toggle("error", isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}
const fmtSize = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + " Go" : n > 1e6 ? (n / 1e6).toFixed(1) + " Mo" : Math.max(1, Math.round(n / 1e3)) + " Ko");
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function glyphs() {
  return state.padKind === "ps"
    ? { ok: "✕", back: "○", action: "□", fav: "△" }
    : { ok: "A", back: "B", action: "X", fav: "Y" };
}
function renderHints() {
  const g = glyphs();
  const hints = [[g.ok, "Choisir"]];
  if (state.screen === "system" || state.dialog) hints.push([g.back, "Retour"]);
  if (state.screen === "system" && !state.dialog) hints.push([g.action, "Options"], [g.fav, "Favori"]);
  $("#hints").innerHTML = `<span class="version">Version ${VERSION}</span>` +
    hints.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join("");
}

// ---------- Jaquettes ----------
// En attendant (ou à défaut de) jaquette : une couverture dessinée aux couleurs de la console.
function fillCover(cover, system, game) {
  coverFor(system, game).then((url) => {
    if (!url) return;
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.onload = () => cover.classList.add("has-cover");
    img.onerror = () => img.remove();
    img.src = url;
    cover.appendChild(img);
  });
}

function gameCard(game) {
  const system = byId[game.system];
  const b = document.createElement("button");
  b.className = "card game";
  b.dataset.nav = "";
  b.dataset.id = game.id;
  b.style.setProperty("--c", system.color);
  b.innerHTML = `<div class="cover"><div class="ph"><img class="ph-art" src="images/consoles/${system.id}.svg" alt=""><span class="ph-title">${esc(game.name)}</span><span class="ph-sys">${esc(system.name)}</span></div></div>
    <div class="label">${game.fav ? '<span class="star">★</span>' : ""}${esc(game.name)}<span class="label-sys">${esc(system.name)}</span></div>`;
  fillCover(b.querySelector(".cover"), system, game);
  b.addEventListener("click", () => play(game));
  b.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openGameDialog(game);
  });
  // Appui long (tactile) = options
  let t;
  b.addEventListener("touchstart", () => (t = setTimeout(() => openGameDialog(game), 600)), { passive: true });
  ["touchend", "touchmove", "touchcancel"].forEach((ev) => b.addEventListener(ev, () => clearTimeout(t), { passive: true }));
  return b;
}

$("#toast").addEventListener("click", () => ($("#toast").hidden = true));

// ---------- Écrans ----------
async function showHome(focusId) {
  state.screen = "home";
  state.system = null;
  $("#screen-home").hidden = false;
  $("#screen-system").hidden = true;
  const games = await db.allGames();
  const counts = {};
  games.forEach((g) => (counts[g.system] = (counts[g.system] || 0) + 1));

  const grid = $("#systems");
  grid.innerHTML = "";
  for (const s of visibleSystems()) {
    const b = document.createElement("button");
    b.className = "card system";
    b.dataset.nav = "";
    b.dataset.system = s.id;
    b.style.setProperty("--c", s.color);
    const n = counts[s.id] || 0;
    b.innerHTML = `<div class="sys-art"><img src="images/consoles/${s.id}.svg" alt=""></div>
      <div class="sys-info">
        <div class="sys-maker">${s.maker} · ${s.year}</div>
        <div class="sys-name">${s.name}</div>
      </div>
      <span class="sys-count">${n === 0 ? "Aucun jeu" : n === 1 ? "1 jeu" : n + " jeux"}</span>
      ${s.tv ? "" : '<span class="badge">iPad</span>'}`;
    b.addEventListener("click", () => showSystem(s.id));
    grid.appendChild(b);
  }

  const total = games.filter((g) => visibleSystems().some((s) => s.id === g.system)).length;
  $("#hero-stats").textContent = `${visibleSystems().length} consoles · ${total === 0 ? "aucun jeu importé pour l'instant" : total === 1 ? "1 jeu dans votre bibliothèque" : total + " jeux dans votre bibliothèque"}`;
  const visible = new Set(visibleSystems().map((s) => s.id));
  const recent = games.filter((g) => g.lastPlayed && visible.has(g.system)).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 8);
  $("#recent-block").hidden = recent.length === 0;
  const row = $("#recent");
  row.innerHTML = "";
  recent.forEach((g) => row.appendChild(gameCard(g)));

  renderHints();
  const target = (focusId && grid.querySelector(`[data-system="${focusId}"]`)) || row.firstChild || grid.firstChild;
  target && target.focus({ preventScroll: true });
}

async function showSystem(id, focusGameId) {
  const s = byId[id];
  state.screen = "system";
  state.system = s;
  $("#screen-home").hidden = true;
  $("#screen-system").hidden = false;
  $("#system-name").textContent = s.name;
  $("#system-maker").textContent = `${s.maker} · ${s.year}${s.tv ? "" : " · iPad uniquement"}`;
  $("#system-blurb").textContent = s.blurb || "";
  $("#system-art").src = `images/consoles/${s.id}.svg`;
  $("#system-banner").style.setProperty("--c", s.color);
  $("#system-tip").hidden = !s.tip;
  $("#system-tip").textContent = s.tip || "";
  $("#btn-bios").hidden = !s.bios;
  $("#btn-demo").hidden = !s.demos;
  if (s.bios) {
    const bios = await db.getBios(s.id);
    $("#btn-bios").textContent = bios ? "BIOS ✓" : "BIOS";
  }
  const games = (await db.listGames(id)).sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name, "fr"));
  const grid = $("#games");
  grid.innerHTML = "";
  games.forEach((g) => grid.appendChild(gameCard(g)));
  $("#empty").hidden = games.length > 0;
  $("#games-title").textContent = games.length ? `Vos jeux (${games.length})` : "Vos jeux";
  renderHints();
  const target = (focusGameId && grid.querySelector(`[data-id="${CSS.escape(focusGameId)}"]`)) || grid.firstChild || $("#btn-import");
  target.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

// ---------- Import ----------
$("#btn-import").addEventListener("click", () => $("#file-games").click());
$("#file-games").addEventListener("change", async (e) => {
  const s = state.system;
  const files = [...e.target.files];
  e.target.value = "";
  if (!s || !files.length) return;
  let ok = 0;
  const refused = [];
  const added = [];
  const reasons = [];
  let lonelyCue = false;
  for (const f of files) {
    const ext = (f.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
    if (s.unsupported && s.unsupported[ext]) {
      reasons.push(`${f.name} : ${s.unsupported[ext]}`);
      continue;
    }
    if (!s.ext.includes(ext)) {
      refused.push(f.name);
      continue;
    }
    if (ext === ".cue") lonelyCue = true;
    try {
      toast(`Import de ${f.name}…`, 600000);
      const game = await importFile(s, f, (done, total) => {
        if (total > 1) toast(`Préparation de ${f.name}… fichier ${done} sur ${total}`, 600000);
      });
      added.push(game.id);
      ok++;
    } catch (err) {
      console.error(err);
      const full = err && (err.name === "QuotaExceededError" || /quota/i.test(err.message || ""));
      reasons.push(`${f.name} : ${full ? "plus assez de place sur l'iPad pour ce jeu" : "erreur d'enregistrement (" + (err && err.message || err) + ")"}`);
    }
  }
  db.askPersistence();
  await showSystem(s.id, added[0]);
  highlightNew(added);
  let msg = ok ? `${ok} jeu${ok > 1 ? "x" : ""} ajouté${ok > 1 ? "s" : ""}.` : "Aucun jeu ajouté.";
  if (refused.length) msg += `\nFormat non reconnu : ${refused.slice(0, 3).join(", ")}${refused.length > 3 ? "…" : ""}\nFormats acceptés : ${s.ext.join(" ")}`;
  if (reasons.length) msg += "\n" + reasons.slice(0, 3).join("\n");
  if (lonelyCue) msg += "\nAttention : un .cue a besoin de ses .bin. Mettez-les ensemble dans un .zip et importez le .zip.";
  const problem = refused.length || reasons.length || lonelyCue;
  toast(msg, problem ? 12000 : 4000, ok === 0);
});

// Met en évidence les jeux qui viennent d'être ajoutés et les fait apparaître à l'écran.
function highlightNew(ids) {
  // Après le sélecteur de fichiers, iOS laisse parfois la page décalée : on revient en haut.
  window.scrollTo(0, 0);
  let first = null;
  for (const id of ids) {
    const card = document.querySelector(`.card.game[data-id="${CSS.escape(id)}"]`);
    if (!card) continue;
    card.classList.add("new");
    if (!first) first = card;
  }
  if (first) {
    first.focus({ preventScroll: true });
    setTimeout(() => first.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  }
}

// ---------- Jeux de démo (homebrew libres fournis avec l'app) ----------
$("#btn-demo").addEventListener("click", async () => {
  const s = state.system;
  let ok = 0;
  for (const demo of s.demos || []) {
    try {
      const res = await fetch(demo.path);
      if (!res.ok) throw new Error(res.status);
      const blob = await res.blob();
      await db.addGame(s.id, new File([blob], demo.file));
      ok++;
    } catch (err) {
      console.error(err);
    }
  }
  await showSystem(s.id);
  toast(ok ? "Jeu de démo ajouté." : "Impossible de charger le jeu de démo.");
});

// ---------- BIOS ----------
$("#btn-bios").addEventListener("click", async () => {
  const s = state.system;
  const bios = await db.getBios(s.id);
  $("#dlg-bios-text").textContent = bios ? `BIOS installé : ${bios.name}` : `Aucun BIOS installé. Fichier attendu : ${s.bios.file}`;
  $("#dlg-bios [data-act=remove]").hidden = !bios;
  openDialog("#dlg-bios");
});
$("#dlg-bios [data-act=pick]").addEventListener("click", () => $("#file-bios").click());
$("#dlg-bios [data-act=remove]").addEventListener("click", async () => {
  await db.deleteBios(state.system.id);
  closeDialog();
  toast("BIOS retiré.");
  showSystem(state.system.id);
});
$("#file-bios").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  await db.setBios(state.system.id, f);
  closeDialog();
  toast(`BIOS enregistré : ${f.name}`);
  showSystem(state.system.id);
});

// ---------- Fenêtres ----------
function openDialog(sel) {
  const d = $(sel);
  state.dialog = d;
  d.showModal();
  const first = d.querySelector("[data-nav]:not([hidden])");
  first && first.focus();
  renderHints();
}
function closeDialog() {
  if (!state.dialog) return;
  const d = state.dialog;
  state.dialog = null;
  d.close();
  renderHints();
}
document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("close", () => {
    if (state.dialog === d) state.dialog = null;
    renderHints();
  });
  d.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeDialog));
});

let dialogGame = null;
function openGameDialog(game) {
  dialogGame = game;
  $("#dlg-game-title").textContent = game.name;
  $("#dlg-game-info").textContent = `${byId[game.system].name} · ${game.fileName} · ${fmtSize(game.size)}` +
    (hasCustom(game) ? " · touches personnalisées" : "");
  $("#dlg-game [data-act=fav]").textContent = game.fav ? "☆ Retirer des favoris" : "★ Ajouter aux favoris";
  openDialog("#dlg-game");
}
$("#dlg-game [data-act=play]").addEventListener("click", () => {
  closeDialog();
  play(dialogGame);
});
$("#dlg-game [data-act=play10]").addEventListener("click", () => {
  closeDialog();
  sessionStorage.setItem("returnTo", JSON.stringify({ system: dialogGame.system, game: dialogGame.id, screen: state.screen }));
  location.href = `play10.html?id=${encodeURIComponent(dialogGame.id)}`;
});
$("#dlg-game [data-act=controls]").addEventListener("click", async () => {
  const g = dialogGame;
  closeDialog();
  const saved = await openControlsDialog({ game: g, systemName: byId[g.system].name });
  if (saved) toast("Touches enregistrées.");
  const back = document.querySelector(`[data-id="${CSS.escape(g.id)}"]`);
  back && back.focus();
});
$("#dlg-game [data-act=fav]").addEventListener("click", async () => {
  closeDialog();
  await toggleFav(dialogGame);
});
$("#dlg-game [data-act=delete]").addEventListener("click", async () => {
  const g = dialogGame;
  closeDialog();
  if (!confirm(`Supprimer « ${g.name} » de cet appareil ?`)) return;
  await db.deleteGame(g.id);
  toast("Jeu supprimé.");
  state.screen === "system" ? showSystem(g.system) : showHome();
});

async function toggleFav(game) {
  game.fav = !game.fav;
  await db.updateGame(game);
  toast(game.fav ? "Ajouté aux favoris." : "Retiré des favoris.");
  state.screen === "system" ? showSystem(game.system, game.id) : showHome();
}

$("#btn-airplay").addEventListener("click", () => openDialog("#dlg-airplay"));
$("#dlg-airplay [data-tvmode-on]").addEventListener("click", () => {
  setTvMode(true);
  closeDialog();
});
$("#btn-tvmode").addEventListener("click", () => setTvMode(!tvMode()));
$("#btn-back").addEventListener("click", () => showHome(state.system && state.system.id));

// ---------- Lancement d'un jeu ----------
function play(game) {
  const s = byId[game.system];
  if (isSamsungTV() && !s.tv) {
    toast("Cette console est réservée à l'iPad.");
    return;
  }
  sessionStorage.setItem("returnTo", JSON.stringify({ system: game.system, game: game.id, screen: state.screen }));
  location.href = `jeu.html?id=${encodeURIComponent(game.id)}`;
}

// ---------- Manette ----------
function currentGameFromFocus() {
  const el = document.activeElement;
  return el && el.dataset && el.dataset.id ? el.dataset.id : null;
}

nav.setHandler(async (action) => {
  const container = state.dialog || document.body;
  switch (action) {
    case "up":
    case "down":
    case "left":
    case "right":
      nav.moveFocus(action, container);
      break;
    case "ok":
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.click();
      else nav.moveFocus("down", container);
      break;
    case "back":
      if (state.dialog) closeDialog();
      else if (state.screen === "system") showHome(state.system.id);
      break;
    case "action": {
      const id = currentGameFromFocus();
      if (id && !state.dialog) openGameDialog(await db.getGame(id));
      break;
    }
    case "fav": {
      const id = currentGameFromFocus();
      if (id && !state.dialog) toggleFav(await db.getGame(id));
      break;
    }
  }
});

nav.onGamepadChange((pad) => {
  state.padKind = nav.padKind(pad);
  const label = pad ? (state.padKind === "ps" ? "DualSense" : "Xbox") : null;
  $("#pad-status").textContent = pad ? `🎮 Manette ${label} connectée` : "Manette : non connectée";
  $("#pad-status").classList.toggle("ok", !!pad);
  renderHints();
});

// ---------- Démarrage ----------
if ("serviceWorker" in navigator) {
  // Quand une nouvelle version de l'app vient d'être installée, on recharge une fois pour l'utiliser.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    toast("Mise à jour installée, rechargement…", 1500);
    setTimeout(() => location.reload(), 800);
  });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .then((reg) => {
      reg.update().catch(() => {});
      // L'app reste souvent ouverte longtemps sur l'iPad : on vérifie aussi en revenant dessus.
      document.addEventListener("visibilitychange", () => !document.hidden && reg.update().catch(() => {}));
    })
    .catch((e) => console.warn("Service worker :", e));
}
applyTvMode();
nav.start();
db.askPersistence();

const back = JSON.parse(sessionStorage.getItem("returnTo") || "null");
sessionStorage.removeItem("returnTo");
if (back && back.screen === "system" && byId[back.system]) showSystem(back.system, back.game);
else showHome(back && back.system);
