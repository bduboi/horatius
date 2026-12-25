// lireDans("littre", "SELECT …", [valeurs]) → lignes (tableaux). Les blobs arrivent en Uint8Array.
const ouvrier = new Worker(new URL("./ouvrier.js", import.meta.url), { type: "module" }), attentes = new Map(); let n = 0;
ouvrier.onmessage = ({ data: { id, r, e } }) => { const [ok, non] = attentes.get(id); attentes.delete(id); e === undefined ? ok(r) : non(new Error(e)); };
ouvrier.onerror = e => { for (const [, non] of attentes.values()) non(new Error(e.message)); attentes.clear(); };
const demander = (acte, a = {}) => new Promise((ok, non) => { attentes.set(++n, [ok, non]); ouvrier.postMessage({ id: n, acte, ...a }); });
export const lireDans = (nom, q, v = []) => demander("lire", { nom, q, v });
export const presentes = () => demander("presentes");
export const importer = (nom, source) => demander("importer", { nom, source });
export const oterBase = nom => demander("oter", { nom });
/** Un contenu compressé (Littré, Rey) → objet. */
export async function deplier(octets) { return new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream("deflate"))).json(); }
// Rendre le rangement dès qu'on part ; une page ressortie du cache repart à neuf.
addEventListener("pagehide", () => ouvrier.terminate()); addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
