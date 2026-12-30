// Les clés de « forme » conservent les espaces et les traits d’union, à la différence de celles d’Ieurre.
import { bref, phrase } from "../commun/outils.js";

const graphie = s => s.trim().toLowerCase().normalize("NFC").replaceAll("'", "’");
export function cle(s, jokers = false) {
  const t = graphie(s).normalize("NFD").replaceAll("œ", "oe").replaceAll("æ", "ae");
  return t.replace(jokers ? /[^\p{L}\p{N} *?-]/gu : /[^\p{L}\p{N} -]/gu, "").trim().replace(/ +/g, " ").replace(/\*+/g, "*");
}
const inverser = s => Array.from(s).reverse().join("");
const valide = s => typeof s === "string" && s.length <= 80 && !/\p{Cc}/u.test(s) && !!cle(s);
const mots = /[\p{L}\p{M}\p{N}]+/gu;
export const termes = t => [...new Set((t.match(mots) ?? []).map(s => cle(s)).filter(Boolean))].slice(0, 12);

// unicode61 enlève les accents mais ne décompose pas les ligatures.
function expression(liste) {
  return liste.map(t => {
    const variantes = new Set([t, t.replaceAll("oe", "œ"), t.replaceAll("ae", "æ"), t.replaceAll("oe", "œ").replaceAll("ae", "æ")]);
    return "(" + [...variantes].map(v => '"' + v + '"').join(" OR ") + ")";
  }).join(" AND ");
}

// Damerau-Levenshtein borné à deux. La bande de cinq cases suffit, même si
// une permutation entoure la seconde opération (insertion ou suppression).
export function distance(cible) {
  const n = cible.length, d = Array.from({ length: n + 3 }, () => new Uint16Array(n + 1).fill(3));
  for (let j = 0; j <= n; j++) d[0][j] = j;
  return s => {
    if (Math.abs(s.length - n) > 2) return 3;
    for (let i = 1; i <= s.length; i++) {
      let min = d[i][0] = i;
      for (let j = Math.max(1, i - 2); j <= Math.min(n, i + 2); j++) {
        let v = Math.min(d[i-1][j]+1, d[i][j-1]+1, d[i-1][j-1]+Number(s[i-1] !== cible[j-1]));
        if (i >= 2 && j >= 2) {
          if (s[i-2] === cible[j-1]) {
            if (s[i-1] === cible[j-2]) v = Math.min(v, d[i-2][j-2]+1);
            if (j >= 3 && s[i-1] === cible[j-3]) v = Math.min(v, d[i-2][j-3]+2);
          }
          if (i >= 3 && s[i-3] === cible[j-1] && s[i-1] === cible[j-2]) v = Math.min(v, d[i-3][j-2]+2);
        }
        d[i][j] = v; min = Math.min(min, v);
      }
      if (min > 2) return 3;
    }
    return Math.min(3, d[s.length][n]);
  };
}

export const joindre = (...champs) => champs.filter(Boolean).join(" · ");
export const source = b => [b.a || b.o, b.r].filter(Boolean).join(", ");
export const complet = b => b.t + (source(b) ? " — " + source(b) : "");
export function decoder(doc) {
  let rubrique = "";
  const blocs = [];
  for (const [i, b] of doc.b.entries()) {
    if (!["s", "i", "c", "r"].includes(b?.k) || typeof b.t !== "string") continue;
    if (b.k === "r") rubrique = b.t;
    blocs.push({ ...b, i, rubrique });
  }
  const sens = blocs.find(b => b.k === "s")?.t.trim();
  const etymologie = blocs.find(b => b.k !== "r" && b.rubrique === "Étymologie")?.t;
  const sommaire = (doc.m ?? []).filter(m => Number.isInteger(m?.b) && doc.b[m.b]);
  return { pron: doc.p || "", blocs, sens, etymologie, sommaire };
}

