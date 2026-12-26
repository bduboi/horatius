/** Le hasard du système, neuf à chaque appel : aucune graine, donc aucune suite à retrouver. */
export const hasardVrai = () => { const [a, b] = crypto.getRandomValues(new Uint32Array(2)); return ((a >>> 5) * 67108864 + (b >>> 6)) / 9007199254740992; };
export function battre(liste, hasard = hasardVrai) { const l = [...liste]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }
// Un paquet battu : chaque carte sort une fois, dans un ordre imprévisible, avant qu'aucune ne revienne.
export function tirer(restes, cartes, derniere, hasard = hasardVrai) {
  let r = Array.isArray(restes) ? restes.filter(c => cartes.includes(c)) : [];
  if (!r.length) {
    r = battre(cartes, hasard);
    if (r.length > 1 && r.at(-1) === derniere) r.unshift(r.pop());      // jamais deux fois de suite, même d'un paquet à l'autre
  }
  const carte = r.pop();
  return { carte, restes: r };
}
