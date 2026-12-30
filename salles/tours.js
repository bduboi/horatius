// Les expressions : un tour de plusieurs mots, plaqué sur les ouvrages. Entier d'abord, puis ses parties d'au moins deux mots, puis le verbe et sa préposition.
// tours.db (outils/tours) dit où ; l'ouvrage lui-même donne le passage. Mêmes règles sur la liseuse : tours.lua.
import CAS from "./cas.js"; import { reconnait } from "./motifs.js";
const plat = s => s.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/\u00ad/g, "").normalize("NFD").replace(/\p{M}/gu, "");
/** Le texte replié en gardant, pour chaque mot, sa place dans l'original. */
export function decouper(t) {
  let s = ""; const o = []; for (let i = 0; i < t.length; i++) for (const c of plat(t[i])) { s += c; o.push(i); }
  return [...s.matchAll(/[a-z0-9]+/g)].map(m => ({ m: m[0], a: o[m.index], b: o[m.index + m[0].length - 1] + 1 }));
}
const LIVRES = ["rey", "grevisse", "brunot", "doc", "bloch", "littre"], NOMS = { rey: "Rey", grevisse: "Grevisse et Goosse", brunot: "Brunot et Bruneau", doc: "Fiches d’Ieurre", bloch: "Bloch et Wartburg", littre: "Littré" }, BASES = { doc: "ieurre" };
// Le poids d'un mot : rien pour l'article, le pronom sujet ou l'auxiliaire ; un demi pour la préposition ; un pour le reste.
const rien = new Set("le un ce son leur je tu il elle on nous vous ils elles me te se lui eux en y ne etre avoir et ou mais donc or car ni du au tout falloir pouvoir".split(" ")), demi = new Set("a de par pour sur dans avec sans sous vers chez entre contre que qui si pas plus comme bien".split(" ")), prepositions = new Set("a de par pour sur en avec contre dans".split(" "));
const poids = l => rien.has(l) ? 0 : demi.has(l) ? .5 : 1, GRADES = ["tete", "prose", "exemple"], MAX = 10;
export class Tours {
  /** lire(base, requête, valeurs) → lignes ; deplier(octets) → objet ; presente(base). */
  constructor({ lire, deplier, presente }) { Object.assign(this, { lire, deplier, presente, formes: new Map() }); }
  async bases(mots) {
    const u = [...new Set(mots)], r = new Map(u.map(m => [m, m])); for (let i = 0; i < u.length; i += 200) { const l = u.slice(i, i + 200); for (const [c, x] of await this.lire("tours", `SELECT cle,lemme FROM forme WHERE cle IN (${l.map(() => "?")})`, l)) r.set(c, x); } return r;
  }
  /** Les mots d'un tour, pour les motifs : forme, lemme, accents, verbe ou non. */
  async analyser(texte) {
    const mots = decouper(texte), b = await this.bases(mots.map(x => x.m)), r = []; for (const x of mots) { const brut = texte.slice(x.a, x.b).toLowerCase(), l = brut === "a" ? "avoir" : b.get(x.m); r.push({ m: x.m, l, brut, verbe: /(er|ir|re)$/.test(l) && (await this.formesDe(l)).size > 12 }); } return r;
  }
  suite(mots) { return mots.split(/\s+/).filter(Boolean).flatMap(m => decouper(m).map(x => new Set([x.m]))); }
  async formesDe(l) { if (!this.formes.has(l)) this.formes.set(l, new Set([l, ...(await this.lire("tours", "SELECT cle FROM forme WHERE lemme=?", [l])).map(x => x[0])])); return this.formes.get(l); }
  async texte(livre, ref, ordre) {
    if (livre === "grevisse" || livre === "brunot") return (await this.lire(livre, "SELECT texte FROM bloc WHERE n=? AND ordre=?", [ref, ordre]))[0]?.[0];
    if (livre === "doc") return (await this.lire("ieurre", "SELECT texte FROM document WHERE id=?", [ref]))[0]?.[0];
    if (livre === "bloch") return (await this.lire("bloch", "SELECT texte FROM article WHERE id=?", [ref]))[0]?.[0];
    const [r] = await this.lire(livre, `SELECT contenu FROM ${livre === "rey" ? "article" : "entree"} WHERE id=?`, [ref]); return r && (await this.deplier(r[0])).b[ordre]?.t;
  }
  async titre(livre, ref) {
    if (livre === "grevisse" || livre === "brunot") return "§ " + ref; if (livre === "doc") return (await this.lire("ieurre", "SELECT titre FROM document WHERE id=?", [ref]))[0]?.[0] ?? "";
    const [r] = await this.lire(livre, `SELECT ${livre === "littre" ? "terme" : "titre"} FROM ${livre === "littre" ? "entree" : "article"} WHERE id=?`, [ref]), t = (r?.[0] ?? "").replace(/^\d+\s+/, "").split(/ \(|,/)[0]; return t && t[0].toUpperCase() + t.slice(1).toLowerCase();
  }
  /** Les endroits d'un texte où le tour paraît : des mots de suite, ou (ecart) le verbe puis sa préposition à quelques mots. */
  trouver(texte, ensembles, ecart = 0) {
    const m = decouper(texte), r = [], n = ensembles.length, sep = /[.,;:!?«»()=]/, va = (e, x) => e.has(x.m) && !(x.m === "a" && e.prep !== undefined && e.prep !== /[àÀA]/.test(texte.slice(x.a, x.b)));
    for (let i = 0; i < m.length; i++) {
      if (!va(ensembles[0], m[i])) continue;
      if (ecart) { for (let j = i + 2; j <= i + ecart + 1 && j < m.length && !sep.test(texte.slice(m[j - 1].b, m[j].a)); j++) { if (/^qu/.test(m[j].m)) break; if (va(ensembles[1], m[j])) { r.push([m[i].a, m[j].b]); break; } } continue; }
      let k = 1; while (k < n && m[i + k] && va(ensembles[k], m[i + k]) && !sep.test(texte.slice(m[i + k - 1].b, m[i + k].a))) k++;
      if (k === n) r.push([m[i].a, m[i + n - 1].b]);
    }
    return r;
  }
  /** Les parties du tour, de la plus longue à la plus courte : { mots, bases, seulTete, ecart }. */
  parties(mots, bases, texte) {
    const r = [], n = mots.length, L = mots.map(x => bases.get(x.m)), P = mots.map((x, i) => L[i] === "a" && !/[àÀA]/.test(texte.slice(x.a, x.b)) ? 0 : poids(L[i]));
    for (let k = Math.min(n, 9); k >= 2; k--) for (let i = 0; i + k <= n; i++) {
      const l = L.slice(i, i + k), p = P.slice(i, i + k), s = p.reduce((a, b) => a + b); if (k < n && (p[0] === 0 || p[k - 1] === 0 || prepositions.has(l[k - 1]) || s < 2 && p.includes(0) || s < 2 && !l.includes("quoi") && !l.includes("que"))) continue;
      if (s >= 1.5 || k === n) r.push({ i, k, l, s, seulTete: s < 2 });
    }
    for (let i = 0; i < n; i++) if (poids(L[i]) === 1 && /(er|ir|re)$/.test(L[i])) for (let j = i + 2; j < n && j <= i + 5; j++) if (prepositions.has(L[j])) { r.push({ i, k: j - i + 1, l: [L[i], L[j]], s: 1.4, seulTete: false, ecart: 4 }); break; }
    return r;
  }
  /** { tour, liste } : liste de { tour, livre, source, titre, grade, avant, mot, apres, chemin, entier } */
  async chercher(texte) {
    if (!this.presente("tours")) return []; const mots = decouper(texte).slice(0, 14); if (mots.length < 2) return [];
    const bases = await this.bases(mots.map(x => x.m)), r = [], pris = new Set(), couverts = [];
    // Ce qu'aucun mot ne peut trouver : les tours reconnus à leur forme (outils/tours/recolte), trois au plus.
    const analyse = await this.analyser(texte); for (const f of CAS) { if (r.length >= 3) break; if (pris.has(f.livre + f.ref) || !this.presente(BASES[f.livre] ?? f.livre) || !reconnait(f, analyse)) continue; const [de, n] = f.place, mots = decouper(await this.texte(f.livre, f.ref, f.ordre) ?? "").slice(de, de + n).map(x => new Set([x.m])), x = mots.length === n && await this.extrait(f.livre, f.ref, f.ordre, mots, { figure: true }, 1); if (x?.mot) { pris.add(f.livre + f.ref); r.push({ ...x, tour: f.nom, entier: true, figure: true }); } }
    for (const p of this.parties(mots, bases, texte)) {
      if (r.length >= MAX) break; if (couverts.some(c => p.i >= c.i && p.i + p.k <= c.i + c.k && c.n >= 3)) continue;
      const nom = p.ecart ? texte.slice(mots[p.i].a, mots[p.i].b) + " … " + texte.slice(mots[p.i + p.k - 1].a, mots[p.i + p.k - 1].b) : texte.slice(mots[p.i].a, mots[p.i + p.k - 1].b);
      const q = p.ecart ? `NEAR("${p.l[0]}" "${p.l[1]}", ${p.ecart})` : `"${p.l.join(" ")}"`, ensembles = await Promise.all(p.l.map(l => this.formesDe(l))); let n = 0;
      for (const [k, l] of p.l.entries()) if (l === "a") { const x = mots[p.ecart && k ? p.i + p.k - 1 : p.i + k]; ensembles[k] = Object.assign(new Set(ensembles[k]), { prep: /[àÀA]/.test(texte.slice(x.a, x.b)) }); }
      for (const [g, c] of GRADES.entries()) {
        if (g && p.seulTete && p.k < mots.length || p.ecart || n >= 5 || r.length >= MAX) continue; let ici = 0;
        for (const [l, ref, ordre] of await this.lire("tours", `SELECT livre,ref,ordre FROM tours JOIN passage ON passage.id=tours.rowid WHERE tours MATCH ? ${p.ecart ? "AND livre IN (1,2,3)" : ""} ORDER BY ${g === 1 ? "livre IN (0,4)," : ""}tours.rowid LIMIT 40`, [`{${c}} : ${q}`])) {
          const livre = LIVRES[l], cle = livre + ref; if (pris.has(cle) || !this.presente(BASES[livre] ?? livre)) continue;
          const x = await this.extrait(livre, ref, ordre, ensembles, p, g); if (!x) continue;
          pris.add(cle); r.push({ ...x, tour: nom, entier: p.k === mots.length }); n++; if (++ici >= (g === 2 ? 2 : p.ecart ? 3 : 4) || r.length >= MAX) break;
        }
      }
      if (!p.seulTete && !p.ecart && n < 5 && r.length < MAX) for (const x of (await this.dansLittre(p, ensembles, pris)).slice(0, n ? 2 : 3)) { r.push({ ...x, tour: nom, entier: p.k === mots.length }); n++; if ( r.length >= MAX) break; }
      if (p.ecart) for (const x of await this.verbe(p, ensembles, pris)) r.push({ ...x, tour: nom });
      if (n) couverts.push({ i: p.i, k: p.k, n });
    }
    // Dans un même rang, la forme même du livre d'abord ; et jamais deux fois le même passage (les remarques viennent du Littré).
    const vus = new Set(), rang = new Map(); for (const x of r) if (!rang.has(x.tour)) rang.set(x.tour, rang.size);
    return r.map((x, i) => ({ x, i, k: rang.get(x.tour) * 100 + x.grade * 10 + (plat(x.mot) === plat(x.tour) || x.figure ? 0 : 1) })).sort((a, b) => a.k - b.k || a.i - b.i).map(o => o.x).filter(x => { const c = plat(x.avant.slice(-30) + x.mot + x.apres.slice(0, 40)); return !vus.has(c) && vus.add(c); });
  }
  async extrait(livre, ref, ordre, ensembles, p, g) {
    const brut = await this.texte(livre, ref, ordre), titre = await this.titre(livre, ref); if (!brut) return null; const t = livre === "rey" ? brut.replace(/\*/g, "").replace(/\s*\(→[^)]*\)/g, "") : brut;
    let [z] = this.trouver(t, ensembles, p.ecart); if (!z) { if (g || !["grevisse", "brunot", "doc"].includes(livre)) return null; z = [0, 0]; }      // nommé dans le titre ou l'index, non dans le passage
    return { livre, source: NOMS[livre], titre, grade: g === 1 && /^(grevisse|brunot)$/.test(livre) && z[1] && /^[^().:—"«»]{0,220}\([^()]*\p{Lu}{3}/u.test(t.slice(z[1])) && !p.figure ? 2 : g, ...couper(t, ...z), chemin: { rey: "ieurre/ouvrage/rey/" + ref, bloch: "ieurre/ouvrage/bloch/" + ref, grevisse: "ieurre/section/" + ref, brunot: "ieurre/brunot/" + ref, doc: "ieurre/doc/" + ref, littre: "littre/article/" + ref }[livre] };
  }
  /** Une construction (« préférer … à ») se lit dans l'article du verbe. */
  async verbe(p, ensembles, pris) {
    const r = []; if (this.presente("ieurre")) for (const [id] of await this.lire("ieurre", "SELECT doc FROM recherche JOIN document ON id=doc WHERE cle=? AND genre<>'Scène' AND lower(titre)=lower(tour) ORDER BY length(titre) LIMIT 1", [p.l[0]])) { if (!pris.has("doc" + id)) { const x = await this.extrait("doc", id, 0, ensembles, p, 0); if (x) { pris.add("doc" + id); r.push(x); } } }
    if (this.presente("littre")) for (const [id] of await this.lire("littre", "SELECT id FROM forme WHERE cle=? AND genre=0 ORDER BY id LIMIT 1", [p.l[0]])) { if (pris.has("littre" + id)) continue; const [a] = await this.lire("littre", "SELECT contenu FROM entree WHERE id=?", [id]), b = (await this.deplier(a[0])).b; for (const c of b.filter(x => x.t && x.k !== "r").sort((x, y) => (x.k === "c") - (y.k === "c"))) { const [z] = this.trouver(c.t, ensembles, p.ecart); if (z) { pris.add("littre" + id); r.push({ livre: "littre", source: NOMS.littre, titre: await this.titre("littre", id), grade: c.k === "c" ? 2 : 1, ...couper(c.t, ...z), chemin: "littre/article/" + id }); break; } } }
    return r;
  }
  /** Le Littré entier, exemples compris, par son propre index : chaque forme du tour, dite en toutes lettres. */
  async dansLittre(p, ensembles, pris) {
    if (!this.presente("littre")) return []; let v = [""]; for (const f of ensembles) { v = v.flatMap(x => [...f].map(y => x ? x + " " + y : y)); if (v.length > 1500) return []; }
    const r = []; for (const [id] of await this.lire("littre", "SELECT rowid FROM plein WHERE plein MATCH ? ORDER BY rowid LIMIT 12", [v.map(x => `"${x}"`).join(" OR ")])) {
      if (pris.has("littre" + id)) continue; const [a] = await this.lire("littre", "SELECT contenu FROM entree WHERE id=?", [id]), blocs = (await this.deplier(a[0])).b, titre = await this.titre("littre", id);
      const ici = blocs.map(b => ({ b, z: b.t && this.trouver(b.t, ensembles)[0] })).filter(x => x.z).sort((x, y) => (x.b.k === "c") - (y.b.k === "c"))[0]; if (!ici) continue;
      pris.add("littre" + id); r.push({ livre: "littre", source: NOMS.littre, titre, grade: ici.b.k === "c" ? 2 : 1, ...couper(ici.b.t, ...ici.z), chemin: "littre/article/" + id, propre: p.l.includes(plat(titre)) });
    }
    return r.sort((a, b) => b.propre - a.propre || a.grade - b.grade).slice(0, 3);
  }
}
/** L'extrait : quelques mots avant, le tour, la suite jusqu'à une fin commode. */
export function couper(t, a, b) {
  let d = Math.max(0, a - 70), f = Math.min(t.length, b + 130); const p = t.slice(d, a).search(/[.!?;◆■]\s+(?=[^.!?;◆■]*$)/); if (p >= 0) d += p + 1; else if (d) d = t.indexOf(" ", d); if (f < t.length) f = t.lastIndexOf(" ", f); if (d > a || d < 0) d = a; if (f < b) f = b;
  const u = x => x.replace(/\s+/g, " "); return { avant: (d && p < 0 ? "…" : "") + u(t.slice(d, a)).trimStart(), mot: u(t.slice(a, b)), apres: u(t.slice(b, f)) + (f < t.length ? "…" : "") };
}
