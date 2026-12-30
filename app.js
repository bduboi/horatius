// La maison : un accueil et trois salles, un seul dépôt, un seul carnet. Une adresse interne s'écrit « salle/vue/argument ».
import { e, brut, P, leg, rep, cmd, agir, vedette, prefs, garderPrefs, ecrit, mots } from "./commun/outils.js";
import { lire, poser, cles, reprendreAncien } from "./commun/coffre.js";
import * as savant from "./commun/savant.js";
import * as trouver from "./commun/trouver.js";
import { Tours, decouper } from "./salles/tours.js"; import littre from "./salles/littre.js"; import velin from "./salles/velin.js"; import ieurre from "./salles/ieurre.js"; import horatius from "./salles/horatius.js";
import { mention, libre, morceaux, joints, couleur } from "./edition.js";
const salles = { horatius, littre, velin, ieurre }, page = document.getElementById("page"), racine = document.documentElement, prete = {};
const noms = { littre: "Littré", richelet: "Richelet", bloch: "Bloch et Wartburg", rey: "Rey", complement: "Wiktionnaire", ieurre: "Ieurre", grevisse: "Grevisse et Goosse", brunot: "Brunot et Bruneau", tours: "Index des expressions" };
const petites = ["ieurre", "grevisse", "brunot"];     // tenues en mémoire ; les autres sont lues page à page
const telephone = globalThis.Telephone;      // l'application Android (outils/horatius) ; absent partout ailleurs
const mac = globalThis.Mac;      // l'application du Mac (outils/horatius-mac), de même
const seule = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true, mobile = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const enItalique = m => /[\u2e80-\u9fff]/.test(m) ? e(m) : /^[A-Z ]+$/.test(m) ? `<span class="capitales">${e(m)}</span>` : m && `<em>${e(m)}</em>`, scelles = joints === "scelles";
/** Sous le titre : « Édition … », en capitales si le nom l'est. */
const enEdition = (m, n = m.replace(/ prinxit$/, "")) => n !== m ? enEdition(n) : !m ? "" : /^[A-Z ]+$/.test(m) ? enItalique("EDITION " + m) : /[\u2e80-\u9fff]/.test(m) ? `<em>Édition</em> ${e(m)}` : enItalique("Édition " + m);
let mentionHtml = enItalique(mention), edition = null, sansPhrase = false;
/** L'édition ouverte par la phrase : son nom et ses deux gravures, gardés dans l'appareil. */
function poserEdition() {
  racine.classList.toggle("couleur", !!(edition ? edition.couleur : couleur)); if (!edition) return; mentionHtml = enItalique(edition.mention);
  for (const k of ["nuit", "jour"]) racine.style.setProperty("--" + k, `url("${URL.createObjectURL(new Blob([edition[k]], { type: "image/png" }))}")`);
}
const imprimeur = (nom = true) => `<div class="marque"${nom ? ' data-acte="estampe"' : ""}><div class="embleme"></div>${nom ? `<span>${mentionHtml}</span>` : ""}</div>`;
let passe = false, licence = "", bases = [], tour = 0, quitter = null;

function apparence() {
  racine.classList.toggle("blanc", prefs.blanc); racine.style.setProperty("--c", prefs.corps + "px");
  const s = salles[route().salle]; racine.style.setProperty("--accent", (prefs.blanc ? s.accentClair : s.accent) ?? s.accent);
  document.querySelector("meta[name=theme-color]").content = prefs.blanc ? "#ffffff" : "#000000"; telephone?.couleur(!!prefs.blanc);
}
function route() {
  const [a, b = "", ...c] = decodeURI(location.hash.slice(1)).split("/"), salle = Object.hasOwn(salles, a) ? a : "horatius", s = salles[salle];
  const vue = a === salle && (Object.hasOwn(s.vues, b) || b === "apropos") ? b : s.onglets[0][0];
  return { salle, vue, arg: vue === b ? c.join("/") : "", chemin: [salle, vue, ...(vue === b ? c : [])].join("/") };
}
/** Dans une salle, « doc/12 » désigne la salle elle-même ; « littre/article/3 », une autre. */
const liens = h => h.replace(/href="#([^"/]*)/g, (m, d) => Object.hasOwn(salles, d) ? m : `href="#${route().salle}/${d}`);
const estOnglet = r => !r.arg && salles[r.salle].onglets.some(o => o[0] === r.vue);

