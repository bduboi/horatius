// Chercher dans la page ouverte (⌘F ou ⌃F, sur le Mac). Taper ne déplace rien ; Entrée va d'un endroit à l'autre ; Échap ramène où l'on était, « Rester ici » non.
import { brut } from "./outils.js";
/** Le texte replié, et pour chacun de ses signes sa place dans l'original : « œ » en fait deux, un accent aucun. */
export function replier(t) {
  let s = ""; const places = [];
  for (let i = 0; i < t.length; i++) for (const c of t[i].toLowerCase().replace("œ", "oe").replace("æ", "ae").replace("’", "'").replace(/\s/, " ").normalize("NFD").replace(/[\p{M}\u00ad]/gu, "")) { s += c; places.push(i); }
  places.push(t.length); return { s, places };
}
/** Une page ordinaire : ses mots sont marqués sans qu'elle change. */
export function dansLaPage(page) {
  const depart = scrollY, C = globalThis.CSS?.highlights; let liste = [];
  const marquer = (nom, l) => C && (l.length ? C.set(nom, new Highlight(...l)) : C.delete(nom)), haut = r => r.getBoundingClientRect().top;
  return {
    async chercher(q) {
      const m = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), noeuds = [], debuts = []; let t = ""; for (let n; n = m.nextNode();) { noeuds.push(n); debuts.push(t.length); t += n.data; }
      const { s, places } = replier(t), mot = replier(q.trim()).s; liste = [];
      const point = (i, fin) => { let a = 0, b = debuts.length; while (a < b) { const k = (a + b) >>> 1; if (fin ? debuts[k] < i : debuts[k] <= i) a = k + 1; else b = k; } return [noeuds[a - 1], i - debuts[a - 1]]; };
      if (mot) for (let i = s.indexOf(mot); i >= 0 && liste.length < 2000; i = s.indexOf(mot, i + mot.length)) { const r = document.createRange(); r.setStart(...point(places[i])); r.setEnd(...point(places[i + mot.length - 1] + 1, true)); if (r.getClientRects().length) liste.push(r); }
      marquer("trouve", liste); marquer("ici", []); return { n: liste.length };
    },
    premier: () => Math.max(0, liste.findIndex(r => haut(r) >= 100)),
    aller(i) { marquer("ici", [liste[i]]); const y = haut(liste[i]); if (y < 110 || y > innerHeight - 110) scrollTo(0, scrollY + y - innerHeight * .4); },
    fin(rester) { marquer("trouve", []); marquer("ici", []); if (rester === false) scrollTo(0, depart); },
  };
}
let barre = null;
export const pas = sens => barre?.pas(sens), clore = rester => barre?.clore(rester);
/** moteur : (clore) => { chercher, premier, aller, fin }. Rester : oui, non, ou rien si l'on part ailleurs. */
export function ouvrir(moteur) {
  if (barre) return barre.reprendre();
  const d = document.createElement("div"); d.id = "trouver"; d.setAttribute("role", "search");
  d.innerHTML = `<input type="text" aria-label="Chercher dans la page" placeholder="Chercher ici" autocomplete="off" autocorrect="off" spellcheck="false"><span role="status"></span><button data-t="-1" aria-label="Précédent">‹</button><button data-t="1" aria-label="Suivant">›</button><button data-t="rester" hidden>Rester ici</button><button data-t="fermer">${brut("Fermer")}</button>`;
  document.body.append(d); const champ = d.firstChild, compte = d.children[1], reste = d.querySelector("[data-t=rester]"); let n = 0, i = -1, tour = 0, delai, enCours = Promise.resolve();
  const m = moteur(r => clore(r)), dire = o => { compte.textContent = !champ.value.trim() ? "" : (i >= 0 ? i + 1 + " / " + n : n ? String(n) : "Rien") + (o?.incomplet ? " · indexation en cours" : ""); };
  const chercher = () => { const t = ++tour; clearTimeout(delai); delai = 0; return enCours = m.chercher(champ.value).then(o => { if (t !== tour || !barre || !o) return; n = o.n; i = -1; dire(o); }).catch(x => { compte.textContent = x.message; }); };
  barre = {
    reprendre() { champ.focus(); champ.select(); },
    async pas(sens) { if (delai) chercher(); await enCours; if (!n || !barre) return; i = i < 0 ? (m.premier() + (sens < 0 ? n - 1 : 0)) % n : (i + sens + n) % n; m.aller(i); reste.hidden = false; dire(); },
    clore(rester) { if (!barre) return; barre = null; tour++; clearTimeout(delai); d.remove(); m.fin(rester); },
  };
  d.addEventListener("input", x => { x.stopPropagation(); clearTimeout(delai); delai = setTimeout(chercher, 140); });
  d.addEventListener("keydown", x => { x.stopPropagation(); if (x.isComposing || x.keyCode === 229) return; if (x.key === "Enter" && x.target === champ) { x.preventDefault(); barre?.pas(x.shiftKey ? -1 : 1); } if (x.key === "Escape") { x.preventDefault(); clore(false); } });
  d.addEventListener("click", x => { x.stopPropagation(); const t = x.target.dataset.t; if (!t) return; if (t === "rester") clore(true); else if (t === "fermer") clore(false); else barre?.pas(+t); });
  champ.focus();
}
