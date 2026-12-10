// Configuration des touches : par jeu (prioritaire) ou pour toute une console.
// On travaille avec les index « RetroPad » d'EmulatorJS et les noms de boutons de son gestionnaire de manette.

// Boutons de chaque console : [index RetroPad, nom affiché]
const LAYOUTS = {
  nes: [[8, "A"], [0, "B"], [2, "Select"], [3, "Start"]],
  sms: [[0, "Bouton 1"], [8, "Bouton 2"], [3, "Pause"]],
  md: [[1, "A"], [0, "B"], [8, "C"], [10, "X"], [9, "Y"], [11, "Z"], [3, "Start"], [2, "Mode"]],
  snes: [[8, "A"], [0, "B"], [9, "X"], [1, "Y"], [10, "L"], [11, "R"], [2, "Select"], [3, "Start"]],
  gb: [[8, "A"], [0, "B"], [2, "Select"], [3, "Start"]],
  gba: [[8, "A"], [0, "B"], [10, "L"], [11, "R"], [2, "Select"], [3, "Start"]],
  psx: [[0, "✕ Croix"], [8, "○ Rond"], [1, "□ Carré"], [9, "△ Triangle"], [10, "L1"], [11, "R1"], [12, "L2"], [13, "R2"], [14, "L3"], [15, "R3"], [2, "Select"], [3, "Start"]],
};
// Consoles dont la disposition dépend du cœur : on nomme les boutons par leur position sur la manette.
const GENERIC = [[0, "Bouton du bas"], [8, "Bouton de droite"], [1, "Bouton de gauche"], [9, "Bouton du haut"], [10, "Gâchette haute gauche"], [11, "Gâchette haute droite"], [12, "Gâchette basse gauche"], [13, "Gâchette basse droite"], [2, "Select"], [3, "Start"]];
export const layoutFor = (systemId) => LAYOUTS[systemId] || GENERIC;

// Réglage d'origine d'EmulatorJS (joueur 1)
export const DEFAULTS = {
  0: "BUTTON_2", 1: "BUTTON_4", 2: "SELECT", 3: "START", 8: "BUTTON_1", 9: "BUTTON_3",
  10: "LEFT_TOP_SHOULDER", 11: "RIGHT_TOP_SHOULDER", 12: "LEFT_BOTTOM_SHOULDER", 13: "RIGHT_BOTTOM_SHOULDER",
  14: "LEFT_STICK", 15: "RIGHT_STICK",
};
// Index du bouton physique (API Gamepad standard) -> nom EmulatorJS
const PAD_INDEX = ["BUTTON_1", "BUTTON_2", "BUTTON_3", "BUTTON_4", "LEFT_TOP_SHOULDER", "RIGHT_TOP_SHOULDER",
  "LEFT_BOTTOM_SHOULDER", "RIGHT_BOTTOM_SHOULDER", "SELECT", "START", "LEFT_STICK", "RIGHT_STICK"];
const NAMES = {
  xbox: { BUTTON_1: "A", BUTTON_2: "B", BUTTON_3: "X", BUTTON_4: "Y", LEFT_TOP_SHOULDER: "LB", RIGHT_TOP_SHOULDER: "RB",
    LEFT_BOTTOM_SHOULDER: "LT", RIGHT_BOTTOM_SHOULDER: "RT", SELECT: "View", START: "Menu", LEFT_STICK: "L3 (stick gauche)", RIGHT_STICK: "R3 (stick droit)" },
  ps: { BUTTON_1: "✕", BUTTON_2: "○", BUTTON_3: "□", BUTTON_4: "△", LEFT_TOP_SHOULDER: "L1", RIGHT_TOP_SHOULDER: "R1",
    LEFT_BOTTOM_SHOULDER: "L2", RIGHT_BOTTOM_SHOULDER: "R2", SELECT: "Create", START: "Options", LEFT_STICK: "L3", RIGHT_STICK: "R3" },
};

const keyGame = (id) => `controls:game:${id}`;
const keySystem = (sys) => `controls:system:${sys}`;
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };

