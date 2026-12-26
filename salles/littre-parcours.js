// Découpage et thèmes de Periodes.kt. Les dates viennent de Rey, à défaut de l’Historique.
import { cle, siecle } from "./littre-base.js";
import { hasardVrai } from "../commun/paquet.js";

export const periodes = [
  ["Le Moyen Âge", 842, 1351], ["Le moyen français", 1352, 1605],
  ["Le français classique", 1606, 1777], ["Le français moderne", 1778, 1877],
];
export const periode = an => periodes.findIndex(([, min, max]) => an >= min && an <= max);
const lointaines = "langues d’Amérique;langues d’Asie et d’Océanie;langues d’Afrique;arabe;persan et turc";
const savants = "Sciences;Médecine et corps;Botanique;Animaux";
export const themes = [
  ["Le fonds gaulois", 0, { langue: "gaulois" }],
  ["Les mots des Francs", 0, { langue: "francique et germanique ancien" }],
  ["Les mots des Normands", 0, { langue: "scandinave" }],
  ["Le latin parlé", 0, { langue: "latin", mode: "héritage" }],
  ["Premiers mots savants", 0, { langue: "latin", mode: "emprunt" }],
  ["Par la Méditerranée", 0, { langue: "arabe;persan et turc" }],
  ["L’invasion des mots savants", 1, { langue: "latin;grec", mode: "emprunt" }],
  ["La langue du Palais", 1, { domaine: "Droit" }],
  ["L’italianisme", 1, { langue: "italien" }],
  ["Mots voyageurs", 1, { langue: lointaines }],
  ["Le fonds français", 1, { mode: "formation" }],
  ["Sciences classiques", 2, { domaine: savants }],
  ["Derniers italianismes", 2, { langue: "italien" }],
  ["Voyages et comptoirs", 2, { langue: lointaines }],
  ["L’anglicisme", 3, { langue: "anglais" }],
  ["Terminologies savantes", 3, { domaine: savants }],
  ["La néologie", 3, { mode: "formation" }],
  ["Mots d’outre-mer", 3, { langue: lointaines }],
].map(([nom, p, f]) => ({ nom, filtre: { periode: String(p), ...f } }));
export const usages = ["Familier", "Courant", "Rare"];
export const usage = n => n < 20 ? "Rare" : n < 300 ? "Familier" : "Courant";
export const code = f => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "" && v != null)).toString();
export const filtre = s => Object.fromEntries(new URLSearchParams(s));
export const parcours = f => "groupe/" + code(f);
export const capitale = t => t.charAt(0).toUpperCase() + t.slice(1);
export function titre(f) {
  const theme = themes.find(t => Object.keys(t.filtre).every(k => f[k] === t.filtre[k]) &&
    Object.keys(f).every(k => k === "usage" || k in t.filtre));
  return theme?.nom || f.auteur || (f.etymon && "Étymon · " + f.etymon) ||
    (f.decennie && f.decennie + "–" + (+f.decennie + 9)) || periodes[f.periode]?.[0] ||
    (f.langue && capitale(f.langue)) || f.domaine || (f.usage && "Usage " + f.usage.toLowerCase()) || "Tous les mots";
}
export function origine({ mode, langue }) {
  const voyelle = /^[aeiouhé]/i.test(langue);
  if (mode === "héritage") return langue ? (voyelle ? "hérité de l’" : "hérité du ") + langue : mode;
  if (mode === "emprunt") return langue ? (voyelle ? "emprunté à l’" : "emprunté au ") + langue : mode;
  if (mode === "obscur") return "origine obscure";
  return [mode, langue].filter(Boolean).join(" · ");
}
export function dateMot(a, r) {
  const n = r?.siecle || a.siecle;
  return { date: r?.date || r?.an || siecle(n), an: r?.an ?? (n ? n * 100 - 50 : null) };
}
export function selection(mots, f, paire) {
  const langues = f.langue?.split(";"), domaines = f.domaine?.split(";");
  return mots.filter(m => (paire ? paire.has(m.id) : !m.exclu) &&
    (f.periode == null || m.periode === +f.periode) && (!f.usage || m.usage === f.usage) &&
    (!f.mode || m.mode === f.mode) && (!langues || langues.includes(m.langue)) &&
    (!domaines || domaines.includes(m.domaine)) && (!f.decennie || Math.floor(m.an / 10) * 10 === +f.decennie));
}
export function melanger(mots, jour) {
  let x = jour + 1;
  const groupes = usages.map(() => []);
  for (const m of mots) groupes[usages.indexOf(m.usage)].push(m);
  for (const g of groupes) for (let i = g.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((i + 1) * x / 4294967296);
    [g[i], g[j]] = [g[j], g[i]];
  }
  return groupes.flat();
}
export function revision(niveau, su, jour) {
  const delais = [1, 3, 7, 16, 35, 90];
  const n = su ? Math.min(niveau + 1, delais.length) : 0;
  return { niveau: n, jour: jour + delais[Math.max(0, n - 1)] };
}
export const echeances = (retenus, jour) => retenus.filter(r => r.jour <= jour).sort((a, b) => a.jour - b.jour || a.id - b.id);
export const verdict = (choix, reponse) => ["Juste", "À une période près"][Math.abs(choix - reponse)] || "Autre période";

export function auteurs(lignes) {
  const index = new Map();
  for (const [nom, debut, fin] of lignes) {
    const noms = lignes.filter(([autre, d, f]) => {
      if (d !== debut || f !== fin) return false;
      const a = " " + cle(nom), b = " " + cle(autre);
      return a.endsWith(b) || b.endsWith(a);
    }).map(r => r[0]).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    index.set(nom, { nom, debut, fin, siecle: Math.floor((debut + fin - 2) / 200) + 1, noms });
  }
  return index;
}

