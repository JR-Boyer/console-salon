// Jaquettes des jeux, tirées du projet libre libretro-thumbnails (github.com/libretro-thumbnails).
// On télécharge une fois la liste des jaquettes d'une console, puis on cherche le titre le plus proche
// du nom du jeu importé (sans tenir compte des (Europe), [!], majuscules, ponctuation…).

const RAW = "https://raw.githubusercontent.com/libretro-thumbnails";
const API = "https://api.github.com/repos/libretro-thumbnails";
const CACHE = "console-salon-covers";
const DAY = 86400000;

const repoOf = (dir) => dir.replace(/ /g, "_");

// Liste des jaquettes d'une console : ["Aladdin (Europe).png", …]
const lists = {};
function listFor(dir) {
  if (!lists[dir]) lists[dir] = loadList(dir).catch(() => null);
  return lists[dir];
}
async function loadList(dir) {
  const key = `${API}/${repoOf(dir)}/boxarts.json`;
  const cache = "caches" in window ? await caches.open(CACHE) : null;
  const hit = cache && (await cache.match(key));
  if (hit) {
    const data = await hit.json();
    if (Date.now() - data.t < 30 * DAY) return data.names;
  }
  const root = await (await fetch(`${API}/${repoOf(dir)}/git/trees/master`)).json();
  const node = root.tree && root.tree.find((n) => n.path === "Named_Boxarts");
  if (!node) throw new Error("pas de jaquettes");
  const tree = await (await fetch(`${API}/${repoOf(dir)}/git/trees/${node.sha}`)).json();
  const names = tree.tree.map((n) => n.path).filter((p) => p.endsWith(".png"));
  if (cache) cache.put(key, new Response(JSON.stringify({ t: Date.now(), names }))).catch(() => {});
  return names;
}

// « The Legend of Zelda - A Link to the Past (Europe) [!].sfc » -> « legendofzeldalinktothepast »
export function normalize(name) {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,4}$/, "")
    .replace(/\s*[\[(][^\])]*[\])]/g, " ")
    .replace(/&/g, " and ")
    .replace(/[éèêë]/g, "e").replace(/[àâä]/g, "a").replace(/[îï]/g, "i").replace(/[ôö]/g, "o").replace(/[ûüù]/g, "u").replace(/ç/g, "c")
    .replace(/,\s*the\b/g, " ")
    .replace(/^the\s+/, "")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

// Régions préférées, dans l'ordre
const REGIONS = ["(France)", "(Europe)", "(World)", "(USA, Europe)", "(Europe, USA)", "(USA)", "(Japan, USA)", "(Japan)"];
function regionScore(n) {
  const i = REGIONS.findIndex((r) => n.includes(r));
  return (i < 0 ? 50 : i) + (/\((Beta|Proto|Demo|Sample|Rev)/i.test(n) ? 100 : 0);
}

function bestMatch(names, fileName) {
  const exact = fileName.replace(/\.[^.]+$/, "").replace(/[&*/:`<>?\\|"]/g, "_") + ".png";
  if (names.includes(exact)) return exact;
  const want = normalize(fileName);
  if (!want) return null;
  let best = null;
  let bestScore = Infinity;
  for (const n of names) {
    const k = normalize(n);
    let score;
    if (k === want) score = 0;
    else if (want.length >= 6 && (k.startsWith(want) || want.startsWith(k)) && Math.min(k.length, want.length) / Math.max(k.length, want.length) > 0.7) score = 200;
    else continue;
    score += regionScore(n);
    if (score < bestScore) {
      bestScore = score;
      best = n;
    }
  }
  return best;
}

// URL de la jaquette d'un jeu, ou null. Le résultat est retenu sur l'appareil.
export async function coverFor(system, game) {
  const memo = localStorage.getItem("cover:" + game.id);
  if (memo === "none") return null;
  if (memo) return memo;
  const dirs = [system.thumbs, system.thumbsAlt].filter(Boolean);
  let listsOk = false;
  for (const dir of dirs) {
    const names = await listFor(dir);
    if (!names) continue;
    listsOk = true;
    const hit = bestMatch(names, game.fileName);
    if (hit) {
      const url = `${RAW}/${repoOf(dir)}/master/Named_Boxarts/${encodeURIComponent(hit)}`;
      localStorage.setItem("cover:" + game.id, url);
      return url;
    }
  }
  if (listsOk) localStorage.setItem("cover:" + game.id, "none");
  return null;
}
