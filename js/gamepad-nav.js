// Navigation dans les menus à la manette (Xbox Series, DualSense) et au clavier.
// Disposition « standard » du navigateur :
// 0 = A / Croix, 1 = B / Rond, 2 = X / Carré, 3 = Y / Triangle,
// 8 = View / Create, 9 = Menu / Options, 12..15 = croix directionnelle.
const BUTTONS = { 0: "ok", 1: "back", 2: "action", 3: "fav", 9: "menu", 12: "up", 13: "down", 14: "left", 15: "right" };
const KEYS = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  Enter: "ok", " ": "ok", Escape: "back", Backspace: "back", x: "action", f: "fav", m: "menu",
  // Télécommande Samsung (Tizen)
  XF86Back: "back", 10009: "back",
};
const REPEAT_DELAY = 380;
const REPEAT_RATE = 110;

let handler = () => {};
let onPadChange = () => {};
const held = new Map(); // action -> { since, last }

export function setHandler(fn) {
  handler = fn;
}
export function onGamepadChange(fn) {
  onPadChange = fn;
}

export function connectedPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}

export function padKind(pad) {
  if (!pad) return null;
  const id = pad.id.toLowerCase();
  if (/xbox|045e/.test(id)) return "xbox";
  if (/dualsense|dualshock|playstation|054c/.test(id)) return "ps";
  return "xbox";
}

function fire(action) {
  if (document.hidden || window.__overlayOpen) return;
  handler(action);
}

function readPad(pad) {
  const active = new Set();
  pad.buttons.forEach((b, i) => {
    if (BUTTONS[i] && (b.pressed || b.value > 0.5)) active.add(BUTTONS[i]);
  });
  const [x = 0, y = 0] = pad.axes;
  if (y < -0.6) active.add("up");
  if (y > 0.6) active.add("down");
  if (x < -0.6) active.add("left");
  if (x > 0.6) active.add("right");
  return active;
}

let lastPadId = null;
let overlayWasOpen = false;
function loop(now) {
  // Pendant une fenêtre superposée (et à l'image où elle se ferme), les boutons enfoncés
  // sont notés comme « tenus » sans rien déclencher : l'appui qui ferme la fenêtre ne doit pas agir derrière.
  const overlay = !!window.__overlayOpen || overlayWasOpen;
  overlayWasOpen = !!window.__overlayOpen;
  const pad = connectedPad();
  const id = pad ? pad.id : null;
  if (id !== lastPadId) {
    lastPadId = id;
    onPadChange(pad);
  }
  const active = pad ? readPad(pad) : new Set();
  for (const action of active) {
    const h = held.get(action);
    if (!h) {
      held.set(action, { since: now, last: now });
      if (!overlay) fire(action);
    } else if (!overlay && ["up", "down", "left", "right"].includes(action) && now - h.since > REPEAT_DELAY && now - h.last > REPEAT_RATE) {
      h.last = now;
      fire(action);
    }
  }
  for (const action of [...held.keys()]) if (!active.has(action)) held.delete(action);
  requestAnimationFrame(loop);
}

export function start() {
  requestAnimationFrame(loop);
  window.addEventListener("keydown", (e) => {
    const action = KEYS[e.key] || KEYS[e.keyCode];
    if (!action) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" && !["Escape", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    fire(action);
  });
  if (window.tizen && tizen.tvinputdevice) {
    try { tizen.tvinputdevice.registerKey("Return"); } catch (e) {}
  }
}

// Déplacement « spatial » : choisit l'élément le plus proche dans la direction demandée.
export function moveFocus(direction, container = document) {
  const items = [...container.querySelectorAll("[data-nav]")].filter((el) => el.offsetParent !== null && !el.disabled);
  if (!items.length) return;
  const current = document.activeElement && items.includes(document.activeElement) ? document.activeElement : null;
  if (!current) {
    items[0].focus();
    return;
  }
  const r = current.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const o = el.getBoundingClientRect();
    const ox = o.left + o.width / 2;
    const oy = o.top + o.height / 2;
    const dx = ox - cx;
    const dy = oy - cy;
    let main, cross;
    if (direction === "left") { if (dx >= -1) continue; main = -dx; cross = Math.abs(dy); }
    if (direction === "right") { if (dx <= 1) continue; main = dx; cross = Math.abs(dy); }
    if (direction === "up") { if (dy >= -1) continue; main = -dy; cross = Math.abs(dx); }
    if (direction === "down") { if (dy <= 1) continue; main = dy; cross = Math.abs(dx); }
    const score = main + cross * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) {
    best.focus();
    best.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }
}
