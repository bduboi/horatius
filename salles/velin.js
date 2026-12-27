// Vélin. Les livres et les index restent sur cet appareil. Le carnet seul part en sauvegarde.
import { lire, poser, oter, cles } from "../commun/coffre.js";
import { e, brut, P, leg, rep, cmd, agir, lig, lien, prefs, garderPrefs, ecrit, bref, cle, neuve, vedette, mots } from "../commun/outils.js";
import { defauts, ecran, lecteur, reglages } from "./velin-lecture.js";
import { emploisDe, recherches } from "./velin-chercher.js";

let ctx, livres = [], recherche, lecture, selection, ouvrier, numero = 0, tri = "En cours", filtre = "", suppression = null;
let options = { ...defauts }, choix, coords, erreur = "";
const requetes = new Map(), etats = new Map(), couvertures = new Map();
const trouver = id => livres.find(l => l.id === id);
const $ = id => document.getElementById("v-" + id);
const trier = (a, b) => a.localeCompare(b, "fr", { sensitivity: "base", numeric: true });
/** Le livre que l'on est en train de lire : le dernier ouvert, tant qu'il n'est pas marqué lu. */
const enCours = () => livres.filter(l => l.etat.date && !l.etat.lu).sort((a, b) => b.etat.date - a.etat.date)[0];
function comparer(a, b) {
  if (tri === "Auteur") {
    const d = trier(a.auteur, b.auteur); if (d) return d;
  }
  if (tri !== "Titre") {
    const d = trier(a.serie || a.titre, b.serie || b.titre);
    if (d) return d;
    if (a.serie && b.serie && a.tome !== b.tome) return a.tome - b.tome;
  }
  return trier(a.titre, b.titre);
}
function probleme(x) {
  erreur = x.name === "QuotaExceededError" ? "La place manque sur l’appareil." : x.message;
  if ($("etat")) $("etat").textContent = erreur;
  else if (ctx.route().salle === "velin") ctx.feuille(leg(erreur));
}
function sauvegarder(livre) {
  const { id, etat } = livre;
  // Journal minuscule et synchrone pour le cas où iOS suspend l’application avant la fin de la transaction.
  const cle = "velin-" + id, point = JSON.stringify({ place: etat.place, date: etat.date, pourcent: etat.pourcent });
  if (etat.place) try { localStorage.setItem(cle, point); } catch {}
  return poser("carnet", cle, etat).then(() => {
    try { if (localStorage.getItem(cle) === point) localStorage.removeItem(cle); } catch {}
  }).catch(probleme);
}
function avance() {
  const incomplets = livres.filter(l => !etats.get(l.id)?.fini);
  if (!incomplets.length) return "";
  const l = incomplets.find(l => !etats.get(l.id)?.erreur);
  if (!l) return "Indexation interrompue · " + etats.get(incomplets[0].id).erreur;
  return "Indexation · " + bref(l.titre, 35) + " · " + Math.floor(100 * (etats.get(l.id)?.prochain ?? 0) / l.chapitres.length) + " %";
}
function lancerOuvrier() {
  if (ouvrier) return;
  ouvrier = new Worker(new URL("./velin-ouvrier.js", import.meta.url), { type: "module" });
  ouvrier.onmessage = ({ data }) => {
    if (data.et) {
      etats.set(data.id, data.et);
      if ($("index")) $("index").textContent = avance();
      if (data.et.fini) recherche?.pret();
      return;
    }
    const attente = requetes.get(data.numero);
    if (!attente) return;
    requetes.delete(data.numero);
    if (data.erreur) attente.non(new Error(data.erreur)); else attente.ok(data.valeur);
  };
  ouvrier.onerror = () => {
    for (const r of requetes.values()) r.non(new Error("Index indisponible."));
    requetes.clear(); ouvrier.terminate(); ouvrier = null;
  };
}
function demander(action, args, limite = 0) {
  return new Promise((ok, non) => {
    lancerOuvrier();
    const n = ++numero;
    requetes.set(n, { ok, non }); ouvrier.postMessage({ action, numero: n, ...args });
    if (limite) setTimeout(() => { if (requetes.delete(n)) ok(null); }, limite);
  });
}
export async function emplois(mot, { auteur = "", livre = "" } = {}) {
  if (!livres.length || !mot.trim()) return null;
  const fin = Date.now() + 215;
  const resultat = await demander("emplois", { mot, auteur, livre, fin, livres: livres.map(({ id, titre, auteur }) => ({ id, titre, auteur })) }, 235).catch(() => null);
  if (!resultat) return null;
  const auteurs = resultat.auteur.replace(/\s*\([^)]*\)/g, ""), nom = auteurs.includes(",") ? auteurs.split(",")[0] : auteurs.split(" ").at(-1);
  return { nom: "Dans vos livres", source: "Vélin", texte: (resultat.partiel ? "Au moins " : "") + emploisDe(resultat.nombre) + " · " + nom + " · " + bref(resultat.texte, 110),
    chemin: "velin/chercher/" + (/\s/.test(mot.trim()) ? "« " + mot.trim() + " »" : mot.trim()) };
}
/** L'adresse d'une ancre « fichier.html#ancre » dans le livre qui la contient, ou rien. La place de lecture du livre n'en est pas changée. */
export function place(ancre, vedette = 0) {
  const [fichier, a] = String(ancre ?? "").split("#"); if (!a) return "";
  for (const l of livres) { const i = l.chapitres.findIndex(c => c.chemin.split("/").at(-1) === fichier); if (i >= 0) return `velin/lire/${l.id}/@${i}.${a}.${vedette}`; }
  return "";
}
export async function ajouter(fichier) {
  if (fichier.size > 256 * 1024 ** 2) throw new Error("Fichier EPUB trop volumineux.");
  const empreinte = await crypto.subtle.digest("SHA-256", await fichier.arrayBuffer());
  const id = Array.from(new Uint8Array(empreinte), x => x.toString(16).padStart(2, "0")).join("");
  const present = await lire("livres", id);
  if (present) return present.titre;
  const livre = await demander("verifier", { fichier });
  await poser("livres", id, { ...livre, id, fichier, ajout: Date.now() });
  return livre.titre;
}
/** Retire un livre et son index ; les passages et la place de lecture restent au carnet. */
export async function retirer(id) { await demander("retirer", { id }); await oter("livres", id); etats.delete(id); }
function couverture(l) {
  if (!l.couverture) return `<span class="v-sans" aria-hidden="true">${e(bref(l.titre, 42))}</span>`;
  if (!couvertures.has(l.id)) couvertures.set(l.id, URL.createObjectURL(l.couverture));
  return `<img alt="" loading="lazy" src="${brut(couvertures.get(l.id))}">`;
}
async function ouvrir(contexte) {
  ctx = contexte;
  if (!document.getElementById("v-style")) {
    const lien = document.createElement("link"); lien.id = "v-style"; lien.rel = "stylesheet";
    lien.href = new URL("./velin-style.css", import.meta.url); document.head.append(lien);
  }
  options = { ...defauts, ...await ecrit("velin-options", {}), blanc: !!prefs.blanc };
  tri = await ecrit("velin-tri", "En cours"); if (tri === "Récent") tri = "En cours";
  choix = { groupes: [null, null], comparer: false, selections: [], accents: false, concordance: false, flexions: true, historique: [], ...await ecrit("velin-recherche", {}) };
  livres = await Promise.all((await cles("livres")).map(async id => {
    const l = await lire("livres", id), k = "velin-" + id;
    l.etat = { passages: [], ...await ecrit(k, {}) };
    try {
      const point = JSON.parse(localStorage.getItem(k));
      if (point?.date > (l.etat.date || 0) && point.place) { Object.assign(l.etat, point); sauvegarder(l); }
    } catch {}
    return l;
  }));
  livres.sort(comparer);
  for (const [id, url] of couvertures) if (!trouver(id)) { URL.revokeObjectURL(url); couvertures.delete(id); }
  recherche = recherches({ ctx, livres, choix, couverture, avance, demander, enregistrer: () => poser("carnet", "velin-recherche", choix).catch(probleme) });
  Object.assign(actes, recherche.actes);
  if (livres.length) {
    lancerOuvrier();
    ouvrier.postMessage({ action: "indexer", ids: livres.map(l => l.id) });
  }
  return !!livres.length;
}
const depot = () => '<label class="lig">Ajouter des livres<input type="file" multiple hidden data-depot></label><p class="leg" id="avis" role="status"></p>';
const serie = l => [l.serie, l.serie && l.tome ? "tome " + l.tome : ""].filter(Boolean).join(" · ");
const etape = l => l.etat.lu ? "Lu" : l.etat.place ? (l.etat.pourcent ?? 0) + " %" : "";
function reste(l) {
  const { mots, fini } = etats.get(l.id) ?? {}; if (!mots || !fini) return "";
  const minutes = Math.max(1, Math.ceil((1 - (l.etat.pourcent || 0) / 100) * mots / 250));
  return "il reste " + (minutes >= 60 ? Math.floor(minutes / 60) + " h " + String(minutes % 60).padStart(2, "0") : minutes + " min");
}
function rangee(l) {
  const sous = [l.auteur, serie(l), etape(l)].filter(Boolean);
  return `<div class="v-rangee"><a class="v-livre" href="#lire/${brut(l.id)}">${couverture(l)}
    <span>${e(l.titre)}${sous.map(s => "<small>" + e(s) + "</small>").join("")}</span></a>
    <a class="cmd" aria-label="Détails de ${brut(l.titre)}" href="#details/${brut(l.id)}">Détails</a></div>`;
}
function rayons() {
  const liste = livres.filter(l => cle([l.titre, l.auteur, l.serie].join(" ")).includes(cle(filtre)));
  const l = !filtre && tri === "En cours" && enCours(); if (l) return `<a class="v-encours" href="#lire/${brut(l.id)}">${couverture(l)}<h2>${e(l.titre)}</h2>${leg(l.auteur)}<p><em>Reprendre</em></p>${leg([etape(l), reste(l)].filter(Boolean).join(" · "))}</a><p class="v-encours"><a class="cmd leg" href="#details/${brut(l.id)}">Détails</a></p>`;
  return liste.sort(comparer).map(l => rangee(l)).join("");
}
function bibliotheque() {
  const ici = tri === "En cours" && !enCours() ? "Titre" : tri, menu = [...(enCours() ? ["En cours"] : []), "Titre", "Auteur", "Série"].map(t => `<button class="cmd ${ici === t ? "oui" : ""}" aria-pressed="${ici === t}" data-acte="vTri" data-arg="${t}">${t}</button>`).join("");
  return "<h1>Livres</h1>" + (livres.length ? `<div class="champ"><input id="v-filtre" type="text" aria-label="Filtrer les livres" placeholder="Titre, auteur, série" value="${brut(filtre)}"></div><div class="genres">${menu}</div>
    <div id="v-rayons">${rayons()}</div><p class="leg esp" role="status" id="v-index">${e(avance())}</p>` : "") + depot() + (erreur ? leg(erreur) : "");
}
function details(id) {
  const l = trouver(id); if (!l) return absent();
  return '<div class="v-detail">' + couverture(l) + "</div><h1>" + e(l.titre) + "</h1>" + P(l.auteur)
    + [serie(l), l.editeur, etape(l), etats.get(id)?.mots ? etats.get(id).mots.toLocaleString("fr-FR") + " mots" : ""].filter(Boolean).map(leg).join("")
    + lig(l.etat.place ? "Reprendre" : "Lire", "lire/" + id) + agir(l.etat.lu ? "Marquer à lire" : "Marquer lu", "vLu", id)
    + (l.etat.passages.length ? lig("Passages", "passages/" + id) : "")
    + (suppression === id ? rep("Retirer ce livre et son index ?", "esp") + leg("Les passages et la place de lecture sont conservés.")
      + '<div class="v-ligne">' + cmd("Annuler", "vRetrait") + cmd("Retirer", "vRetirer", id) + "</div>" : agir("Retirer le livre", "vRetrait", id));
}
const absent = () => P("Livre absent.") + lig("Livres", "livres");
function passages(id) {
  const liste = livres.filter(l => (!id || id === l.id) && l.etat.passages.length);
  return "<h1>Passages</h1>" + (liste.length ? liste.map(l => `<h2 class="esp">${e(l.titre)}</h2>` + leg(l.auteur)
    + cmd("Partager en Markdown", "vExporter", l.id) + l.etat.passages.map(p =>
      `<div class="v-passage"><a class="lig" href="#lire/${brut(l.id)}/${+p.chapitre}.${+p.debut}.${+p.fin}">${e(p.texte)}<small>${e(l.chapitres[p.chapitre]?.titre)}</small></a>`
      + (p.note ? P(p.note, "moins") : "") + '<div class="v-ligne">' + cmd(p.note ? "Modifier" : "Noter", "vEditer", l.id + "/" + p.id) + cmd("Retirer", "vEffacerPassage", l.id + "/" + p.id) + "</div></div>").join("")).join("") : leg("Aucun passage."));
}
function exporter(id) {
  const l = trouver(id), lignes = ["# " + l.titre, l.auteur];
  for (const p of l.etat.passages) lignes.push("## " + l.chapitres[p.chapitre].titre, "> " + p.texte.replaceAll("\n", "\n> "), p.note || "");
  ctx.partager("", [new File([lignes.join("\n\n")], "Vélin-passages.md", { type: "text/markdown" })]);
}
function choisir(p) {
  const l = lecture.livre;
  selection = { ...p, livre: l, texte: p.texte.trim() }; montrer();
}
function montrer() {
  const phrase = /\s/.test(selection.texte);
  ctx.feuille((phrase ? `<p class="v-phrase">${mots(bref(selection.texte, 600), "vMot")}</p>` + leg("Touchez un mot pour le consulter.") : P(selection.texte)) + (selection.texte.length > 60 ? "" : agir(phrase ? "Consulter l’expression entière" : "Consulter", "vConsulter")) + agir("Surligner", "vSurligner") + agir("Noter", "vNoter") + agir("Chercher", "vRecherche") + agir("Copier", "vCopier"));
}
function noter() {
  ctx.feuille(P(bref(selection.texte, 140)) + `<textarea id="v-note" aria-label="Note" rows="4">${brut(selection.note || "")}</textarea>`
    + '<div class="v-ligne">' + cmd("Annuler", "fermer") + cmd("Enregistrer", "vEnregistrer") + "</div>");
  $("note").focus();
}
async function garder(note) {
  const { livre, ...p } = selection, liste = livre.etat.passages;
  const deja = liste.find(x => x.chapitre === p.chapitre && x.debut === p.debut && x.fin === p.fin);
  if (deja) { if (note != null) deja.note = note; }
  else liste.push({ ...p, id: neuve(), note: note || "" });
  liste.sort((a, b) => a.chapitre - b.chapitre || a.debut - b.debut);
  ctx.fermerFeuille(); await sauvegarder(livre);
  if (lecture) lecture.surligner(); else ctx.rendre(true);
}
function changerOption(feuille = true) {
  poser("carnet", "velin-options", options).catch(probleme);
  if (lecture) { lecture.recomposer(); if (feuille) actes.vAa(); }
  else if (feuille) ctx.rendre(true);
}
function ouvrirLivre(arg) {
  const [id, point] = arg.split("/"), livre = trouver(id);
  if (!livre) return absent();
  const coord = point?.split(".").map(Number);
  coords = coord?.slice(3);
  return ecran(livre, !!point, !!coords?.length, point?.startsWith("@"));
}
function apres(r) {
  if (r.vue === "chercher" && livres.length) recherche.apres();
  if (r.vue !== "lire") return;
  lecture?.quitter(); lecture = null;
  const [id, point] = r.arg.split("/"), livre = trouver(id);
  if (!livre || !$("lecture")) { document.documentElement.classList.add("v-commandes"); ctx.aLaSortie(() => document.documentElement.classList.remove("v-commandes")); return; }
  options.blanc = prefs.blanc;
  const renvoi = point?.startsWith("@") && point.slice(1).split("."), [chapitre, debut, fin] = point?.split(".").map(Number) ?? [];
  const session = lecture = lecteur({ ctx, livre, etat: livre.etat, sauver: () => sauvegarder(livre), options,
    cible: renvoi ? { chapitre: +renvoi[0], ancre: renvoi[1], vedette: +renvoi[2] } : point ? { chapitre, debut, fin } : null, passages: () => livre.etat.passages, choisir,
    voisins: (sens, aller) => coords?.length && recherche.voisin(coords, sens, aller) });
  ctx.aLaSortie(() => { session.quitter(); lecture = null; selection = null; });
  session.demarrer();
}
const actes = {
  vTri(t) { tri = t; poser("carnet", "velin-tri", tri); ctx.rendre(true); },
  async vLu(id) { const l = trouver(id); l.etat.lu = !l.etat.lu; await sauvegarder(l); ctx.rendre(true); },
  vRetrait(id) { suppression = id; ctx.rendre(true); },
  async vRetirer(id, b) {
    if (id !== suppression) return;
    b.disabled = true;
    try {
      await retirer(id); await ouvrir(ctx); ctx.aller("velin/livres");
    } catch (x) { b.disabled = false; probleme(x); }
  },
  vTable() { lecture.table(); }, vChapitre(i) { lecture.chapitre(i); }, vRevenir() { lecture.revenir(); }, vSortir() { ctx.aller("velin/livres"); },
  vPied() { options.pied = (options.pied + 1) % 4; poser("carnet", "velin-options", options); lecture.repere(); },
  vAa() { ctx.feuille(reglages(options)); },
  vPolice(n) { options.police = +n; changerOption(); },
  vOption(k) {
    options[k] = !options[k];
    if (k === "blanc") {
      prefs.blanc = options.blanc; garderPrefs();
      const racine = document.documentElement; racine.classList.toggle("blanc", prefs.blanc);
      racine.style.setProperty("--accent", prefs.blanc ? salle.accentClair : salle.accent);
      document.querySelector("meta[name=theme-color]").content = prefs.blanc ? "#ffffff" : "#000000"; globalThis.Telephone?.couleur(!!prefs.blanc);
    }
    changerOption();
  },
  vChoix() { lecture.choisir(); }, vPhrase: montrer, vMot(m) { const { livre } = selection; ctx.consulter(m, { auteur: livre.auteur, livre: livre.titre, retour: "vPhrase" }); }, vConsulter() {
    const { texte, livre } = selection;
    const long = /\s/.test(texte); ctx.consulter(long ? texte : vedette(texte), { auteur: livre.auteur, livre: livre.titre, retour: long ? "vPhrase" : "" });
  },
  async vCopier(_, b) { await ctx.copier(selection.texte); b.textContent = "Copié"; setTimeout(() => { if (b.isConnected) ctx.fermerFeuille(); }, 500); },
  vNoter: noter, vSurligner() { garder(); }, vEnregistrer() { garder($("note").value.trim()); },
  vEditer(arg) {
    const [id, n] = arg.split("/"), livre = trouver(id);
    selection = { ...livre.etat.passages.find(p => p.id === +n), livre }; noter();
  },
  async vEffacerPassage(arg) {
    const [id, n] = arg.split("/"), l = trouver(id);
    l.etat.passages = l.etat.passages.filter(p => p.id !== +n);
    await sauvegarder(l); ctx.rendre(true);
  },
  vExporter: exporter, vChercher() { recherche.dans(lecture.livre.id); },
  vRecherche() { recherche.dans(selection.livre.id, selection.texte); },
  vListe() { if (history.state?.n > 1) history.back(); else ctx.aller(coords?.length ? "velin/chercher" : "velin/passages"); },
  vResultat(n) { recherche.voisin(coords, +n, true); }
};
const salle = {
  nom: "Vélin", accent: "#c9b18a", accentClair: "#7a5c2e", toujours: true, absente: "Rien encore.",
  onglets: [
    ["livres", "Livres", '<path d="M3 4h5v16H3zM9 4h4v16H9zM14 5l4-1 4 15-4 1z"/>'],
    ["chercher", "Chercher", '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'],
    ["passages", "Passages", '<path d="M6 3h12v18l-6-4-6 4z"/>']
  ],
  invite() {
    const l = enCours();
    return l ? "En cours : " + l.titre : livres.length ? livres.length + (livres.length > 1 ? " livres" : " livre") : "";
  },
  ouvrir, ajouter, retirer, emplois, place, actes, apres,
  entrer() { suppression = null; options.blanc = prefs.blanc; },
  vues: { livres: bibliotheque, details, passages, lire: ouvrirLivre, chercher: arg => livres.length ? recherche.vue(arg) : depot() },
  saisie(b) {
    if (b.id === "v-filtre") { filtre = b.value; $("rayons").innerHTML = ctx.liens(rayons()); }
    else if (b.dataset.mesure) {
      const k = b.dataset.mesure; options[k] = +b.value;
      b.nextElementSibling.textContent = k === "interligne" ? (options[k] / 100).toLocaleString("fr-FR") : options[k]; changerOption(false);
    } else recherche?.saisie(b);
  },
  valider(b) { if (b.id === "v-q") recherche.valider(); else if (b.id === "v-nom") actes.vNommer(); },
  selection(texte) { if (lecture) lecture.choisir(); else ctx.consulter(texte); },
  reglages() { options.blanc = prefs.blanc; return rep("Vélin", "esp") + reglages(options); },
  sources() { return livres.map(l => [l.auteur, l.titre, l.editeur].filter(Boolean).join(" · ")); },
  reveil() { lecture?.recomposer(); }
};
export default salle;
