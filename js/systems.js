// Consoles prises en charge.
// core      : cœur EmulatorJS (nom exact, pour ne pas dépendre du choix automatique)
// tv        : true si la console est proposée aussi sur la TV ; false = iPad uniquement
// threads   : le cœur a besoin de SharedArrayBuffer (page isolée)
// bios      : fichier BIOS facultatif que l'on peut importer
// demos     : jeux homebrew libres fournis avec l'app, pour tester
// thumbs    : dossier du projet libretro-thumbnails, pour les jaquettes
export const SYSTEMS = [
  {
    id: "nes", name: "NES", maker: "Nintendo", year: 1985, color: "#c8102e",
    core: "fceumm", tv: true,
    ext: [".nes", ".zip"],
    demos: [{ path: "homebrew/nes/full-game-nesdoug.nes", file: "Full Game (nesdoug).nes" }],
    thumbs: "Nintendo - Nintendo Entertainment System",
  },
  {
    id: "sms", name: "Master System", maker: "Sega", year: 1986, color: "#1f4fa3",
    core: "smsplus", tv: true,
    ext: [".sms", ".zip"],
    thumbs: "Sega - Master System - Mark III",
  },
  {
    id: "md", name: "Mega Drive", maker: "Sega", year: 1990, color: "#222222",
    core: "genesis_plus_gx", tv: true,
    ext: [".md", ".gen", ".smd", ".bin", ".zip"],
    thumbs: "Sega - Mega Drive - Genesis",
  },
  {
    id: "snes", name: "Super Nintendo", maker: "Nintendo", year: 1992, color: "#6b4fa0",
    core: "snes9x", tv: true,
    ext: [".sfc", ".smc", ".zip"],
    thumbs: "Nintendo - Super Nintendo Entertainment System",
  },
  {
    id: "gb", name: "Game Boy / Color", maker: "Nintendo", year: 1989, color: "#8b9a3c",
    core: "gambatte", tv: true,
    ext: [".gb", ".gbc", ".zip"],
    demos: [{ path: "homebrew/gb/ucity.gbc", file: "uCity (homebrew).gbc" }],
    thumbs: "Nintendo - Game Boy",
    thumbsAlt: "Nintendo - Game Boy Color",
  },
  {
    id: "gba", name: "Game Boy Advance", maker: "Nintendo", year: 2001, color: "#3d3d9e",
    core: "mgba", tv: true,
    ext: [".gba", ".zip"],
    demos: [{ path: "homebrew/gba/ucity-advance.gba", file: "uCity Advance (homebrew).gba" }],
    thumbs: "Nintendo - Game Boy Advance",
  },
  {
    id: "psx", name: "PlayStation", maker: "Sony", year: 1995, color: "#5a6170",
    core: "pcsx_rearmed", tv: false,
    ext: [".chd", ".pbp", ".cue", ".bin", ".iso", ".img", ".zip", ".7z"],
    thumbs: "Sony - PlayStation",
    bios: { file: "scph5501.bin", label: "BIOS PS1 (scph5501.bin, facultatif)" },
    tip: "Préférez un seul fichier par jeu : .chd ou .pbp, ou un .zip contenant le .cue et ses .bin.",
  },
  {
    id: "n64", name: "Nintendo 64", maker: "Nintendo", year: 1997, color: "#0a8a3a",
    core: "mupen64plus_next", tv: false,
    ext: [".z64", ".n64", ".v64", ".zip"],
    thumbs: "Nintendo - Nintendo 64",
  },
  {
    id: "saturn", name: "Saturn", maker: "Sega", year: 1995, color: "#2b2b5e",
    core: "yabause", tv: false,
    ext: [".chd", ".cue", ".bin", ".iso", ".zip", ".7z"],
    thumbs: "Sega - Saturn",
    bios: { file: "saturn_bios.bin", label: "BIOS Saturn (saturn_bios.bin, facultatif)" },
    tip: "La Saturn est lourde pour un iPad : certains jeux peuvent ralentir.",
  },
  {
    id: "psp", name: "PSP", maker: "Sony", year: 2005, color: "#111111",
    core: "ppsspp", tv: false, threads: true,
    ext: [".iso", ".cso", ".zip"],
    thumbs: "Sony - PlayStation Portable",
    tip: "La PSP est très lourde dans un navigateur. Si un jeu rame, l'app PPSSPP de l'App Store fera mieux.",
  },
];

export const byId = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]));

// Mode TV Samsung : seules les consoles "tv" sont proposées.
// On le détecte par l'agent utilisateur Tizen, ou par ?tv=1 pour tester.
export function isSamsungTV() {
  return /Tizen|SMART-TV/i.test(navigator.userAgent) || new URLSearchParams(location.search).has("tv");
}

export function visibleSystems() {
  return isSamsungTV() ? SYSTEMS.filter((s) => s.tv) : SYSTEMS;
}

// Nom de jaquette libretro : nom du fichier sans extension, caractères interdits remplacés par "_".
export function coverUrls(system, fileName) {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[&*/:`<>?\\|"]/g, "_");
  const dirs = [system.thumbs, system.thumbsAlt].filter(Boolean);
  return dirs.map(
    (d) => `https://thumbnails.libretro.com/${encodeURIComponent(d)}/Named_Boxarts/${encodeURIComponent(base)}.png`
  );
}
