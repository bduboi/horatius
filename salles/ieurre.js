// Ieurre : les règles. Transposé de l'application Android 1.6.
import { Bibliotheque, folio, titreMuet, titreNet, histoireGrevisse, histoireFiche, capitale, moteur } from "./ieurre-base.js";
import { e, brut, P, leg, rep, it, cmd, lig, tete, neuve, jourDe, dateLongue, cle, phrase, ecrit, ecrire } from "../commun/outils.js";
import { tirer } from "../commun/paquet.js";
import { lire } from "../commun/coffre.js";
import { glanes } from "./glanes.js";
let ctx, db, carnet = { gardes: [], vus: [] }, date = new Date(), vue = null, graine = null, hasard = neuve(), requete = "", integral = false, erreur = "";
let jeu = { rang: null, reponse: null }, marge = { genre: "", rang: 0 }, courant = null;
const pages = {};
const garder = p => { pages[p.chemin] = p; const oui = carnet.gardes.some(x => x.chemin === p.chemin);
  return `<button class="garder${oui ? " oui" : ""}" aria-pressed="${oui}" data-acte="garder" data-arg="${brut(p.chemin)}">${oui ? "Gardé" : "Garder"}</button>`; };
const sceneHtml = d => `<div class="filet leg">${e(d.source)}</div><p class="grand" style="margin-top:12px">${e(d.texte)}</p>${leg("Pascal Quignard, Carus · Gallimard")}`;

function enMarge(marges) {
  const genres = ["Historique", "Querelle", "Remarque", "Autres exemples"].filter(g => marges.some(m => m.genre === g));
  if (!genres.length) return "";
  const notes = marges.filter(m => m.genre === marge.genre);
  return `<div id="marge">${rep("En marge", "esp")}<div class="genres">${genres.map(g => { const n = marges.filter(m => m.genre === g).length, oui = marge.genre === g;
    return `<button class="cmd${oui ? " oui" : ""}" aria-expanded="${oui}" data-acte="marge" data-arg="${g}">${g}${n > 1 ? "  " + n : ""}</button>`; }).join("")}</div>`
    + (notes.length ? `<div class="note">${P(notes[marge.rang % notes.length].texte, "moins")}${notes.length > 1 ? cmd("Une autre  ›", "noteSuivante") : ""}</div>` : "") + "</div>";
}
function corps(d, corrige = false) {
  let h = d.scene ? sceneHtml(d) : rep(d.genre === "Fiche" ? "Fiche d’usage" : "Littré  ·  XIXᵉ siècle  ·  " + d.categorie) + `<h1>${e(d.titre)}</h1>` + P(d.texte)
    + (d.juste.trim() ? rep("Correct") + it(d.juste) + rep(d.statut) + it(d.oppose) : "");
  // Sous une phrase d'Ieurre, ni Littré ni Grevisse, sauf pour corriger une réponse.
  if (d.scene && !corrige) return h;
  [d.scene ? "Ieurre" : "Ieurre  ·  " + d.source, "Littré  ·  XIXᵉ siècle", "Grevisse et Goosse  ·  14ᵉ éd."].forEach((nom, i) => {
    if (d.avis[i] === "N’en dit rien.") h += leg(nom.split("  ·")[0] + "  ·  " + d.avis[i]);
    else if (d.avis[i].trim()) h += rep(nom, "esp") + P(d.avis[i]);
  });
  const c = d.genre === "Fiche" && histoireFiche[d.titre];
  if (db.brunot && c) h += lig("Dans l’histoire  ·  § " + c, "brunot/" + c);
  for (const n of d.numeros) h += db.grammaire ? lig("Grevisse et Goosse, 14e éd., § " + n, "section/" + n) : leg("Grevisse et Goosse, 14e éd., § " + n);
  return h;
}
const renvois = d => (!d.scene && d.articles.length ? rep("Littré  ·  XIXᵉ siècle", "esp") + d.articles.map(a => P(a, "moins")).join("") : "")
  + (d.proches.length ? rep("À rapprocher", "esp") + d.proches.map(p => lig(p.groupe + " · " + p.titre, p.chemin)).join("") : "");

