// Littré, les mots. Les ouvrages restent dans le coffre, les choix du lecteur dans le carnet.
import { e, brut, P, leg, rep, it, cmd, agir, lig, lien, ecrit, ecrire, dateLongue, jourDe, vedette } from "../commun/outils.js";
import { battre } from "../commun/paquet.js";
import { Dictionnaire, joindre, complet, siecle, cle } from "./littre-base.js";
import { Repertoire, code, filtre, parcours, capitale, titre as titreGroupe, periode, periodes, themes, usages,
  dateMot, selection, echeances, revision, verdict } from "./littre-parcours.js";
import { titre, mot, rang, ligne, texte, complements, sommaire, passages, frise, recit, apercu, dates, decouverte,
  texteRey, reconnu, pageAbsent, ligneAbsent, ailleursEnLigne } from "./littre-texte.js";

let ctx, db, index, carnet, date = new Date(), hasard, erreur = "", session, tour = 0;
let requete = "", mode = "mots", limite = 60, attente, recherche = 0, onglet = "favoris", effacement = false;
let nombre = 60, rangMot = 0, pageArticle, reprise;
const aujourdHui = () => jourDe(date);
// Les cinq cents derniers mots sortis au hasard, gardés d'une ouverture à l'autre, ne reviennent pas tout de suite.
const sortis = () => { try { return JSON.parse(localStorage.getItem("littre-sortis")) ?? []; } catch { return []; } };
async function auHasard(jour) {
  const l = sortis(), a = await index.hasard(new Set([...l, jour]));
  if (a) try { localStorage.setItem("littre-sortis", JSON.stringify([...l, a.id].slice(-500))); } catch {}
  return a;
}
const rien = () => P("Article indisponible.");
const nombreMots = n => n === 1 ? "Un mot" : n.toLocaleString("fr-FR") + " mots";
const rubriques = ["Remarque", "Synonyme", "Proverbes", "Historique", "Étymologie", "Supplément", "Prononciation"];
const modes = { mots: "Mots", debut: "Début", fin: "Fin", proche: "Approchée", texte: "Texte", citations: "Citations" };
const onglets = { favoris: "Favoris", revoir: "À réviser", vus: "Vus" };
const menu = (choix, actif, acte) => `<div class="genres l-genres">${Object.entries(choix).map(([k, nom]) =>
  `<button class="cmd${k === actif ? " oui" : ""}" data-acte="${acte}" data-arg="${brut(k)}" aria-pressed="${k === actif}">${e(nom)}</button>`).join("")}</div>`;
const bascule = (label, acte, arg, oui) => `<button class="garder${oui ? " oui" : ""}" data-acte="${acte}" data-arg="${brut(arg)}" aria-pressed="${oui}">${e(label)}</button>`;
const favori = id => bascule("Favori", "favori", id, carnet.favoris.includes(id));
const retenu = id => carnet.retenus.find(r => r.id === +id);
const retenirBouton = id => bascule(retenu(id) ? "Retenu" : "Retenir", "revision", id, !!retenu(id));
const actions = id => rang(favori(id) + retenirBouton(id) + cmd("Partager", "partagerMot", id));
const voir = a => lien("Lire l’article  ›", "article/" + a.id);
const lignes = l => l.map(a => ligne(a)).join("");
const champ = (id, nom, valeur = "") => `<div class="champ"><input id="${brut(id)}" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="${e(nom)}" aria-label="${e(nom)}" value="${brut(valeur)}"><button data-acte="effacer" aria-label="Effacer"${valeur ? "" : " hidden"}>×</button></div>`;
const sauver = async () => {
  try { await ecrire("littre", carnet); erreur = ""; }
  catch { erreur = "Écriture impossible."; return false; }
  return true;
};
async function retenir(id, source = "") {
  if (!db || retenu(id) || !(await db.entrees([+id])).length || retenu(id)) return;
  carnet.retenus.push({ id: +id, source: String(source ?? ""), niveau: 0, jour: jourDe(new Date()) });
  if (!await sauver()) { carnet.retenus = carnet.retenus.filter(r => r.id !== +id); throw new Error(erreur); }
}