export function extrait(blocs, liste, citations) {
  let meilleur, score = 0;
  for (const b of blocs) {
    if ((b.k === "c") !== citations) continue;
    const t = complet(b), trouves = new Set(); let centre = -1;
    for (const m of t.matchAll(mots)) {
      const q = cle(m[0]);
      if (!liste.includes(q)) continue;
      if (centre < 0) centre = m.index;
      trouves.add(q);
      if (trouves.size === liste.length) break;
    }
    if (trouves.size <= score) continue;
    score = trouves.size;
    const debut = centre > 45 ? Math.max(0, t.lastIndexOf(" ", centre - 35)) : 0;
    const fin = t.indexOf(" ", centre + 110);
    const texte = (debut ? "…" : "") + t.slice(debut, fin < 0 ? t.length : fin).trimEnd() + (fin < 0 ? "" : "…");
    const plages = [...texte.matchAll(mots)].filter(m => liste.includes(cle(m[0]))).map(m => [m.index, m.index + m[0].length]);
    meilleur = { indice: b.i, texte, plages };
    if (score === liste.length) break;
  }
  return meilleur;
}

const colonnes = "e.id,e.terme,e.cle,e.homonyme,e.nature,e.apercu,e.supplement";
const entree = ([id, terme, cle, numero, nature, apercu, supplement]) =>
  ({ id, terme, cle, numero, nature, apercu, supplement, titre: numero ? terme + " · " + numero : terme });
const marques = ids => ids.map(() => "?").join(",");
const ordre = (g, s, t) => (graphie(s) === t ? 0 : 10) + g;      // l'accent décide d'abord : « parle » est Parler, non Parlé
// « propre » : l'article sous le nom de son ouvrage, dans Ieurre ; à défaut d'Ieurre, « chemin » le montre dans le Littré.
const ligne = (nom, texte, chemin, source, propre) => texte ? { nom, source, propre: propre && "ieurre/ouvrage/" + propre, texte: bref(texte), chemin: "littre/" + chemin } : null;
const dater = (date, texte) => joindre(!texte.includes(String(date).split(" · ")[0]) && date, texte);
const facultatif = async f => { try { return await f(); } catch (x) { console.warn(x); return null; } };