function bloc({ genre, texte }) {
  if (genre === "titre") return `<h2>${e(texte)}</h2>`;
  if (genre === "exemple") return P(texte, "ex");
  if (["note", "historique", "remarque"].includes(genre)) {
    const l = texte.split("  "), nom = { R: "Remarque", H: "Historique", B: "Bibliographie", A: "Autres exemples" }[l[0][0]] ?? "Note";
    return `<details><summary>${e(l.length > 1 ? l[0] + "  ·  " + nom : nom)}</summary>${P(l.length > 1 ? l.slice(1).join("  ") : texte, "moins")}</details>`;
  }
  if (genre === "tableau") {
    if (/^data:image\/jpeg;base64,[\w+/=\s]+$/.test(texte)) return `<div class="large" data-acte="zoom"><img alt="Tableau reproduit de l’original" src="${texte.replace(/\s/g, "")}"></div>`;
    if (texte.includes("\t")) return `<div class="large"><table>${texte.split("\n").map(l => "<tr>" + l.split("\t").map(c => `<td>${e(c)}</td>`).join("") + "</tr>").join("")}</table></div>`;
  }
  return P(texte);
}
const vues = {
  async aujourdhui() {
    const j = jourDe(date), carte = await carteDu(j), n = carte ? 1 : 0; let h = "";
    if (n) h += tete(dateLongue(date), "Une autre  ›", "scene") + carte;
    const p = courant = db.point(graine ?? j);
    return h + `<section class="${n ? "point" : ""}">${tete("Un point de grammaire", "Un autre  ›", "point")}${p.sujet && cle(p.sujet) !== cle(p.titre) ? leg(p.sujet) : ""}<h2>${e(p.titre)}</h2>${P(p.texte)}`
      + p.phrases.map(f => `<div class="phrase">${f.mot ? P(f.mot, "mot") : ""}<p><em>${e(f.texte)}</em></p>${f.auteur ? leg(f.auteur) : ""}</div>`).join("")
      + leg(p.source) + enMarge(p.marges) + `<div class="tete">${garder(p)}<a class="cmd" href="#${p.chemin}">Lire la suite  ›</a></div></section>`;
  },
  consulter(tour) {
    if (tour) requete = tour;
    return `<div class="champ"><input id="q" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Un mot, un tour" aria-label="Un mot, un tour" value="${brut(requete)}"><button data-acte="effacer" aria-label="Effacer"${requete ? "" : " hidden"}>×</button></div><div id="suite">${suite()}</div>`;
  },
  carnet() {
    const g = carnet.gardes;
    return "<h1>Carnet</h1>" + (erreur ? leg(erreur) : "") + (g.length ? g.map(p => lig(p.titre, p.chemin, p.source)).join("") + cmd("Exporter en texte", "exporter")
      : it("Rien de gardé.") + leg("« Garder », sous une phrase d’Ieurre ou un point de grammaire, le range ici.")) + ctx.imprimeur(false);
  },
  vus() { return "<h1>Vu récemment</h1>" + (carnet.vus.length ? cmd("Effacer l’historique", "oublier") + carnet.vus.map(p => lig(p.titre, p.chemin, p.source)).join("") : it("Rien encore.")); },
  doc(id) { const d = db.document(id); if (!d) return P("Page indisponible."); voir(d.page); return corps(d) + garder(d.page) + renvois(d); },
  async glane(cle) { return await remarque(cle) ?? P("Cette remarque demande un ouvrage qui n’est pas dans l’appareil."); },
  async source(cle) { return await source(cle) ?? P("Cet article demande un ouvrage qui n’est pas dans l’appareil."); },
  async ouvrage(arg) { return await ouvrage(arg) ?? P("Cet article demande un ouvrage qui n’est pas dans l’appareil."); },
  section: n => paragraphe(n, false),
  brunot: n => paragraphe(n, true),
  liste(nom) {
    const court = nom.replace(/^[GB](?=\d)/, "");
    return `<h1>${e({ Scène: "Phrases d’Ieurre", Fiche: "Fiches", Plan: "Le Bon Usage", Brunot: "Brunot et Bruneau" }[nom] ?? (/^\d/.test(court) ? "§§ " + court.replace("-", "–") : nom))}</h1>`
      + db.parcourir(nom).map(x => x.groupe === "partie" ? `<h2 class="esp">${e(x.titre)}</h2>` : lig(x.titre, x.chemin)).join("");
  },
  jeu() {
    if (!db.questions[jeu.rang]) autreQuestion();
    const q = db.questions[jeu.rang]; let h = "<h1>En faute ?</h1>" + leg("En français écrit soigné. « Critiqué » signale un tour contesté qu’admettent des grammairiens modernes.") + `<p class="grand" style="margin:32px 0">${e(q.phrase)}</p>`;
    if (!jeu.reponse) return h + `<div style="display:flex;gap:26px">${["Correct", "Critiqué", "Fautif"].map(c => cmd(c, "repondre", c)).join("")}</div>`;
    const d = db.document(q.doc);
    return h + `<h2>${e(capitale(q.verdict))}.</h2>` + leg("Votre réponse · " + jeu.reponse) + cmd("Phrase suivante  ›", "question") + (d ? `<div class="esp">${corps(d, true)}</div>` + garder(d.page) + renvois(d) : "");
  },
};
let demande = 0;
/** Pour plusieurs mots, d'abord ce que les ouvrages disent du tour ; les entrées des index viennent dessous. */
async function remplir() {
  const d = document.getElementById("tours"), n = ++demande; if (!d) return; const h = await ctx.toursHtml(requete.trim()).catch(x => (console.warn(x), null)); if (n === demande && d.isConnected && h) d.innerHTML = h + rep("Dans les index", "esp");
}
function suite() {
  if (requete.trim()) {
    let r = db.chercher(requete, integral);
    if (!r.length && !integral) r = db.chercher(requete, true);   // faute d'entrée, chercher de soi-même dans le texte entier
    return (/\S\s+\S/.test(requete) ? `<div id="tours" class="tour"></div>` : "") + (r.length ? "" : P("Rien à signaler sur ces mots.")) + r.map((x, i) => (i && r[i - 1].groupe === x.groupe ? "" : rep(x.groupe === "Remarque" ? "Remarques du Littré" : x.groupe, i ? "esp" : "")) + lig(x.titre, x.chemin, x.extrait)).join("")
      + cmd(integral ? "Retour aux entrées" : "Chercher dans le texte entier", "integral");
  }
  return tete("Au hasard", "D’autres  ›", "pistes") + db.pistes(hasard).map(p => lig(p.titre, p.chemin, [p.sujet, p.source.split(", §")[0]].filter(Boolean).join(" · "))).join("")
    + (carnet.vus.length ? `<div class="tete esp">${rep("Vu récemment")}<a class="cmd" href="#vus">Tout voir  ›</a></div>` + carnet.vus.slice(0, 5).map(p => lig(p.titre, p.chemin, p.source)).join("") : "")
    + rep("Explorer", "esp") + (db.grammaire ? lig("Le Bon Usage, par chapitres", "liste/Plan") : "") + (db.brunot ? lig("L’histoire de la langue, avec Brunot et Bruneau", "liste/Brunot") : "")
    + lig("Fiches d’usage", "liste/Fiche") + lig("Remarques du Littré", "liste/Catégories") + (db.jours.length ? lig("Toutes les phrases d’Ieurre", "liste/Scène") : "") + (db.questions.length ? lig("En faute ? Un petit jeu", "jeu") : "");
}
function paragraphe(n, histoire) {
  const p = db.composition(n, histoire); if (!p) return P("Paragraphe indisponible.");
  const chemin = histoire ? "brunot/" : "section/", i = +n, ouvrage = histoire ? "Brunot et Bruneau" : "Grevisse et Goosse", f = folio(p.debut, histoire), c = !histoire && db.brunot && histoireGrevisse[n];
  const pg = { chemin: chemin + n, titre: titreNet(titreMuet(p.titre) ? p.titre.replace(/^[. ]+|[. ]+$/g, "") + " · § " + n : p.titre), source: `${ouvrage}, § ${n}` };
  voir(pg);
  return leg(histoire ? "Brunot et Bruneau, 1933, § " + n : "Grevisse et Goosse, 14e éd., § " + n) + (p.titre !== "Sans titre" ? `<h1 style="font-size:28px">${e(p.titre)}</h1>` : "")
    + `<div class="tete"><span class="leg">Texte reconnu${f ? " · p. " + f : ""}</span>${garder(pg)}</div>` + (c ? lig("Dans l’histoire  ·  § " + c, "brunot/" + c) : "") + p.blocs.map(bloc).join("")
    + `<div class="tete esp">${i > 1 ? `<a class="cmd" href="#${chemin}${i - 1}">‹  § ${i - 1}</a>` : "<i></i>"}${i < (histoire ? 1087 : 1163) ? `<a class="cmd" href="#${chemin}${i + 1}">§ ${i + 1}  ›</a>` : ""}</div>`;
}
// La phrase du jour reste la même toute la journée ; « Une autre » en pioche une nouvelle. Le paquet est gardé dans le carnet : rien ne revient avant que tout soit sorti.
function piocher() { const { carte, restes } = tirer(carnet.melange, cartes(), vue ?? carnet.jour?.phrase); carnet.melange = restes; return carte; }
function phraseDu(j) {
  if (carnet.jour?.j !== j || !cartes().includes(carnet.jour.phrase)) { carnet.jour = { j, phrase: piocher() }; noter(); }
  return vue ?? carnet.jour.phrase;
}
// Aux phrases d'Ieurre se mêlent des remarques du même ton, prises dans les ouvrages présents. Le site ne connaît que leur place ; l'empreinte garantit que c'est bien le passage choisi.
const ouvrages = { richelet: "Richelet, 1680", bloch: "Bloch et Wartburg", rey: "Rey", brunot: "Brunot et Bruneau", grevisse: "Grevisse et Goosse" };
const parCle = new Map(glanes.map(g => [g.slice(0, 4).join("-"), g])), perdues = new Set();
const livreLa = l => l === "grevisse" ? !!db.grammaire : l === "brunot" ? !!db.brunot : ctx.presente(l);
const cartes = () => [...db.jours, ...[...parCle].filter(([k, g]) => !perdues.has(k) && livreLa(g[0])).map(([k]) => k)];
function empreinte(t) { let h = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h = (Math.imul(h, 33) + (c & 255)) >>> 0; h = (Math.imul(h, 33) + (c >> 8)) >>> 0; } return h; }
async function notice(livre, ref) {
  const dans = (q, v) => ctx.savant.lireDans(livre, q, v);
  if (livre === "rey") { const [a] = await dans("SELECT titre,contenu,ancre FROM article WHERE id=?", [+ref]); return a && { titre: a[0], blocs: (await ctx.savant.deplier(a[1])).b, ancre: a[2] }; }
  const [a] = await dans(livre === "bloch" ? "SELECT titre,texte FROM article WHERE id=?" : "SELECT mot,texte FROM article WHERE cle=?", [livre === "bloch" ? +ref : ref]);
  return a && { titre: a[0], blocs: [{ t: a[1] }] };
}
const net = livre => x => livre === "rey" ? x.replace(/\*/g, "").replace(/\s*\(→[^)]*\)/g, "") : x;
async function passage(k) {
  const g = parCle.get(k); if (!g || !livreLa(g[0])) return null;
  const [livre, ref, ordre, place, longueur, marque] = g; let titre = "", blocs = [], ancre;
  if (livre === "grevisse" || livre === "brunot") blocs[ordre] = { t: (livre === "brunot" ? db.brunot : db.grammaire).lire("SELECT texte FROM bloc WHERE n=? AND ordre=?", [ref, ordre])[0]?.[0] };
  else ({ titre, blocs, ancre } = await notice(livre, ref) ?? { titre, blocs });
  const t = String(blocs[ordre]?.t ?? "").substr(place, longueur); if (empreinte(t) !== marque) return null;
  return { g, t, titre, blocs, nom: ouvrages[livre] + (/^[gb]r/.test(livre) ? ", § " + ref : ""), net: net(livre), ancre };
}
const pageGlane = (k, sujet, nom) => ({ chemin: "glane/" + k, titre: capitale(sujet), source: nom });
async function remarque(k) {
  const p = await passage(k); if (!p) return null;
  const { g: [livre, ref, , , , , sujet, voix], t, net, nom } = p, chemin = livre === "brunot" ? "brunot/" + ref : livre === "grevisse" ? "section/" + ref : "source/" + k;
  return `<div class="filet leg">${e(sujet)}</div><p class="grand" style="margin-top:12px">${e(capitale(net(t)))}</p>${leg((voix ? voix + " · " : "") + nom)}`
    + `<div class="tete">${garder(pageGlane(k, sujet, nom))}<a class="cmd" href="#${brut(encodeURI(chemin))}">Lire l’article  ›</a></div>`;
}
// L'article entier, sous le nom de son propre ouvrage et sans quitter Ieurre ; la remarque choisie y ressort.
async function source(k) {
  const p = await passage(k); if (!p) return null;
  const { g: [livre, , ordre, place, longueur, , sujet], nom } = p;
  return dresser(livre, p, pageGlane(k, sujet, nom), { ordre, place, longueur });
}
function dresser(livre, { titre, blocs, ancre }, page, choisi) {
  const n = net(livre), vers = livre === "rey" && ctx.prete("velin") ? ctx.salle("velin").place(ancre, titre.split(/ \(|,/)[0].length) : "";
  return leg(ouvrages[livre]) + `<h1>${e(capitale(titre === titre.toUpperCase() ? titre.toLowerCase() : titre))}</h1><div class="tete">${vers ? `<a class="cmd" href="#${brut(encodeURI(vers))}">Lire dans Vélin  ›</a>` : `<span class="leg">${livre === "bloch" ? "Texte reconnu" : ""}</span>`}${garder(page)}</div>`
    + blocs.map((b, i) => b.k === "r" ? rep(b.t, "esp") : !b.t ? "" : i !== choisi?.ordre ? P(n(b.t))
      : `<p>${e(n(b.t.slice(0, choisi.place)))}<mark class="choisi">${e(n(b.t.substr(choisi.place, choisi.longueur)))}</mark>${e(n(b.t.slice(choisi.place + choisi.longueur)))}</p>`).join("");
}
/** Un article de Rey, de Bloch ou de Richelet, demandé depuis n'importe quelle salle. */
async function ouvrage(arg) {
  // Rey range parfois un mot dans l'article d'un autre (« vocabulaire » sous « vocable ») : les trois derniers nombres disent où il en parle.
  const [livre, ...r] = arg.split("/"), [ref, ordre, place, longueur] = livre === "rey" ? r.map(Number) : [r.join("/")], a = ["rey", "bloch", "richelet"].includes(livre) && ctx.presente(livre) && await notice(livre, ref); if (!a) return null;
  const page = { chemin: "ouvrage/" + arg, titre: capitale(a.titre.toLowerCase()), source: ouvrages[livre] }; voir(page);
  return dresser(livre, a, page, longueur ? { ordre, place, longueur } : null);
}
async function carteDu(j) {
  for (let i = 0; i < 9; i++) {
    const k = phraseDu(j); if (k === undefined) return "";
    if (!parCle.has(k)) { const d = db.document(k); return sceneHtml(d) + garder(d.page); }
    const h = await remarque(k).catch(() => null); if (h) return h;
    perdues.add(k); if (vue === k) vue = piocher();
  }
  return "";
}
function autreQuestion() { const { carte, restes } = tirer(carnet.questions, db.questions.map((_, i) => i), jeu.rang); carnet.questions = restes; jeu = { rang: carte, reponse: null }; noter(); }
const noter = () => ecrire("ieurre", carnet).then(() => erreur = "", () => erreur = "Écriture impossible.");
function voir(p) { if (carnet.vus[0]?.chemin === p.chemin) return; carnet.vus = [p, ...carnet.vus.filter(x => x.chemin !== p.chemin)].slice(0, 200); noter(); }
let attente;
export default {
  nom: "Ieurre", accent: "#ffda4c", accentClair: "#000", absente: "Ajoutez ieurre.db, puis le Grevisse et le Brunot si vous les avez.",
  onglets: [["aujourdhui", "Aujourd’hui", '<path d="M4 6h16M4 10h16M4 14h11M4 18h7"/>'], ["consulter", "Consulter", '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'], ["carnet", "Carnet", '<circle cx="12" cy="12" r="6"/>']],
  async ouvrir(c) {
    ctx = c; const o = {}; for (const k of ["ieurre", "grevisse", "brunot"]) o[k] = await lire("ouvrages", k);
    if (!o.ieurre && ctx.libre) o.ieurre = new Uint8Array(await (await fetch("libre.db")).arrayBuffer());
    if (!o.ieurre) { db = null; return false; }
    await moteur(); db?.fermer(); db = new Bibliotheque(o); carnet = { gardes: [], vus: [], ...(await ecrit("ieurre", carnet)) }; return true;
  },
  vues, apres(r) { if (r.vue === "consulter") remplir(); if (r.vue === "ouvrage") requestAnimationFrame(() => { const m = document.querySelector("mark.choisi"); if (m && !scrollY && m.getBoundingClientRect().bottom > innerHeight * .8) m.scrollIntoView({ block: "center" }); }); },
  entrer() { marge = { genre: "", rang: 0 }; },
  sources: () => !db ? [] : [...(db.jours.length ? ["Pascal Quignard, Carus, Gallimard, 1990. Citations à vérifier sur papier."] : []), "Grevisse et Goosse, Le Bon Usage, 14ᵉ éd., 2007. Fiches et avis originaux.",
    ...(db.brunot ? ["Brunot et Bruneau, Précis de grammaire historique de la langue française, Masson, 1933. Dans Dernier royaume, Pascal Quignard rappelle que Charles Bruneau était son grand-père maternel."] : [])],
  /** La ligne « Règle » de la feuille du mot : seulement si le mot est le sujet. */
  regle(mot) {
    const q = cle(mot); if (!db || q.length < 2) return null;
    const x = db.chercher(mot).find(x => (x.groupe === "Fiche" && ` ${cle(x.titre)} `.includes(` ${q} `)));
    if (x) { const d = db.document(x.chemin.slice(4)); return { nom: "Règle", source: "Fiche d’usage", texte: d.titre + " · " + phrase(d.texte), chemin: "ieurre/" + x.chemin }; }
    for (const [b, c] of [[db.grammaire, "section/"], [db.brunot, "brunot/"]]) {
      const l = b?.lire("SELECT n,titre FROM paragraphe WHERE n IN (SELECT n FROM indice WHERE cle=?) ORDER BY n", [q]).find(([, t]) => ` ${cle(t)} `.includes(` ${q} `));
      if (l) return { nom: "Règle", source: c === "brunot/" ? "Brunot et Bruneau" : "Grevisse et Goosse", texte: `${titreNet(l[1])} · § ${l[0]}`, chemin: "ieurre/" + c + l[0] };
    }
    return null;
  },
  /** Les trois ouvrages tenus en mémoire, pour qui cherche une expression. */
  a: n => !!(n === "ieurre" ? db : n === "grevisse" ? db?.grammaire : db?.brunot), lire: (n, q, v) => (n === "ieurre" ? db.base : n === "grevisse" ? db.grammaire : db.brunot).lire(q, v),
  /** Retenir un tour de plusieurs mots, depuis n'importe quelle salle. */
  retenir(tour, source) { const chemin = "consulter/" + tour; carnet.gardes = [{ chemin, titre: tour, source: source || "Tour retenu" }, ...carnet.gardes.filter(x => x.chemin !== chemin)]; return noter(); },
  invite: () => db ? "Aujourd’hui : " + db.point(graine ?? jourDe(date)).titre : "",
  reveil() { if (db && jourDe(new Date()) !== jourDe(date)) { date = new Date(); vue = null; graine = null; if (ctx.route().vue === "aujourdhui") ctx.rendre(); } },
  actes: {
    scene() { vue = piocher(); noter(); ctx.rendre(); }, point() { graine = neuve(); marge = { genre: "", rang: 0 }; ctx.rendre(true); }, pistes() { hasard = neuve(); ctx.rendre(true); },
    marge(g) { marge = { genre: marge.genre === g ? "" : g, rang: 0 }; document.getElementById("marge").outerHTML = enMarge(courant.marges); },
    noteSuivante() { marge.rang++; document.getElementById("marge").outerHTML = enMarge(courant.marges); },
    garder(c, b) { const p = pages[c], oui = !carnet.gardes.some(x => x.chemin === c); carnet.gardes = carnet.gardes.filter(x => x.chemin !== c); if (oui) carnet.gardes.unshift({ chemin: c, titre: p.titre, source: p.source }); noter(); b.outerHTML = garder(p); },
    effacer() { requete = ""; integral = false; ctx.rendre(); document.getElementById("q").focus(); },
    integral() { integral = !integral; document.getElementById("suite").innerHTML = ctx.liens(suite()); scrollTo(0, 0); },
    oublier() { carnet.vus = []; noter(); ctx.rendre(); },
    repondre(c) { jeu.reponse = c; ctx.rendre(); scrollTo(0, 0); }, question() { autreQuestion(); ctx.rendre(); scrollTo(0, 0); },
    zoom(_, b) { b.classList.toggle("zoom"); }, exporter() { ctx.partager(carnet.gardes.map(p => p.titre + "\n" + p.source).join("\n\n")); },
  },
  saisie(champ) {
    if (champ.id !== "q") return;
    requete = champ.value; integral = false; champ.nextElementSibling.hidden = !requete; clearTimeout(attente);
    attente = setTimeout(() => { document.getElementById("suite").innerHTML = ctx.liens(suite()); remplir(); scrollTo(0, 0); }, 120);
  },
};
