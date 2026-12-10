// Service worker de Console Salon
// 1. Garde une copie des fichiers du site pour fonctionner sans Internet après la première visite.
// 2. Ajoute les en-têtes COOP/COEP à la page de jeu : nécessaires à la PSP (SharedArrayBuffer),
//    car GitHub Pages ne permet pas de les configurer.
const CACHE = "console-salon-v24"; // à changer en même temps que js/version.js
const SHELL = [
  "./", "index.html", "jeu.html", "play.html", "diagnostic.html", "css/app.css", "manifest.webmanifest",
  "js/app.js", "js/play.js", "js/db.js", "js/systems.js", "js/gamepad-nav.js", "js/controls.js", "js/version.js", "js/unzip.js", "js/gamefiles.js", "js/covers.js",
  "images/consoles/nes.svg", "images/consoles/sms.svg", "images/consoles/md.svg", "images/consoles/snes.svg", "images/consoles/gb.svg",
  "images/consoles/gba.svg", "images/consoles/psx.svg", "images/consoles/n64.svg", "images/consoles/saturn.svg", "images/consoles/psp.svg",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "homebrew/nes/full-game-nesdoug.nes", "homebrew/gb/ucity.gbc", "homebrew/gba/ucity-advance.gba",
];

self.addEventListener("install", (e) => {
  // Fichier par fichier : un échec ponctuel ne doit pas bloquer la mise à jour du service worker.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((f) => c.add(new Request(f, { cache: "no-cache" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isolate(res) {
  if (!res || res.status === 0 || res.type === "opaque") return res;
  const headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // jaquettes, etc. : laissées au navigateur

  // Isolation seulement quand la page la demande (?coi=1 : PSP). Ailleurs elle bloquait les jeux sur iPad.
  const isPlayPage = req.mode === "navigate" && url.pathname.endsWith("/jeu.html") && url.searchParams.get("coi") === "1";

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      let res;
      try {
        // « no-cache » : on redemande toujours au serveur si le fichier a changé (réponse rapide s'il est identique),
        // pour que l'app soit à jour dès qu'Internet est là.
        res = req.mode === "navigate"
          ? await fetch(req.url, { cache: "no-cache", credentials: "same-origin" })
          : await fetch(new Request(req, { cache: "no-cache" }));
        if (res.ok && res.type === "basic") cache.put(req, res.clone()).catch(() => {});
      } catch (err) {
        res = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
        if (!res) throw err;
      }
      return isPlayPage ? isolate(res) : res;
    })()
  );
});
