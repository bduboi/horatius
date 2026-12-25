import { e, brut, cmd, agir, leg, rep, P, bref } from "../commun/outils.js";
import { termes, requete, frequence } from "./velin-recherche.js";

const groupe = i => i ? "B" : "A";
const nombre = n => n.toLocaleString("fr-FR");
export const emploisDe = n => nombre(n) + (n > 1 ? " emplois" : " emploi");
const caseA = (nom, oui, champ, valeur = "") => `<label class="v-case"><input type="checkbox" ${oui ? "checked" : ""} data-${champ}="${brut(valeur)}">${e(nom)}</label>`;
const $ = id => document.getElementById("v-" + id);
export function recherches({ ctx, livres, choix, enregistrer, demander, couverture, avance }) {
  let q = "", bilans, formes = {}, exclus = [], aChoisir = 0, onglet = 0, tour = 0, delai, retour, cible;
  const ids = () => livres.map(l => l.id), trouver = id => livres.find(l => l.id === id);
  const groupeDe = i => choix.groupes[i]?.filter(id => trouver(id)) ?? ids();
  const groupes = () => choix.comparer ? [groupeDe(0), groupeDe(1)] : [groupeDe(0)];
  function ensemble(i) {
    const g = groupeDe(i);
    if (!g.length) return "Aucun livre";
    if (g.length === livres.length) return "Tous les livres";
    if (g.length === 1) return bref(trouver(g[0]).titre, 32);
    const auteur = trouver(g[0]).auteur;
    return auteur && g.every(id => trouver(id).auteur === auteur) ? auteur : g.length + " livres";
  }
  function entete() {
    return groupes().map((_, i) => agir((choix.comparer ? groupe(i) + " · " : "") + ensemble(i), "vGroupe", i)).join("")
      + '<div class="v-ligne">' + cmd(choix.comparer ? "Un seul groupe" : "Comparer", "vComparer") + cmd("Options", "vOptions") + cmd("Historique", "vHistorique") + "</div>";
  }
  function actualiser() {
    if (!$("groupes")) return;
    $("groupes").innerHTML = entete(); enregistrer(); lancer();
  }
  function selection(i) {
    aChoisir = +i;
    const g = groupeDe(i), par = (cle, nom) => {
      const liste = [...new Set(livres.map(l => l[cle]).filter(Boolean))];
      if (!liste.length) return "";
      return `<details><summary>${e(nom)}</summary>` + liste.map(v => agir(v, "vPar", JSON.stringify([cle, v]))).join("") + "</details>";
    };
    ctx.feuille(rep(choix.comparer ? "Groupe " + groupe(+i) : "Livres")
      + '<div class="v-ligne">' + cmd("Tous", "vTous", 1) + cmd("Aucun", "vTous", 0) + cmd("Terminé", "vFait") + "</div>"
      + par("auteur", "Par auteur") + par("serie", "Par série")
      + '<details><summary>Sélections</summary>' + choix.selections.map((s, j) => agir(s.nom, "vRappeler", j)).join("")
      + '<div class="champ"><input type="text" id="v-nom" placeholder="Nom de la sélection" maxlength="60" aria-label="Nom de la sélection"></div>' + cmd("Enregistrer", "vNommer") + "</details>"
      + livres.map(l => `<label class="lig v-livre"><input type="checkbox" data-ouvrage="${brut(l.id)}" ${g.includes(l.id) ? "checked" : ""}>${couverture(l)}<span>${e(l.titre)}<small>${e(l.auteur)}</small></span></label>`).join(""));
  }
  function cocher(liste) {
    for (const b of document.querySelectorAll("#feuille [data-ouvrage]")) b.checked = liste.includes(b.dataset.ouvrage);
    modifier();
  }
  function modifier() {
    choix.groupes[aChoisir] = Array.from(document.querySelectorAll("#feuille [data-ouvrage]:checked"), b => b.dataset.ouvrage);
    actualiser();
  }
  function options() {
    ctx.feuille(rep("Recherche") + caseA("Accents exacts", choix.accents, "option", "accents")
      + (ctx.prete("littre") ? caseA("Toutes les formes", choix.flexions, "option", "flexions") : "")
      + caseA("Concordance", choix.concordance, "option", "concordance")
      + (bilans?.some(b => b.nombre) ? agir("Partager en Markdown", "vPartagerRecherche") : "") + cmd("Terminé", "vFait"));
  }
  function historique() {
    ctx.feuille(rep("Historique") + (choix.historique.length ? choix.historique.map(h => agir(h, "vReprendre", h)).join("") + cmd("Effacer", "vOublier") : leg("Aucune recherche.")));
  }
  function variantes() {
    const l = [...new Set(Object.values(formes).flat())];
    ctx.feuille(rep("Formes") + l.map(m => caseA(m, !exclus.includes(m), "forme", m)).join("") + cmd("Terminé", "vFait"));
  }
  function bilan(b, i, max) {
    const liste = (t, l) => l.length ? rep(t) + P(l.map(([m, n]) => m + " " + nombre(n)).join(" · "), "moins") : "";
    return `<section>${rep(groupe(i) + " · " + ensemble(i))}${P(emploisDe(b.nombre))}
      ${leg(frequence(b.nombre, b.mots).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " pour 100 000 mots")}
      ${b.livres.map(l => `<div class="v-barre"><span>${e(trouver(l.id).titre)}</span> ${nombre(l.positions.length / 6)}<i style="width:${100 * l.positions.length / max}%"></i></div>`).join("")}
      ${liste("Formes", b.formes)}${liste("Voisins", b.voisins)}</section>`;
  }
  function lignes(g, k, a, fin, extraits) {
    const l = bilans[g].livres[k], h = extraits.map(([avant, mot, apres], j) => {
      const r = a + j, p = r * 6, [chapitre, debut, bout] = l.positions.subarray(p, p + 3);
      const chemin = "velin/lire/" + l.id + "/" + [chapitre, debut, bout, g, k, r].join(".");
      return `<a class="lig v-extrait" href="#${brut(chemin)}"><span>${e(avant)}</span><mark>${e(mot)}</mark><span>${e(apres)}</span></a>`;
    }).join("");
    const suite = a + extraits.length;
    return h + (suite < fin ? cmd("Suite", "vSuite", [g, k, suite, fin].join(".")) : "");
  }
  function volume(l, g, k) {
    const livre = trouver(l.id), n = l.positions.length / 6;
    if (!n) return "";
    let h = "";
    for (let a = 0; a < n;) {
      const i = l.positions[a * 6];
      let b = a + 1;
      while (b < n && l.positions[b * 6] === i) b++;
      h += `<details ${!a ? "open" : ""}><summary>${e(livre.chapitres[i].titre)} · ${nombre(b - a)}</summary>`
        + lignes(g, k, a, b, l.debut.slice(a, b)) + "</details>";
      a = b;
    }
    return `<details class="v-volume" open><summary>${e(livre.titre)} · ${nombre(n)}</summary>${h}</details>`;
  }
  function afficher() {
    if (!bilans || !$("resultats")) return;
    const comparaison = bilans.length > 1, variantes = [...new Set(Object.values(formes).flat())];
    const max = Math.max(1, ...bilans.flatMap(b => b.livres.map(l => l.positions.length)));
    $("resultats").innerHTML = (variantes.length ? cmd((variantes.length - exclus.length) + " formes", "vFormes") : "")
      + (bilans.some(b => b.incomplets) ? leg("Résultats partiels · " + avance()) : "")
      + (comparaison ? '<div class="v-bilans">' + bilans.map((b, i) => bilan(b, i, max)).join("") + '</div><div class="v-onglets">' + cmd("A", "vOnglet", 0) + cmd("B", "vOnglet", 1) + "</div>" : rep(emploisDe(bilans[0].nombre)))
      + `<div id="v-listes" class="${choix.concordance ? "v-concordance" : ""} ${comparaison ? "v-double" : ""}">`
      + bilans.map((b, g) => "<section>" + b.livres.map((l, k) => volume(l, g, k)).join("") + "</section>").join("") + "</div>";
    changer(onglet);
    $("listes").addEventListener("toggle", x => {
      if (!x.target.open || x.target.querySelector(".v-extrait")) return;
      const b = x.target.querySelector(":scope > [data-acte=vSuite]");
      if (b && !b.disabled) suite(b.dataset.arg, b);
    }, true);
    if (comparaison) {
      let x, y;
      $("listes").ontouchstart = ev => { x = ev.touches[0].clientX; y = ev.touches[0].clientY; };
      $("listes").ontouchend = ev => {
        const t = ev.changedTouches[0];
        if (Math.abs(t.clientX - x) > Math.max(50, Math.abs(t.clientY - y))) changer(t.clientX < x ? 1 : 0);
      };
    }
  }
  function changer(n) {
    onglet = +n;
    $("listes").dataset.groupe = onglet;
    for (const b of document.querySelectorAll(".v-onglets button")) b.setAttribute("aria-pressed", String(+b.dataset.arg === onglet));
  }
  function memoriser() {
    if (!q.trim()) return;
    choix.historique = [q.trim(), ...choix.historique.filter(m => m !== q.trim())].slice(0, 30); enregistrer();
  }
  async function lancer() {
    clearTimeout(delai);
    const t = ++tour;
    if (!$("resultats")) return;
    if (!termes(q).length) { bilans = null; $("resultats").innerHTML = ""; return; }
    $("resultats").innerHTML = leg("…");
    try {
      const flexions = Object.create(null);
      if (choix.flexions && ctx.prete("littre")) {
        const simples = termes(q).filter(m => !m.prefixe && !m.expression);
        await Promise.all(simples.map(async m => {
          const mot = m.suite[0];
          try {
            const l = await ctx.salle("littre").formes(mot);
            if (l?.length) flexions[mot] = [...new Set(l.map(v => v.forme).filter(Boolean))];
          } catch { /* Le mot exact reste disponible. */ }
        }));
      }
      if (t !== tour) return;
      formes = flexions;
      const b = await demander("chercher", { groupes: groupes(), conditions: requete(q, choix.accents, formes, exclus) });
      if (t !== tour || !b) return;
      bilans = b; afficher();
      if (b.some(g => g.incomplets) && !avance()) delai = setTimeout(lancer, 350);
    } catch (x) { if (t === tour && $("resultats")) $("resultats").innerHTML = leg(x.message); }
  }
  async function suite(arg, bouton) {
    const [g, k, a, fin] = arg.split(".").map(Number), l = bilans[g].livres[k];
    bouton.disabled = true;
    try {
      const extraits = await demander("extraits", { id: l.id, positions: l.positions.slice(a * 6, Math.min(fin, a + 24) * 6) });
      if (bouton.isConnected) bouton.outerHTML = lignes(g, k, a, fin, extraits);
    } catch (x) { bouton.textContent = x.message; bouton.disabled = false; }
  }
  async function partager() {
    const parties = ["# " + q], resultats = bilans;
    for (const [i, b] of resultats.entries()) {
      if (resultats.length > 1) parties.push("## " + groupe(i) + " · " + emploisDe(b.nombre) + " · " + frequence(b.nombre, b.mots).toFixed(2) + " pour 100 000 mots");
      for (const l of b.livres) {
        const livre = trouver(l.id);
        if (l.positions.length) parties.push("### " + livre.auteur + " · " + livre.titre);
        for (let p = 0; p < l.positions.length; p += 600) {
          const extraits = await demander("extraits", { id: l.id, positions: l.positions.slice(p, p + 600) });
          extraits.forEach(([a, m, z], j) => parties.push(livre.chapitres[l.positions[p + j * 6]].titre + "\n\n> " + a + "**" + m + "**" + z));
        }
      }
    }
    await ctx.partager("", [new File([parties.join("\n\n")], "Vélin-recherche.md", { type: "text/markdown" })]);
  }
  function saisie(b) {
    if (b.id === "v-q") {
      q = b.value; exclus = []; tour++; clearTimeout(delai); delai = setTimeout(lancer, 320);
    }
    if (b.hasAttribute("data-ouvrage")) modifier();
    if (b.dataset.option) { choix[b.dataset.option] = b.checked; exclus = []; enregistrer(); lancer(); }
    if (b.dataset.forme) { exclus = [...document.querySelectorAll("#feuille [data-forme]:not(:checked)")].map(c => c.dataset.forme); lancer(); }
  }
  function vue(arg) {
    if (retour?.n === history.state.n) return '<div id="v-recherche"></div>';
    retour = null;
    if (cible) { choix.groupes[0] = [cible.id]; choix.comparer = false; q = cible.q; cible = null; enregistrer(); }
    else if (arg) { q = arg; choix.groupes[0] = null; choix.comparer = false; }
    exclus = []; bilans = null;
    return `<div id="v-recherche"><div class="champ"><input type="text" id="v-q" maxlength="200" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Un mot, une expression" aria-label="Un mot, une expression" value="${brut(q)}"><button data-acte="vEffacer" aria-label="Effacer">×</button></div>
      <div id="v-groupes">${entete()}</div><div id="v-resultats" aria-live="polite"></div></div>`;
  }
  function apres() {
    const n = history.state.n;
    if (retour?.n === n) {
      $("recherche").replaceWith(retour.noeud);
      retour.defilements.forEach(([s, y]) => s.scrollTop = y);
      retour = null;
    } else lancer();
    ctx.aLaSortie(() => {
      clearTimeout(delai); tour++;
      if (ctx.route().vue === "lire") {
        memoriser();
        retour = { n, noeud: $("recherche"), defilements: Array.from(document.querySelectorAll("#v-listes section"), s => [s, s.scrollTop]) };
      }
    });
  }
  function voisin(coords, sens, ouvrir) {
    let [g, k, r] = coords;
    const l = bilans?.[g]?.livres; if (!l?.[k]) return false;
    r += sens;
    while (l[k] && (r < 0 || r >= l[k].positions.length / 6)) {
      k += sens; r = sens > 0 ? 0 : (l[k]?.positions.length ?? 0) / 6 - 1;
    }
    if (!l[k]) return false;
    if (ouvrir) {
      const chemin = "velin/lire/" + l[k].id + "/" + [...l[k].positions.slice(r * 6, r * 6 + 3), g, k, r].join(".");
      history.replaceState(history.state, "", "#" + chemin); sessionStorage["ou-velin"] = chemin; ctx.rendre();
    }
    return true;
  }
  return { vue, apres, saisie, voisin, valider() { memoriser(); lancer(); },
    dans(id, texte = "") {
      cible = { id, q: /\s/.test(texte.trim()) ? "« " + texte.trim() + " »" : texte.trim() };
      ctx.aller("velin/chercher");
    },
    pret() { if ($("resultats") && bilans?.some(b => b.incomplets)) { clearTimeout(delai); delai = setTimeout(lancer, 350); } },
    actes: {
      vGroupe: selection, vComparer() { choix.comparer = !choix.comparer; onglet = 0; actualiser(); },
      vPar(arg) { const [k, v] = JSON.parse(arg); cocher(livres.filter(l => l[k] === v).map(l => l.id)); },
      vRappeler(i) { cocher(choix.selections[i].ids); },
      vNommer() {
        const nom = $("nom").value.trim(); if (!nom) return;
        choix.selections = [{ nom, ids: groupeDe(aChoisir) }, ...choix.selections.filter(s => s.nom !== nom)]; enregistrer(); selection(aChoisir);
      },
      vTous(n) { cocher(+n ? ids() : []); }, vFait() { ctx.fermerFeuille(); },
      vOptions: options, vHistorique: historique, vFormes: variantes, vSuite: suite, vOnglet: changer,
      vOublier() { choix.historique = []; enregistrer(); historique(); },
      vReprendre(s) { ctx.fermerFeuille(); q = $("q").value = s; exclus = []; lancer(); },
      vEffacer() { q = $("q").value = ""; $("q").focus(); lancer(); },
      vPartagerRecherche: partager
    }
  };
}
