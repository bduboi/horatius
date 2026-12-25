// Lecture à la demande. Même un gros livre reste un Blob dans IndexedDB.
const Mo = 1024 * 1024, decoder = new TextDecoder("utf-8", { fatal: true });
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
export function crc32(o) {
  let c = -1;
  for (let i = 0; i < o.length; i++) c = table[(c ^ o[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function verifier(condition, message = "Archive EPUB endommagée.") {
  if (!condition) throw new Error(message);
}
const vue = o => new DataView(o.buffer, o.byteOffset, o.length);
export async function archive(fichier) {
  verifier(fichier.size <= 256 * Mo, "Fichier EPUB trop volumineux.");
  async function lire(p, n) {
    verifier(p >= 0 && p + n <= fichier.size);
    return new Uint8Array(await fichier.slice(p, p + n).arrayBuffer());
  }
  const n = Math.min(65557, fichier.size), fin = vue(await lire(fichier.size - n, n));
  let p = n - 22;
  while (p >= 0 && (fin.getUint32(p, true) !== 0x06054b50 || p + 22 + fin.getUint16(p + 20, true) !== n)) p--;
  verifier(p >= 0 && !fin.getUint32(p + 4, true));
  const nombre = fin.getUint16(p + 10, true), taille = fin.getUint32(p + 12, true), debut = fin.getUint32(p + 16, true);
  verifier(nombre && nombre === fin.getUint16(p + 8, true) && debut + taille === fichier.size - n + p);
  verifier(nombre <= 16000 && taille <= 12 * Mo, "Répertoire EPUB trop grand.");
  const o = await lire(debut, taille), v = vue(o), entrees = new Map();
  let total = 0; p = 0;
  for (let i = 0; i < nombre; i++) {
    verifier(p + 46 <= taille && v.getUint32(p, true) === 0x02014b50);
    const court = j => v.getUint16(p + j, true), long = j => v.getUint32(p + j, true);
    const methode = court(10), crc = long(16), pris = long(20), poids = long(24), a = long(42), l = court(28);
    verifier(!(court(8) & 65), "Livre protégé (DRM ou chiffrement ZIP).");
    verifier([0, 8].includes(methode) && !court(34), "Compression ZIP non prise en charge.");
    verifier(l > 0 && l <= 2048 && p + 46 + l <= taille && a + 30 + l + pris <= debut);
    verifier(poids <= 32 * Mo && (total += poids) <= 512 * Mo, "Livre décompressé trop volumineux.");
    const nom = decoder.decode(o.subarray(p + 46, p + 46 + l));
    verifier(!/^[\/]|[\\\0]|(?:^|\/)\.\.?(?:\/|$)/.test(nom) && !entrees.has(nom));
    entrees.set(nom, { a, methode, crc, pris, poids, l });
    p += 46 + l + court(30) + court(32);
  }
  verifier(p === taille);
  async function octets(nom, max = 32 * Mo) {
    const entree = entrees.get(nom);
    verifier(entree, "Un fichier manque dans le livre.");
    const { a, methode, crc, pris, poids, l } = entree;
    verifier(poids <= max, "Ressource EPUB trop volumineuse.");
    const local = await lire(a, 30 + l), h = vue(local);
    verifier(h.getUint32(0, true) === 0x04034b50 && !(h.getUint16(6, true) & 65) &&
      h.getUint16(8, true) === methode && h.getUint16(26, true) === l && decoder.decode(local.subarray(30)) === nom);
    const d = a + 30 + l + h.getUint16(28, true);
    verifier(d + pris <= debut && (methode || pris === poids));
    const resultat = new Uint8Array(poids);
    if (!methode) resultat.set(await lire(d, pris));
    else {
      const flux = fichier.slice(d, d + pris).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      let i = 0;
      try {
        for (;;) {
          const { value, done } = await flux.read(); if (done) break;
          verifier(i + value.length <= poids); resultat.set(value, i); i += value.length;
        }
        verifier(i === poids);
      } catch { await flux.cancel().catch(() => {}); verifier(false); }
    }
    verifier(crc32(resultat) === crc);
    return resultat;
  }
  async function texte(nom) {
    const b = await octets(nom, 6 * Mo);
    return b[0] === 255 && b[1] === 254 ? new TextDecoder("utf-16le").decode(b) :
      b[0] === 254 && b[1] === 255 ? new TextDecoder("utf-16be").decode(b) : decoder.decode(b);
  }
  return { entrees, octets, texte };
}
