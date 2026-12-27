// Ranger les livres par dossiers, un par auteur ou un par série. Même règle que la liseuse (outils/kobo, livres.lua).
/** Pour comparer des titres et des noms : sans accents ni ponctuation ; le japonais et le grec y restent. */
export const nom = t => String(t ?? "").toLowerCase().replaceAll("œ", "oe").replaceAll("æ", "ae").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const trier = new Intl.Collator("fr", { sensitivity: "base", numeric: true }).compare, sansArticle = t => nom(t).replace(/^(?:l|la|le|les|un|une) (?=.)/, "");
const compte = t => t.split(/\s+/).length;
/** « A & B », « A, B, C » et « Alain Rey, Le Robert » sont plusieurs personnes ; « Quignard, Pascal » n'en est qu'une. */
export function personnes(auteur) {
  return String(auteur ?? "").split(/\s+&\s+|\s*;\s*/).flatMap(a => {
    const l = a.split(",").map(x => x.trim()).filter(Boolean); return l.length > 2 || l.length === 2 && l.every(x => compte(x) > 1) ? l : [l.join(", ")];
  }).filter(Boolean);
}
/** « Quignard, Pascal », « Quignard Pascal » et « Pascal Quignard » sont une seule personne. */
const cleDe = p => nom(p.replace(/\s*\([^)]*\)/g, "")).split(" ").sort().join(" ");
export const parSerie = (a, b) => (a.serie ? 0 : 1) - (b.serie ? 0 : 1) || trier(nom(a.serie), nom(b.serie)) || (a.serie ? a.tome - b.tome : 0) || trier(sansArticle(a.titre), sansArticle(b.titre));
/** Les dates et les numéros pris pour des noms viennent après les noms ; les livres sans rien, à la fin. */
const rang = d => !d.cle ? 2 : /^\d/.test(d.ordre) ? 1 : 0;
/** genre : « auteur » ou « serie ». Les livres sans l'un ni l'autre viennent en dernier. */
export function dossiers(livres, genre) {
  const par = new Map(), mettre = (cle, forme, l, famille) => {
    if (!par.has(cle)) par.set(cle, { cle, formes: new Map(), livres: [] }); const d = par.get(cle);
    d.formes.set(forme, (d.formes.get(forme) ?? 0) + 1); if (famille) d.famille = famille; if (!d.livres.includes(l)) d.livres.push(l);
  };
  for (const l of livres) {
    if (genre === "serie") { mettre(nom(l.serie), l.serie ?? "", l); continue; }
    const p = personnes(l.auteur); if (!p.length) mettre("", "", l);
    for (const x of p) { const [f, prenom] = x.split(", "); mettre(cleDe(x), prenom ? prenom + " " + f : x, l, prenom && f); }
  }
  return [...par.values()].map(d => {
    const forme = [...d.formes].sort((a, b) => b[1] - a[1] || trier(a[0], b[0]))[0][0];
    return { cle: d.cle, livres: d.livres.sort(parSerie), nom: d.cle ? forme : genre === "serie" ? "Hors série" : "Sans auteur",
      ordre: genre === "serie" ? sansArticle(forme) : nom(d.famille ?? forme.replace(/\s*\([^)]*\)/g, "").split(/\s+/).at(-1)) + " " + nom(forme) };
  }).sort((a, b) => rang(a) - rang(b) || trier(a.ordre, b.ordre));
}
