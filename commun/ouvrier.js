// Les grandes bases (Littré, Rey…), lues page à page dans l'espace privé de l'appareil, hors du fil de l'écran.
import { t as ouvrirSqlite } from "../moteur/sqlite3.mjs";
const bases = {}; let sql, bassin, dernier = Promise.resolve();
const pret = (async () => {
  sql = await ouvrirSqlite({ print() {}, printErr() {} });
  // Une seule page à la fois tient le rangement. Une page qu'on recharge le rend avec un léger retard : attendre son tour.
  await new Promise((ok, non) => navigator.locks.request("lelexique", { signal: AbortSignal.timeout(8000) }, () => { ok(); return new Promise(() => {}); }).catch(() => non(new Error("L’application est déjà ouverte ailleurs."))));
  // preserveOnInitFailure : sans lui, le moteur EFFACE les bases quand elles sont momentanément occupées.
  for (let i = 0; !bassin; i++) try { bassin = await sql.installOpfsSAHPoolVfs({ name: "lelexique", initialCapacity: 12, preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true }); }
    catch (e) { if (i > 30) throw e; await new Promise(r => setTimeout(r, 120)); }
})();
const ouvrir = nom => bases[nom] ??= new bassin.OpfsSAHPoolDb("/" + nom + ".db", "r");
const actes = {
  presentes: () => bassin.getFileNames().map(f => f.slice(1, -3)),
  async importer({ nom, source }) {        // source : File, ou liste d'adresses des morceaux
    bases[nom]?.close(); delete bases[nom];
    const tampon = "/" + nom + ".db", flux = Array.isArray(source) ? source : [source]; let lecteur, i = 0;
    try {
      await bassin.importDb(tampon, async () => {
        for (;;) {
          if (!lecteur) { if (i >= flux.length) return undefined; const s = flux[i++]; if (typeof s === "string") { const r = await fetch(s); if (!r.ok) throw new Error(s + " : " + r.status); lecteur = r.body.getReader(); } else lecteur = s.stream().getReader(); }
          const { done, value } = await lecteur.read(); if (!done) return value; lecteur = null;
        }
      });
      if (ouvrir(nom).selectValue("PRAGMA quick_check(1)") !== "ok") throw new Error("copie incomplète");
    } catch (e) { bases[nom]?.close(); delete bases[nom]; bassin.unlink(tampon); throw e; }
  },
  oter({ nom }) { bases[nom]?.close(); delete bases[nom]; bassin.unlink("/" + nom + ".db"); },
  lire: ({ nom, q, v }) => ouvrir(nom).exec({ sql: q, bind: v?.length ? v : undefined, rowMode: "array", returnValue: "resultRows" }),
};
onmessage = ({ data: { id, acte, ...a } }) => { dernier = dernier.catch(() => {}).then(() => pret).then(() => actes[acte](a)).then(r => postMessage({ id, r }), e => postMessage({ id, e: String(e.message ?? e) })); };
