import { e, brut, P, leg, rep, cmd, lien, lig, agir, bref, it } from "../commun/outils.js";
import { cle, joindre, source, complet, citations, ordreDate } from "./littre-base.js";
import { dateMot, origine, parcours } from "./littre-parcours.js";

export const titre = t => `<h1>${e(t)}</h1>`;
export const rang = h => `<div class="l-rang">${h}</div>`;
export const chemin = (a, vue = "article") => vue + "/" + a.id;
const passage = t => `<p class="l-texte">${e(t)}</p>`;
export const mot = a => a.terme.split(/,| ou | \(/)[0];
const italique = t => `<em>${t}</em>`;
const styles = {
  i: italique, e: italique, n: italique, d: t => `<strong>${t}</strong>`, b: t => `<strong><em>${t}</em></strong>`,
  v: t => `<strong class="l-accent">${t}</strong>`,
  a: (t, id) => `<a class="l-renvoi" href="#article/${brut(id)}">${t}</a>`,
};

// Les bornes sont en unités UTF-16. Un changement de style peut tomber au milieu d’un renvoi.
export function compose({ t, x }) {
  if (!Array.isArray(x)) return e(t);
  const plages = x.filter(v => Array.isArray(v) && Object.hasOwn(styles, v[0]) && Number.isInteger(v[1]) &&
    Number.isInteger(v[2]) && v[1] >= 0 && v[1] < v[2] && v[2] <= t.length &&
    (v[0] !== "a" || (Number.isSafeInteger(v[3]) && v[3] > 0)));
  const bornes = [...new Set([0, t.length, ...plages.flatMap(v => [v[1], v[2]])])].sort((a,b) => a-b);
  let h = "";
  for (let i = 1; i < bornes.length; i++) {
    const p = bornes[i - 1], fin = bornes[i]; let s = e(t.slice(p, fin)), lien = false;
    for (const [genre, a, b, id] of plages) if (a <= p && fin <= b && !(genre === "a" && lien)) {
      s = styles[genre](s, id);
      if (genre === "a") lien = true;
    }
    h += s;
  }
  return h;
}
export function ligne(a, sous = "", cible = chemin(a)) {
  let extrait = e(sous || a.apercu);
  if (a.extrait) {
    let i = 0; extrait = "";
    for (const [debut, fin] of a.extrait.plages) {
      extrait += e(a.extrait.texte.slice(i, debut)) + "<mark>" + e(a.extrait.texte.slice(debut, fin)) + "</mark>"; i = fin;
    }
    extrait += e(a.extrait.texte.slice(i)); cible += "/" + a.extrait.indice;
  }
  return `<a class="lig l-ligne" href="#${brut(encodeURI(cible))}">` +
    (a.flexion ? `<small class="l-accent">${e(a.flexion)} →</small>` : "") +
    `${e(a.titre)} <em class="leg">${e(a.nature)}</em><small class="deux">${extrait}</small></a>`;
}
function citation(b, frise = false) {
  const abreviation = b.a && b.o && b.o !== b.a;
  return `<div class="l-citation${frise ? " l-date" : ""}" data-bloc="${brut(b.i)}"><p class="l-texte"><em>${compose(b)}</em></p>` +
    (abreviation ? `<button class="leg" data-acte="reference" aria-expanded="false">${e(source(b))}<span hidden> (${e(b.o)})</span></button>`
      : source(b) ? leg(source(b)) : "") + "</div>";
}
function alinea(b) {
  const retrait = Number.isInteger(b.d) ? Math.max(0, Math.min(4, b.d)) : 0;
  return `<p class="l-texte l-${retrait}" data-bloc="${brut(b.i)}">` +
    (b.n ? `<strong class="l-accent">${e(b.n)}  </strong>` : "") + compose(b) + "</p>";
}
function rubrique(nom, apercu, attributs, h, ouvert = false) {
  return `<details class="l-rubrique" ${attributs}${ouvert ? " open" : ""}><summary><span>${e(nom)}` +
    (apercu ? `<small>${e(apercu)}</small>` : "") + "</span></summary>" + h + "</details>";
}
export function texte(blocs, options, rey, id) {
  let h = "", fin = "";
  for (let i = 0; i < blocs.length; i++) {
    const b = blocs[i];
    if (b.k === "r") {
      const etym = b.t === "Étymologie";
      h += fin + `<details class="l-rubrique" data-bloc="${brut(b.i)}" data-rubrique="${brut(b.t)}"` +
        (etym ? ' id="l-etymologie"' : "") + (options.ouvertes.includes(b.t) ? " open" : "") +
        `><summary><span>${e(b.t)}<small>${e(blocs[i + 1]?.k === "r" ? "" : blocs[i + 1]?.t)}</small></span></summary>`;
      fin = (etym && rey ? lig("Comparer avec Rey", "comparer/" + id) : "") + "</details>";
    } else if (b.k === "c") {
      let citations = citation(b), n = 1;
      while (blocs[i + 1]?.k === "c") { citations += citation(blocs[++i]); n++; }
      h += `<details class="l-citations"${options.citations ? " open" : ""}><summary>${n === 1 ? "Une citation" : n + " citations"}</summary>${citations}</details>`;
    } else h += alinea(b);
  }
  return h + fin;
}

// Couples entrée Littré / vue Bloch vérifiés dans Origines.kt.
const autresAvis = { 204:43, 308:45, 4097:79, 4330:81, 5271:90, 6306:104, 9390:136, 9554:139, 10132:144,
  11890:159, 16627:199, 29601:280, 29732:282, 33444:323, 35073:337, 36411:351, 42715:390, 50893:472,
  57074:527, 62673:577, 63734:583, 67281:614 };
export const reconnu = () => leg("Texte reconnu automatiquement");
export function texteRey(r) {
  return r.blocs.map(b => b.k === "r" ? rep(b.t, "esp") :
    `<div${b.i === r.bloc ? ' id="l-cible-rey"' : ""}>${alinea(b)}</div>`).join("");
}
export function complements({ id, bloch, rey, richelet }) {
  let h = "";
  if (bloch) {
    const nom = autresAvis[id] === bloch.page ? "Bloch et Wartburg, 1964 : autre avis" : bloch.nom;
    h += rubrique(nom, bloch.extrait, 'id="l-bloch"', passage(bloch.texte) + reconnu());
  }
  if (rey) h += rubrique("Rey", rey.texte, 'id="l-rey"', lig("Comparer avec Littré", "comparer/" + id) + texteRey(rey));
  if (richelet) h += rubrique("Richelet · 1680", richelet.texte, 'id="l-richelet"', passage(richelet.texte));
  return h;
}
/** Le TLFi et l'Académie se consultent chez eux : leurs textes ne sont pas repris ici. */
export const ailleursEnLigne = (m, ouvert = false) => rubrique("Autres dictionnaires", ouvert ? "" : "TLFi et Académie, au CNRTL", 'id="l-ailleurs"', [["Trésor de la langue française", ""], ["Académie française", "academie9/"]].map(([n, d]) =>
  `<a class="lig" target="_blank" rel="noopener" href="https://www.cnrtl.fr/definition/${d}${brut(encodeURIComponent(m.toLowerCase()))}">${e(n)}<small>En ligne, cnrtl.fr</small></a>`).join(""), ouvert);
const sensWikt = ([t, usage, exemples], i, n) => `<p class="l-texte">${n > 1 ? `<strong class="l-accent">${i + 1}  </strong>` : ""}${usage ? `<em>${e(usage)}</em> · ` : ""}${e(t)}</p>` +
  exemples.map(([c, r]) => `<div class="l-citation"><p class="l-texte"><em>${e(c)}</em></p>${r ? leg(r) : ""}</div>`).join("");
/** Un mot absent du Littré. */
export function pageAbsent(x) {
  const wikt = x.wikt.map(w => (w.terme !== x.terme || x.wikt.length > 1 ? `<h2>${e(w.terme)}</h2>` : "") + w.natures.map(n => leg(joindre(n.n, n.d)) + n.s.map((s, i) => sensWikt(s, i, n.s.length)).join("") +
    (n.y ? leg("Synonymes : " + n.y.join(", ")) : "") + (n.e ? rep("Étymologie", "esp") + passage(n.e) : "")).join("")).join("");
  return `<article id="l-absent">` + titre(x.terme) + leg("Ce mot n’est pas dans le Littré.") + x.rey.map(r => rep("Rey", "esp") + texteRey(r)).join("") +
    (wikt ? rep("Wiktionnaire", "esp") + wikt : "") + ailleursEnLigne(x.terme, true) + "</article>";
}
export const ligneAbsent = x => `<a class="lig l-ligne" href="#absent/${brut(encodeURIComponent(x.cle))}">${e(x.terme)} <em class="leg">${e(x.nature ?? "")}</em><small class="deux">${e(x.rey?.[0]?.apercu || x.apercu || x.wikt[0].apercu)}</small></a>`;
export function sommaire(a) {
  return `<div class="tete"><h2>Sommaire</h2>${cmd("Fermer", "fermer")}</div>` +
    rang(cmd("Début", "saut", "debut") + a.blocs.filter(b => b.k === "r").map(b => cmd(b.t, "saut", b.i)).join("") +
      [["bloch", "Bloch et Wartburg"], ["rey", "Rey"], ["richelet", "Richelet"]].map(([k,n]) => a[k] ? cmd(n, "saut", k) : "").join("")) +
    lig("Un mot à travers le temps", chemin(a, "temps")) +
    a.sommaire.map(m => agir(joindre(m.n, m.t), "saut", m.b)).join("");
}
export function passages(a, q) {
  const cherche = cle(q);
  if (!cherche) return "";
  const liste = a.blocs.filter(b => cle(complet(b)).includes(cherche));
  return liste.length ? liste.map(b => agir(bref(complet(b), 160), "saut", b.i)).join("") : leg("Aucun passage.");
}
export function dates(a) {
  const { date, an } = dateMot(a, a.rey), langue = a.rey?.langue, filiation = a.rey && origine(a.rey);
  const annee = an ? lien(date, parcours({ decennie: Math.floor(an / 10) * 10 })) : "";
  return rang(annee + (langue ? lien(filiation, parcours({ langue })) : filiation ? `<em>${e(filiation)}</em>` : ""));
}
export function frise(a, auteurs, emplois) {
  const groupes = citations(a.blocs, auteurs);
  for (const [s, vue] of [[a.bloch, "bloch"], [a.richelet, "richelet"]]) if (s?.date)
    groupes.unshift({ date: s.date, ordre: ordreDate(s.date), s, vue });
  let h = "";
  for (const g of groupes.sort((a,b) => a.ordre - b.ordre)) {
    h += rep(g.date, "esp");
    if (g.s) h += `<a class="l-source" href="#${brut(chemin(a, g.vue))}">${it(g.s.extrait || bref(g.s.texte))}${leg(g.s.nom)}</a>`;
    else h += g.liste.map(b => citation(b, true)).join("");
  }
  if (emplois) h += rep("Vos auteurs", "esp") + lig(emplois.texte, emplois.chemin);
  return rep("Un mot à travers le temps") + titre(a.terme) + (h ? `<div class="l-frise">${h}</div>` : leg("Aucune attestation datée."));
}
export function decouverte(a, auteurs, noms = []) {
  const groupes = citations(a.blocs, auteurs);
  const ancienne = groupes.find(g => g.ordre !== Infinity && g.liste.some(b => b.rubrique === "Historique"));
  const premiere = ancienne?.liste.find(b => b.rubrique === "Historique");
  const exemples = a.blocs.filter(b => b.k === "c" && (noms.length ? noms.includes(b.a) : b.rubrique !== "Historique" && auteurs.has(b.a)));
  const classique = exemples.find(b => b.t.length <= 200) || (noms.length && exemples[0]);
  return (premiere ? rep(ancienne.date, "esp") + citation(premiere) : "") +
    (classique && classique !== premiere ? citation({ ...classique, t: bref(classique.t, 200) }) : "");
}
/** Quelques citations, d'auteurs différents autant que possible : la langue classique d'abord, puis l'historique. */
export function exemples(a, n) {
  const toutes = a.blocs.filter(b => b.k === "c"), rang = b => (b.rubrique === "Historique" ? 2 : 0) + (b.t.length > 260 ? 1 : 0), vus = new Set(), choix = [];
  const triees = [...toutes].sort((x, y) => rang(x) - rang(y));
  for (const neuf of [true, false]) for (const b of triees) if (choix.length < n && !choix.includes(b) && (!neuf || !vus.has(b.a || b.o))) { vus.add(b.a || b.o); choix.push(b); }
  return toutes.filter(b => choix.includes(b)).map(b => citation({ ...b, t: bref(b.t, 260) })).join("");
}
/** La page du jour : le sens, des citations, l'étymologie à la demande, et Rey avec sa place dans Vélin. */
export function apercu(a, n, place) {
  const net = t => t.replace(/\*/g, "").replace(/\s*[([]→[^)\]]*[)\]]/g, "");
  return passage(a.apercu) + exemples(a, n) + (a.etymologie ? `<details class="l-etym"><summary>Étymologie</summary>${passage(a.etymologie)}</details>` : "") +
    (a.rey?.extrait ? rep("Rey", "esp") + passage(net(a.rey.extrait)) + rang(place ? lien("Lire dans Vélin  ›", place) : lien("Lire l’article  ›", "rey/" + a.id)) : "");
}
export function recit(a) {
  const t = a.etymologie;
  return passage(a.sens || a.apercu) + (t ? rep("Littré · Étymologie", "esp") + passage(t) : "") +
    (a.rey?.texte ? rep("Rey · Étymologie", "esp") + passage(a.rey.texte) : "");
}