async function lire(id, annexes = false) {
  const a = await db.article(+id);
  if (!a) return null;
  [a.rey, a.bloch, a.richelet] = await Promise.all([db.rey(a.id), annexes && db.bloch(a.cle, a), annexes && db.richelet(a.cle)]);
  return a;
}
async function ailleurs(a, nom) {
  try {
    if (!ctx.prete(nom)) return null;
    const s = ctx.salle(nom), t = mot(a);
    const r = await (nom === "velin" ? s.emplois(t, {}) : s.regle(t));
    return r?.texte && r.chemin?.startsWith(nom + "/") ? r : null;
  } catch { return null; }
}
const suite = a => rang(voir(a) + (a.rey ? lien("Comparer", "comparer/" + a.id) : ""));
function presentation(a, niveau) {
  return `<h${niveau}><a href="#article/${brut(a.id)}">${e(a.terme)}</a></h${niveau}>` +
    (a.nature ? leg(a.nature) : "") + dates(a) + apercu(a, niveau === 1 ? 4 : 3, a.rey && ctx.prete("velin") ? ctx.salle("velin").place(a.rey.ancre, a.rey.titre.split(/ \(|,/)[0].length) : "") +
    rang(favori(a.id) + retenirBouton(a.id) + voir(a));
}
async function aujourdhui() {
  const j = aujourdHui(), t = tour, id = await db.jour(j);
  const [a, autre] = await Promise.all([lire(id), hasard || auHasard(id)]);
  if (!a) return rien();
  if (autre && !hasard) {
    autre.rey = await db.rey(autre.id);
    if (t === tour) hasard = autre;
  }
  const dus = echeances(carnet.retenus, j).length;
  return `<div class="tete">${rep(dateLongue(date))}${lien("Explorer  ›", "explorer")}</div>` +
    `<section id="l-jour" aria-label="Mot du jour">${presentation(a, 1)}</section>` +
    (autre ? `<section id="l-hasard" class="point"><div class="tete">${rep("Au hasard")}${cmd("Un autre  ›", "hasard")}</div>${presentation(autre, 2)}</section>` : "") +
    (dus ? lig("À réviser", "carnet/revoir", nombreMots(dus)) : "") + ctx.imprimeur(false);
}
async function autreMot() {
  const t = tour, a = await auHasard(await db.jour(aujourdHui()));
  if (t !== tour || !a) return;
  a.rey = await db.rey(a.id);
  if (t === tour) { hasard = a; return ctx.rendre(true); }
}

async function resultats(q, type, max, caduc) {
  if (!q.trim()) {
    return lig("Explorer", "explorer") + (carnet.vus.length ? rep("Vus récemment", "esp") +
      lignes(await db.entrees(carnet.vus.slice(0, 8))) + rang(lien("Tout voir  ›", "carnet/vus")) : "");
  }
  const [r, x] = await Promise.all([db.chercher(q, type, max, caduc), type === "mots" ? db.absent(q) : null]);
  // Le Littré d'abord ; après lui seulement, les mots qu'il n'a pas.
  const suite = type === "mots" && !r.suite && !/[*?]/.test(q) && q.trim().length > 2 ? (await db.lacunes(cle(q), true)).filter(w => !x?.wikt.some(y => y.id === w.id)) : [];
  if (caduc()) return "";
  const absents = (x ? rep(x.rey.length ? "Absent du Littré · Rey" : "Absent du Littré · Wiktionnaire") + ligneAbsent(x) : ""), autres = suite.length ? rep("Absents du Littré", "esp") + suite.map(ligneAbsent).join("") : "";
  if (absents || (r.correction && autres)) return absents + autres + (r.lignes.length ? leg("Dans le Littré, vouliez-vous dire…") + lignes(r.lignes) : "");
  return (!r.lignes.length ? leg("Aucun résultat.") : r.correction ? leg("Vouliez-vous dire…") : "") +
    lignes(r.lignes) + (r.suite ? cmd("Voir la suite", "plus") : "") + autres;
}
async function absent(arg) {
  const x = await db.absent(decodeURIComponent(arg)); return x ? pageAbsent(x) + ctx.imprimeur(false) : rien();
}
async function chercher() {
  const n = recherche;
  return champ("q", "Rechercher un mot", requete) + `<div id="l-modes">${menu(modes, mode, "mode")}</div>` +
    `<div id="suite" aria-live="polite">${await resultats(requete, mode, limite, () => n !== recherche)}</div>`;
}
function actualiser(premier = false, delai = 0, garder = false) {
  clearTimeout(attente);
  const n = ++recherche, cible = document.getElementById("suite");
  const caduc = () => n !== recherche || !cible?.isConnected;
  attente = setTimeout(async () => {
    try {
      const h = await resultats(requete, mode, limite, caduc);
      if (caduc()) return;
      cible.innerHTML = ctx.liens(h);
      if (premier && requete.trim()) cible.querySelector(".l-ligne")?.click();
      else if (!garder) scrollTo(0, 0);
    } catch { if (!caduc()) cible.innerHTML = leg("Recherche impossible."); }
  }, delai);
}
const pas = () => ["citations", "texte"].includes(mode) ? 24 : 60;

async function article(arg) {
  const t = tour, [id] = arg.split("/"), a = await lire(id, true);
  if (!a) return rien();
  const [voisins, homonymes, livres, regle] = await Promise.all([db.entrees([a.id - 1, a.id + 1]),
    a.numero ? db.exact(a.cle) : [], ailleurs(a, "velin"), ailleurs(a, "ieurre")]);
  if (t !== tour) return "";
  pageArticle = a;
  if (carnet.vus[0] !== a.id) { carnet.vus = [a.id, ...carnet.vus.filter(i => i !== a.id)]; sauver(); }
  const autres = homonymes.filter(x => x.genre === 0 && x.id !== a.id);
  const renvois = [livres, regle].filter(Boolean).map(l => lig(l.nom, l.chemin, l.texte)).join("");
  const [avant, apres] = [voisins.find(x => x.id < a.id), voisins.find(x => x.id > a.id)];
  return `<article id="l-article" data-id="${brut(a.id)}">` + (a.supplement ? rep("Supplément") : "") + titre(a.titre) +
    leg(joindre(a.nature, a.pron)) + dates(a) + (a.rey?.texte ? P(a.rey.texte, "leg l-texte") : "") +
    actions(a.id) + (autres.length ? rep("Homonymes", "esp") + rang(autres.map(x => lien(joindre(x.numero, x.nature || x.terme), "article/" + x.id)).join("")) : "") +
    `<div class="l-outils">${cmd("Sommaire", "sommaire")}${cmd("Chercher", "dansArticle")}<button class="cmd" id="l-reprendre" data-acte="reprendre" hidden>Reprendre</button>` +
    `<button class="cmd" data-acte="citations" aria-pressed="${carnet.citations}">Citations</button></div>` +
    texte(a.blocs, carnet, a.rey, a.id) + complements(a) + ailleursEnLigne(mot(a)) + lig("Un mot à travers le temps", "temps/" + a.id) + renvois +
    rang(cmd("Partager l’article", "partagerArticle") + cmd("Début", "saut", "debut")) +
    `<div class="tete l-voisins">${avant ? lien("‹  " + avant.titre, "article/" + avant.id) : "<span></span>"}${apres ? lien(apres.titre + "  ›", "article/" + apres.id) : ""}</div></article>`;
}
function saut(cible, memoriser = true) {
  const page = document.getElementById("l-article");
  if (!page) return;
  const b = cible === "debut" ? page : /^\d+$/.test(cible) ? page.querySelector(`[data-bloc="${cible}"]`) :
    document.getElementById(cible === "rey" ? "l-cible-rey" : "l-" + cible);
  if (!b) return;
  if (memoriser && reprise == null) {
    reprise = scrollY; document.getElementById("l-reprendre").hidden = false;
    page.querySelector("[data-acte=citations]").hidden = true;
  }
  for (let p = b; p && p !== page; p = p.parentElement) if (p.tagName === "DETAILS") p.open = true;
  b.scrollIntoView({ block: "start" });
}
async function temps(id) {
  const a = await lire(id, true);
  if (!a) return rien();
  return frise(a, await index.auteurs(), await ailleurs(a, "velin")) + ctx.imprimeur(false);
}
async function comparer(id) {
  const a = await lire(id);
  if (!a?.rey) return rien();
  const l = a.blocs.filter(b => ["Étymologie", "Historique"].includes(b.rubrique));
  return titre(a.terme) + `<div class="l-comparer"><section tabindex="0" aria-label="Littré">${rep("Littré")}` +
    (l.length ? texte(l, { ...carnet, ouvertes: ["Historique", "Étymologie"] }) : P(a.apercu)) +
    `</section><section tabindex="0" aria-label="Rey">${rep("Rey")}${texteRey(a.rey)}</section></div>`;
}
async function notice(id) {
  if (!ctx.presente("bloch")) return rien();
  const [r] = await ctx.savant.lireDans("bloch", "SELECT titre,texte FROM article WHERE id=?", [+id]);
  return r ? rep("Bloch et Wartburg") + titre(r[0]) + P(r[1], "l-texte") + reconnu() : rien();
}
async function ancien(q) {
  const r = await db.richelet(q);
  return r ? rep("Richelet · 1680") + titre(r.titre) + P(r.texte, "l-texte") : rien();
}

// Explorer. Une adresse conserve tous les filtres, y compris ceux d’un thème.
function explorer() {
  return titre("Explorer") + lig("Mot au hasard", "parcourir") + lig("Périodes et thèmes", "periodes") +
    (ctx.presente("rey") ? lig("D’où viennent les mots", "origines") : "") + lig("Domaines", "domaines") +
    lig("Doublets", "doublets") + lig("Écrivains", "ecrivains") + lig("Tous les mots", "groupe");
}
async function epoques() {
  const { mots } = await index.index(), effectifs = periodes.map((p, i) => selection(mots, { periode: i }).length);
  return titre("Périodes et thèmes") + leg("Périodes et thèmes d’après Jacqueline Picoche. Listes tirées du Littré" + (ctx.presente("rey") ? " et de Rey." : ".")) +
    periodes.map(([nom, a, b], i) => {
      const n = effectifs[i], largeur = 100 * n / Math.max(1, ...effectifs);
      return `<a class="lig esp" href="#groupe/periode=${i}">${e(nom)}<small>${e(joindre(a + "–" + b, nombreMots(n)))}</small><span class="l-bande" style="width:${largeur}%"></span></a>` +
        themes.filter(t => +t.filtre.periode === i).map(t => {
          const total = selection(mots, t.filtre).length;
          return total ? lig(joindre(t.nom, total), parcours(t.filtre)) : "";
        }).join("");
    }).join("");
}
async function liste(type) {
  const r = await index.index(), langues = type === "langue";
  return titre(langues ? "Origines" : "Domaines") + [...(langues ? r.langues : r.domaines)].sort((a,b) => b[1] - a[1])
    .map(([k, n]) => lig(capitale(k), parcours({ [type]: k }), nombreMots(n))).join("");
}
async function doublets() {
  const paires = await index.doublets(), articles = new Map((await db.entrees(paires.flatMap(([a,b]) => [a,b]))).map(a => [a.id, a.titre]));
  return titre("Doublets") + paires.map(([a,b,etymon]) => lig(joindre(articles.get(a), articles.get(b)), parcours({ etymon }), etymon)).join("");
}
async function ecrivains() {
  const auteurs = [...(await index.auteurs()).values()].filter(a => a.nom === a.noms.at(-1)).sort((a,b) => a.siecle - b.siecle);
  return titre("Écrivains") + auteurs.map((a,i) => (auteurs[i-1]?.siecle === a.siecle ? "" : rep(siecle(a.siecle), "esp")) +
    lig(a.nom, parcours({ auteur: a.nom }), a.debut + "–" + a.fin)).join("");
}
const filtres = { periode: "Période", langue: "Origine", domaine: "Domaine", usage: "Usage" };
function choix(f) {
  return rang(Object.entries(filtres).map(([k, nom]) => {
    if (k === "langue" && !ctx.presente("rey")) return "";
    const val = k === "periode" ? periodes[f[k]]?.[0] : f[k];
    return cmd(val?.includes(";") ? "Plusieurs " + nom.toLowerCase() + "s" : val || nom, "filtrer", k);
  }).join("") + (code(f) ? lien("Tout effacer", "groupe") : ""));
}
async function filtrer(k) {
  const t = tour, f = filtre(ctx.route().arg), r = await index.index();
  if (t !== tour) return;
  const valeurs = k === "periode" ? periodes.map(([nom],i) => [String(i),nom]) :
    (k === "usage" ? usages : [...(k === "langue" ? r.langues : r.domaines).keys()].sort((a,b) => a.localeCompare(b, "fr"))).map(v => [v, capitale(v)]);
  if (k === "langue") delete f.mode;
  ctx.feuille(ctx.liens(rep(filtres[k]) + [["", "Sans filtre"], ...valeurs].map(([v,nom]) => lig(nom, parcours({ ...f, [k]: v }))).join("")));
}
async function groupe(arg) {
  const f = filtre(arg), t = tour, liste = await index.groupe(f);
  const page = await index.page(liste, f.auteur, nombre + 1, () => t !== tour);
  if (t !== tour) return "";
  const suite = page.length > nombre, l = page.slice(0, nombre);
  if (l.length && arg !== carnet.groupe) { carnet.groupe = arg; sauver(); }
  const articles = await db.entrees(l.map(m => m.id)), dates = new Map(l.map(m => [m.id, m.date]));
  return titre(titreGroupe(f)) + choix(f) + (l.length ? lig("Parcourir ces mots", "parcourir/" + code(f)) +
    rep(f.auteur && suite ? "Articles" : nombreMots(f.auteur ? l.length : liste.length), "esp") +
    articles.map(a => ligne(a, joindre(dates.get(a.id), a.apercu))).join("") + (suite ? cmd("Voir la suite", "suivants") : "") : leg("Aucun mot."));
}
let paquet;
async function parcourir(arg) {
  const f = filtre(arg), j = aujourdHui(), t = tour;
  if (paquet?.arg !== arg || paquet.j !== j) {
    const liste = battre(await index.groupe(f));      // rebattu à chaque fois : jamais deux fois la même suite
    if (t !== tour) return "";
    paquet = { liste, arg, j }; rangMot = 0;
  }
  const page = await index.page(paquet.liste, f.auteur, rangMot + 2, () => t !== tour);
  if (t !== tour || !page.length) return leg("Aucun mot.");
  rangMot %= page.length;
  const a = await lire(page[rangMot].id), auteurs = await index.auteurs();
  if (!a || t !== tour) return rien();
  if (arg !== carnet.groupe) { carnet.groupe = arg; sauver(); }
  return `<div class="tete">${rep(arg ? titreGroupe(f) : "Mot au hasard")}${page.length > 1 ? cmd("Suivant  ›", "suivant") : ""}</div>` +
    titre(a.titre) + leg(a.nature) + dates(a) + actions(a.id) + recit(a) + decouverte(a, auteurs, auteurs.get(f.auteur)?.noms) +
    suite(a) + rang((rangMot ? cmd("‹  Précédent", "precedent") : "") + (page.length > 1 ? cmd("Mot suivant  ›", "suivant") : ""));
}

async function listeCarnet() {
  const debut = titre("Carnet") + menu(onglets, onglet, "carnet") + (erreur ? leg(erreur) : "");
  if (onglet === "revoir") return debut + await revoir();
  const favoris = onglet === "favoris", ids = favoris ? carnet.favoris : carnet.vus;
  if (!ids.length) return debut + it(favoris ? "Aucun favori." : "Rien encore.") + ctx.imprimeur(false);
  let articles;
  if (favoris && carnet.alphabet) articles = [...ids].sort((a,b) => a-b);
  else articles = ids;
  const outils = favoris ? rang(cmd(carnet.alphabet ? "Les plus récents" : "Ordre alphabétique", "tri") + cmd("Partager", "exporter")) :
    effacement ? rang(cmd("Annuler", "annuler") + cmd("Tout effacer", "vider")) : cmd("Effacer l’historique", "confirmer");
  return debut + outils + lignes(await db.entrees(articles.slice(0, nombre))) +
    (ids.length > nombre ? cmd("Voir la suite", "suivants") : "") + ctx.imprimeur(false);
}
async function revoir() {
  const t = tour, j = aujourdHui(), tous = carnet.retenus, dus = echeances(tous, j);
  let h = leg(tous.length + (tous.length > 1 ? " retenus" : " retenu") + " · " + dus.length + " à revoir");
  if (dus.length) h += agir("Réviser " + (dus.length === 1 ? "un mot" : Math.min(dus.length, 10) + " mots"), "commencer");
  else {
    const f = filtre(carnet.groupe), ids = new Set(tous.map(r => r.id));
    const l = (await index.groupe(f, j)).filter(m => !ids.has(m.id));
    const mots = await index.page(l, f.auteur, 5, () => t !== tour);
    h += it("Rien à revoir aujourd’hui.") + rep("Mots à découvrir", "esp") + leg(titreGroupe(f)) +
      (mots.length ? (await db.entrees(mots.map(m => m.id))).map(a => ligne(a) + retenirBouton(a.id)).join("") : lig("Explorer", "explorer"));
  }
  if (!tous.length) return h;
  const liste = [...tous].sort((a,b) => a.jour - b.jour || a.id - b.id);
  const articles = await db.entrees(liste.slice(0, nombre).map(r => r.id));
  return h + rep("Retenus", "esp") + articles.map(a => {
    const r = retenu(a.id), prochain = r.jour <= j ? "Aujourd’hui" : new Date(r.jour * 864e5).toLocaleDateString("fr-FR", { timeZone: "UTC" });
    return ligne(a, joindre(prochain, r.source, a.apercu)) + retenirBouton(a.id);
  }).join("") + (liste.length > nombre ? cmd("Voir la suite", "suivants") : "");
}
async function seance() {
  if (!session) return lig("À réviser", "carnet/revoir");
  const { ids, position, choix, verso, echecs } = session;
  if (position === ids.length) return titre("Séance terminée") + P(echecs === 0 ? "Aucun sens à reprendre." :
    echecs === 1 ? "Un sens à revoir demain." : echecs + " sens à revoir demain.") + lig("Terminer", "carnet/revoir");
  const a = await lire(ids[position]);
  if (!a) return rien();
  const { an } = dateMot(a, a.rey), p = periode(an);
  let h = rep(`Réviser · ${position + 1} sur ${ids.length}`) + titre(a.titre);
  if (choix == null && p >= 0) return h + P("De quand date ce mot ?") +
    periodes.map(([nom, d, f], i) => agir(nom, "dater", i, d + "–" + f)).join("");
  h += leg(p < 0 ? "Période indéterminée" : joindre(verdict(choix, p), periodes[p][0])) + dates(a);
  return h + (verso ? recit(a) + rang(cmd("À revoir", "juger", 0) + cmd("Je savais", "juger", 1)) :
    P("Quel sens donneriez-vous à ce mot ?") + cmd("Retourner", "retourner")) + (erreur ? leg(erreur) : "");
}
async function juger(su) {
  const s = session;
  if (!s?.verso || s.attente) return;
  const r = retenu(s.ids[s.position]);
  if (!r) return;
  s.attente = true;
  const avant = { ...r };
  Object.assign(r, revision(r.niveau, su === "1", aujourdHui()));
  if (await sauver()) { s.position++; s.choix = null; s.verso = false; if (su === "0") s.echecs++; }
  else Object.assign(r, avant);
  s.attente = false;
  if (ctx.route().salle === "littre" && ctx.route().vue === "seance") { scrollTo(0, 0); ctx.rendre(); }
}

const actes = {
  hasard: autreMot,
  mode(k) {
    mode = k; limite = pas();
    for (const b of document.querySelectorAll("#l-modes button")) {
      const oui = b.dataset.arg === mode; b.classList.toggle("oui", oui); b.setAttribute("aria-pressed", oui);
    }
    actualiser();
  },
  effacer(_, b) {
    const q = b.previousElementSibling; q.value = ""; q.focus();
    if (q.id === "q") actes.mode("mots");
    saisie(q);
  },
  plus() { limite += pas(); actualiser(false, 0, true); },
  suivants() { nombre += 60; ctx.rendre(true); },
  suivant() { rangMot++; scrollTo(0, 0); ctx.rendre(); },
  precedent() { rangMot = Math.max(0, rangMot - 1); scrollTo(0, 0); ctx.rendre(); },
  filtrer,
  sommaire() { ctx.feuille(ctx.liens(sommaire(pageArticle))); },
  dansArticle() {
    const f = ctx.feuille(champ("l-requete", "Dans l’article") + '<div id="l-passages" aria-live="polite"></div>');
    f.querySelector("input").focus();
  },
  saut(cible) { ctx.fermerFeuille(true); saut(cible); },
  reprendre(_, b) {
    b.hidden = true; document.querySelector("#l-article [data-acte=citations]").hidden = false;
    scrollTo(0, reprise); reprise = null;
  },
  reference(_, b) { const s = b.querySelector("span"); s.hidden = !s.hidden; b.setAttribute("aria-expanded", !s.hidden); },
  citations(_, b) {
    carnet.citations = !carnet.citations; sauver(); b.setAttribute("aria-pressed", carnet.citations);
    for (const d of document.querySelectorAll("#l-article .l-citations")) d.open = carnet.citations;
    if (ctx.route().vue === "apropos") ctx.rendre(true);
  },
  rubrique(nom) {
    const l = carnet.ouvertes; carnet.ouvertes = l.includes(nom) ? l.filter(n => n !== nom) : [...l, nom];
    sauver(); ctx.rendre(true);
  },
  async partagerMot(id) {
    const [a] = await db.entrees([+id]);
    if (a) ctx.partager(joindre(a.titre, a.nature) + "\n" + a.apercu);
  },
  partagerArticle() {
    const a = pageArticle;
    const visibles = new Set([...document.querySelectorAll("#l-article [data-bloc]")].filter(b => b.getClientRects().length).map(b => +b.dataset.bloc));
    ctx.partager(joindre(a.titre, a.nature) + "\n\n" + a.blocs.filter(b => visibles.has(b.i)).map(complet).join("\n\n") +
      "\n\nÉmile Littré, Dictionnaire de la langue française.\nXML · François Gannaz, littre.org (CC BY-SA 3.0).");
  },
  async exporter() {
    const favoris = await db.entrees(carnet.alphabet ? [...carnet.favoris].sort((a,b) => a-b) : carnet.favoris);
    ctx.partager(favoris.map(a => joindre(a.titre, a.nature) + "\n" + a.apercu).join("\n\n"));
  },
  favori(id, b) {
    if (carnet.favoris.includes(+id)) carnet.favoris = carnet.favoris.filter(n => n !== +id);
    else carnet.favoris.unshift(+id);
    b.outerHTML = favori(+id); sauver();
  },
  async revision(id, b) {
    b.disabled = true;
    if (retenu(id)) { carnet.retenus = carnet.retenus.filter(r => r.id !== +id); await sauver(); }
    else try { await retenir(id); } catch { b.disabled = false; b.textContent = erreur; return; }
    if (!b.isConnected) return;
    if (ctx.route().vue === "carnet") ctx.rendre(true);
    else b.outerHTML = retenirBouton(+id);
  },
  carnet(k) { onglet = k; effacement = false; nombre = 60; scrollTo(0, 0); ctx.rendre(); },
  tri() { carnet.alphabet = !carnet.alphabet; sauver(); ctx.rendre(true); },
  confirmer() { effacement = true; ctx.rendre(true); },
  annuler() { effacement = false; ctx.rendre(true); },
  async vider() { if (effacement) { carnet.vus = []; effacement = false; await sauver(); ctx.rendre(); } },
  commencer() {
    session = { ids: echeances(carnet.retenus, aujourdHui()).slice(0, 10).map(r => r.id), position: 0, echecs: 0 };
    ctx.aller("littre/seance");
  },
  dater(i) { session.choix = +i; ctx.rendre(); },
  retourner() { session.verso = true; ctx.rendre(); },
  juger,
};

function saisie(q) {
  if (!["q", "l-requete"].includes(q.id)) return;
  q.nextElementSibling.hidden = !q.value;
  if (q.id === "q") { requete = q.value; limite = pas(); actualiser(false, 110); }
  else document.getElementById("l-passages").innerHTML = ctx.liens(passages(pageArticle, q.value));
}
function valider(q) {
  if (q.id === "q") { requete = q.value; actualiser(true); }
  if (q.id === "l-requete") document.querySelector("#l-passages button")?.click();
}

// Un toucher dans une ligne consulte le mot, la sélection de texte garde la pastille commune.
function toucher(x) {
  if (x.target.closest("a,button,summary") || !x.target.closest(".l-texte") || !getSelection()?.isCollapsed) return;
  const p = document.caretPositionFromPoint?.(x.clientX, x.clientY) ?? document.caretRangeFromPoint?.(x.clientX, x.clientY);
  const n = p?.offsetNode ?? p?.startContainer, i = p?.offset ?? p?.startOffset;
  if (n?.nodeType !== 3 || !x.target.contains(n)) return;
  for (const m of n.data.matchAll(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu)) {
    if (i < m.index || i > m.index + m[0].length) continue;
    const r = new Range(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
    if ([...r.getClientRects()].some(b => x.clientX >= b.left && x.clientX <= b.right && x.clientY >= b.top && x.clientY <= b.bottom))
      ctx.consulter(vedette(m[0]));
    break;
  }
}
const vues = { aujourdhui, chercher, carnet: listeCarnet, article, absent, temps, comparer, notice, ancien, explorer,
  periodes: epoques, domaines: () => liste("domaine"), origines: () => liste("langue"), ecrivains, doublets, groupe, parcourir, seance,
  bloch: article, richelet: article, rey: article, etymologie: article };
// La maison rend le défilement. Rétablir d’abord la hauteur de la page
// (rubriques dépliées et suites déjà demandées) quand on revient en arrière.
const etats = new Map();
const place = r => (globalThis.history?.state?.n ?? "") + r.chemin;
function entrer(r) {
  tour++; recherche++; clearTimeout(attente); effacement = false; reprise = null; pageArticle = null;
  const cle = place(r), etat = etats.get(cle);
  if (r.vue === "chercher" && r.arg) { requete = r.arg; mode = "mots"; limite = pas(); }
  if (r.vue === "carnet") onglet = etat?.onglet ?? (Object.hasOwn(onglets, r.arg) ? r.arg : onglet);
  if (r.vue === "groupe" || r.vue === "carnet") nombre = etat?.nombre ?? 60;
  ctx.aLaSortie(() => {
    tour++; recherche++; clearTimeout(attente);
    const page = document.getElementById("page");
    page.removeEventListener("click", toucher);
    if (pageArticle || r.vue === "groupe" || r.vue === "carnet") {
      const plis = [...page.querySelectorAll("#l-article details")].map(d => d.open);
      etats.set(cle, { plis, nombre, onglet });
      if (etats.size > 40) etats.delete(etats.keys().next().value);
    }
  });
}
function apres(r, page) {
  page.addEventListener("click", toucher);
  const plis = etats.get(place(r))?.plis;
  if (plis?.length && pageArticle) {
    page.querySelectorAll("#l-article details").forEach((d, i) => { if (i < plis.length) d.open = plis[i]; });
    return;
  }
  const cible = r.vue === "article" ? r.arg.split("/")[1] : ["bloch", "richelet", "rey", "etymologie"].includes(r.vue) ? r.vue : null;
  if (cible || r.vue === "comparer") {
    const t = tour;
    requestAnimationFrame(() => {
      if (t !== tour) return;
      if (cible) saut(cible, false);
      else {
        const b = page.querySelector("#l-cible-rey"), p = b?.parentElement;
        if (p) p.scrollTop = b.getBoundingClientRect().top - p.getBoundingClientRect().top;
      }
    });
  }
}
async function ouvrir(c) {
  ctx = c; db = null; index = null; paquet = null; session = null; hasard = null;
  etats.clear();
  if (typeof document !== "undefined" && !document.getElementById("l-style")) {
    const l = document.createElement("link"); l.id = "l-style"; l.rel = "stylesheet";
    l.href = new URL("./littre-style.css", import.meta.url).href; document.head.append(l);
  }
  carnet = { favoris: [], vus: [], retenus: [], groupe: "", citations: true, ouvertes: ["Supplément", "Remarque"], ...(await ecrit("littre", {})) };
  if (!ctx.presente("littre")) return false;
  db = new Dictionnaire(ctx); index = new Repertoire(db); return true;
}
export const sens = async mot => db ? db.sens(mot) : null;
export const origine = async mot => db ? db.origine(mot) : null;
export const en1680 = async mot => db ? db.en1680(mot) : null;
export const formes = async mot => db ? db.formes(mot) : [];
export const estRetenu = id => !!carnet && !!retenu(id);
export { retenir };
export default {
  nom: "Littré", accent: "#e2725b", accentClair: "#9b2d1f", absente: "Ajoutez littre.db.",
  onglets: [["aujourdhui", "Aujourd’hui", '<path d="M4 6h16M4 10h16M4 14h11M4 18h7"/>'],
    ["chercher", "Chercher", '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'],
    ["carnet", "Carnet", '<circle cx="12" cy="12" r="6"/>']],
  ouvrir, vues, entrer, apres, actes, saisie, valider, sens, origine, en1680, formes, estRetenu, retenir,
  async invite() { if (!db) return ""; const [a] = await db.entrees([await db.jour(aujourdHui())]); return a ? "Aujourd’hui : " + a.terme : ""; },
  reveil() {
    const d = new Date();
    if (jourDe(d) === aujourdHui()) return;
    date = d; hasard = null;
    const r = ctx.route();
    if (db && r.salle === "littre" && ["aujourdhui", "carnet"].includes(r.vue)) ctx.rendre();
  },
  reglages: () => !db ? "" : rep("Article", "esp") + bascule("Afficher les citations", "citations", "", carnet.citations) +
    rep("Rubriques ouvertes", "esp") + rang(rubriques.map(n => bascule(n, "rubrique", n, carnet.ouvertes.includes(n))).join("")),
  sources: () => [ctx.presente("richelet") && "Pierre Richelet, Dictionnaire françois, 1680. Transcriptions partielles.",
    ctx.presente("bloch") && "Oscar Bloch et Walther von Wartburg, Dictionnaire étymologique de la langue française, 1964. Texte reconnu automatiquement.",
    ctx.presente("rey") && "Alain Rey (dir.), Dictionnaire historique de la langue française. Dates extraites automatiquement.",
    "Périodes et thèmes d’après Jacqueline Picoche, Histoire de la langue française, « Le lexique »."].filter(Boolean),
};
