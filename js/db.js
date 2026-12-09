// Stockage local (IndexedDB) : les jeux restent dans l'appareil, rien n'est envoyé en ligne.
const DB_NAME = "console-salon";
const DB_VERSION = 1;

let dbPromise;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const games = db.createObjectStore("games", { keyPath: "id" });
        games.createIndex("system", "system");
        db.createObjectStore("files"); // id -> Blob du jeu
        db.createObjectStore("bios"); // systemId -> { name, blob }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(stores, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let result;
        Promise.resolve(fn(t)).then((r) => (result = r));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error("Transaction annulée"));
      })
  );
}

const req2p = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function addGame(systemId, file) {
  const id = `${systemId}:${file.name}:${file.size}`;
  const name = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/\s*[\[(][^\])]*[\])]/g, "") // retire (Europe), [!], (Rev 1)...
    .trim() || file.name;
  const game = { id, system: systemId, name, fileName: file.name, size: file.size, added: Date.now(), lastPlayed: 0, fav: false };
  await tx(["games", "files"], "readwrite", (t) => {
    t.objectStore("games").put(game);
    t.objectStore("files").put(file, id);
  });
  return game;
}

export const listGames = (systemId) =>
  tx(["games"], "readonly", (t) => req2p(t.objectStore("games").index("system").getAll(systemId)));

export const allGames = () => tx(["games"], "readonly", (t) => req2p(t.objectStore("games").getAll()));

export const getGame = (id) => tx(["games"], "readonly", (t) => req2p(t.objectStore("games").get(id)));

export const getFile = (id) => tx(["files"], "readonly", (t) => req2p(t.objectStore("files").get(id)));

export const updateGame = (game) => tx(["games"], "readwrite", (t) => req2p(t.objectStore("games").put(game)));

export const deleteGame = (id) =>
  tx(["games", "files"], "readwrite", (t) => {
    t.objectStore("games").delete(id);
    t.objectStore("files").delete(id);
  });

export const setBios = (systemId, file) =>
  tx(["bios"], "readwrite", (t) => req2p(t.objectStore("bios").put({ name: file.name, blob: file }, systemId)));

export const getBios = (systemId) => tx(["bios"], "readonly", (t) => req2p(t.objectStore("bios").get(systemId)));

export const deleteBios = (systemId) => tx(["bios"], "readwrite", (t) => req2p(t.objectStore("bios").delete(systemId)));

// Demande à Safari de ne pas effacer les données (surtout utile hors écran d'accueil).
export function askPersistence() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