export class Dictionnaire {
  constructor({ savant, presente }) {
    this.savant = savant; this.presente = presente;
    this.lire = (q, v) => savant.lireDans("littre", q, v);
  }
  async entrees(ids) {
    const index = new Map();
    for (let i = 0; i < ids.length; i += 400) {
      const lot = ids.slice(i, i + 400);
      for (const r of await this.lire(`SELECT ${colonnes} FROM entree e WHERE id IN (${marques(lot)})`, lot)) index.set(r[0], entree(r));
    }
    return ids.map(id => index.get(id)).filter(Boolean);
  }
  async jour(j) {
    return (await this.lire("SELECT id FROM mot_du_jour WHERE rang=? % (SELECT count(*) FROM mot_du_jour)", [j]))[0]?.[0];
  }
  async article(id) {
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const [r] = await this.lire(`SELECT ${colonnes},r.siecle,e.contenu FROM entree e LEFT JOIN repere r ON e.id=r.id WHERE e.id=?`, [id]);
    return r ? { ...entree(r), siecle: r[7], ...decoder(await this.savant.deplier(r[8])) } : null;
  }
  async exact(texte) {
    const lignes = await this.lire(`SELECT ${colonnes},f.genre,f.graphie FROM forme f JOIN entree e ON e.id=f.id WHERE f.cle=?`, [cle(texte)]);
    const m = graphie(texte);
    return lignes.sort((a, b) => ordre(a[7], a[8], m) - ordre(b[7], b[8], m)).map(r =>
      ({ ...entree(r), genre: r[7], graphie: r[8], flexion: r[7] === 2 ? r[8] : "" }));
  }
  async formes(mot) {
    if (!valide(mot)) return [];
    let choix = await this.exact(mot);
    const memes = choix.filter(x => graphie(x.graphie) === graphie(mot));
    if (memes.length) choix = memes;
    if (choix.some(x => x.genre === 0)) choix = choix.filter(x => x.genre === 0);
    const ids = [...new Set(choix.map(x => x.id))];
    if (!ids.length) return [];
    const lignes = await this.lire(`SELECT f.graphie,e.terme FROM forme f JOIN entree e ON e.id=f.id
      WHERE f.id IN (${marques(ids)}) ORDER BY f.genre,f.graphie`, ids);
    const resultat = new Map();
    for (const [s, titre] of lignes) {
      const f = s.toLowerCase();
      if (!f || /\s|^-|-$/.test(f)) continue;
      if (!resultat.has(f)) resultat.set(f, new Set());
      resultat.get(f).add(titre);
    }
    return [...resultat].map(([forme, titres]) => ({ forme, articles: [...titres].join(", ") }));
  }
  async proches(q, caduc) {
    if (!q || q.length > 60) return [];
    this.lexique ??= this.lire("SELECT cle,id FROM inverse ORDER BY id");
    const d = distance(inverser(q)), un = new Set(), deux = new Set();
    let n = 0;
    for (const [s, id] of await this.lexique) {
      if (++n % 8192 === 0) {
        await new Promise(ok => setTimeout(ok, 0));
        if (caduc()) return [];
      }
      const v = d(s);
      if (v === 1) un.add(id);
      if (v === 2 && deux.size < 12) deux.add(id);
      if (un.size === 12) break;
    }
    return this.entrees([...new Set([...un, ...deux])].slice(0, 12));
  }
  async chercher(texte, mode = "mots", limite = 60, caduc = () => false) {
    const q = cle(texte, true), vides = { lignes: [] };
    if (!q) return vides;
    if (mode === "texte" || mode === "citations") return this.plein(texte, mode === "citations", limite, caduc);
    const trouve = new Map();
    if (mode === "proche") return { lignes: await this.proches(cle(texte), caduc) };
    if (mode === "fin" || mode === "debut" || /[*?]/.test(q)) {
      const motif = cle((mode === "fin" ? "*" : "") + q + (mode === "debut" ? "*" : ""), true);
      const inverse = motif.match(/[^*?]*$/)[0].length > motif.match(/^[^*?]*/)[0].length;
      const ids = await this.lire(`SELECT DISTINCT id FROM ${inverse ? "inverse" : "forme"} WHERE cle GLOB ?
        ${inverse ? "" : "AND genre<2"} LIMIT ?`, [inverse ? inverser(motif) : motif, limite + 1]);
      return { lignes: await this.entrees(ids.slice(0, limite).map(r => r[0])), suite: ids.length > limite };
    }
    for (const r of await this.exact(texte)) if (!trouve.has(r.id)) trouve.set(r.id, r);
    for (const filtre of ["genre<2", "genre=2"]) {
      if (trouve.size > limite || caduc()) break;
      // Beaucoup de flexions peuvent désigner le même verbe. Compter les articles,
      // et non les graphies, avant de décider qu’il n’y a plus de suite.
      const ids = new Map(), lot = 3 * (limite + 1);
      for (let debut = 0; !caduc(); debut += lot) {
        const lignes = await this.lire(`SELECT id,genre,graphie FROM forme WHERE cle>? AND cle<? AND ${filtre}
          ORDER BY cle,genre,id LIMIT ? OFFSET ?`, [q, q + "\uffff", lot, debut]);
        for (const [id, genre, s] of lignes) {
          if (!trouve.has(id) && !ids.has(id)) ids.set(id, genre === 2 ? s : "");
          if (trouve.size + ids.size > limite) break;
        }
        if (lignes.length < lot || trouve.size + ids.size > limite) break;
      }
      for (const r of await this.entrees([...ids.keys()])) trouve.set(r.id, { ...r, flexion: ids.get(r.id) });
    }
    if (!trouve.size && !caduc()) return { lignes: await this.proches(q, caduc), correction: true };
    return { lignes: [...trouve.values()].slice(0, limite), suite: trouve.size > limite };
  }
  async plein(texte, citations, limite, caduc) {
    const liste = termes(texte);
    if (!liste.length) return { lignes: [] };
    const lignes = await this.lire(`SELECT ${colonnes},e.contenu FROM plein JOIN entree e ON e.id=plein.rowid
      WHERE plein.${citations ? "citations" : "texte"} MATCH ? LIMIT ?`, [expression(liste), limite + 1]);
    const resultat = [];
    for (let i = 0; i < Math.min(limite, lignes.length) && !caduc(); i += 6) {
      resultat.push(...await Promise.all(lignes.slice(i, Math.min(i + 6, limite)).map(async r =>
        ({ ...entree(r), extrait: extrait(decoder(await this.savant.deplier(r[7])).blocs, liste, citations) }))));
    }
    return { lignes: resultat, suite: lignes.length > limite };
  }
  async candidats(nom) {
    return (await this.lire("SELECT rowid FROM plein WHERE citations MATCH ?", [expression(termes(nom))])).map(r => r[0]);
  }

