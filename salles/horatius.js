// L'accueil : la gravure de l'édition, le titre, et trois portes. Chaque salle dit elle-même ce qui attend derrière la sienne (« invite »).
import { e, brut, leg } from "../commun/outils.js";
let ctx;
const portes = { littre: "Les mots", velin: "Les livres", ieurre: "La grammaire" };
async function porte(nom) {
  const s = ctx.salle(nom), attend = await Promise.resolve().then(() => s.invite?.()).catch(() => null);
  return `<a class="porte" data-porte="${nom}" href="#${brut(sessionStorage["ou-" + nom] ?? nom + "/" + s.onglets[0][0])}"><span class="nom">${e(s.nom)}</span><span class="quoi">${portes[nom]}</span>`
    + (attend ? `<span class="attend">${e(attend)}</span>` : "") + "</a>";
}
export default {
  nom: "Horatius", accent: "#c9b18a", accentClair: "#7a5c2e", toujours: true, absente: "", onglets: [["accueil", "Accueil", ""]],
  ouvrir(c) { ctx = c; return true; },
  vues: {
    async accueil() {
      const p = await Promise.all(Object.keys(portes).map(porte)), vide = !ctx.prete("ieurre") && !ctx.prete("velin");
      return `<div class="seuil"><button class="gravure" data-acte="estampe" aria-label="La gravure de l’édition"><span class="embleme"></span></button><h1>Horatius</h1><p class="mention">${ctx.mention}</p></div>`
        + `<div class="portes">${p.join("")}</div>` + (vide ? `<div class="esp">${ctx.depot()}</div>` : "");
    },
  },
  reveil() { if (ctx?.route().salle === "horatius") ctx.rendre(true); },
};
