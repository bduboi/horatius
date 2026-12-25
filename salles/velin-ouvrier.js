import { lire, poser, oter, cles } from "../commun/coffre.js";
import { archive } from "./velin-zip.js";
import { chapitre, publication } from "./velin-epub.js";
import { chercher, compte, extrait, indexer, premiers, reference, requete } from "./velin-recherche.js";

const attente = new Set(), cache = new Map(), prefixe = id => "v3/" + id + "/";
const pause = () => new Promise(ok => setTimeout(ok, 8));
let travail, actif, annule, recherche;
async function lot(id, n) {
  const k = prefixe(id) + n;
  if (!cache.has(k)) {
    const l = await lire("index", k);
    if (!l) throw new Error("Index incomplet.");
    if (cache.size >= 14) cache.delete(cache.keys().next().value);
    cache.set(k, l);
  }
  return cache.get(k);
}
const etat = async id => await lire("index", prefixe(id)) ?? { prochain: 0, mots: 0, lots: 0 };
async function construire(id) {
  const et = await etat(id);
  if (et.fini) { postMessage({ id, et }); return; }
  const livre = await lire("livres", id); if (!livre) return;
  const zip = await archive(livre.fichier), total = livre.chapitres.length;
  while (et.prochain < total && !annule) {
    const lignes = [];
    let poids = 0;
    while (et.prochain < total && poids < 480000 && !annule) {
      const i = et.prochain++, c = livre.chapitres[i];
      const page = chapitre(await zip.texte(c.chemin), c.chemin);
      for (const p of page.paragraphes) lignes.push({ ...p, chapitre: i });
      poids += c.poids;
      if (i % 8 === 7) await pause();
    }
    if (annule) return;
    const index = indexer(lignes);
    // Pour la feuille du mot, le lexique seul suffit à compter, sans relire le texte de chaque lot.
    const { chaine, dico, rang } = index;
    await poser("index", prefixe(id) + "m" + et.lots, { chaine, dico, rang });
    await poser("index", prefixe(id) + et.lots++, index);
    et.mots += index.debut.length; et.fini = et.prochain === total;
    await poser("index", prefixe(id), et);
    postMessage({ id, et }); await pause();
  }
}
async function suivant() {
  if (actif) return;
  for (const id of attente) {
    attente.delete(id); actif = id; annule = false;
    travail = construire(id);
    try { await travail; } catch (x) { postMessage({ id, et: { erreur: x.message } }); }
    actif = null;
  }
}
async function retirer(id) {
  attente.delete(id);
  if (actif === id) { annule = true; await travail.catch(() => {}); }
  for (const k of await cles("index")) if (typeof k === "string" && k.startsWith(prefixe(id))) {
    cache.delete(k); await oter("index", k);
  }
}
async function extraits(id, positions) {
  let n, index;
  const lignes = [];
  for (let p = 0; p < positions.length; p += 6) {
    if (n !== positions[p + 3]) { n = positions[p + 3]; index = await lot(id, n); }
    lignes.push(extrait(index, positions[p + 4], positions[p + 5]));
  }
  return lignes;
}
async function rechercher({ groupes, conditions, numero }) {
  recherche = numero;
  const bilans = [];
  for (const ids of groupes) {
    const stats = { formes: new Map(), voisins: new Map() }, livres = [];
    let mots = 0, nombre = 0, incomplets = 0;
    for (const id of ids) {
      const et = await etat(id), liste = [];
      if (!et.fini) incomplets++;
      for (let n = 0; n < et.lots; n++) {
        if (numero !== recherche) return;
        const resultat = chercher(await lot(id, n), conditions, n, groupes.length > 1 ? stats : null);
        for (const entier of resultat) liste.push(entier);
      }
      const positions = new Uint32Array(liste);
      livres.push({ id, positions, debut: await extraits(id, positions.subarray(0, 144)) });
      mots += et.mots; nombre += liste.length / 6;
    }
    bilans.push({ livres, nombre, mots, incomplets, formes: premiers(stats.formes), voisins: premiers(stats.voisins) });
  }
  return bilans;
}
async function emplois({ livres, mot, auteur, livre, fin }) {
  const q = requete("«" + mot.replace(/[»"”]/g, " ") + "»");
  if (!q.length) return null;
  const simple = q.length === 1 && q[0].choix[0].length === 1 ? q[0].choix[0][0] : "";
  const meme = l => +(l.auteur === auteur && !!auteur) + +(l.titre === livre && !!livre);
  livres.sort((a, b) => meme(a) - meme(b));
  let nombre = 0, exemple, partiel = false;
  for (const ref of [false, true]) {
    for (const l of livres.filter(l => reference(l) === ref)) {
      if (Date.now() >= fin) { partiel = true; break; }
      const et = await etat(l.id);
      if (!et.fini) { partiel = true; continue; }
      for (let n = 0; n < et.lots; n++) {
        if (Date.now() >= fin) { partiel = true; break; }
        if (simple && !cache.has(prefixe(l.id) + n)) {
          const lexique = await lire("index", prefixe(l.id) + "m" + n);
          const total = compte(lexique, simple);
          if (!total || exemple) { nombre += total; continue; }
        }
        const index = await lot(l.id, n);
        if (simple && exemple) { nombre += compte(index, simple); continue; }
        const p = chercher(index, q, n);
        nombre += p.length / 6;
        if (p.length && !exemple) exemple = { auteur: l.auteur || l.titre, texte: extrait(index, p[4], p[5]).join("").trim() };
      }
    }
    if (nombre) break;
  }
  return exemple && { ...exemple, nombre, partiel };
}
onmessage = async ({ data }) => {
  const { action, numero, id } = data;
  try {
    let valeur;
    if (action === "verifier") valeur = await publication(data.fichier);
    if (action === "indexer") {
      for (const k of data.ids) if (k !== actif) attente.add(k);
      suivant(); return;
    }
    if (action === "retirer") await retirer(id);
    if (action === "chercher") valeur = await rechercher(data);
    if (action === "extraits") valeur = await extraits(id, data.positions);
    if (action === "emplois") valeur = await emplois(data);
    postMessage({ numero, valeur });
  } catch (x) { postMessage({ numero, erreur: x.message }); }
};
