// Les positions sont toujours des indices UTF-16 dans le texte original, comme dans Range.
export function plier(s, accents = false) {
  s = s.toLowerCase().replaceAll("œ", "oe").replaceAll("æ", "ae").replaceAll("\u00ad", "");
  return accents ? s.normalize("NFC") : s.normalize("NFD").replace(/\p{M}+/gu, "");
}
const mots = s => s.replaceAll("ʼ", "'").matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}\u00ad]*/gu);
export function termes(s) {
  const liste = [];
  for (const m of s.matchAll(/["«“]([^"»”]+)["»”]?|[\p{L}\p{N}][\p{L}\p{N}\p{M}\u00ad'ʼ’‐‑-]*\*?/gu)) {
    const suite = Array.from(mots(m[0]), x => x[0]);
    if (suite.length) liste.push({ suite, prefixe: m[0].endsWith("*"), expression: !!m[1] || suite.length > 1 });
  }
  return liste;
}
export function requete(s, accents = false, formes = {}, exclus = []) {
  return termes(s).map(({ suite, prefixe, expression }) => {
    const variantes = !prefixe && !expression && Object.hasOwn(formes, suite[0]) ? formes[suite[0]] : null;
    const choix = variantes?.length ? variantes.filter(f => !exclus.includes(f)).map(f => Array.from(mots(f), m => m[0])) : [suite];
    return { accents, prefixe, choix: choix.filter(x => x.length).map(x => x.map(t => plier(t, accents))),
      retraits: variantes?.length ? exclus.map(x => plier(x, true)) : [] };
  });
}
export function borne(liste, valeur) {
  let a = 0, b = liste.length;
  while (a < b) {
    const m = (a + b) >>> 1;
    if (liste[m] < valeur) a = m + 1; else b = m;
  }
  return a;
}
// Sérialiser en quelques tableaux contigus évite de cloner des milliers d’objets à chaque requête.
export function indexer(paragraphes) {
  const lexique = new Map(), debut = [], fin = [], lignes = [], blocs = [], chapitres = [], decalages = [];
  let texte = "";
  for (const p of paragraphes) {
    const avant = debut.length;
    for (const m of mots(p.texte)) {
      const cle = plier(m[0]);
      if (!lexique.has(cle)) lexique.set(cle, []);
      lexique.get(cle).push(debut.length);
      debut.push(texte.length + m.index); fin.push(texte.length + m.index + m[0].length);
    }
    if (avant === debut.length) continue;
    lignes.push(avant); blocs.push(texte.length); chapitres.push(p.chapitre); decalages.push(p.debut);
    texte += p.texte + "\n";
  }
  lignes.push(debut.length); blocs.push(texte.length);
  const liste = [...lexique.keys()].sort(), dico = [], rang = [], positions = [];
  let chaine = "";
  for (const cle of liste) {
    dico.push(chaine.length); chaine += cle; rang.push(positions.length);
    for (const i of lexique.get(cle)) positions.push(i);
  }
  dico.push(chaine.length); rang.push(positions.length);
  const index = { texte, chaine };
  for (const [k, v] of Object.entries({ debut, fin, lignes, blocs, chapitres, decalages, dico, rang, positions })) index[k] = new Uint32Array(v);
  return index;
}
const outils = new Set(("a à au aux ai as avait avais avaient avons avez avoir eu est sont fut était étaient être été suis c ce cet cette ces ceux celle celles ça cela ceci comme car chez dans de des du d donc dont elle elles en et il ils on j je jusqu l la le les leur leurs lui ma mais me même mes mon moi m n ne ni nos notre nous ou où par pas plus pour qu quand que quel quelle qui quoi s sa se ses si son sont sous sur ta te tes toi ton tout tous toute toutes très tu t un une vos votre vous y avec sans alors aussi bien encore puis ainsi entre vers avant après pendant ici là rien jamais peu trop parce puisque lorsqu quelque chaque faire fait peut").split(" "));
const compter = (m, k) => m.set(k, (m.get(k) || 0) + 1);
export const frequence = (n, total) => total ? n * 100000 / total : 0;
export const premiers = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 6);
function chercherCle({ chaine, dico }, cle) {
  let a = 0, b = dico.length - 1;
  while (a < b) {
    const i = (a + b) >>> 1;
    if (chaine.slice(dico[i], dico[i + 1]) < cle) a = i + 1; else b = i;
  }
  return a;
}
export function compte(index, cle) {
  const { chaine, dico, rang } = index, i = chercherCle(index, cle);
  return i < dico.length - 1 && chaine.slice(dico[i], dico[i + 1]) === cle ? rang[i + 1] - rang[i] : 0;
}
function trouver(index, condition) {
  const { chaine, dico, rang, positions, debut, fin, texte, lignes } = index;
  const { accents, choix, prefixe, retraits } = condition;
  const mot = i => chaine.slice(dico[i], dico[i + 1]);
  const resultat = [];
  for (const suite of choix) {
    const cle = plier(suite[0]), court = prefixe && suite.length === 1;
    let a = chercherCle(index, cle);
    for (; a < dico.length - 1 && (court ? mot(a).startsWith(cle) : mot(a) === cle); a++) {
      for (let k = rang[a]; k < rang[a + 1]; k++) {
        const i = positions[k], j = i + suite.length - 1;
        if (j > i && j >= lignes[borne(lignes, i + 1)]) continue;
        if (retraits.length && retraits.includes(plier(texte.slice(debut[i], fin[i]), true))) continue;
        if ((accents || j > i) && !suite.every((m, n) => {
          const s = plier(texte.slice(debut[i + n], fin[i + n]), accents);
          return prefixe && n === suite.length - 1 ? s.startsWith(m) : m === s;
        })) continue;
        resultat.push([i, j]);
      }
    }
  }
  return resultat.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
}
// Six entiers par résultat. Les extraits ne sont découpés qu’au moment de les afficher.
export function chercher(index, conditions, lot = 0, stats = null) {
  if (!conditions.length) return [];
  const { debut, fin, lignes, blocs, texte, chapitres, decalages } = index;
  const ligne = i => borne(lignes, i + 1) - 1, positions = [];
  const filtres = conditions.slice(1).map(c => new Set(trouver(index, c).map(([i]) => ligne(i))));
  let precedent = -1;
  for (const [i, j] of trouver(index, conditions[0])) {
    if (i === precedent) continue;
    precedent = i;
    const p = ligne(i);
    if (!filtres.every(g => g.has(p))) continue;
    const d = decalages[p] - blocs[p];
    positions.push(chapitres[p], d + debut[i], d + fin[j], lot, i, j);
    if (!stats) continue;
    compter(stats.formes, texte.slice(debut[i], fin[j]).toLowerCase().normalize("NFC").replaceAll("\u00ad", "").replace(/\s+/g, " "));
    for (const sens of [-1, 1]) {
      const origine = sens < 0 ? i : j;
      for (let n = 1; n <= 5; n++) {
        const k = origine + n * sens;
        if (k < lignes[p] || k >= lignes[p + 1]) break;
        const g = sens < 0 ? k : k - 1;
        if (/[.!?…]/.test(texte.slice(fin[g], debut[g + 1]))) break;
        const voisin = plier(texte.slice(debut[k], fin[k]), true);
        if (!outils.has(voisin) && /\p{L}/u.test(voisin)) compter(stats.voisins, voisin);
      }
    }
  }
  return positions;
}
export function extrait(index, i, j) {
  const { texte, debut, fin, lignes, blocs } = index, p = borne(lignes, i + 1) - 1;
  const a = Math.max(blocs[p], debut[i] - 60), b = Math.min(blocs[p + 1] - 1, fin[j] + 80);
  let avant = texte.slice(a, debut[i]), apres = texte.slice(fin[j], b);
  if (a > blocs[p]) avant = "…" + avant.replace(/^\S*\s/, "");
  if (b < blocs[p + 1] - 1) apres = apres.replace(/\s\S*$/, "") + "…";
  return [avant, texte.slice(debut[i], fin[j]), apres];
}
export function reference({ titre, auteur }) {
  return /\b(picoche|darmesteter|littre)\b/.test(plier(auteur)) || /\b(dictionnaire|lexique|etymologie|grammaire|histoire de la langue)\b/.test(plier(titre)) ||
    (plier(auteur).includes("alain rey") && plier(titre).includes("langue francaise"));
}
