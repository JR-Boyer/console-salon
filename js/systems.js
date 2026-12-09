// Consoles prises en charge.
// core      : cœur EmulatorJS (nom exact, pour ne pas dépendre du choix automatique)
// tv        : true si la console est proposée aussi sur la TV ; false = iPad uniquement
// threads   : le cœur a besoin de SharedArrayBuffer (page isolée)
// bios      : fichier BIOS facultatif que l'on peut importer
// demos     : jeux homebrew libres fournis avec l'app, pour tester
// thumbs    : dossier du projet libretro-thumbnails, pour les jaquettes
export const SYSTEMS = [
  {
    id: "nes", blurb: "La console 8 bits qui a relancé le jeu vidéo à la maison : plates-formes, aventure et classiques à deux joueurs.", name: "NES", maker: "Nintendo", year: 1985, color: "#c8102e",
    core: "fceumm", tv: true,
    ext: [".nes", ".fds", ".unf", ".unif"],
    demos: [{ path: "homebrew/nes/full-game-nesdoug.nes", file: "Full Game (nesdoug).nes" }],
    thumbs: "Nintendo - Nintendo Entertainment System",
  },
  {
    id: "sms", blurb: "La 8 bits de Sega, très populaire en Europe, aux couleurs vives et au son net.", name: "Master System", maker: "Sega", year: 1986, color: "#1f4fa3",
    core: "smsplus", tv: true,
    ext: [".sms", ".gg", ".sg"],
    thumbs: "Sega - Master System - Mark III",
  },
  {
    id: "md", blurb: "La 16 bits de Sega : action rapide, arcade à domicile et grandes séries de plates-formes.", name: "Mega Drive", maker: "Sega", year: 1990, color: "#222222",
    core: "genesis_plus_gx", tv: true,
    ext: [".md", ".gen", ".smd", ".bin", ".68k"],
    thumbs: "Sega - Mega Drive - Genesis",
  },
  {
    id: "snes", blurb: "La 16 bits de Nintendo : jeux de rôle, plates-formes et courses parmi les plus aimés.", name: "Super Nintendo", maker: "Nintendo", year: 1992, color: "#6b4fa0",
    core: "snes9x", tv: true,
    ext: [".sfc", ".smc", ".swc", ".fig", ".bs"],
    thumbs: "Nintendo - Super Nintendo Entertainment System",
  },
  {
    id: "gb", blurb: "La portable qui a tout changé, en noir et blanc puis en couleur avec la Game Boy Color.", name: "Game Boy / Color", maker: "Nintendo", year: 1989, color: "#8b9a3c",
    core: "gambatte", tv: true,
    ext: [".gb", ".gbc", ".dmg"],
    demos: [{ path: "homebrew/gb/ucity.gbc", file: "uCity (homebrew).gbc" }],
    thumbs: "Nintendo - Game Boy",
    thumbsAlt: "Nintendo - Game Boy Color",
  },
  {
    id: "gba", blurb: "La portable 32 bits de Nintendo, riche en aventures, jeux de rôle et plates-formes.", name: "Game Boy Advance", maker: "Nintendo", year: 2001, color: "#3d3d9e",
    core: "mgba", tv: true,
    ext: [".gba"],
    demos: [{ path: "homebrew/gba/ucity-advance.gba", file: "uCity Advance (homebrew).gba" }],
    thumbs: "Nintendo - Game Boy Advance",
  },
  {
    id: "psx", blurb: "La première PlayStation : jeux en 3D sur CD, musiques de qualité CD et grandes aventures.", name: "PlayStation", maker: "Sony", year: 1995, color: "#5a6170",
    core: "pcsx_rearmed", tv: false,
    ext: [".pbp", ".cue", ".bin", ".img", ".m3u", ".ccd", ".mdf", ".toc", ".cbn"],
    unsupported: {
      ".chd": "le format .chd n'est pas lu par l'émulateur PlayStation : utilisez un .pbp, ou un .zip contenant le .cue et ses .bin",
      ".iso": "le format .iso n'est pas lu par l'émulateur PlayStation : utilisez un .pbp, ou un .zip contenant le .cue et ses .bin",
    },
    thumbs: "Sony - PlayStation",
    bios: { file: "scph5501.bin", label: "BIOS PS1 (scph5501.bin, facultatif)" },
    tip: "Un seul fichier par jeu : un .pbp, ou un .zip / .7z contenant le .cue et tous ses .bin. Les .chd et .iso ne sont pas lus.",
  },
  {
    id: "n64", blurb: "La 64 bits de Nintendo et sa manette à stick : les débuts de la 3D chez Nintendo.", name: "Nintendo 64", maker: "Nintendo", year: 1997, color: "#0a8a3a",
    core: "mupen64plus_next", tv: false,
    ext: [".z64", ".n64", ".v64", ".u1", ".ndd"],
    thumbs: "Nintendo - Nintendo 64",
  },
  {
    id: "saturn", blurb: "La 32 bits de Sega, reine de l'arcade et des combats en 2D.", name: "Saturn", maker: "Sega", year: 1995, color: "#2b2b5e",
    core: "yabause", tv: false,
    ext: [".chd", ".cue", ".iso", ".ccd", ".mds", ".m3u"],
    thumbs: "Sega - Saturn",
    bios: { file: "saturn_bios.bin", label: "BIOS Saturn (saturn_bios.bin, facultatif)" },
    tip: "La Saturn est lourde pour un iPad : certains jeux peuvent ralentir.",
  },
  {
    id: "psp", blurb: "La portable de Sony : de vrais jeux de salon dans la poche.", name: "PSP", maker: "Sony", year: 2005, color: "#111111",
    core: "ppsspp", tv: false, threads: true,
    ext: [".iso", ".cso", ".pbp", ".elf"],
    thumbs: "Sony - PlayStation Portable",
    tip: "La PSP est très lourde dans un navigateur. Si un jeu rame, l'app PPSSPP de l'App Store fera mieux.",
  },
];

// Archives acceptées pour toutes les consoles : l'émulateur les décompresse lui-même.
export const ARCHIVES = [".zip", ".7z", ".rar"];
for (const s of SYSTEMS) s.ext = s.ext.concat(ARCHIVES);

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
