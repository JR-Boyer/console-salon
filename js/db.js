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

const displayName = (fileName) =>
  fileName
    .replace(/\.[^.]+$/, "")
    .replace(/\s*[\[(][^\])]*[\])]/g, "") // retire (Europe), [!], (Rev 1)...
    .trim() || fileName;

export async function addGame(systemId, file) {
  const id = `${systemId}:${file.name}:${file.size}`;
  const game = { id, system: systemId, name: displayName(file.name), fileName: file.name, size: file.size, added: Date.now(), lastPlayed: 0, fav: false };
  await tx(["games", "files"], "readwrite", (t) => {
    t.objectStore("games").put(game);
    t.objectStore("files").put(file, id);
  });
  return game;
}

// Clé d'un fichier faisant partie d'un jeu en plusieurs fichiers (ex. .cue + .bin d'un zip)
const partKey = (id, i) => `${id}|${i}`;

// Range les fichiers d'un jeu un par un : chaque fichier est extrait, écrit, puis libéré
// (indispensable pour les gros jeux sur CD). entries : [{ path, ... }], extract(entry) -> Blob
async function storeParts(id, entries, extract, onProgress) {
  const parts = [];
  for (let i = 0; i < entries.length; i++) {
    let blob = await extract(entries[i]);
    const key = partKey(id, i);
    await tx(["files"], "readwrite", (t) => t.objectStore("files").put(blob, key));
    if (blob.size !== entries[i].size) throw new Error("taille inattendue : " + entries[i].path);
    parts.push({ path: entries[i].path, key, size: blob.size, crc: entries[i].crc });
    blob = null;
    if (onProgress) onProgress(i + 1, entries.length);
  }
  return parts;
}

// Enregistre un jeu dont les fichiers sont sortis du zip à l'import.
export async function addGameParts(systemId, archive, entries, extract, onProgress) {
  const id = `${systemId}:${archive.name}:${archive.size}`;
  await deleteGame(id); // réimport : on repart de zéro
  const parts = await storeParts(id, entries, extract, onProgress);
  const game = { id, system: systemId, name: displayName(archive.name), fileName: archive.name,
    size: parts.reduce((n, p) => n + p.size, 0), parts, added: Date.now(), lastPlayed: 0, fav: false };
  await tx(["games"], "readwrite", (t) => t.objectStore("games").put(game));
  return game;
}

// Remplace le zip d'un jeu déjà importé par ses fichiers (jeux importés avant ce changement).
export async function convertToParts(game, entries, extract, onProgress) {
  game.parts = await storeParts(game.id, entries, extract, onProgress);
  game.size = game.parts.reduce((n, p) => n + p.size, 0);
  await tx(["games", "files"], "readwrite", (t) => {
    t.objectStore("games").put(game);
    t.objectStore("files").delete(game.id); // le zip d'origine n'est plus utile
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
    t.objectStore("files").delete(IDBKeyRange.bound(`${id}|`, `${id}|\uffff`));
  });

export const setBios = (systemId, file) =>
  tx(["bios"], "readwrite", (t) => req2p(t.objectStore("bios").put({ name: file.name, blob: file }, systemId)));

export const getBios = (systemId) => tx(["bios"], "readonly", (t) => req2p(t.objectStore("bios").get(systemId)));

export const deleteBios = (systemId) => tx(["bios"], "readwrite", (t) => req2p(t.objectStore("bios").delete(systemId)));

// Demande à Safari de ne pas effacer les données (surtout utile hors écran d'accueil).
export function askPersistence() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
