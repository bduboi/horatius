// Ce qui reste dans l'appareil. Rien n'en sort. Magasins : ouvrages (petites bases), carnet (tout ce que le lecteur écrit), livres (EPUB, par empreinte), index (de recherche).
const ouverte = new Promise((ok, non) => {
  const r = indexedDB.open("lelexique", 1);
  r.onupgradeneeded = () => { for (const m of ["ouvrages", "carnet", "livres", "index"]) r.result.createObjectStore(m); };
  r.onsuccess = () => ok(r.result); r.onerror = () => non(r.error);
});
async function faire(magasin, mode, f) {
  const db = await ouverte;
  return new Promise((ok, non) => { const t = db.transaction(magasin, mode), r = f(t.objectStore(magasin)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => non(t.error); });
}
export const lire = (m, k) => faire(m, "readonly", s => s.get(k));
export const poser = (m, k, v) => faire(m, "readwrite", s => s.put(v, k));
export const oter = (m, k) => faire(m, "readwrite", s => s.delete(k));
export const cles = m => faire(m, "readonly", s => s.getAllKeys());
/** La première version, Ieurre seule, rangeait ailleurs : reprendre une fois ses ouvrages, son carnet et ses réglages. */
export async function reprendreAncien() {
  if (!(await indexedDB.databases?.() ?? []).some(b => b.name === "ieurre") || await lire("carnet", "repris")) return;
  const db = await new Promise((ok, non) => { const r = indexedDB.open("ieurre"); r.onsuccess = () => ok(r.result); r.onerror = () => non(r.error); });
  const tout = m => new Promise((ok, non) => { if (!db.objectStoreNames.contains(m)) return ok([]); const s = db.transaction(m).objectStore(m), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => ok(k.result.map((c, i) => [c, v.result[i]])); v.onerror = () => non(v.error); });
  for (const [k, v] of await tout("ouvrages")) if (!await lire("ouvrages", k)) await poser("ouvrages", k, v);
  for (const [k, v] of await tout("carnet")) { const n = k === "tout" ? "ieurre" : k; if (!await lire("carnet", n)) await poser("carnet", n, v); }
  db.close(); await poser("carnet", "repris", true);      // l'ancien rangement reste en place : rien n'est effacé
}