// Réglage effectif d'un jeu : jeu > console > origine. Renvoie aussi d'où il vient.
export function effectiveMapping(game) {
  const g = read(keyGame(game.id));
  if (g) return { map: { ...DEFAULTS, ...g }, source: "game" };
  const s = read(keySystem(game.system));
  if (s) return { map: { ...DEFAULTS, ...s }, source: "system" };
  return { map: { ...DEFAULTS }, source: "default" };
}
export const hasCustom = (game) => effectiveMapping(game).source !== "default";

// Applique le réglage à l'émulateur en cours (joueur 1).
export function applyToEmulator(emu, game) {
  if (!emu || !emu.controls) return;
  const { map } = effectiveMapping(game);
  for (const [idx] of layoutFor(game.system)) {
    if (!emu.controls[0][idx]) emu.controls[0][idx] = {};
    emu.controls[0][idx].value2 = map[idx];
  }
}

// ---------- Fenêtre de configuration, utilisable à la manette ----------
let styled = false;
function injectStyle() {
  if (styled) return;
  styled = true;
  const css = document.createElement("style");
  css.textContent = `
  .cs-overlay{position:fixed;top:0;right:0;bottom:0;left:0;z-index:100000;background:rgba(0,0,0,.72);display:grid;place-items:center;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#eef0f5}
  .cs-box{background:#171a22;border-radius:18px;padding:22px 24px;width:560px;max-width:94vw;width:min(560px,94vw);max-height:90vh;overflow:auto}
  .cs-box h2{margin:0 0 4px;font-size:22px}.cs-sub{color:#9aa1b2;margin:0 0 14px;font-size:14px}
  .cs-row,.cs-btn{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;margin:6px 0;
    padding:12px 16px;border-radius:12px;border:2px solid transparent;background:#20242f;color:inherit;font:inherit;font-size:16px;text-align:left}
  .cs-row b{min-width:84px;text-align:center;padding:4px 10px;border-radius:999px;background:#0d0f14}
  .cs-row.wait b{background:#ffd23f;color:#111}
  .cs-btn{justify-content:center}.cs-btn.accent{background:#3d8bff;color:#fff}.cs-btn.danger{background:transparent;border-color:#e0485a;color:#ff8b98}
  .cs-row:focus,.cs-btn:focus{outline:4px solid #ffd23f;outline-offset:2px}
  .cs-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
  .cs-actions .cs-btn{margin:0}.cs-note{color:#9aa1b2;font-size:13px;margin-top:10px}
  .cs-sub{white-space:pre-wrap;word-break:break-word}.cs-box.wide{width:900px;max-width:96vw;width:min(900px,96vw);max-height:94vh;overflow:auto}.cs-box.wide .cs-sub{font:13px/1.35 ui-monospace,Menlo,monospace;color:#c9cede}`;
  document.head.appendChild(css);
}

function firstPad() {
  for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p && p.connected) return p;
  return null;
}
function kindOf(pad) {
  return pad && !/xbox|045e/i.test(pad.id) && /dualsense|dualshock|playstation|054c/i.test(pad.id) ? "ps" : "xbox";
}

