// Préparation des fichiers de jeu : import (zip ouvert à l'avance) et choix du fichier de démarrage.
import * as db from "./db.js";
import { canUnzip, listZip, extractEntry } from "./unzip.js";
import { ARCHIVES } from "./systems.js";

const extOf = (name) => (name.match(/\.[^./]+$/) || [""])[0].toLowerCase();
// Fichiers sans intérêt pour l'émulateur, souvent glissés dans les zips
const JUNK = new Set([".txt", ".nfo", ".diz", ".url", ".htm", ".html", ".jpg", ".jpeg", ".png", ".gif", ".pdf", ".md5", ".sfv", ".dat"]);

// Importe un fichier choisi par l'utilisateur. Un gros .zip (jeu sur CD) est ouvert tout de suite et ses fichiers rangés séparément :
// au lancement, l'émulateur les reçoit sans décompression ni copie en mémoire (indispensable pour les jeux sur CD).
export async function importFile(system, file, onProgress) {
  if (extOf(file.name) === ".zip" && file.size >= BIG && canUnzip()) {
    const entries = await usableEntries(file, system);
    if (entries) return db.addGameParts(system.id, file, entries, (e) => extractEntry(file, e), onProgress);
  }
  return db.addGame(system.id, file);
}

// Entrées du zip à garder, ou null si on doit laisser le zip tel quel.
async function usableEntries(file, system) {
  let entries;
  try {
    entries = await listZip(file);
  } catch (e) {
    return null;
  }
  if (!entries || !entries.length) return null;
  entries = entries.filter((e) => !JUNK.has(extOf(e.name))).map((e) => ({ ...e, path: e.name }));
  if (!entries.length || !chooseBoot(entries.map((e) => e.path), system)) return null;
  return entries;
}

// Jeux importés avant ce mécanisme : convertit le zip stocké en fichiers séparés.
export async function convertStoredZip(game, system, onProgress) {
  if (game.parts || extOf(game.fileName) !== ".zip" || game.size < BIG || !canUnzip()) return null;
  const file = await db.getFile(game.id);
  if (!file) return null;
  const entries = await usableEntries(file, system);
  if (!entries) return null;
  return db.convertToParts(game, entries, (e) => extractEntry(file, e), onProgress);
}

// Choisit le fichier à démarrer parmi ceux d'un jeu (même logique qu'EmulatorJS).
export function chooseBoot(paths, system) {
  const playable = system.ext.filter((x) => !ARCHIVES.includes(x));
  const byExt = (list) => {
    for (const want of list) {
      const hit = paths.find((p) => extOf(p) === want);
      if (hit) return hit;
    }
    return null;
  };
  // Disques : liste de lecture .m3u (jeux à plusieurs CD) puis .cue / .ccd / .toc
  const disc = system.id === "psx" ? [".m3u", ".cue", ".ccd", ".toc"] : [".cue", ".ccd", ".m3u", ".toc"];
  const discBoot = byExt(disc.filter((x) => playable.includes(x)));
  if (discBoot) return discBoot;
  const image = byExt([".pbp", ".chd", ".iso", ".cso", ".elf"].filter((x) => playable.includes(x)));
  if (image) return image;
  return paths.find((p) => playable.includes(extOf(p))) || null;
}

export const BIG = 128 * 1024 * 1024;

// Fichiers à fournir à l'émulateur pour ce jeu : [{ path, key }] et le fichier de démarrage.
// Renvoie null pour un jeu en archive que l'émulateur doit ouvrir lui-même (.7z, .rar, zip non lisible ici).
export function filesForGame(game, system) {
  // Même nettoyage du nom que l'émulateur, pour retrouver les sauvegardes existantes.
  const clean = (n) => n.replace(/[#<$+%>!`&*'|{}/\\?"=@:^\r\n]/gi, "").trim();
  if (game.parts) {
    const files = game.parts.map((p) => ({ path: p.path, key: p.key, size: p.size, crc: p.crc }));
    return { files, total: game.size, boot: chooseBoot(files.map((f) => f.path), system) };
  }
  if (ARCHIVES.includes(extOf(game.fileName))) return null;
  // Jeu d'un seul fichier de taille raisonnable : chargement habituel d'EmulatorJS (celui de la version 10).
  if (game.size < BIG) return null;
  const path = clean(game.fileName) || "game" + extOf(game.fileName);
  return { files: [{ path, key: game.id, size: game.size }], total: game.size, boot: path };
}
