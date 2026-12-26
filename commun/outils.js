// Ce que les trois salles partagent : écriture du HTML, mots, préférences, carnet.
import { hasardVrai } from "./paquet.js";
import { lire, poser } from "./coffre.js";
export const brut = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const e = s => brut(s).replace(/« /g, "«\u00a0").replace(/ (?=[»;:!?])/g, "\u00a0");   // l'espace d'une ponctuation ne se coupe pas
export const P = (s, c = "") => `<p class="${c}">${e(s)}</p>`, leg = s => P(s, "leg"), rep = (s, c = "") => P(s, "rep " + c), it = s => `<p><em>${e(s)}</em></p>`;
export const cmd = (nom, acte, arg = "") => `<button class="cmd" data-acte="${acte}" data-arg="${brut(arg)}">${e(nom)}</button>`;
export const lien = (nom, chemin) => `<a class="cmd" href="#${brut(encodeURI(chemin))}">${e(nom)}</a>`;
export const lig = (titre, chemin, sous = "") => `<a class="lig" href="#${brut(encodeURI(chemin))}">${e(titre)}${String(sous).trim() ? `<small>${e(sous)}</small>` : ""}</a>`;
export const agir = (titre, acte, arg = "", sous = "") => `<button class="lig" data-acte="${acte}" data-arg="${brut(arg)}">${e(titre)}${sous ? `<small>${e(sous)}</small>` : ""}</button>`;
export const tete = (r, c, a) => `<div class="tete">${rep(r)}${cmd(c, a)}</div>`;
export const neuve = () => Math.floor(hasardVrai() * 2 ** 48);
export const jourDe = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const dateLongue = d => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const plat = s => s.toLowerCase().replaceAll("œ", "oe").replaceAll("æ", "ae").normalize("NFD").replace(/\p{M}+/gu, "");
export const cle = s => plat(s).replace(/[^a-z0-9]+/g, " ").trim();
/** « l’ombre, » → « ombre » */
export const vedette = s => s.replaceAll("\u00ad", "").replace(/^\P{L}+|\P{L}+$/gu, "").replace(/^(?:(?:[ldjcstnmq]|qu|jusqu|lorsqu|puisqu|quoiqu|presqu|quelqu|entr)['’ʼ])+/i, "").replace(/^\P{L}+|\P{L}+$/gu, "");
/** Un passage dont chaque mot se touche ; l'acte reçoit le mot tel qu'il est écrit. */
export const mots = (s, acte) => { let h = "", i = 0; s = s.replaceAll("\u00ad", ""); for (const m of s.matchAll(/\p{L}[\p{L}\p{M}]*(?:['’ʼ-]\p{L}[\p{L}\p{M}]*)*/gu)) { h += e(s.slice(i, m.index)) + `<span class="mot" role="button" data-acte="${acte}" data-arg="${brut(m[0])}">${brut(m[0])}</span>`; i = m.index + m[0].length; } return h + e(s.slice(i)); };
export const bref = (s, max = 280) => { if (s.length <= max) return s; const d = s.slice(0, max - 1), i = d.lastIndexOf(" "); return (i > max * 2 / 3 ? d.slice(0, i) : d.trimEnd()) + "…"; };
export const phrase = s => { const l = s.trim().split("\n")[0], m = /[.!?](?=\s+\p{Lu})/u.exec(l); return bref(m ? l.slice(0, m.index + 1) : l); };

// Tout ce que le lecteur écrit vit dans « carnet », une valeur par nom, et part ensemble dans la sauvegarde.
export const prefs = { blanc: false, corps: 22 };
export const garderPrefs = () => poser("carnet", "prefs", prefs);
export async function ecrit(nom, defaut) { return await lire("carnet", nom) ?? defaut; }
export const ecrire = (nom, valeur) => poser("carnet", nom, valeur);
