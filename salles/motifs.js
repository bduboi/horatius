// Les cas : un tour reconnu à sa forme. Un motif est une suite d'éléments séparés par une espace :
//   mot        le mot, sous toutes ses formes (lemme sans accent : « avoir », « meme »)      a|b  l'un ou l'autre
//   =où        cette forme exacte, accents compris      ..n  de zéro à n mots quelconques      _  un mot quelconque
//   INF  un infinitif     ANT  un participe présent     PP  un participe passé     V  un verbe, à toute forme
//   ^  en tête : début du choix      $  en queue : fin du choix
const elements = new Map();
const lireElement = x => { if (!elements.has(x)) elements.set(x, /^\.\.\d$/.test(x) ? { saut: +x.slice(2) } : { choix: x.split("|") }); return elements.get(x); };
const va = (c, t) => c === "_" ? true : c === "INF" ? t.verbe && t.m === t.l : c === "V" ? t.verbe : c === "ANT" ? t.verbe && /ants?$/.test(t.m) : c === "PP" ? t.verbe && t.m !== t.l && /(é|ée|és|ées|i|ie|is|ies|u|ue|us|ues|û|it|ite|its|ites|ise|ises|ort|orte|orts|ortes|ert|erte|erts|ertes|int|inte|ints|intes)$/.test(t.brut) : c[0] === "=" ? t.brut === c.slice(1) : t.m === c || t.l === c;
/** mots : [{ m (sans accent), l (lemme), brut (minuscules, accents gardés), verbe }] */
export function convient(motif, mots) {
  let e = motif.trim().split(/\s+/); const tete = e[0] === "^", queue = e.at(-1) === "$"; e = e.slice(tete ? 1 : 0, queue ? -1 : undefined).map(lireElement);
  const suite = (i, k) => { if (k === e.length) return !queue || i === mots.length; const x = e[k]; if (x.saut !== undefined) { for (let n = 0; n <= x.saut && i + n <= mots.length; n++) if (suite(i + n, k + 1)) return true; return false; } return i < mots.length && x.choix.some(c => va(c, mots[i])) && suite(i + 1, k + 1); };
  for (let i = 0; i < (tete ? 1 : mots.length); i++) if (suite(i, 0)) return true; return false;
}
export const reconnait = (cas, mots) => cas.motifs.some(m => convient(m, mots)) && !(cas.sauf ?? []).some(m => convient(m, mots));
