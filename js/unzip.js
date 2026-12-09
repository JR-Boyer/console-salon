// Lecture d'un .zip directement depuis le fichier, entrée par entrée, sans tout charger en mémoire.
// Gère les entrées « stockées » (sans compression) et « deflate » (le cas courant), via DecompressionStream.
// Renvoie null si le zip ne peut pas être lu ici (format exotique, zip64, navigateur trop ancien) :
// on garde alors le zip tel quel et l'émulateur s'en charge.

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);

async function view(blob, start, end) {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

const CHUNK = 16 * 1024 * 1024;

// CRC-32 (celui des zips), pour vérifier qu'un fichier relu est intact.
let TABLE = null;
export function crc32(bytes, crc = 0) {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE[n] = c >>> 0;
    }
  }
  crc = ~crc;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return ~crc >>> 0;
}

export function canUnzip() {
  return typeof DecompressionStream === "function";
}

// Liste les entrées : [{ name, method, csize, size, offset }]
export async function listZip(file) {
  if (file.size < 22) return null;
  const tailLen = Math.min(file.size, 65557);
  const tail = await view(file, file.size - tailLen, file.size);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = u16(tail, eocd + 10);
  const cdSize = u32(tail, eocd + 12);
  const cdOffset = u32(tail, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) return null; // zip64 : non géré ici
  const cd = await view(file, cdOffset, cdOffset + cdSize);
  const entries = [];
  let p = 0;
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(cd, p) !== 0x02014b50) return null;
    const flags = u16(cd, p + 8);
    const method = u16(cd, p + 10);
    const crc = u32(cd, p + 16);
    const csize = u32(cd, p + 20);
    const size = u32(cd, p + 24);
    const nameLen = u16(cd, p + 28);
    const extraLen = u16(cd, p + 30);
    const commentLen = u16(cd, p + 32);
    const offset = u32(cd, p + 42);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue; // dossier
    if (flags & 1) return null; // chiffré
    if (method !== 0 && method !== 8) return null;
    if (csize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) return null;
    entries.push({ name: name.replace(/^\/+/, ""), method, crc, csize, size, offset });
  }
  return entries;
}

// Extrait une entrée sous forme de Blob.
export async function extractEntry(file, e) {
  const head = await view(file, e.offset, e.offset + 30);
  if (u32(head, 0) !== 0x04034b50) throw new Error("zip abîmé");
  const start = e.offset + 30 + u16(head, 26) + u16(head, 28);
  const data = file.slice(start, start + e.csize);
  // Entrée non compressée : on recopie les octets par morceaux. Safari enregistre mal un simple « morceau »
  // de fichier (slice) dans sa base de données, surtout quand le fichier d'origine est ensuite effacé.
  if (e.method === 0) {
    const chunks = [];
    for (let pos = 0; pos < e.csize; pos += CHUNK) chunks.push(await data.slice(pos, Math.min(pos + CHUNK, e.csize)).arrayBuffer());
    return new Blob(chunks);
  }
  const stream = data.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const blob = await new Response(stream).blob();
  if (blob.size !== e.size) throw new Error("taille inattendue après décompression");
  return blob;
}