const places = {}; let ici = "", duLivre = false;
history.scrollRestoration = "manual";
async function rendre(garde = false) {
  const y = scrollY, r = route(), t = ++tour, s = salles[r.salle];
  let h;
  try { h = r.vue === "apropos" ? await apropos(s) : !prete[r.salle] && !s.toujours ? `<h1>${s.nom}</h1>` + P(s.absente) + depot() : await s.vues[r.vue](r.arg); }
  catch (x) { console.error(x); h = P("Ouverture impossible.") + leg(x.message ?? x); }
  if (t !== tour) return false;                       // on est déjà parti ailleurs
  if (h != null && estOnglet(r) && !/class="(marque|gravure)"/.test(h)) h += imprimeur(false);      // au bas de chaque page de menu, la gravure de l'édition
  if (h != null) page.innerHTML = liens(h);
  if (garde) scrollTo(0, y);
  s.apres?.(r, page);
  return true;
}
async function afficher() {
  if (racine.classList.contains("installer")) return;   // rien n'est encore ouvert : une bibliothèque vide ferait croire les livres perdus
  const r = route(), s = salles[r.salle];
  // Parti d'un livre vers Littré ou Ieurre, « ‹ » reste là, même en tête d'une salle, et ramène pas à pas jusqu'au texte.
  if (!history.state) history.replaceState({ n: (Number(sessionStorage.n) || 0) + 1, livre: /^(littre|ieurre)$/.test(r.salle) && (racine.dataset.vue === "lire" || duLivre) }, ""); duLivre = !!history.state.livre; sessionStorage.n = history.state.n;
  const change = racine.dataset.salle !== r.salle; racine.dataset.salle = r.salle; racine.dataset.vue = r.vue;
  apparence(); fermerFeuille(true); trouver.clore(); globalThis.CSS?.highlights?.delete("ici"); licence = ""; quitter?.(); quitter = null; ici = "";
  for (const a of document.querySelectorAll("header a")) { const oui = a.dataset.salle === r.salle; a.classList.toggle("ici", oui); oui ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"); a.href = "#" + (oui ? r.salle + "/" + s.onglets[0][0] : sessionStorage["ou-" + a.dataset.salle] ?? a.dataset.salle + "/" + salles[a.dataset.salle].onglets[0][0]); }
  const nav = document.querySelector("nav"), o = estOnglet(r);
  if (o) sessionStorage["onglet-" + r.salle] = r.vue;
  sessionStorage["ou-" + r.salle] = r.chemin;
  if (change) nav.innerHTML = s.onglets.map(([v, nom, d]) => `<a href="#${r.salle}/${v}" data-vue="${v}"><svg viewBox="0 0 24 24">${d}</svg>${nom}</a>`).join("");
  for (const a of nav.children) { const oui = a.dataset.vue === (sessionStorage["onglet-" + r.salle] ?? s.onglets[0][0]); a.classList.toggle("ici", oui); oui ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }
  document.getElementById("retour").hidden = o && !duLivre;
  s.entrer?.(r); selectionSeule();
  if (!await rendre()) return;
  ici = o ? r.chemin : history.state.n + r.chemin;
  scrollTo(0, places[ici] ?? 0); if (repere) { const p = repere; repere = null; if (p.chemin === r.chemin) marquer(p); }
  page.classList.remove("entre"); void page.offsetWidth; page.classList.add("entre");
}
addEventListener("scroll", () => { if (ici) places[ici] = scrollY; }, { passive: true });
addEventListener("hashchange", afficher);
if (mac) {
  // Le menu du Mac : ⌘F ou ⌃F, puis ⌘G.
  globalThis.trouver = sens => { if (sens) return trouver.pas(sens); if (racine.classList.contains("installer")) return; fermerFeuille(true); trouver.ouvrir(clore => salles[route().salle].trouveur?.(clore) ?? trouver.dansLaPage(page)); };
  // La fenêtre change de taille, ou passe en plein écran : la ligne du haut reste en haut.
  let ligne, change = 0; const retenir = () => { if (performance.now() - change < 300) return; const n = [70, 110, 160].map(y => document.elementFromPoint(innerWidth / 2, y)).find(n => n && n !== page && page.contains(n)); ligne = n && scrollY > 0 ? { n, y: n.getBoundingClientRect().top } : null; };
  addEventListener("scroll", retenir, { passive: true });
  addEventListener("resize", () => { change = performance.now(); if (ligne?.n.isConnected && racine.dataset.vue !== "lire") scrollBy(0, ligne.n.getBoundingClientRect().top - ligne.y); });
}
// Un pincement agrandirait toute l'application, sans retour possible ; la taille du texte se règle dans « Aa ».
for (const n of ["gesturestart", "gesturechange"]) document.addEventListener(n, x => x.preventDefault(), { passive: false });

// Dans un livre, le menu de sélection d'Android s'efface devant celui de Vélin ; il revient dans les champs où l'on écrit, pour coller.
const selectionSeule = () => { const r = route(); telephone?.selection(r.salle === "velin" && r.vue === "lire" && !document.activeElement?.matches("input,textarea")); };
addEventListener("focusin", selectionSeule); addEventListener("focusout", () => setTimeout(selectionSeule));

// Les expressions : ce que les ouvrages en disent, et le passage surligné à l'arrivée.
let repere = null, trouves = [];
const tours = new Tours({ lire: async (n, q, v) => petites.includes(n) ? ieurre.lire(n, q, v) : savant.lireDans(n, q, v), deplier: savant.deplier, presente: n => petites.includes(n) ? ieurre.a(n) : bases.includes(n) });
async function toursHtml(texte) {
  if (!bases.includes("tours")) return null; const l = await tours.chercher(texte); trouves = l; let nom = "";
  const dit = l.some(x => x.entier && !x.figure), h = l.map((x, i) => { const s = salles[x.chemin.split("/")[0]], t = x.tour !== nom && !(x.entier && !x.figure) ? `<p class="tour-partie">${x.figure ? e(x.tour) : "« " + e(x.tour) + " »"}</p>` : ""; nom = x.tour;
    return t + `<a class="lig" data-tour="${i}" style="--accent:${prefs.blanc ? s.accentClair : s.accent}" href="#${brut(encodeURI(x.chemin))}"><span class="rep">${e(x.source)}<i>${e(x.titre)}</i><b>${x.grade === 2 ? "cité  " : ""}›</b></span><span class="trois">${e(x.avant)}<mark>${e(x.mot)}</mark>${e(x.apres)}</span></a>`; }).join("");
  const seuls = dit && l.filter(x => x.entier && !x.figure).every(x => x.grade === 2);
  return (seuls ? leg("Citée dans les ouvrages, sans y être expliquée.") : dit ? "" : leg(l.length ? "L’expression entière n’est dans aucun ouvrage ; voici ce qui en est traité." : "Aucun ouvrage ne traite cette expression.")) + h;
}
/** Dans la page ouverte, le passage choisi : ses mots, là où le voisinage ressemble le plus à l'extrait. */
function marquer({ avant, mot, apres }) {
  const M = decouper(mot).map(x => x.m); if (!M.length) return; const m = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), noeuds = [], debuts = []; let t = ""; for (let n; n = m.nextNode();) { noeuds.push(n); debuts.push(t.length); t += n.data; }
  const T = decouper(t), A = decouper(avant).map(x => x.m).reverse(), B = decouper(apres).map(x => x.m); let mieux = -1, ou = -1;
  for (let i = 0; i + M.length <= T.length; i++) { if (!M.every((x, k) => T[i + k].m === x)) continue; let n = 0; while (n < A.length && T[i - 1 - n]?.m === A[n]) n++; let p = 0; while (p < B.length && T[i + M.length + p]?.m === B[p]) p++; if (n + p > mieux) { mieux = n + p; ou = i; } }
  if (ou < 0) return; const point = i => { let k = debuts.length - 1; while (debuts[k] > i) k--; return [noeuds[k], i - debuts[k]]; }, r = document.createRange(), [n0, d0] = point(T[ou].a), [n1, d1] = point(T[ou + M.length - 1].b - 1);
  for (let d = n0.parentElement?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  r.setStart(n0, d0); r.setEnd(n1, d1 + 1); globalThis.CSS?.highlights?.set("ici", new Highlight(r)); const y = r.getBoundingClientRect().top; if (y < 110 || y > innerHeight * .7) scrollTo(0, scrollY + y - innerHeight * .35);
}
document.addEventListener("click", x => { const a = x.target.closest?.("a[data-tour]"); if (!a) return; repere = trouves[a.dataset.tour]; if (decodeURI(location.hash.slice(1)) === repere.chemin) { x.preventDefault(); fermerFeuille(true); marquer(repere); repere = null; } }, true);

// La feuille du mot, la même partout : cinq lignes au plus, chacune absente si elle est vide.
let choisi = "";
function fermerFeuille(vite) { const f = document.getElementById("feuille"); if (!f) return; f.id = ""; f.classList.add("part"); vite ? f.remove() : setTimeout(() => f.remove(), 180); }
function feuille(html) { fermerFeuille(true); const f = document.createElement("div"); f.id = "feuille"; f.innerHTML = `<div class="voile" data-acte="fermer"></div><section role="dialog" aria-modal="true">${html}</section>`; document.body.append(f); return f.lastChild; }
let contexte = {};
async function consulter(texte, { auteur = "", livre = "", retour = "" } = {}) {
  contexte = { auteur, livre, retour };
  // « dit-il », « là-bas » : si le Littré n'a pas le mot entier, le verbe seul, puis le premier mot.
  const entier = vedette(texte); if (entier.includes("-") && !/\s/.test(texte.trim()) && prete.littre) for (const m of [entier, entier.replace(/-(?:t-)?(?:je|tu|ils?|elles?|on|nous|vous|les?|la|lui|leur|moi|toi|y|en|ce|ci|là)$/i, ""), entier.split("-")[0]]) if (await littre.sens(m).catch(() => null)) { texte = m; break; }
  const long = /\s/.test(texte.trim()), mot = long ? texte.trim().slice(0, 100) : vedette(texte).slice(0, 80); if (!mot) return;
  getSelection()?.removeAllRanges(); document.getElementById("pilule").hidden = true; choisi = mot;
  const f = feuille(`<h2${long ? ' class="tour"' : ""}>${long ? mots(mot, "mot") : e(mot)}</h2><p class="leg">&nbsp;</p><div></div>`), sur = p => Promise.resolve().then(p).catch(x => (console.warn(x), null));
  const [a, origine, ancien, regle, emplois] = await Promise.all([long || !prete.littre ? null : sur(() => littre.sens(mot)), long || !prete.littre ? null : sur(() => littre.origine(mot)), long || !prete.littre ? null : sur(() => littre.en1680(mot)), prete.ieurre ? sur(() => ieurre.regle(mot)) : null, sur(() => velin.emplois(mot, { auteur, livre }))]);
  if (!f.isConnected) return;
  const L = [a && { nom: "Sens", ...a }, origine, ancien, regle, emplois].filter(x => x?.texte);
  if (!long) f.children[0].textContent = a?.titre ?? mot; f.children[1].textContent = [a?.nature, a?.pron?.split(";")[0].trim()].filter(Boolean).join(" · ");
  f.children[1].hidden = !f.children[1].textContent;
  // Chaque ligne dit de quel ouvrage elle vient (à gauche) et dans quelle salle elle mène (à droite), à la couleur de cette salle.
  const vers = l => { const s = salles[l.chemin.split("/")[0]]; return { nom: s.nom, teinte: prefs.blanc ? s.accentClair : s.accent }; };
  f.children[2].innerHTML = L.map(l => l.propre && prete.ieurre ? { ...l, chemin: l.propre } : l).map(l => [l, vers(l)]).map(([l, s]) => `<a class="lig" style="--accent:${s.teinte}" href="#${brut(encodeURI(l.chemin))}"><span class="rep">${e(l.nom)}${l.source && l.source !== s.nom ? `<i>${e(l.source)}</i>` : ""}<b>${e(s.nom)}  ›</b></span><span class="deux">${e(l.texte)}</span></a>`).join("") || (long ? "" : leg("Aucune entrée."));
  if (long) { const h = await sur(() => toursHtml(mot)); if (!f.isConnected) return; f.children[2].insertAdjacentHTML("beforeend", h ?? (L.length ? "" : leg("Aucune entrée."))); }
  const retenu = !long && a?.id && await sur(() => littre.estRetenu(a.id));
  const bas = (long || a ? retenu ? leg("Retenu") : cmd("Retenir", "retenir", JSON.stringify({ id: a?.id, tour: long || !a?.id ? mot : "", source: [livre, auteur].filter(Boolean).join(" · ") })) : "") + (retour ? cmd("Revenir à la phrase", retour) : ""); if (bas) f.insertAdjacentHTML("beforeend", `<div class="rang">${bas}</div>`);
}
// Une sélection fait paraître une pastille ; le menu d'iOS garde sa place au-dessus.
document.addEventListener("selectionchange", () => { const s = getSelection(), t = s?.toString().trim() ?? "", p = document.getElementById("pilule"), n = s?.anchorNode; const oui = t && t.length <= 80 && !t.includes("\n") && page.contains(n);
  p.hidden = !oui; if (oui) { choisi = t; p.textContent = /\s/.test(t) ? "Consulter le tour" : `Consulter « ${vedette(t)} »`; } });

const ctx = { libre, get mention() { return enEdition(edition?.mention ?? mention); }, depot: () => depot(), route, rendre, liens, imprimeur, consulter, toursHtml, feuille, fermerFeuille, savant, aller: c => { location.hash = encodeURI(c); }, presente: n => bases.includes(n), prete: n => !!prete[n],
  salle: n => salles[n], aLaSortie: f => { quitter = f; },
  copier: t => telephone ? telephone.copier(t) : mac ? mac.copier(t) : navigator.clipboard.writeText(t),
  async partager(text, fichiers) { if (telephone) return partagerAndroid(text, fichiers?.[0]); if (mac) return fichiers ? mac.enregistrer(fichiers[0].name, await en64(fichiers[0])) : mac.copier(text); try { await navigator.share(fichiers ? { files: fichiers } : { text }); } catch (x) { if (x.name === "AbortError") return; if (fichiers) { const a = document.createElement("a"); a.href = URL.createObjectURL(fichiers[0]); a.download = fichiers[0].name; a.click(); } else await navigator.clipboard?.writeText(text); } } };

const depot = () => `<label class="lig">Ajouter des ouvrages ou des livres<small>${e(bases.map(k => noms[k]).join(" · ") || "Ils restent dans l’appareil.")}</small><input type="file" multiple hidden data-depot></label><p class="leg" id="avis" role="status"></p>`;
async function apropos(s) {
  return `<h1>${s.nom}</h1>` + rep("Lecture") + agir(prefs.blanc ? "Blanc sur noir" : "Noir sur blanc", "couleurs") + rep("Taille du texte", "esp") + P("Après que la pluie a cessé, nous sommes sortis.")
    + `<div class="rang">${cmd("Réduire", "corps", -1) + cmd("Agrandir", "corps", 1)}</div>` + (await s.reglages?.() ?? "") + (scelles ? rep("Édition", "esp") + agir("Entrer une phrase", "phrase") + (edition?.livres ? agir("Choisir les livres de Vélin", "offreLivres") : "") : "") + rep("Ouvrages", "esp") + depot() + rep("Sauvegarde", "esp")
    + leg("Carnets, passages et places de lecture, dans un fichier à garder ailleurs. Les livres n’y sont pas.") + agir("Enregistrer une sauvegarde", "sauver") + `<label class="lig">Reprendre une sauvegarde<input type="file" hidden data-reprise></label>` + rep("Sources", "esp")
    + [...(s.sources?.() ?? []), "Émile Littré, Dictionnaire de la langue française, 1873–1877."].map(x => P(x, "moins")).join("")
    + rep("Licences", "esp") + leg("XMLittré, François Gannaz, littre.org. Extraction, classement et index sous CC BY-SA 3.0 · creativecommons.org/licenses/by-sa/3.0/") + leg("Formes de Morphalou 3, ATILF-CNRS, LGPL-LR.") + leg("Mots absents du Littré : contributeurs du Wiktionnaire, fr.wiktionary.org, extraits par Wiktextract (kaikki.org). Sélection et abrègement sous CC BY-SA 4.0 · creativecommons.org/licenses/by-sa/4.0/")
    + leg("SQLite, domaine public ; son portage pour le web, Apache 2.0.") + agir("Myia Didot · OFL", "licence", "MyiaDidot-OFL.txt") + agir("Garamond Pléiade · OFL", "licence", "GaramondPleiade-OFL.txt") + (licence ? leg(licence) : "") + imprimeur();
}
/** Quel ouvrage est-ce ? La première page de la base décide, non le nom du fichier. */
async function reconnaitre(f) {
  const o = new Uint8Array(await f.slice(0, 4096).arrayBuffer()); if (o[0] === 0x50 && o[1] === 0x4b) return "livre";
  const t = new TextDecoder("latin1").decode(o), v = new DataView(o.buffer), tables = n => t.includes("CREATE TABLE " + n + "("); if (!t.startsWith("SQLite format 3") || o.length < 4096) return null;
  if ((v.getUint16(16) === 1 ? 65536 : v.getUint16(16)) * v.getUint32(28) !== f.size) return "incomplet";
  if (tables("entree") && tables("inverse")) return t.includes("fts4") ? null : "littre";
  if (tables("document") && tables("question")) return "ieurre"; if (tables("paragraphe") && tables("plan")) return tables("subdivision") ? "grevisse" : "brunot";
  if (tables("lacune")) return "complement"; if (tables("passage") && tables("forme")) return "tours"; if (tables("vedette") && tables("alias")) return "richelet"; if (tables("article") && tables("lien")) return "rey"; if (tables("article") && tables("renvoi")) return "bloch"; return null;
}
const en64 = f => new Promise((ok, non) => { const l = new FileReader(); l.onload = () => ok(l.result.split(",")[1] ?? ""); l.onerror = () => non(l.error); l.readAsDataURL(f); });
async function partagerAndroid(texte, f) {
  if (!f) return telephone.partager(texte, "", "", "");
  telephone.partager("", f.name, f.type, await en64(f));
}
// Les livres posés dans le dossier de l'application Android entrent d'eux-mêmes ; chacun n'en est retiré qu'une fois rangé.
async function rangerDeposes() {
  const noms = JSON.parse(telephone.deposes()); if (noms.length) await rangerVenus(noms, "depot/", n => telephone.range(n));
}
/** L'adresse privée d'où l'application s'installe peut offrir les livres : chacun est pris une fois. Hors de portée, rien ne se passe. */
async function rangerJoints() {
  const l = await fetch("livres.tsv", { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.text() : "", () => ""), pris = JSON.parse(localStorage.joints ?? "{}");
  const venus = l.split("\n").map(x => x.split("\t")).filter(([n, h]) => h && pris[n] !== h); if (!venus.length) return;
  const empreintes = Object.fromEntries(venus); await rangerVenus(venus.map(v => v[0]), "livres/", n => { pris[n] = empreintes[n]; localStorage.joints = JSON.stringify(pris); });
}
/** Sur une adresse publique, tout est chiffré : chaque phrase ouvre une boîte, une seule, où sont le nom d'une édition, ses gravures et, s'il y a lieu, la clé des livres (sceller.mjs). */
const octets = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), cleDe = b => crypto.subtle.importKey("raw", b, "AES-GCM", false, ["decrypt"]);
const ouvrir = async (cle, b) => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, cle, b.subarray(12)));
const prendreScelle = async (cle, f) => { const r = await fetch("livres/" + f); if (!r.ok) throw new Error("réseau"); return ouvrir(cle, new Uint8Array(await r.arrayBuffer())); }, enJson = b => JSON.parse(new TextDecoder().decode(b));
function demanderPhrase() {
  racine.classList.add("installer");
  page.innerHTML = `<h1 class="esp">Horatius</h1>` + P("Votre phrase ouvre votre édition.") + `<div class="champ"><input type="text" id="phrase" placeholder="Votre phrase" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Votre phrase"></div><div class="rang">${cmd("Ouvrir", "desceller") + cmd("Plus tard", "plusTard")}</div><p class="leg" id="avis" role="status"></p>`;
}
async function desceller(phrase, dire) {
  const mots = phrase.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^a-z]+/g, " ").trim(); if (!mots) return dire("Tapez votre phrase."); dire("Un instant…");
  const o = await fetch("livres/liste.json", { cache: "no-cache", signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null, () => null); if (!o) return dire("L’édition est hors de portée. Vérifiez le réseau.");
  const C = crypto.subtle, cle = await C.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: octets(o.sel), iterations: o.tours }, await C.importKey("raw", new TextEncoder().encode(mots), "PBKDF2", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  let boite; for (const b of o.boites) try { boite = enJson(await ouvrir(cle, octets(b))); break; } catch { /* une autre édition */ }
  if (!boite) return dire("Ce n’est pas la bonne phrase.");
  try { const k = await cleDe(octets(boite.k)), [nuit, jour] = await Promise.all([boite.nuit, boite.jour].map(f => prendreScelle(k, f))); edition = { mention: boite.mention, couleur: boite.couleur, nuit, jour, livres: boite.livres }; await poser("ouvrages", "edition", edition); }
  catch (x) { console.warn(x); return dire("Le réseau s’est interrompu. Réessayez."); }
  poserEdition(); return demarrer();
}
/** Ce que l'édition offre : les ouvrages (.db), que Littré et Ieurre demandent, et les livres de Vélin, au choix. Chaque livre est connu ici par son empreinte. */
let offre = null;
async function lireOffre() {
  if (!edition?.livres) return null; const k = await cleDe(octets(edition.livres.k)), l = await prendreScelle(k, edition.livres.f).then(enJson, () => null); if (!l) return offre;
  const la = await cles("livres"); return offre = l.map(x => ({ ...x, livre: x.nom.endsWith(".epub"), id: la.find(i => i.startsWith(x.h)) }));
}
const choisis = () => localStorage.choisis && JSON.parse(localStorage.choisis), garderChoix = l => { localStorage.choisis = JSON.stringify(l); }, enMo = n => (n / 1048576).toLocaleString("fr-FR", { maximumFractionDigits: n < 10485760 ? 1 : 0 }) + " Mo";
/** La page où l'on choisit ses livres : à l'installation, puis par « Aa ». */
function proposer(premier) {
  racine.classList.add("installer"); const l = offre.filter(x => x.livre), o = offre.filter(x => !x.livre);
  page.innerHTML = `<h1 class="esp">Vos livres</h1>` + P("Choisissez ceux de Vélin à garder dans cet appareil.") + leg((premier ? `Le Littré et la grammaire viennent toujours, environ ${enMo(125829120 + o.reduce((s, x) => s + (x.t ?? 0), 0))}. ` : "Retirer un livre garde vos passages et votre place. ") + "Vous pourrez changer d’avis dans « Aa ».")
    + `<div class="rang">${cmd("Tout", "cocherLivres", "1") + cmd("Aucun", "cocherLivres")}</div><div class="offre">` + l.map(x => `<label class="lig"><input type="checkbox" value="${brut(x.nom)}"${premier || x.id ? " checked" : ""}><span>${e(x.titre ?? x.nom)}<small>${e([x.auteur, enMo(x.t ?? 0)].filter(Boolean).join(" · "))}</small></span></label>`).join("") + `</div><div class="pied"><p class="leg" id="avis" role="status"></p><div class="rang">${cmd(premier ? "Ranger mes livres" : "Appliquer", "choisirLivres", premier ? "1" : "") + (premier ? "" : cmd("Annuler", "laisserLivres"))}</div></div>`;
  compterLivres(); scrollTo(0, 0);
}
const coches = () => [...page.querySelectorAll(".offre input:checked")].map(x => x.value);
function compterLivres() {
  const c = coches(), l = offre.filter(x => x.livre), n = l.filter(x => c.includes(x.nom)), venir = n.filter(x => !x.id), partir = l.filter(x => x.id && !c.includes(x.nom)), s = n => n > 1 ? "s" : "";
  document.getElementById("avis").textContent = [`${n.length} livre${s(n.length)} · ${enMo(n.reduce((t, x) => t + (x.t ?? 0), 0))}`, venir.length && l.some(x => x.id) && `${venir.length} à télécharger`, partir.length && `${partir.length} à retirer`].filter(Boolean).join(" · ");
}
async function rangerScelles() {
  if (!await lireOffre()) return; const pris = JSON.parse(localStorage.joints ?? "{}"), par = Object.fromEntries(offre.map(l => [l.nom, l]));
  const venus = offre.filter(l => pris[l.nom] !== l.h && !l.id && (!l.livre || !choisis() || choisis().includes(l.nom)));
  if (venus.length) await rangerVenus(venus.map(l => l.nom), "", n => { pris[n] = par[n].h; localStorage.joints = JSON.stringify(pris); }, async n => prendreScelle(await cleDe(octets(par[n].k)), par[n].f));
}
/** L'écran reste allumé pendant qu'on range : éteint, l'iPhone suspendrait tout. */
let veille; const eveiller = () => { veille ??= navigator.wakeLock?.request("screen").catch(() => { veille = undefined; }); }, assoupir = () => { veille?.then(v => v?.release()); veille = undefined; };
async function rangerVenus(noms, d, range, prendre = async n => (await fetch(d + encodeURIComponent(n))).blob()) {
  page.innerHTML = `<h1 class="esp">Horatius</h1>` + leg("Vos livres se rangent dans l’appareil. Une seule fois.") + `<p class="leg" id="avis" role="status"></p>`;
  let i = 0; const avis = t => { const a = document.getElementById("avis"); if (a) a.textContent = t; };
  await deposer((async function* () { for (const n of noms) yield (eveiller(), i++, avis(`${i} / ${noms.length}`), new File([await prendre(n)], n)); })(), range); assoupir();
}
async function deposer(fichiers, range) {
  const dire = t => { const a = document.getElementById("avis"); if (a) a.textContent = t; }, pris = [], refus = []; navigator.storage?.persist?.();
  for await (const f of fichiers) {
    dire(f.name + "…");
    try {
      const n = await reconnaitre(f);
      if (n === "livre") pris.push(await velin.ajouter(f)); else if (n === "incomplet") refus.push(`« ${f.name} » : copie incomplète.`); else if (!n) refus.push(`« ${f.name} » n’est pas un ouvrage connu.`);
      else { if (petites.includes(n)) await poser("ouvrages", n, new Uint8Array(await f.arrayBuffer())); else await savant.importer(n, f); pris.push(noms[n]); }
      if (n && n !== "incomplet") range?.(f.name);
    } catch (x) { console.warn(x); refus.push(`« ${f.name} » n’a pas pu être rangé. ${x.name === "QuotaExceededError" ? "La place manque." : x.message ?? ""}`); }
  }
  await ouvrirSalles(); await afficher(); dire([pris.length ? pris.join(" · ") + " : en place." : "", ...refus].filter(Boolean).join(" "));
}
async function ouvrirSalles() {
  const petitesLa = await cles("ouvrages"); let grandes = [];
  try { grandes = await savant.presentes(); } catch (x) { console.warn(x.message); }
  bases = Object.keys(noms).filter(n => petitesLa.includes(n) || grandes.includes(n));
  for (const [n, s] of Object.entries(salles)) try { prete[n] = await s.ouvrir(ctx); } catch (x) { console.error(n, x); prete[n] = false; }
}
const actes = {
  couleurs() { prefs.blanc = !prefs.blanc; garderPrefs(); apparence(); rendre(true); }, corps(n) { prefs.corps = Math.min(36, Math.max(17, prefs.corps + +n)); garderPrefs(); apparence(); },
  async licence(f) { licence = licence ? "" : await (await fetch(f)).text(); rendre(true); }, fermer: () => fermerFeuille(),
  estampe() { const d = document.createElement("div"); d.className = "estampe"; d.innerHTML = `<div class="embleme"></div><div>${mentionHtml}</div>`; d.onclick = () => d.remove(); document.body.append(d); },
  consulter: t => consulter(t || choisi), mot: m => consulter(m, contexte),
  async retenir(a, b) { const { id, tour, source } = JSON.parse(a); await (tour ? ieurre.retenir(tour, source) : littre.retenir(id, source)); b.outerHTML = leg("Retenu"); },
  phrase: () => demanderPhrase(),
  async offreLivres(_, b) { if (await lireOffre()) proposer(false); else b.insertAdjacentHTML("afterend", leg("La liste est hors de portée. Vérifiez le réseau.")); },
  cocherLivres(oui) { for (const x of page.querySelectorAll(".offre input")) x.checked = !!oui; compterLivres(); },
  laisserLivres() { racine.classList.remove("installer"); return afficher(); },
  async choisirLivres(premier, b) {
    const c = coches(); b.disabled = true; garderChoix(c); if (premier) return demarrer();
    const pris = JSON.parse(localStorage.joints ?? "{}"); for (const x of offre.filter(x => x.livre)) { if (x.id && !c.includes(x.nom)) { await velin.retirer(x.id); pris[x.nom] = x.h; } else if (!x.id && c.includes(x.nom)) delete pris[x.nom]; }
    localStorage.joints = JSON.stringify(pris); racine.classList.remove("installer"); await ouvrirSalles(); await rangerScelles().catch(console.warn); await ouvrirSalles(); await afficher();
  },
  desceller() { const a = document.getElementById("avis"); return desceller(document.getElementById("phrase").value, t => { a.textContent = t; }); },
  plusTard() { sansPhrase = true; return demarrer(); },
  async sauver() { const o = {}; for (const k of await cles("carnet")) o[k] = await lire("carnet", k); ctx.partager("", [new File([JSON.stringify({ lelexique: 1, le: new Date().toISOString(), carnet: o })], `lexique-${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" })]); },
  recharger() { location.reload(); },
  passer() { passe = true; demarrer(); },
};
document.addEventListener("click", x => { const b = x.target.closest("[data-acte]"); if (!b) { if (x.target.closest("#feuille a")) fermerFeuille(true); return; } const n = b.dataset.acte; (salles[route().salle].actes?.[n] ?? actes[n] ?? (() => console.error("acte inconnu", n)))(b.dataset.arg, b, x); });
document.addEventListener("input", x => salles[route().salle].saisie?.(x.target));
document.addEventListener("keydown", x => { if (x.key === "Escape") fermerFeuille(); if (x.key === "Enter" && x.target.matches("input[type=text]")) { salles[route().salle].valider?.(x.target); x.target.blur(); } });
document.addEventListener("change", async x => {
  if (x.target.matches(".offre input")) return compterLivres();
  if (x.target.matches("[data-depot]")) return deposer([...x.target.files]);
  if (!x.target.matches("[data-reprise]")) return;
  const avis = document.getElementById("avis");
  try { const o = JSON.parse(await x.target.files[0].text()); if (o.lelexique !== 1 || typeof o.carnet !== "object") throw 0; for (const [k, v] of Object.entries(o.carnet)) await poser("carnet", k, v); Object.assign(prefs, o.carnet.prefs); await ouvrirSalles(); await afficher(); document.getElementById("avis").textContent = "Sauvegarde reprise."; } catch { avis.textContent = "Ce fichier n’est pas une sauvegarde."; }
});
document.getElementById("retour").onclick = () => { const s = route().salle; history.state?.n > 1 ? history.back() : location.hash = s + "/" + (sessionStorage["onglet-" + s] ?? salles[s].onglets[0][0]); };
document.getElementById("reglages").onclick = () => { if (racine.dataset.salle) location.hash = route().salle + "/apropos"; };
document.getElementById("pilule").onclick = () => salles[route().salle].selection ? salles[route().salle].selection(choisi) : consulter(choisi);
document.addEventListener("visibilitychange", () => { if (!document.hidden) for (const s of Object.values(salles)) s.reveil?.(); });

async function demarrer() {
  try {
    await reprendreAncien().catch(console.warn); await accorder(true).catch(console.error); if (mac && !(await cles("carnet")).length) await fetch("livres/carnet.json").then(r => r.ok ? r.json() : {}).then(async o => { for (const [k, v] of Object.entries(o)) await poser("carnet", k, v); }).catch(console.warn); Object.assign(prefs, await lire("carnet", "prefs")); apparence();
    if (mobile && !seule && !passe) {
      racine.classList.add("installer");
      page.innerHTML = `<div class="seuil"><div class="gravure"><span class="embleme"></span></div><h1>Horatius</h1><p class="mention">${enEdition(mention)}</p></div><ol class="etapes">`
        + ["Dans Safari, touchez Partager. S’il n’est pas visible, il est derrière les trois points.", "Choisissez « Sur l’écran d’accueil », puis Ajouter.", "Ouvrez Horatius depuis son icône : c’est là que ses livres se rangent."].map(x => `<li>${x}</li>`).join("") + "</ol>" + cmd("Continuer ici", "passer"); return;
    }
    if (scelles && !edition) { edition = await lire("ouvrages", "edition") ?? null; poserEdition(); }
    if (scelles && !edition && !sansPhrase) return demanderPhrase();
    if ((seule || telephone) && edition?.livres && !choisis() && await lireOffre()) { if (offre.some(x => x.livre && !x.id)) return proposer(true); garderChoix(offre.filter(x => x.livre).map(x => x.nom)); }
    racine.classList.remove("installer");
    // Une panne d'accès n'est pas une absence : ne reprendre le dictionnaire que si le rangement répond qu'il ne l'a pas.
    let la; try { la = await savant.presentes(); } catch (x) { console.warn(x); page.innerHTML = `<h1 class="esp">Horatius</h1>` + P(x.message) + leg("Rien n’est perdu. Fermez l’autre fenêtre, puis réessayez.") + cmd("Réessayer", "recharger"); return; }
    for (const [n, source] of [["littre", morceaux], ["richelet", ["richelet.db"]], ["complement", ["complement.db"]]]) if (morceaux.length && !la.includes(n)) { page.innerHTML = `<h1 class="esp">Littré</h1>` + leg("Le dictionnaire se range dans l’appareil. Une seule fois." + (telephone ? "" : (n === "littre" ? " Environ 165 Mo" : " Encore un instant") + " : laissez Horatius ouvert.")); eveiller(); await savant.importer(n, source.map(m => new URL(m, location.href).href)).catch(x => console.warn(n, x)); }
  } catch (x) { console.error(x); }
  await ouvrirSalles(); if (aRetirer.length) await retirerLivres().catch(console.error); if (telephone) await rangerDeposes().catch(console.error); await afficher(); assoupir(); telephone?.pret(); if (joints && (seule || telephone || mac)) (scelles ? rangerScelles() : rangerJoints()).catch(async x => { console.error(x); await ouvrirSalles(); await afficher(); });
}
/** Les livres que le Mac demande de retirer, par leur empreinte ; passages et place restent. */
let aRetirer = [];
async function retirerLivres() { for (const id of await cles("livres")) if (aRetirer.some(h => id.startsWith(h))) await velin.retirer(id); aRetirer = []; await ouvrirSalles(); }
/** Le carnet commun avec la liseuse (outils/kobo/synchroniser.mjs) : au lancement, reprendre ce que le Mac a posé ; puis tenir à jour ce qu'il viendra lire. */
async function accorder(reprendre) {
  if (!telephone?.carnet) return;
  const l = { favoris: [], ...await lire("carnet", "littre") }, i = { gardes: [], ...await lire("carnet", "ieurre") };
  const recu = reprendre && telephone.retour();      // au lancement seulement, avant que les salles n'ouvrent leur carnet
  if (recu) {
    const { ajouter = [], retirer = [], livres = [] } = JSON.parse(recu), dehors = new Set(retirer), numero = c => +/^littre\/(\d+)$/.exec(c)?.[1];
    l.favoris = l.favoris.filter(n => !dehors.has("littre/" + n)); i.gardes = i.gardes.filter(g => !dehors.has(g.chemin));
    for (const g of [...ajouter].reverse()) { const n = numero(g.chemin); if (n) { if (!l.favoris.includes(n)) l.favoris.unshift(n); } else if (!i.gardes.some(x => x.chemin === g.chemin)) i.gardes.unshift(g); }
    await poser("carnet", "littre", l); await poser("carnet", "ieurre", i); telephone.repris(); aRetirer = livres;
  }
  telephone.carnet(JSON.stringify({ favoris: l.favoris, gardes: i.gardes, livres: await cles("livres") }));
}
if (telephone?.carnet) document.addEventListener("visibilitychange", () => { if (document.hidden) accorder(false).catch(console.error); });
// Le geste « retour » d'Android : fermer ce qui est ouvert, sinon revenir ; faux s'il n'y a plus rien à quitter.
globalThis.retourTelephone = () => { const d = document.querySelector(".estampe"), r = document.getElementById("retour"); const s = document.getElementById("v-choix"), f = document.querySelector('#v-fenetre iframe[aria-hidden="false"]'); if (d) d.remove(); else if (s && !s.hidden && f) f.contentWindow.getSelection().removeAllRanges(); else if (document.getElementById("feuille")) fermerFeuille(); else if (racine.dataset.vue === "lire" && history.state?.n > 1) history.back(); else if (!r.hidden) r.click(); else if (racine.dataset.salle !== "horatius") location.hash = "horatius/accueil"; else return false; return true; };
if (telephone) { addEventListener("telephone-mot", x => consulter(x.detail.trim())); addEventListener("telephone-depot", () => rangerDeposes().catch(console.error)); }
// La page d'abord : le rangement pour l'usage sans réseau n'attend que les polices et la gravure, pour ne pas les ralentir.
else if (!mac) Promise.race([new Promise(r => setTimeout(r, 30000)), Promise.all([document.fonts.ready, new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = "embleme_nuit.png"; })])]).then(() => navigator.serviceWorker?.register("sw.js")).catch(console.warn);
poserEdition(); apparence(); demarrer();
