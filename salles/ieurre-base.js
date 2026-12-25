// Les ouvrages : SQLite en mémoire, lecture seule. Transposé de ieurre-ios/Ieurre/{Base,Bibliotheque,Hasard}.swift.
import { t as ouvrirSqlite } from "../moteur/sqlite3.mjs";
let sql;
export async function moteur() { sql ??= await ouvrirSqlite({ print() {}, printErr: console.warn }); }
export class Base {
  constructor(octets) {
    const p = sql.wasm.allocFromTypedArray(octets), n = octets.byteLength;
    this.db = new sql.oo1.DB();
    const r = sql.capi.sqlite3_deserialize(this.db.pointer, "main", p, n, n, sql.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sql.capi.SQLITE_DESERIALIZE_READONLY);
    this.db.checkRc(r);
  }
  lire(q, v = []) { return this.db.exec({ sql: q, bind: v.length ? v : undefined, rowMode: "array", returnValue: "resultRows" }).map(l => l.map(x => x == null ? "" : String(x))); }
  a(table) { return this.lire("SELECT 1 FROM sqlite_master WHERE name=?", [table]).length > 0; }
}
const plat = s => s.toLowerCase().replaceAll("œ", "oe").replaceAll("æ", "ae").normalize("NFD").replace(/\p{M}+/gu, "");
export const cle = s => plat(s).replace(/[^a-z0-9]+/g, " ").trim();
const cleBrunot = s => plat(s.replaceAll("’", "'")).replace(/[^a-z0-9'-]+/g, " ").replace(/^[ '-]+|[ '-]+$/g, "");
export const capitale = s => s.slice(0, 1).toUpperCase() + s.slice(1);
const plein = s => s.trim() !== "";

export const histoireGrevisse = { 1137: 835, 1024: 887, 897: 710, 898: 710, 1155: 848, 1156: 848, 942: 1013, 944: 1015 };
export const histoireFiche = { "Après que": 835, "Avant que et après que": 835, "L’imparfait du subjonctif": 710, "Si et le conditionnel": 848,
  "Le participe passé avec avoir": 1013, "Le ne explétif après de peur que": 887, "Sans que et ne": 887, "Malgré que": 968 };
const titreLu = (n, t, histoire) => !histoire && n === "543" && t.endsWith(", dï") ? t.slice(0, -4) : t;
export const folio = (vue, histoire) => histoire ? (vue >= 52 && vue <= 799 ? vue - 47 : 0) : (vue >= 12 && vue <= 1531 ? vue - 1 : 0);

const muets = /^(definitions?|generalites?|historique|emplois?|formes?|conclusion|sans titre|tableau|introduction|etymologie|observations?|remarques?|notes?|cas particuliers?|regles? generales?|tendances? generales?|caracteristiques?|criteres?|nature|principes?|presentation|bibliographie|classement|varia|divers)( (generales?|preliminaires?|diverses|particulieres|speciales|terminologiques?|de classement|de la variation|du sujet))?$/;
export const titreMuet = s => { const c = cle(s); return c.length < 2 || muets.test(c); };
const nu = s => s.replace(/^\s*(?:(?:[a-zA-Z]\)|\d{1,2}\s?[°º.)]|[IVX]+\.|[A-Z]\.|N\. ?B\.|•)\s*(?:—\s*)?){1,3}/, "").trim();
export function titreNet(s) {
  const t = nu(s).replace(/[. ]+$/, ""), lettres = t.match(/\p{L}/gu) ?? [], hautes = t.match(/\p{Lu}/gu) ?? [];
  return capitale(t.length > 8 && hautes.length > lettres.length * .6 ? t.toLowerCase() : t);
}
/** Coupe à une fin de phrase si possible, jamais au milieu d'un mot ni dans une parenthèse. */
export function couper(s, max) {
  const t = nu(s).replace(/\s+/g, " ").replace(/\s(?:[HR][1-9il]?)(?=\s|$)/g, "").trim();
  if (t.length <= max) return t;
  const debut = t.slice(0, max);
  for (const m of [...debut.matchAll(/[.!?»](?=\s+[A-ZÀÉÈÊÇ«])/g)].reverse()) {
    const p = debut.slice(0, m.index + 1);
    if (p.length > max / 3 && !/(?:(?<!\p{L})\p{L}{1,3}|§)\.$/u.test(p)) return p;
  }
  let court = debut.slice(0, debut.lastIndexOf(" ") + 1 || max);
  const i = court.lastIndexOf("(");
  if (i > max / 3 && court.lastIndexOf(")") < i) court = court.slice(0, i);
  return court.replace(/[,;:.\-— ]+$/, "") + "…";
}
/** Tirage reproductible (SplitMix64). */
export function de(graine) {
  let e = BigInt(Math.floor(graine)); const u = x => BigInt.asUintN(64, x);
  return n => {
    e = u(e + 0x9E3779B97F4A7C15n); let z = e;
    z = u((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n); z = u((z ^ (z >> 27n)) * 0x94D049BB133111EBn);
    return Number((z ^ (z >> 31n)) % BigInt(n));
  };
}

export class Bibliotheque {
  tas = {};
  constructor({ ieurre, grevisse, brunot }) {
    this.base = new Base(ieurre); this.grammaire = grevisse && new Base(grevisse); this.brunot = brunot && new Base(brunot);
    this.jours = this.base.lire("SELECT doc FROM jour JOIN document ON id=doc WHERE genre='Scène' ORDER BY rang").map(l => l[0]);
    this.questions = this.base.lire("SELECT doc,phrase,verdict FROM question ORDER BY rang").map(([doc, phrase, verdict]) => ({ doc, phrase, verdict }));
  }
  fermer() { for (const b of [this.base, this.grammaire, this.brunot]) b?.db.close(); }
  document(id) {
    const d = this.base.lire("SELECT * FROM document WHERE id=?", [id])[0];
    if (!d) return null;
    const [, genre, titre, , texte, categorie, source] = d, scene = genre === "Scène";
    return { id, genre, titre, texte, categorie, source, scene, avis: d.slice(7, 10), numeros: d[10].split(",").filter(Boolean), juste: d[11], oppose: d[12], statut: d[13],
      articles: this.base.lire("SELECT terme,pron FROM lien JOIN article ON article=id WHERE doc=?1 UNION ALL SELECT terme,'' FROM vedette WHERE doc=?1", [id]).map(([t, p]) => p ? `${t}  (${p})` : t),
      proches: this.base.lire("SELECT DISTINCT d.id,titre,genre FROM lien a JOIN lien b USING(article) JOIN document d ON d.id=b.doc WHERE a.doc=?1 AND a.doc!=b.doc ORDER BY genre,titre", [id])
        .map(([i, t, g]) => ({ chemin: "doc/" + i, titre: t, groupe: g })),
      page: { chemin: "doc/" + id, titre: capitale(titre), source: scene ? "Ieurre · Carus" : genre === "Remarque" ? "Littré · " + categorie : "Fiche d’Ieurre" } };
  }
  composition(n, histoire) {
    const b = histoire ? this.brunot : this.grammaire, p = b?.lire("SELECT titre,texte,debut FROM paragraphe WHERE n=?", [n])[0];
    if (!p) return null;
    let blocs = b.lire("SELECT genre,texte FROM bloc WHERE n=? ORDER BY ordre", [n]).map(([genre, texte]) => ({ genre, texte })), titre = p[0];
    if (blocs[0]?.genre === "titre") titre = blocs.shift().texte;
    else if (!blocs.length) blocs = p[1].split("\n").filter(plein).map(texte => ({ genre: "corps", texte }));
    return { titre: titreLu(n, titre, histoire), debut: +p[2] || 1, blocs };
  }
  parcourir(page) {
    const plan = (b, marque) => {
      if (!b) return [];
      const l = b.lire("SELECT n,titre FROM plan ORDER BY n,niveau"), dernier = +b.lire("SELECT max(n) FROM paragraphe")[0][0];
      return l.map(([n, titre], i) => { const fin = i + 1 < l.length ? +l[i + 1][0] - 1 : dernier;
        return fin < +n ? { chemin: "", titre, groupe: "partie" } : { chemin: `liste/${marque}${n}-${fin}`, titre }; });
    };
    if (page === "Plan") return plan(this.grammaire, "G");
    if (page === "Brunot") return plan(this.brunot, "B");
    const m = /^([GB])(\d+)-(\d+)$/.exec(page);
    if (m) return ((m[1] === "B" ? this.brunot : this.grammaire)?.lire("SELECT n,titre FROM paragraphe WHERE n BETWEEN CAST(? AS INT) AND CAST(? AS INT) ORDER BY n", [m[2], m[3]]) ?? [])
      .map(([n, t]) => ({ chemin: (m[1] === "B" ? "brunot/" : "section/") + n, titre: `§ ${n}   ${t}` }));
    if (page === "Catégories") return this.base.lire("SELECT categorie,count(*) FROM document WHERE genre='Remarque' GROUP BY categorie").map(([c, n]) => ({ chemin: "liste/" + c, titre: `${c}  ·  ${n}` }));
    return this.base.lire("SELECT id,titre FROM document WHERE genre=?1 OR categorie=?1 ORDER BY titre", [page]).map(([i, titre]) => ({ chemin: "doc/" + i, titre }));
  }
  chercher(texte, integral = false) {
    const q = cle(texte.slice(0, 2000)), vus = new Set(), r = [];
    if (!q) return [];
    const ajouter = (chemin, titre, groupe, extrait = "") => { if (!vus.has(chemin)) { vus.add(chemin); r.push({ chemin, titre, groupe, extrait }); } };
    const L = (b, s, v) => b?.lire(s, v) ?? [], mots = q.split(" ").slice(0, 120), borne = q + "~";
    if (integral) {
      const fts = '"' + mots.slice(0, 16).join('" "') + '"', dans = "Dans le texte";
      for (const l of L(this.base, "SELECT d.id,titre,substr(d.texte,1,120) FROM plein p JOIN document d ON d.id=p.rowid WHERE plein MATCH ? LIMIT 80", [fts])) ajouter("doc/" + l[0], l[1], dans, l[2]);
      for (const l of L(this.grammaire, "SELECT n,titre,snippet(plein,0,'','','…',20) FROM plein JOIN paragraphe ON n=plein.rowid WHERE plein MATCH ? LIMIT 80", [fts])) ajouter("section/" + l[0], `§ ${l[0]}   ${l[1]}`, dans, l[2]);
      this.bruts ??= L(this.brunot, "SELECT n,titre,texte FROM paragraphe ORDER BY n", []).map(l => [...l, cle(l[2])]);
      let nombre = 0;
      for (const l of this.bruts) {
        const i = l[3].indexOf(q);
        if (i < 0) continue;
        ajouter("brunot/" + l[0], `§ ${l[0]}   ${l[1]}`, dans, l[2].slice(Math.max(0, i - 35)).slice(0, 120));
        if (++nombre >= 80) break;
      }
      return r;
    }
    let termes = new Set([q]);
    mots.forEach((m, i) => { if (m.length > 2) for (const [l] of L(this.base, "SELECT lemme FROM forme WHERE cle=?", [m])) { termes.add(l); if (i + 1 < mots.length) termes.add(l + " " + mots[i + 1]); } });
    if (mots.length > 1) termes.add(mots[0]);
    termes = [...termes].slice(0, 300);
    const places = termes.map(() => "?").join(",");
    for (const l of [...L(this.base, `SELECT DISTINCT d.id,titre,genre FROM recherche r JOIN document d ON d.id=r.doc WHERE r.cle IN (${places}) ORDER BY r.cle=? DESC,titre LIMIT 100`, [...termes, q]),
      ...L(this.base, "SELECT d.id,titre,genre FROM recherche r JOIN document d ON d.id=r.doc WHERE r.cle>=? AND r.cle<? ORDER BY r.cle LIMIT 32", [q, borne])]) ajouter("doc/" + l[0], l[1], l[2]);
    const G = "Index du Grevisse", B = "Brunot et Bruneau", par = (c, g) => l => ajouter(c + l[0], `§ ${l[0]}   ${l[1]}`, g);
    if (/^\d+$/.test(q)) {
      L(this.grammaire, "SELECT n,titre FROM paragraphe WHERE n=CAST(? AS INT)", [q]).forEach(par("section/", G));
      L(this.brunot, "SELECT n,titre FROM paragraphe WHERE n=CAST(? AS INT)", [q]).forEach(par("brunot/", B));
    }
    L(this.grammaire, `SELECT n,mot FROM indice WHERE cle IN (${places}) ORDER BY cle=? DESC,n LIMIT 60`, [...termes, q]).forEach(par("section/", G));
    L(this.grammaire, "SELECT n,mot FROM indice WHERE cle>=? AND cle<? ORDER BY cle LIMIT 30", [q, borne]).forEach(par("section/", G));
    L(this.brunot, `SELECT DISTINCT n,titre FROM indice JOIN paragraphe USING(n) WHERE cle IN (${places},?) ORDER BY n LIMIT 60`, [...termes, cleBrunot(texte)]).forEach(par("brunot/", B));
    L(this.brunot, "SELECT DISTINCT n,titre FROM indice JOIN paragraphe USING(n) WHERE cle>=? AND cle<? ORDER BY cle LIMIT 30", [q, borne]).forEach(par("brunot/", B));
    const ordre = ["Fiche", G, B, "Remarque", "Scène"], rang = e => { const i = ordre.indexOf(e.groupe); return i < 0 ? 9 : i; };
    return r.sort((a, b) => rang(a) - rang(b));
  }
  reserve(nom) {
    return this.tas[nom] ??= nom === "Grevisse" ? this.#chapitres(this.grammaire, false) : nom === "Brunot" ? this.#chapitres(this.brunot, true)
      : this.base.lire("SELECT id,titre,categorie FROM document WHERE genre=? AND length(texte)>60 ORDER BY id", [nom]).map(([i, titre, c]) =>
        nom === "Fiche" ? { chemin: "doc/" + i, titre, sujet: "Usage", source: "Fiche d’Ieurre" } : { chemin: "doc/" + i, titre, sujet: c === "Autre" ? "Remarque" : c, source: "Littré" });
  }
  #ou(n, histoire) { return { chemin: (histoire ? "brunot/" : "section/") + n, source: (histoire ? "Brunot et Bruneau, § " : "Grevisse et Goosse, § ") + n }; }
  #chapitres(b, histoire) {
    if (!b) return [];
    const plan = b.lire("SELECT n,titre FROM plan ORDER BY n,niveau"); let i = -1;
    return b.lire("SELECT n,titre FROM paragraphe ORDER BY n").flatMap(([n, brut]) => {
      while (i + 1 < plan.length && +plan[i + 1][0] <= +n) i++;
      const t = titreLu(n, brut, histoire);
      return titreMuet(t) || t.includes(" voir § ") ? [] : [{ ...this.#ou(n, histoire), titre: titreNet(t), sujet: i < 0 ? "" : titreNet(plan[i][1]) }];
    });
  }
  /** Les règles suivies de phrases d'écrivains, par note : 1 commune, 2 élégante, 3 rare. */
  #trouvailles() {
    if (this.tas.points) return this.tas.points;
    const r = {};
    for (const [b, histoire] of [[this.grammaire, false], [this.brunot, true]]) if (b?.a("trouvaille"))
      for (const l of b.lire("SELECT id,note FROM trouvaille ORDER BY id")) (r[l[1]] ??= []).push([histoire, l[0]]);
    return this.tas.points = r;
  }
  /** Un point au hasard : le plus souvent un tour rare, parfois une règle commune et ce qu'un écrivain en tire. */
  point(graine) {
    const d = de(graine), k = d(100), tout = this.#trouvailles(), t = tout[k < 60 ? 3 : k < 88 ? 2 : 1] ?? Object.values(tout).flat();
    if (t.length) {
      const [histoire, id] = t[d(t.length)], b = histoire ? this.brunot : this.grammaire;
      const [n, brut, sujet, texte, phrases] = b.lire("SELECT n,p.titre,sujet,regle,phrases FROM trouvaille JOIN paragraphe p USING(n) WHERE id=?", [id])[0], titre = titreLu(n, brut, histoire);
      return { ...this.#ou(n, histoire), titre: titreNet(titreMuet(titre) ? sujet : titre), sujet: titreNet(sujet), texte,
        phrases: phrases.split("\n").map(p => { const [texte, auteur = "", mot = ""] = p.split("\t"); return { texte, auteur, mot }; }),
        marges: b.a("marge") ? b.lire("SELECT genre,texte FROM marge WHERE point=? ORDER BY rowid", [id]).map(([genre, texte]) => ({ genre, texte })) : [] };
    }
    const reserve = this.reserve(d(2) ? "Fiche" : "Remarque"), p = reserve[d(reserve.length)], doc = this.document(p.chemin.slice(4));
    return { ...p, texte: couper(doc.texte, 320), phrases: doc.juste.trim() ? [{ texte: couper(doc.juste, 200), auteur: "", mot: "" }] : [], marges: [] };
  }
  /** Cinq pistes sur des sujets tous différents. */
  pistes(graine) {
    const d = de(graine), choix = [];
    for (const nom of ["Grevisse", "Grevisse", "Brunot", "Fiche", "Remarque"]) {
      let t = this.reserve(nom); if (!t.length) t = this.reserve("Remarque");
      for (let i = 0; i < 40 && t.length; i++) { const p = t[d(t.length)]; if (!choix.some(c => c.sujet === p.sujet || c.titre === p.titre)) { choix.push(p); break; } }
    }
    for (let i = choix.length - 1; i > 0; i--) { const j = d(i + 1); [choix[i], choix[j]] = [choix[j], choix[i]]; }
    return choix;
  }
}