const exclu = `(e.supplement OR e.nature LIKE 'part. pass%' OR (e.nature LIKE '%adv.%' AND e.cle LIKE '%ment')
  OR e.cle IN ('','a','au','aux','ce','ces','cet','cette','dans','de','des','du','en','et','il','ils','je','la','le','les',
  'mais','ne','nous','on','ou','par','pour','que','qui','sa','se','son','sur','tu','un','une','vous')
  OR e.nature LIKE 'prép.%' OR e.nature LIKE 'conj.%' OR e.nature LIKE 'pron.%')`;
const reperes = `SELECT r.id,r.siecle,r.domaine,r.usage,${exclu}
  FROM repere r JOIN entree e ON e.id=r.id WHERE r.id>? ORDER BY r.id LIMIT 4096`;

// Pas d’ATTACH dans le coffre web. Croiser une seule fois les repères légers,
// par lots pour laisser passer les consultations, sans garder le texte des articles.
export class Repertoire {
  constructor(db) { this.db = db; this.verifies = new Map(); }
  auteurs() { return this.noms ??= this.db.lire("SELECT nom,debut,fin FROM auteur ORDER BY debut").then(auteurs); }
  doublets() { return this.paires ??= this.db.lire("SELECT a,b,etymon FROM doublet ORDER BY etymon"); }
  // Un tirage ne doit pas attendre la lecture des 78 599 repères.
  // Des numéros tirés dans tout le dictionnaire : chaque mot a la même chance. « evites » : les mots sortis récemment.
  async hasard(evites = new Set()) {
    const [[max]] = await this.db.lire("SELECT max(id) FROM repere");
    let secours = null;
    for (let essai = 0; essai < 8; essai++) {
      const numeros = [...new Set(Array.from({ length: 48 }, () => 1 + Math.floor(hasardVrai() * max)))];
      const bons = new Set((await this.db.lire(`SELECT r.id FROM repere r JOIN entree e ON e.id=r.id
        WHERE r.id IN (${numeros.join()}) AND r.usage BETWEEN 20 AND 299 AND NOT ${exclu}`)).map(([id]) => id));
      for (const id of numeros) if (bons.has(id)) {
        const a = await this.db.article(id);
        if (a?.etymologie) { if (!evites.has(id)) return a; secours ??= a; }
      }
    }
    return secours;
  }
  index() { return this.preparation ??= this.preparer(); }
  async preparer() {
    const dates = new Map(), mots = [], langues = new Map(), domaines = new Map();
    if (this.db.presente("rey")) {
      let id = 0;
      for (;;) {
        const lot = await this.db.savant.lireDans("rey", "SELECT id,an,date,siecle,mode,langue FROM lien WHERE id>? ORDER BY id LIMIT 4096", [id]);
        if (!lot.length) break;
        for (const [i, an, date, siecle, mode, langue] of lot) dates.set(i, { an, date, siecle, mode, langue });
        id = lot.at(-1)[0];
      }
    }
    for (;;) {
      const lot = await this.db.lire(reperes, [mots.at(-1)?.id ?? 0]);
      if (!lot.length) break;
      for (const [id, s, domaine, u, exclu] of lot) {
        const r = dates.get(id), { an, date } = dateMot({ siecle: s }, r);
        const langue = r?.langue || "";
        mots.push({ id, an, date, periode: periode(an), langue, mode: r?.mode, domaine, usage: usage(u), exclu });
        if (exclu) continue;
        if (langue) langues.set(langue, (langues.get(langue) ?? 0) + 1);
        if (domaine) domaines.set(domaine, (domaines.get(domaine) ?? 0) + 1);
      }
    }
    mots.sort((a, b) => (a.an ?? Infinity) - (b.an ?? Infinity));
    return { mots, langues, domaines };
  }
  async groupe(f, jour) {
    let paire;
    if (f.etymon) paire = new Set((await this.doublets()).filter(r => r[2] === f.etymon).flatMap(([a,b]) => [a,b]));
    let liste = selection((await this.index()).mots, f, paire);
    if (f.auteur) {
      const a = (await this.auteurs()).get(f.auteur);
      if (!a) return [];
      if (!this.verifies.has(a.nom)) this.verifies.set(a.nom, {
        candidats: new Set(await this.db.candidats(a.noms[0])), resultats: new Map(), noms: a.noms
      });
      liste = liste.filter(m => this.verifies.get(a.nom).candidats.has(m.id));
    }
    return jour == null ? liste : melanger(liste, jour);
  }
  // Le nom peut être cité par quelqu’un d’autre. Examiner le champ auteur,
  // seulement jusqu’à avoir rempli la page demandée.
  async page(liste, auteur, limite, caduc = () => false) {
    if (!auteur) return liste.slice(0, limite);
    const v = this.verifies.get(auteur), page = [];
    for (let i = 0; i < liste.length && page.length < limite && !caduc(); i += 16) {
      const lot = liste.slice(i, i + 16), ids = lot.map(m => m.id).filter(id => !v.resultats.has(id));
      if (ids.length) {
        const lignes = await this.db.lire(`SELECT id,contenu FROM entree WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
        await Promise.all(lignes.map(async ([id, contenu]) => {
          const blocs = (await this.db.savant.deplier(contenu)).b;
          v.resultats.set(id, blocs.some(b => b.k === "c" && v.noms.includes(b.a)));
        }));
      }
      page.push(...lot.filter(m => v.resultats.get(m.id)));
    }
    return page.slice(0, limite);
  }
}