// Petite boîte de dialogue pilotable à la manette. Renvoie une promesse résolue à la fermeture.
// options : { game, systemName }
export function openControlsDialog({ game, systemName }) {
  injectStyle();
  return new Promise((resolve) => {
    const layout = layoutFor(game.system);
    const initial = effectiveMapping(game);
    let map = { ...initial.map };
    let waiting = null; // index RetroPad en attente d'un bouton
    let closed = false;
    const names = () => NAMES[kindOf(firstPad())];

    const root = document.createElement("div");
    root.className = "cs-overlay";
    root.innerHTML = `<div class="cs-box" role="dialog" aria-modal="true">
      <h2>Touches – ${escapeHtml(game.name)}</h2>
      <p class="cs-sub">${escapeHtml(systemName)} · choisissez une touche avec la croix, validez, puis appuyez sur le bouton voulu.</p>
      <div class="cs-list"></div>
      <div class="cs-actions">
        <button class="cs-btn accent" data-a="game">Enregistrer pour ce jeu</button>
        <button class="cs-btn" data-a="system">Pour toute la console</button>
        <button class="cs-btn danger" data-a="reset">Réglage d'origine</button>
        <button class="cs-btn" data-a="cancel">Annuler</button>
      </div>
      <p class="cs-note"></p>
    </div>`;
    document.body.appendChild(root);
    window.__overlayOpen = true;
    const list = root.querySelector(".cs-list");
    const note = root.querySelector(".cs-note");
    note.textContent = initial.source === "game" ? "Ce jeu a son propre réglage."
      : initial.source === "system" ? "Ce jeu utilise le réglage de la console."
      : "Réglage d'origine.";

    function render(focusIdx) {
      const n = names();
      list.innerHTML = "";
      for (const [idx, label] of layout) {
        const b = document.createElement("button");
        b.className = "cs-row" + (waiting === idx ? " wait" : "");
        b.dataset.idx = idx;
        b.innerHTML = `<span>${label}</span><b>${waiting === idx ? "Appuyez…" : n[map[idx]] || map[idx]}</b>`;
        b.onclick = () => startWait(idx);
        list.appendChild(b);
      }
      const f = focusIdx !== undefined ? list.querySelector(`[data-idx="${focusIdx}"]`) : list.firstChild;
      f && f.focus();
    }

    // Attend que tous les boutons soient relâchés, puis capture le prochain appui.
    let releaseSeen = false;
    function startWait(idx) {
      waiting = idx;
      releaseSeen = false;
      render(idx);
    }
    function assign(label) {
      const idx = waiting;
      waiting = null;
      // Échange si le bouton était déjà utilisé par une autre touche de la console.
      for (const [other] of layout) if (other !== idx && map[other] === label) map[other] = map[idx];
      map[idx] = label;
      render(idx);
    }

    function close(saved) {
      if (closed) return;
      closed = true;
      window.__overlayOpen = false;
      root.remove();
      window.removeEventListener("keydown", onKey, true);
      resolve(saved);
    }
    function onlyLayout(m) {
      const out = {};
      for (const [idx] of layout) out[idx] = m[idx];
      return out;
    }
    root.querySelector('[data-a="game"]').onclick = () => {
      localStorage.setItem(keyGame(game.id), JSON.stringify(onlyLayout(map)));
      close(true);
    };
    root.querySelector('[data-a="system"]').onclick = () => {
      localStorage.setItem(keySystem(game.system), JSON.stringify(onlyLayout(map)));
      localStorage.removeItem(keyGame(game.id));
      close(true);
    };
    root.querySelector('[data-a="reset"]').onclick = () => {
      localStorage.removeItem(keyGame(game.id));
      map = { ...effectiveMapping(game).map };
      note.textContent = effectiveMapping(game).source === "system"
        ? "Réglage propre au jeu supprimé : le jeu reprend celui de la console."
        : "Réglage d'origine rétabli pour ce jeu.";
      render();
    };
    root.querySelector('[data-a="cancel"]').onclick = () => close(false);

    // Navigation à la manette (boucle propre, indépendante du reste de la page)
    const prev = new Set();
    let since = {};
    function move(dir) {
      const items = [...root.querySelectorAll(".cs-row, .cs-btn")];
      const cur = items.indexOf(document.activeElement);
      const actions = [...root.querySelectorAll(".cs-btn")];
      let next;
      const ai = actions.indexOf(items[cur]); // -1 si c'est une ligne de touche
      if (cur < 0) next = items[0];
      else if (dir === "up") next = items[Math.max(0, cur - (ai === 1 || ai >= 2 ? 2 : 1))];
      else if (dir === "down") next = items[Math.min(items.length - 1, cur + (ai >= 0 ? 2 : 1))];
      else if (dir === "left" && ai % 2 === 1) next = items[cur - 1];
      else if (dir === "right" && ai >= 0 && ai % 2 === 0) next = items[cur + 1];
      if (next) { next.focus(); next.scrollIntoView({ block: "nearest" }); }
    }
    function loop(now) {
      if (closed) return;
      const pad = firstPad();
      if (pad) {
        const down = new Set();
        pad.buttons.forEach((b, i) => b && b.pressed && down.add(i));
        if (waiting !== null) {
          if (down.size === 0) releaseSeen = true;
          else if (releaseSeen) {
            const i = [...down].find((x) => x < PAD_INDEX.length);
            if (i !== undefined) assign(PAD_INDEX[i]);
          }
        } else {
          const [x = 0, y = 0] = pad.axes;
          const dirs = { up: down.has(12) || y < -0.6, down: down.has(13) || y > 0.6, left: down.has(14) || x < -0.6, right: down.has(15) || x > 0.6 };
          for (const d in dirs) {
            if (dirs[d] && (!prev.has(d) || now - since[d] > 160)) { move(d); since[d] = prev.has(d) ? now : now + 220; }
            if (dirs[d]) prev.add(d); else prev.delete(d);
          }
          if (down.has(0) && !prev.has("ok")) document.activeElement && document.activeElement.click();
          if (down.has(1) && !prev.has("back")) close(false);
          down.has(0) ? prev.add("ok") : prev.delete("ok");
          down.has(1) ? prev.add("back") : prev.delete("back");
        }
      }
      requestAnimationFrame(loop);
    }
    // Le bouton qui a ouvert la fenêtre est peut-être encore enfoncé : on l'ignore.
    prev.add("ok");
    requestAnimationFrame(loop);

    function onKey(e) {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); waiting !== null ? (waiting = null, render()) : close(false); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); move(e.key === "ArrowUp" ? "up" : "down"); }
    }
    window.addEventListener("keydown", onKey, true);
    render();
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// ---------- Menu simple pilotable à la manette (menu de pause en jeu) ----------
// items : [{ label, action, danger? }] ; renvoie l'action choisie (ou null si B / Échap).
export function openMenu(title, items, subtitle = "") {
  injectStyle();
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.className = "cs-overlay";
    root.innerHTML = `<div class="cs-box${subtitle.length > 200 ? " wide" : ""}" role="dialog" aria-modal="true"><h2>${escapeHtml(title)}</h2>
      ${subtitle ? `<p class="cs-sub">${escapeHtml(subtitle)}</p>` : ""}<div class="cs-list"></div></div>`;
    const list = root.querySelector(".cs-list");
    items.forEach((it, i) => {
      const b = document.createElement("button");
      b.className = "cs-btn" + (i === 0 ? " accent" : "") + (it.danger ? " danger" : "");
      b.textContent = it.label;
      b.onclick = () => done(it.action);
      list.appendChild(b);
    });
    document.body.appendChild(root);
    window.__overlayOpen = true;
    let closed = false;
    function done(v) {
      if (closed) return;
      closed = true;
      window.__overlayOpen = false;
      root.remove();
      window.removeEventListener("keydown", onKey, true);
      resolve(v);
    }
    const btns = [...list.children];
    btns[0].focus();
    const move = (d) => {
      const i = btns.indexOf(document.activeElement);
      const n = btns[Math.min(btns.length - 1, Math.max(0, (i < 0 ? 0 : i) + d))];
      n.focus();
    };
    const prev = new Set(["ok", "back"]); // ignore les boutons encore enfoncés à l'ouverture
    const since = {};
    function loop(now) {
      if (closed) return;
      const pad = firstPad();
      if (pad) {
        const p = (i) => pad.buttons[i] && pad.buttons[i].pressed;
        const y = pad.axes[1] || 0;
        const st = { up: p(12) || y < -0.6, down: p(13) || y > 0.6, ok: p(0), back: p(1) };
        for (const k in st) {
          if (st[k] && !prev.has(k)) {
            since[k] = now + 220;
            if (k === "up") move(-1);
            if (k === "down") move(1);
            if (k === "ok") document.activeElement && document.activeElement.click();
            if (k === "back") done(null);
          } else if (st[k] && (k === "up" || k === "down") && now - since[k] > 160) {
            since[k] = now;
            move(k === "up" ? -1 : 1);
          }
          st[k] ? prev.add(k) : prev.delete(k);
        }
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    function onKey(e) {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); done(null); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); move(e.key === "ArrowUp" ? -1 : 1); }
    }
    window.addEventListener("keydown", onKey, true);
  });
}