  // Les mots que le Littré n'a pas : Rey d'abord, puis le Wiktionnaire (outils/lacunes), qui n'a que ces mots-là.
  async paquet(n) {
    this.paquets ??= new Map();
    if (!this.paquets.has(n)) { if (this.paquets.size > 12) this.paquets.clear(); const [r] = await this.savant.lireDans("complement", "SELECT contenu FROM paquet WHERE n=?", [n]); this.paquets.set(n, r ? await this.savant.deplier(r[0]) : []); }
    return this.paquets.get(n);
  }
  async lacunes(q, debut = false, limite = 12) {
    if (!q || !this.presente("complement")) return [];
    return await facultatif(async () => {
      const lire = (s, v) => this.savant.lireDans("complement", s, v), exact = c => lire("SELECT id,0 o FROM lacune WHERE cle=? UNION ALL SELECT id,1 FROM variante WHERE cle=? AND id NOT IN (SELECT id FROM lacune WHERE cle=?) ORDER BY o,id", [c, c, c]);
      let ids = [];
      if (debut) ids = await lire("SELECT id FROM lacune WHERE cle>? AND cle<? ORDER BY cle LIMIT ?", [q, q + "\uffff", limite]);
      else {
        ids = await exact(q);
        if (!ids.length && /[sx]$/.test(q)) ids = await exact(q.slice(0, -1));
        // Un verbe conjugué : le radical, puis l'infinitif.
        if (!ids.length) { const m = /^(.{2,}?)(?:e|es|ent|ons|ez|a|as|ai|at|ait|ais|aient|ions|iez|ant|ante|antes|ants|ee|ees|er(?:a|ai|as|ait|ais|aient|ont|ons|ez|ions|iez)|erent|asse|assent|ames|ates)$/.exec(q); if (m) for (const c of [m[1] + "er", m[1].replace(/e$/, "") + "er"]) { ids = (await lire("SELECT id FROM lacune WHERE cle=?", [c])); if (ids.length) break; } }
      }
      const l = [];
      for (const [id] of ids) { const x = (await this.paquet(id >> 5))[id & 31]; if (x) l.push({ id, terme: x[0], cle: cle(x[0]), natures: x[1], nature: [...new Set(x[1].map(n => n.n))].join(" ; "), apercu: x[1][0].s[0][0] }); }
      return l;
    }) ?? [];
  }
  async reySeul(q) {
    if (!q || !this.presente("rey")) return [];
    return await facultatif(async () => Promise.all((await this.savant.lireDans("rey", "SELECT id,titre,contenu,ancre FROM article WHERE cle=? ORDER BY id", [q])).map(async ([id, t, o, ancre]) => {
      const { blocs } = decoder(await this.savant.deplier(o)), terme = t.split(/[ ,(]/)[0].toLowerCase();
      return { id, terme, titre: t, ancre, blocs, bloc: -1, apercu: bref(blocs.find(b => b.k !== "r")?.t ?? "") };
    }))) ?? [];
  }
  /** Rien si le Littré a le mot ; sinon ce qu'en disent Rey, puis le Wiktionnaire. */
  async absent(mot) {
    if (!valide(mot)) return null;
    const q = cle(mot); if ((await this.exact(mot)).length) return null;
    const wikt = await this.lacunes(q), rey = await this.reySeul(q), r = rey.length || !wikt.length ? rey : await this.reySeul(wikt[0].cle);
    return r.length || wikt.length ? { cle: q, terme: wikt.find(w => w.cle === q)?.terme ?? wikt[0]?.terme ?? r[0].terme, nature: wikt[0]?.nature ?? "", rey: r, wikt } : null;
  }

  // Les trois demandes simultanées de la feuille partagent la même décompression.
  fiche(mot) {
    if (this.mot !== mot) {
      this.mot = mot;
      this.demande = this.exact(mot).then(l => l.length ? this.article(l[0].id) : null);
    }
    return this.demande;
  }
  async sens(mot) {
    if (!valide(mot)) return null;
    const a = await this.fiche(mot);
    if (!a) {
      const x = await this.absent(mot); if (!x) return null;
      return { source: x.rey.length ? "Rey" : "Wiktionnaire", titre: bref(x.terme), nature: bref(x.nature), pron: "", texte: x.rey[0]?.apercu || bref(x.wikt[0].apercu), chemin: "littre/absent/" + x.cle };
    }
    if (!(a.sens || a.apercu)) return null;
    return { id: a.id, source: "Littré", titre: bref(a.terme), nature: bref(a.nature), pron: bref(a.pron.split(";")[0].trim()),
      texte: bref(a.sens || a.apercu), chemin: "littre/article/" + a.id };
  }
  async richelet(q) {
    if (!this.presente("richelet")) return null;
    return facultatif(async () => {
      const [r] = await this.savant.lireDans("richelet", "SELECT mot,texte,cle FROM article WHERE cle=coalesce((SELECT cible FROM alias WHERE cle=?),?)", [q, q]);
      return r?.[1].trim() ? { titre: r[0], texte: r[1], cle: r[2], date: "1680", nom: "Richelet" } : null;
    });
  }
  async en1680(mot) {
    if (!valide(mot)) return null;
    const a = await this.fiche(mot), r = await this.richelet(a?.cle ?? cle(mot));
    return r && ligne("En 1680", r.texte, a ? "richelet/" + a.id : "ancien/" + r.cle, "Richelet", "richelet/" + r.cle);
  }
  async bloch(q, a, unique = false) {
    if (!this.presente("bloch")) return null;
    return facultatif(async () => {
      const r = await this.savant.lireDans("bloch", `SELECT id,titre,texte,date,page,date_note,accroche,cle FROM article
        WHERE cle=? OR id IN (SELECT id FROM renvoi WHERE cle=?) ORDER BY id`, [q, q]);
      return choisirBloch(r, q, a, unique);
    });
  }
  async rey(id) {
    if (!this.presente("rey")) return null;
    return facultatif(async () => {
      const [r] = await this.savant.lireDans("rey", `SELECT l.bloc,l.an,l.date,l.siecle,l.mode,l.langue,a.titre,a.contenu,a.ancre,a.id
        FROM lien l JOIN article a ON a.id=l.article WHERE l.id=?`, [id]);
      if (!r) return null;
      const [bloc, an, date, siecle, mode, langue, titre, octets, ancre, article] = r, { blocs } = decoder(await this.savant.deplier(octets));
      const b = blocs.find(b => b.i >= bloc && b.k !== "r") ?? blocs.find(b => b.k !== "r");
      if (!b) return null;
      const pivot = Math.max(0, b.t.indexOf(date && b.t.includes(date) ? date : String(an)));
      // Une abréviation (« déb. XIe s. », « P. Guiraud ») ne finit pas une phrase.
      const bornes = [...b.t.matchAll(/(?<![\s(.’'](?:[A-Za-rt-z]|déb|mil|av|apr|Cf|cf|éd|dér))[.!?]\s+(?=[\p{Lu}◆■«])/gu)].map(m => m.index + m[0].length);
      const texte = b.t.slice(bornes.filter(x => x <= pivot).pop() ?? 0, bornes.find(x => x > pivot)).trim();
      // Pour l'accueil : des phrases entières, autant qu'il en tient ; à défaut, le début de la première.
      const depart = b.t.indexOf(texte), jusque = [...bornes, b.t.length].filter(x => x > depart && x - depart <= 420).pop();
      const extrait = jusque ? b.t.slice(depart, jusque).trim() : bref(b.t.slice(depart), 420);
      return { titre, blocs, bloc: b.i, an, date, siecle, mode, langue, texte, extrait, depart, ancre, article };
    });
  }
  async origine(mot) {
    if (!valide(mot)) return null;
    const a = await this.fiche(mot), b = await this.bloch(a?.cle ?? cle(mot), a);
    if (b?.extrait) {
      if (!/^voir /i.test(b.extrait)) return ligne("Origine", dater(b.date, b.extrait), a ? "bloch/" + a.id : "notice/" + b.id, b.nom, "bloch/" + b.id);
      // Un seul renvoi, jamais la date de la cible à la place de celle du mot.
      const cible = b.extrait.slice(5).replace(/\.$/, "").replace(/^l’article « | »$/g, "");
      const x = await this.bloch(cle(cible), null, true);
      if (x?.extrait && !/^voir /i.test(x.extrait)) {
        const titre = x.titre[0].toUpperCase() + x.titre.slice(1).toLowerCase();
        return ligne("Origine", dater(b.date, titre + " : " + x.extrait), "notice/" + x.id, x.nom, "bloch/" + x.id);
      }
    }
    if (!a) return null;
    const r = await this.rey(a.id);
    if (r?.texte) return ligne("Origine", dater(r.date || r.an || siecle(r.siecle || a.siecle), joindre(r.langue, phrase(r.texte))), "rey/" + a.id, "Rey", "rey/" + [r.article, r.bloc, r.depart, r.texte.length].join("/"));
    return ligne("Origine", phrase(a.etymologie || ""), "etymologie/" + a.id, "Littré");
  }
}

const natures = { "s. m.": /^(nom )?masc\./i, "s. f.": /^(nom )?fém\./i, "adj.": /^adj\./i,
  "adv.": /^adv\./i, "v.": /^(verbe|v\. (tr|intr)\.)/i };
export function choisirBloch(lignes, q, a, unique) {
  const directs = lignes.filter(r => r[7] === q);
  if (unique && directs.length !== 1) return null;
  const meme = directs.filter(r => graphie(r[1]) === graphie((a?.terme ?? "").split(/,| ou /)[0]));
  let choix = meme.length ? meme : directs.length ? directs : lignes;
  if (choix.length > 1) {
    const type = Object.keys(natures).find(k => a?.nature.startsWith(k));
    choix = choix.filter(([, titre, t]) => natures[type]?.test(t.slice(t.startsWith(titre) ? titre.length : 0).replace(/^[, ]+/, "")));
  }
  if (choix.length !== 1) return null;
  const [id, titre, texte, date, page, note, accroche] = choix[0];
  let extrait = directs.length ? accroche : "Voir l’article « " + titre + " ».";
  if (extrait.startsWith("Du mot français viennent") && texte.includes(". Du cat. "))
    extrait = "Du catalan " + bref(texte.split(". Du cat. ")[1].split(" (")[0], 140) + ".";
  return { id, titre, texte, page, date: directs.length ? joindre(date, note) : "", extrait, nom: "Bloch et Wartburg" };
}

const romains = " I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI".split(" ");
export const siecle = n => romains[n] ? romains[n] + "ᵉ siècle" : "";
export function ordreDate(date) {
  const s = date.split(" · ")[0], an = s.match(/\d{3,4}/);
  if (an) return +an[0];
  const n = romains.indexOf(s.match(/\b([IVX]+)[eᵉ]/)?.[1]);
  return n > 0 ? (n - 1) * 100 + (s.startsWith("fin ") ? 90 : s.startsWith("milieu ") ? 50 : 1) : Infinity;
}
export function citations(blocs, auteurs) {
  const groupes = new Map(); let epoque;
  for (const b of blocs) {
    if (b.k === "r") epoque = 0;
    const ancien = b.rubrique === "Historique";
    if (ancien && (b.k === "s" || b.k === "i")) {
      const m = b.t.match(/^\W*?([IVX]+)[eᵉ]?\s*(?:s\.|siècle)/i);
      if (m) epoque = romains.indexOf(m[1].toUpperCase());
    }
    if (b.k !== "c") continue;
    const n = (ancien ? epoque : auteurs.get(b.a)?.siecle) || 0;
    if (!groupes.has(n)) groupes.set(n, []);
    groupes.get(n).push(b);
  }
  return [...groupes].map(([n, liste]) => ({ date: siecle(n) || "Sans date", liste, ordre: n > 0 ? n * 100 - 99 : Infinity }))
    .sort((a, b) => a.ordre - b.ordre);
}
