// Un paquet battu : chaque carte sort une fois, dans un ordre imprévisible, avant qu'aucune ne revienne.
export function tirer(restes, cartes, derniere, hasard = Math.random) {
  let r = Array.isArray(restes) ? restes.filter(c => cartes.includes(c)) : [];
  if (!r.length) {
    r = [...cartes];
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    if (r.length > 1 && r.at(-1) === derniere) r.unshift(r.pop());      // jamais deux fois de suite, même d'un paquet à l'autre
  }
  const carte = r.pop();
  return { carte, restes: r };
}
