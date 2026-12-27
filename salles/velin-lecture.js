import { brut, e, cmd, agir, leg, rep, P, bref } from "../commun/outils.js";
import { archive } from "./velin-zip.js";
import { chapitre } from "./velin-epub.js";
import { composer, position, progression } from "./velin-page.js";

export const defauts = { taille: 22, interligne: 142, marge: 22, police: 0, justifie: true, vertical: false, pied: 0 };
const polices = ["Garamond Pléiade", "Didot", "Police du livre"];
export function reglages(o) {
  const curseur = (nom, k, min, max) => `<label class="v-mesure">${e(nom)}<input type="range" min="${min}" max="${max}" value="${+o[k]}" data-mesure="${k}"><output>${e(k === "interligne" ? (o[k] / 100).toLocaleString("fr-FR") : o[k])}</output></label>`;
  return `<div class="v-polices">` + polices.map((p, i) => `<button class="cmd" data-acte="vPolice" data-arg="${i}" aria-pressed="${o.police === i}">${e(p)}</button>`).join("") + "</div>"
    + curseur("Taille", "taille", 15, 40) + curseur("Interligne", "interligne", 110, 210) + curseur("Marges", "marge", 8, 60)
    + agir(o.justifie ? "Aligner à gauche" : "Justifier et couper les mots", "vOption", "justifie")
    + agir(o.vertical ? "Tourner les pages" : "Défilement vertical", "vOption", "vertical")
    + agir(o.blanc ? "Blanc sur noir" : "Noir sur blanc", "vOption", "blanc");
}
export function ecran(livre, consultation, resultats, renvoi) {
  return `<div id="v-lecture">
    <div id="v-fenetre" aria-label="${brut(livre.titre)}"></div>
    <div id="v-etat" role="status">…</div>
    <button id="v-pied" data-acte="vPied" aria-label="Changer le repère de lecture"></button>
    ${consultation ? "" : '<button id="v-sortir" data-acte="vSortir" aria-label="Revenir aux livres">‹  Livres</button>'}
    <button id="v-choix" data-acte="vChoix" hidden>Sélection</button>
    <div id="v-outils" hidden>
      <div class="embleme"></div>
      <div class="v-ligne">${cmd("Sommaire", "vTable")}${cmd("Chercher", "vChercher")}${cmd("Aa", "vAa")}</div>
      <div class="v-ligne"><span id="v-chapitre"></span><span id="v-pourcent"></span></div>
      <input id="v-avance" type="range" min="0" max="1000" aria-label="Progression dans le livre">
    </div>
    ${consultation ? '<div class="v-ligne" id="v-consultation">' + (resultats ? cmd("Précédent", "vResultat", -1) : "") + cmd(renvoi ? "‹  Retour" : resultats ? "Résultats" : "Passages", "vListe") + (resultats ? cmd("Suivant", "vResultat", 1) : "") + '</div>' : ""}
    <button id="v-revenir" class="cmd" data-acte="vRevenir" hidden>Revenir</button>
  </div>`;
}

const texte = x => typeof x === "string" ? x : x.enfants.map(texte).join("");
const deplacer = x => "translate3d(" + x + "px,0,0)";
const borne = (n, max) => Math.min(max, Math.max(0, n));
const duree = n => "il reste " + Math.max(1, Math.ceil(n / 1650)) + " min";
export function lecteur({ ctx, livre, etat, sauver, options: o, cible, passages, choisir, voisins }) {
  const $ = id => document.getElementById("v-" + id), fenetre = $("fenetre"), racine = document.documentElement;
  const temporaire = !!cible, cadres = new Map(), retours = [], ecoute = new AbortController();
  let zip, courant, ici = position(cible ?? etat.place, livre.chapitres.length), tour = 0, mort = false;
  // Les couvertures restent dans la bibliothèque ; à la lecture, on les passe. Les numéros de chapitre, eux, ne changent pas : places et passages gardés en dépendent.
  const passes = new Set(), voisin = (i, sens) => { do i += sens; while (passes.has(i)); return livre.chapitres[i] ? i : -1; };
  let geste, dessin, ignore = 0, roue = 0, somme = 0, scroll, selection, enquete, derniereTaille, revision = 0;
  const ecouter = (n, nom, f) => n.addEventListener(nom, f, { signal: ecoute.signal });
  function commandes(oui) {
    if (oui && courant) vertical(courant);
    racine.classList.toggle("v-commandes", oui); $("outils").hidden = !oui;
  }
  function message(t) { if (!mort) $("etat").textContent = t; }
  function repere() {
    const c = courant; if (!c || mort) return;
    const pct = Math.floor(progression(livre, c.i, ici.debut, c.longueur) * 1000);
    const pourcent = Math.floor(pct / 10) + " %";
    $("chapitre").textContent = livre.chapitres[c.i].titre;
    $("pourcent").textContent = pourcent;
    $("avance").value = pct;
    $("pied").textContent = ["", o.vertical ? pourcent : (c.numero + 1) + " / " + c.pages, pourcent, duree(c.longueur - ici.debut)][o.pied];
    $("revenir").hidden = !retours.length;
    if (temporaire) for (const b of $("consultation").querySelectorAll("[data-acte=vResultat]")) b.disabled = !voisins(+b.dataset.arg, false);
  }
  function garder() {
    if (!courant || mort) return;
    repere();
    if (temporaire || enquete) return;
    etat.place = { ...ici }; etat.date = Date.now();
    etat.pourcent = Math.floor(progression(livre, courant.i, ici.debut, courant.longueur) * 100);
    sauver();
  }
  function surligner() {
    if (!courant) return;
    courant.surligner("passages", passages().filter(p => p.chapitre === courant.i)); enquete?.marquer();
  }
  function selectionner(c) {
    if (mort || c !== courant) return;
    const s = c.fenetre.getSelection(), texte = s?.toString() ?? "";
    if (!texte.trim() || !s.rangeCount) { $("choix").hidden = true; return; }
    const r = s.getRangeAt(0);
    selection = { chapitre: c.i, debut: c.indice(r.startContainer, r.startOffset), fin: c.indice(r.endContainer, r.endOffset), texte };
    $("choix").hidden = false; situer(c, r);
  }
  /** « Sélection » se pose contre les mots choisis : au-dessus sur Android, où rien d'autre ne paraît ; au-dessous ailleurs, le menu d'iOS prenant le dessus. */
  function situer(c, r) {
    const b = $("choix"), f = fenetre.getBoundingClientRect(), k = c.cadre.getBoundingClientRect(), l = b.offsetParent.getBoundingClientRect(), h = b.offsetHeight, w = b.offsetWidth;
    const vus = [...r.getClientRects()].map(x => ({ g: x.left + k.left, d: x.right + k.left, h: x.top + k.top, b: x.bottom + k.top })).filter(x => x.d > f.left + 1 && x.g < f.right - 1 && x.b > f.top && x.h < f.bottom && x.d > x.g);
    if (!vus.length) { b.style.left = b.style.top = ""; return; }
    const haut = Math.min(...vus.map(x => x.h)), bas = Math.max(...vus.map(x => x.b)), premiere = vus.filter(x => x.h < haut + 8), derniere = vus.filter(x => x.b > bas - 8);
    const mini = l.top + 12, maxi = ($("outils").hidden ? l.bottom - 12 : $("outils").getBoundingClientRect().top - 8) - h, dessus = haut - h - 14, dessous = bas + (!globalThis.Telephone && matchMedia("(pointer:coarse)").matches ? 78 : 40);      // 40 : les poignées ; 78 : le menu d'iOS, qui se pose parfois dessous
    const enHaut = globalThis.Telephone ? dessus >= mini : dessous > maxi && dessus >= mini, y = enHaut ? dessus : dessous <= maxi ? dessous : dessus >= mini ? dessus : (l.top + l.bottom - h) / 2;
    const n = enHaut ? premiere : derniere, x = (Math.min(...n.map(x => x.g)) + Math.max(...n.map(x => x.d))) / 2;
    b.style.top = Math.min(maxi, Math.max(mini, y)) - l.top + "px"; b.style.left = Math.min(l.right - w / 2 - 12, Math.max(l.left + w / 2 + 12, x)) - l.left + "px";
  }
  function jeter(c) {
    clearTimeout(c.eclair);
    cadres.delete(c.i); c.cadre.remove(); c.urls.forEach(url => URL.revokeObjectURL(url));
  }
  async function preparer(i) {
    if (cadres.has(i)) return cadres.get(i).pret;
    const cadre = document.createElement("iframe"), c = { cadre, i, urls: [] };
    // WebKit ne remet aucun geste à un cadre sans « allow-scripts ». Les scripts d’un livre restent bloqués par la CSP de la coque (default-src none).
    cadre.setAttribute("sandbox", "allow-same-origin allow-scripts"); cadre.title = livre.chapitres[i].titre;
    cadre.setAttribute("aria-hidden", "true"); cadre.tabIndex = -1; cadre.inert = true;
    cadre.style.visibility = "hidden"; cadre.dataset.chapitre = i;
    fenetre.append(cadre); cadres.set(i, c);
    c.pret = (async () => {
      const base = livre.chapitres[i].chemin;
      c.page = chapitre(await zip.texte(base), base);
      if (!cadre.isConnected) return;
      const contenu = await composer(cadre, zip, base, c.page, livre.langue, o, c.urls);
      if (!contenu || mort || !cadre.isConnected) return;
      Object.assign(c, contenu);
      brancher(c); placer(c, i < ici.chapitre ? Infinity : 0);
      return c;
    })().catch(x => { if (cadres.get(i) === c) jeter(c); throw x; });
    return c.pret;
  }
  function adjacent() {
    if (!courant || mort) return;
    const proches = [voisin(courant.i, 1), voisin(courant.i, -1)];
    for (const c of cadres.values()) if (c !== courant && !proches.includes(c.i)) jeter(c);
    for (const i of proches) if (i >= 0) preparer(i).catch(() => {});
  }
  function placer(c, debut) {
    c.corps.getAnimations().forEach(a => a.cancel());
    c.corps.style.transform = ""; c.fenetre.scrollTo(0, 0);
    // La largeur exacte de la colonne, fraction comprise : sur un écran de densité 3,25, une page de 331 points en fait 331,08 et l'arrondi décalerait un peu plus chaque page.
    c.cadran = c.doc.documentElement.clientWidth; c.largeur = c.corps.getBoundingClientRect().width || c.cadran || 1;
    c.pages = o.vertical ? 1 : Math.max(1, Math.ceil((c.corps.scrollWidth - 1) / c.largeur));
    const fin = debut > 0 && debut >= c.longueur;
    const r = debut && !fin ? c.trouverRect(debut) : null;
    if (o.vertical) {
      c.numero = 0;
      c.fenetre.scrollTo(0, fin ? c.corps.scrollHeight : Math.max(0, (r?.top ?? 0) - 1));
      c.restaure = c.fenetre.scrollY;
    } else {
      c.numero = fin ? c.pages - 1 : borne(Math.floor(((r?.left ?? 0) + 0.5) / c.largeur), c.pages - 1);
      c.corps.style.transform = deplacer(-c.numero * c.largeur);
    }
  }
  function animer(el, de, a) {
    el.getAnimations().forEach(anim => anim.cancel());
    el.style.transform = deplacer(a);
    if (de !== a && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      el.animate([{ transform: deplacer(de) }, { transform: deplacer(a) }], { duration: 190, easing: "cubic-bezier(.2,.65,.25,1)" });
  }
  function cache(c, oui) {
    c.cadre.inert = oui; c.cadre.tabIndex = oui ? -1 : 0;
    c.cadre.setAttribute("aria-hidden", String(oui)); c.cadre.style.visibility = oui ? "hidden" : "visible";
  }
  async function aller(p, sens = 0, dx = 0) {
    const t = ++tour;
    if (passes.has(p.chapitre)) { const i = voisin(p.chapitre, 1); p = { chapitre: i < 0 ? voisin(p.chapitre, -1) : i, debut: 0 }; }
    try {
      const c = await preparer(p.chapitre);
      if (t !== tour || mort || !c) return;
      const avant = courant;
      let d = p.ancre ? c.page.ancres.get(p.ancre)?.debut ?? p.debut : p.debut;
      if (p.fraction != null) d = Math.floor(p.fraction * c.longueur);
      placer(c, d);
      if (d === Infinity) d = c.debut(o.vertical);
      if (p.vedette) p = { ...p, fin: d + p.vedette + (/^\s*/.exec(c.corps.textContent.slice(d, d + 40))[0].length) };
      ici = { chapitre: c.i, debut: borne(d || 0, c.longueur) };
      courant = c; cache(c, false); c.cadre.style.transform = ""; c.cadre.style.zIndex = 1;
      if (avant && avant !== c) {
        avant.cadre.style.zIndex = 0; avant.cadre.inert = true;
        if (sens && !o.vertical) {
          animer(c.cadre, sens * c.largeur + dx, 0);
          animer(avant.cadre, dx, -sens * c.largeur);
          setTimeout(() => { if (avant !== courant && !geste) cache(avant, true); }, 210);
        } else cache(avant, true);
      }
      $("choix").hidden = true; message(""); surligner();
      if (p.fin > d) {
        c.surligner("cible", [{ debut: d, fin: p.fin }]);
        clearTimeout(c.eclair); c.eclair = setTimeout(() => c.surligner("cible", []), 2500);
      }
      garder(); adjacent();
    } catch (x) {
      if (mort || t !== tour) return;
      message(x.message); commandes(true);
    }
  }
  function vertical(c) {
    if (!o.vertical || mort || c !== courant || c.fenetre.scrollY === c.restaure) return;
    if (c.cadran !== c.doc.documentElement.clientWidth || derniereTaille !== taille()) return;
    c.restaure = c.fenetre.scrollY;
    ici = { chapitre: c.i, debut: c.fenetre.scrollY < 1 ? 0 : c.debut(true) }; garder();
  }
  function limite(c, sens) {
    return o.vertical ? (sens > 0 ? c.fenetre.scrollY + c.fenetre.innerHeight >= c.doc.documentElement.scrollHeight - 2 : c.fenetre.scrollY < 2)
      : c.numero + sens < 0 || c.numero + sens >= c.pages;
  }
  function tourner(sens, dx = 0) {
    const c = courant; if (!c || mort) return;
    if (sens) enquete?.clore(true);      // qui tourne la page reprend sa lecture ici ; « Revenir » ramène d'où il venait
    tour++; // un demi-tour annule aussi un changement de chapitre encore en attente
    commandes(false); c.fenetre.getSelection()?.removeAllRanges();
    if (sens && limite(c, sens)) {
      const i = voisin(c.i, sens);
      if (i >= 0) return aller({ chapitre: i, debut: sens > 0 ? 0 : Infinity }, sens, dx);
      sens = 0;
    }
    if (o.vertical) {
      if (sens) c.fenetre.scrollBy({ top: sens * (c.fenetre.innerHeight - o.taille * 2), behavior: "smooth" });
      return;
    }
    const bord = !!dx && limite(c, dx < 0 ? 1 : -1);
    if (bord) animer(c.cadre, dx, 0);
    for (const autre of cadres.values()) if (autre !== c) cache(autre, true);
    const depart = -c.numero * c.largeur;
    c.numero += sens;
    const fin = -c.numero * c.largeur;
    c.corps.getAnimations().forEach(a => a.cancel()); c.corps.style.transform = deplacer(fin);
    if (sens) {
      ici = { chapitre: c.i, debut: c.numero ? c.debut(false) : 0 };
      garder();
    }
    animer(c.corps, depart + (bord ? 0 : dx), fin);
  }
  function glisser() {
    dessin = 0;
    if (!geste || !courant) return;
    const c = courant, dx = geste.dx, sens = dx < 0 ? 1 : -1;
    const bord = limite(c, sens), autre = cadres.get(voisin(c.i, sens));
    c.corps.style.transform = deplacer(-c.numero * c.largeur + (bord ? 0 : dx));
    c.cadre.style.transform = bord ? deplacer(autre?.corps ? dx : dx / 4) : "";
    for (const a of cadres.values()) if (a !== c) {
      const montrer = bord && a === autre && a.corps;
      a.cadre.style.visibility = montrer ? "visible" : "hidden";
      if (montrer) a.cadre.style.transform = deplacer(sens * c.largeur + dx);
    }
  }
  function clavier(x) {
    if (!courant || document.getElementById("feuille") || x.altKey || x.metaKey || x.ctrlKey || x.target.matches?.("input,textarea,button")) return;
    const sens = ({ ArrowRight: 1, ArrowLeft: -1, PageDown: 1, PageUp: -1, " ": 1 })[x.key];
    if (sens) { x.preventDefault(); tourner(sens); }
    if (x.key === "Escape" && enquete) enquete.clore(false); else if (x.key === "Escape") commandes($("outils").hidden);
  }
  async function suivre(n) {
    const { chemin, ancre } = n.lien, i = livre.chapitres.findIndex(c => c.chemin === chemin);
    if (!zip.entrees.has(chemin)) return;
    try {
      const page = cadres.get(i)?.page ?? chapitre(await zip.texte(chemin), chemin);
      if (mort) return;
      const cible = page.ancres.get(ancre);
      if (cible && (n.note || cible.bas || i < 0 || /^(?:fn|note|ftn)[-_]?\d/i.test(ancre))) {
        let note = cible;
        if (!note.enfants.length || note.balise === "a") {
          function parent(p) {
            if (typeof p === "string" || p.debut > cible.debut || p.fin < cible.fin) return;
            if (p.enfants.includes(cible)) return p;
            for (const enfant of p.enfants) { const trouve = parent(enfant); if (trouve) return trouve; }
          }
          note = parent(page.arbre) ?? cible;
        }
        const texte = x => typeof x === "string" ? x : x.enfants.map(texte).join("") + (/^(br|p|li)$/.test(x.balise) ? "\n" : "");
        const contenu = texte(note).trim();
        if (contenu) { ctx.feuille(rep("Note") + P(contenu)); return; }
      }
      if (i >= 0) { retours.push(ici); aller({ chapitre: i, debut: cible?.debut ?? 0, fin: cible?.fin }); }
    } catch (x) { if (!mort) ctx.feuille(leg(x.message)); }
  }
  function brancher(c) {
    const d = c.doc;
    d.addEventListener("selectionchange", () => selectionner(c));
    d.addEventListener("keydown", x => {
      if (x.key === "Enter" && c.liens.has(x.target)) suivre(c.liens.get(x.target)); else clavier(x);
    });
    d.addEventListener("click", x => {
      x.preventDefault();
      if (Date.now() >= ignore) toucher(x);
    });
    function toucher(x) {
      if (c !== courant || c.fenetre.getSelection()?.toString().trim()) return;
      const a = x.target.closest("[data-lien]");
      if (a) return suivre(c.liens.get(a));
      const fraction = x.clientX / c.largeur;
      if (!$("outils").hidden || fraction >= .3 && fraction <= .7) commandes($("outils").hidden);
      else tourner(fraction > .7 ? 1 : -1);
    }
    d.addEventListener("wheel", x => {
      const dy = Math.abs(x.deltaX) > Math.abs(x.deltaY) ? x.deltaX : x.deltaY;
      if (x.ctrlKey || !dy || o.vertical && !limite(c, Math.sign(dy))) return;
      x.preventDefault();
      const t = Date.now();
      if (t - roue > 180) somme = 0;
      roue = t;
      if (somme === null) return;
      somme += dy * (x.deltaMode ? 20 : 1);
      if (Math.abs(somme) >= 25) { tourner(Math.sign(somme)); somme = null; }
    }, { passive: false });
    d.addEventListener("scroll", () => {
      if (!o.vertical || c !== courant) return;
      if (!$("choix").hidden) selectionner(c);
      if (!scroll) scroll = setTimeout(() => { scroll = 0; if (courant) vertical(courant); }, 90);
    }, { passive: true });
    d.addEventListener("touchstart", x => {
      const t = x.touches[0];
      if (c !== courant || x.touches.length !== 1 || c.fenetre.getSelection()?.toString()) { geste = null; if (x.touches.length > 1) ignore = Date.now() + 700; return; }
      geste = { x: t.screenX, y: t.clientY, cx: t.clientX, dx: 0, debut: Date.now(), haut: limite(c, -1), bas: limite(c, 1) };
    }, { passive: true });
    d.addEventListener("touchmove", x => {
      if (!geste || o.vertical || x.touches.length !== 1 || c.fenetre.getSelection()?.toString()) return;
      const t = x.touches[0], dx = t.screenX - geste.x;
      if (!geste.dx && (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(t.clientY - geste.y))) return;
      x.preventDefault(); geste.dx = dx;
      if (!dessin) dessin = requestAnimationFrame(glisser);
    }, { passive: false });
    function fin(x) {
      if (!geste) return;
      const { dx, debut, y, cx, haut, bas } = geste, t = x.changedTouches[0]; geste = null;
      // L'iPhone n'envoie pas toujours de clic : un toucher bref et immobile suffit.
      if (x.type === "touchend" && !dx && Date.now() - debut < 400 && Math.hypot(t.clientX - cx, t.clientY - y) < 10) { ignore = Date.now() + 500; return toucher({ target: x.target, clientX: t.clientX }); }
      if (o.vertical) {
        const dy = y - x.changedTouches[0].clientY;
        if (x.type === "touchend" && (dy > 65 && bas || dy < -65 && haut)) tourner(Math.sign(dy));
      } else if (dx) {
        ignore = Date.now() + 400;
        const avance = Math.abs(dx) > c.largeur * .2 || Math.abs(dx) > 22 && Date.now() - debut < 270;
        tourner(x.type === "touchend" && avance ? -Math.sign(dx) : 0, dx);
      }
    }
    d.addEventListener("touchend", fin); d.addEventListener("touchcancel", fin);
  }
  function taille() { return fenetre.clientWidth + "/" + fenetre.clientHeight; }
  function recomposer() {
    if (mort) return;
    const v = ++revision;
    fenetre.style.setProperty("--v-marge", o.marge + "px"); derniereTaille = taille();
    // Une largeur entière : sur un écran de 392,7 points, l'arrondi décalerait un peu plus chaque page.
    const large = fenetre.getBoundingClientRect?.().width; if (large) fenetre.style.setProperty("--v-largeur", Math.floor(large) + "px");
    geste = null;
    for (const c of cadres.values()) if (c.corps) {
      c.regler(o);
      const restaurer = () => {
        if (mort || revision !== v || !c.cadre.isConnected) return;
        placer(c, c === courant ? ici.debut : c.i < ici.chapitre ? Infinity : 0);
        if (c === courant) repere();
      };
      restaurer(); c.doc.fonts.ready.then(restaurer);
    }
  }
  const observation = new ResizeObserver(() => { if (derniereTaille !== taille()) recomposer(); });
  function quitter() {
    if (courant?.cadre.isConnected) vertical(courant);
    mort = true; tour++; observation.disconnect(); ecoute.abort();
    racine.classList.remove("v-commandes");
    cancelAnimationFrame(dessin); clearTimeout(scroll);
    for (const c of cadres.values()) jeter(c);
  }
  async function demarrer() {
    recomposer(); observation.observe(fenetre);
    ecouter(document, "keydown", clavier);
    ecouter($("choix"), "pointerdown", x => x.preventDefault());
    document.getElementById("reglages")?.addEventListener("click", x => {
      x.stopImmediatePropagation(); ctx.feuille(reglages(o));
    }, { capture: true, signal: ecoute.signal });
    ecouter(window, "pagehide", () => { if (courant) vertical(courant); });
    ecouter(document, "visibilitychange", () => { if (courant && document.hidden) vertical(courant); });
    ecouter($("avance"), "change", x => {
      let reste = +x.target.value / 1000 * livre.chapitres.reduce((s, c) => s + c.poids, 0);
      let i = 0;
      while (i < livre.chapitres.length - 1 && reste >= livre.chapitres[i].poids) reste -= livre.chapitres[i++].poids;
      retours.push(ici); aller({ chapitre: i, fraction: reste / livre.chapitres[i].poids });
    });
    try {
      zip = await archive(livre.fichier);
      for (const [i, { chemin }] of livre.chapitres.entries()) if (!i || /cover|couv|titlepage/i.test(chemin.split("/").at(-1)))
        if (!texte(chapitre(await zip.texte(chemin), chemin).arbre).trim()) passes.add(i);
      if (passes.size === livre.chapitres.length) passes.clear();
      if (!mort) await aller(cible ? { ...ici, fin: cible.fin, ancre: cible.ancre, vedette: cible.vedette } : ici);
    } catch (x) { if (!mort) { message(x.message); commandes(true); } }
  }
  /** Chercher dans le livre sans perdre sa place : tant que la barre est ouverte, rien n'en est écrit. */
  function trouveur(clore, demander) {
    if (!courant) return null;
    vertical(courant); const depart = { ...ici }; let liste = [], vu = null, bouge = false; commandes(false);
    const apres = (a, b) => a.chapitre - b.chapitre || a.debut - b.debut;
    const marquer = () => { for (const c of cadres.values()) if (c.corps) { c.surligner("trouve", liste.filter(p => p.chapitre === c.i)); c.surligner("ici", vu?.chapitre === c.i ? [vu] : []); } };
    enquete = { clore, marquer };
    return {
      async chercher(q) { const o = q.trim() ? await demander(q) : { positions: [] }; if (!o || !enquete) return null; const p = o.positions; liste = []; vu = null; for (let k = 0; k < p.length; k += 6) if (!passes.has(p[k])) liste.push({ chapitre: p[k], debut: p[k + 1], fin: p[k + 2] }); liste.sort(apres); marquer(); return { n: liste.length, incomplet: o.incomplet }; },
      premier: () => Math.max(0, liste.findIndex(p => apres(p, ici) >= 0)),
      aller(i) {
        vu = liste[i]; bouge = true; const c = courant, r = c.i === vu.chapitre && !o.vertical && c.trouverRect(vu.debut);
        if (r && r.left >= -1 && r.left < c.largeur - 1) marquer(); else aller({ chapitre: vu.chapitre, debut: vu.debut });
      },
      fin(rester) {
        const e = enquete; liste = []; vu = null; e.marquer(); if (rester == null) return;      // on part ailleurs : la place gardée reste la première
        enquete = null; if (!rester) { if (bouge) aller(depart); } else { if (bouge) retours.push(depart); garder(); }
      },
    };
  }
  return { demarrer, quitter, trouveur, recomposer, surligner, repere, temporaire, livre,
    choisir() { if (selection) { choisir(selection); courant.fenetre.getSelection()?.removeAllRanges(); } },
    revenir() { if (retours.length) aller(retours.pop()); },
    table() {
      const lignes = livre.table.length ? livre.table : livre.chapitres.map((c, chapitre) => ({ chapitre, titre: c.titre })), vus = lignes.map((t, i) => ({ ...t, i })).filter(t => !passes.has(t.chapitre));
      const f = ctx.feuille(`<h2>${e(bref(livre.titre, 80))}</h2>` + vus.map(t => agir(t.titre, "vChapitre", t.i)).join(""));
      const i = vus.findLastIndex(t => t.chapitre <= ici.chapitre);
      if (i >= 0) { const b = f.querySelectorAll("button")[i]; b.setAttribute("aria-current", "location"); f.scrollTop = Math.max(0, b.offsetTop - 90); }
    },
    chapitre(i) {
      ctx.fermerFeuille(); commandes(false); retours.push(ici);
      aller(livre.table[i] ?? { chapitre: +i, debut: 0 });
    }
  };
}
