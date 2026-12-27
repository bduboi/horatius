import { adresse, mime, ressource } from "./velin-epub.js";
import { borne } from "./velin-recherche.js";

const proprietes = /^(?:font(?:-family|-size|-weight|-style|-variant|-stretch)?|text-(?:align|decoration|indent|transform)|letter-spacing|word-spacing|vertical-align|white-space|margin(?:-\w+)?|padding(?:-\w+)?|list-style-type|border(?:-\w+)?|width|max-width|height|break-(?:before|after|inside)|page-break-(?:before|after|inside)|display|background-image|src)$/;
export function declarations(s, base, ressource) {
  const liste = [];
  for (const d of s.split(";")) {
    const i = d.indexOf(":"), k = d.slice(0, i).trim().toLowerCase();
    let v = d.slice(i + 1).replace(/!important/gi, "").trim();
    if (i < 1 || !proprietes.test(k) || !v || /[\\{}@<>!]/.test(v)) continue;
    if (k === "src" || k === "background-image") {
      const m = /^url\(\s*["']?([^()'"]+?)["']?\s*\)(?:\s*format\([^()]*\))?$/i.exec(v);
      const chemin = m && adresse(base, m[1])?.chemin;
      if (!chemin || !mime(chemin)?.startsWith(k === "src" ? "font/" : "image/")) continue;
      const blob = ressource(chemin); if (!blob) continue;
      v = 'url("' + blob + '")';
    } else if (/[()]/.test(v) || /(?:javascript|https?|data):/i.test(v)) continue;
    if (k === "text-align" && /^justify$/i.test(v)) v = "var(--courant)";   // au lecteur d'en décider
    if (k === "display" && !/^(inline|block|inline-block|list-item|table.*|none)$/.test(v)) continue;
    liste.push(k + ":" + v);
  }
  return liste.join(";");
}
export function feuilleStyle(css, base, ressource) {
  let texte = "";
  for (const regle of css.replace(/\/\*[\s\S]*?\*\//g, "").split("}")) {
    const i = regle.lastIndexOf("{"); if (i < 0) continue;
    const s = regle.slice(0, i).split(";").at(-1).trim(), corps = regle.slice(i + 1);
    if (s !== "@font-face" && !/^[\w\s.,#*:>+~\[\]="'|-]+$/u.test(s)) continue;
    const d = declarations(corps, base, ressource);
    if (d) texte += s + "{" + d + "}\n";
  }
  return texte;
}
export function position(p, taille) {
  return { chapitre: Math.min(taille - 1, Math.max(0, Math.trunc(+p?.chapitre) || 0)),
    debut: Math.max(0, Math.trunc(+p?.debut) || 0) };
}
export function progression(livre, chapitre, debut, longueur) {
  let avant = 0, total = 0;
  livre.chapitres.forEach(({ poids }, i) => { if (i < chapitre) avant += poids; total += poids; });
  return (avant + livre.chapitres[chapitre].poids * Math.min(1, debut / Math.max(1, longueur))) / total;
}
// Recherche du premier caractère sur la page. Les blancs repliés peuvent ne fournir aucun rectangle.
export function premierVisible(n, visible) {
  let a = 0, b = n;
  while (a < b) {
    const i = (a + b) >>> 1;
    if (visible(i)) b = i; else a = i + 1;
  }
  return a;
}
const police = (nom, fichier, style = "normal") => '@font-face{font-family:' + nom + ';font-style:' + style +
  ';src:url("' + new URL("../" + fichier + ".ttf", import.meta.url).href + '")}';
const polices = police("Pleiade", "pleiade") + police("Pleiade", "italique", "italic") + police("Didot", "didot");
// Le liseré transparent de chaque page garde pour elle le jambage d'un « p » italique, qui déborderait sinon sur la page d'avant. (Une gouttière entre colonnes serait mal mesurée par Chrome aux densités fractionnaires.)
// Justifier : tout le texte courant hérite du corps ; le livre garde ses centrés et ses vers. Safari (iPhone) coupe après trois lettres, avant quatre, deux lignes de suite au plus (mesuré sur iPhone 13 et 15, essai/ios/justification.js) : plus sévère, il laisse des lignes trouées. « text-wrap: pretty » y supprime toute coupe : à ne pas mettre.
const coupes = "hyphens:auto;-webkit-hyphens:auto;-webkit-hyphenate-limit-before:3;-webkit-hyphenate-limit-after:4;-webkit-hyphenate-limit-lines:2;word-spacing:-.03em";
const coupesChrome = "@supports (hyphenate-limit-chars:9 5 4) and (not (-webkit-hyphenate-limit-before:3)){body{hyphenate-limit-chars:9 5 4;word-spacing:-.05em}}";
function miseEnPage(o) {
  const famille = ["Pleiade", "Didot"][o.police], fond = o.blanc ? "white" : "black";
  return polices + `
html{height:100%;background:${fond};color:${o.blanc ? "#111" : "#f1efea"};-webkit-text-size-adjust:none;overflow-x:hidden;overflow-y:${o.vertical ? "auto" : "hidden"};overscroll-behavior:none;scrollbar-width:none;overflow-anchor:none}
html::-webkit-scrollbar{display:none}
html,body{padding:0!important;margin:0!important;width:100%!important;max-width:none!important;display:block!important;font-size:${o.taille}px!important}
body{line-height:${o.interligne / 100}!important;overflow-wrap:break-word;touch-action:${o.vertical ? "pan-y" : "pan-y"};font-variant-ligatures:common-ligatures discretionary-ligatures;
${o.vertical ? "height:auto!important" : "height:100%!important;column-width:100vw;column-gap:0;column-fill:auto;will-change:transform"}}
body,body *{box-sizing:border-box;color:inherit!important;background-color:transparent!important;line-height:inherit;${famille ? "font-family:" + famille + ",serif!important" : ""}}
body{line-height:${o.interligne / 100}!important}
body>*{border-inline:4px solid transparent!important}
p{margin-block:0!important;orphans:2;widows:2;text-indent:1.15em}
p,li,blockquote{font-size:1em!important}
html{--courant:${o.justifie ? "justify" : "start"}}
body{text-align:var(--courant);${o.justifie ? coupes : "hyphens:manual;-webkit-hyphens:manual"}}
${o.justifie ? coupesChrome : ""}
:where(h1,h2,h3,h4,h5,h6,figcaption){hyphens:manual;-webkit-hyphens:manual;word-spacing:0}
:where([class*="vers"],[class*="poem"],[class*="poes"],[class*="strophe"]){text-align:start;hyphens:manual;-webkit-hyphens:manual;word-spacing:0}
h1,h2,h3,h4{break-after:avoid;hyphens:none}
h1+p,h2+p,h3+p,figure p,td p,li p{ text-indent:0 }
pre,code,table,td p,th p,pre p{white-space:pre-wrap;text-align:start!important;hyphens:none!important}
table{max-width:100%;table-layout:fixed;overflow-wrap:anywhere}
blockquote,figure{margin-inline:1em}
img{max-width:100%!important;max-height:98vh!important;object-fit:contain;break-inside:avoid;vertical-align:middle;-webkit-touch-callout:none;-webkit-user-drag:none;-webkit-user-select:none;user-select:none}
img:not([data-lien] img){pointer-events:none}
a[data-lien]{color:${o.blanc ? "#7a5c2e" : "#c9b18a"}!important;cursor:pointer}
::highlight(passages){background:rgba(206,171,86,.38)}
::highlight(cible){background:rgba(206,171,86,.65)}
::highlight(trouve){background-color:rgba(206,171,86,.4)}
::highlight(ici){background-color:#ceab56;color:#000}
`;
}

// L’iframe ne reçoit qu’une coque fixe. Les éléments et attributs autorisés sont créés un à un.
export async function composer(cadre, zip, base, page, langue, options, urls) {
  const fichiers = new Map(), styles = [];
  function reserver(nom) {
    if (nom && mime(nom) && zip.entrees.has(nom)) fichiers.set(nom, null);
  }
  function inventorier(n) {
    if (typeof n === "string") return;
    if (mime(n.image)?.startsWith("image/")) reserver(n.image);
    if (n.style) declarations(n.style, base, reserver);
    n.enfants.forEach(inventorier);
  }
  inventorier(page.arbre);
  for (const s of page.styles.slice(0, 64)) {
    if (s.css == null && !zip.entrees.has(s.base)) continue;
    const css = s.css ?? await zip.texte(s.base);
    feuilleStyle(css, s.base, reserver); styles.push({ css, base: s.base });
  }
  let poids = 0;
  for (const nom of fichiers.keys()) {
    if (!cadre.isConnected) return;
    if ((poids += zip.entrees.get(nom).poids) > 64 * 1024 ** 2) break;
    const blob = await ressource(zip, nom);
    if (!blob) continue;
    if (!cadre.isConnected) return;
    const url = URL.createObjectURL(blob); urls.push(url); fichiers.set(nom, url);
  }
  await new Promise(ok => {
    cadre.onload = ok;
    cadre.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src blob:; font-src \'self\' blob:"><style></style><style></style><body></body>';
  });
  if (!cadre.isConnected) return;
  const doc = cadre.contentDocument, fenetre = cadre.contentWindow, corps = doc.body;
  const [livre, regles] = doc.querySelectorAll("style"), source = nom => fichiers.get(nom);
  doc.documentElement.lang = langue;
  livre.textContent = styles.map(s => feuilleStyle(s.css, s.base, source)).join("");
  const noeuds = [], departs = [], liens = new WeakMap(), offsets = new WeakMap();
  let longueur = 0;
  function mettre(n, parent) {
    if (typeof n === "string") {
      const t = doc.createTextNode(n);
      noeuds.push(t); departs.push(longueur); offsets.set(t, longueur); longueur += n.length; parent.append(t); return;
    }
    const el = parent ? doc.createElement(n.balise) : corps;
    offsets.set(el, longueur);
    for (const [k, v] of Object.entries(n.attributs)) if (v) el.setAttribute(k, v);
    if (n.style) el.style.cssText = declarations(n.style, base, source);
    if (n.image && source(n.image)) { el.src = source(n.image); el.draggable = false; }
    if (n.lien) { el.dataset.lien = ""; el.role = "link"; el.tabIndex = 0; liens.set(el, n); }
    if (parent) parent.append(el);
    for (const enfant of n.enfants) mettre(enfant, el);
  }
  mettre(page.arbre, null);
  function point(i) {
    if (!noeuds.length) return [corps, 0];
    const k = Math.max(0, borne(departs, i + 1) - 1), t = noeuds[k];
    return [t, Math.max(0, Math.min(i - departs[k], t.length))];
  }
  function plage(a, b) {
    const r = doc.createRange(); r.setStart(...point(a)); r.setEnd(...point(b)); return r;
  }
  function indice(t, i) {
    if (t.nodeType === 3) return offsets.get(t) + i;
    if (i < t.childNodes.length) return offsets.get(t.childNodes[i]);
    return offsets.get(t) + t.textContent.length;
  }
  function rect(i) {
    const [t, k] = point(i), r = doc.createRange();
    if (t === corps) return null;
    r.setStart(t, k); r.setEnd(t, Math.min(t.length, k + 1));
    return r.getClientRects()[0];
  }
  function trouverRect(i) {
    const r = rect(i); if (r?.height) return r;
    for (let k = borne(departs, i); k < noeuds.length; k++) {
      const autre = rect(departs[k]); if (autre?.height) return autre;
    }
    return null;
  }
  // La première ligne utile est identifiée une fois par changement de page, jamais pendant le glissement.
  function debut(vertical) {
    return premierVisible(longueur, i => {
      const r = trouverRect(i);
      return !r || (vertical ? r.bottom > 1 : r.left >= -0.5);
    });
  }
  function surligner(nom, passages) {
    if (!fenetre.CSS.highlights || !fenetre.Highlight) return;
    const h = new fenetre.Highlight(...passages.map(p => plage(p.debut, p.fin)));
    fenetre.CSS.highlights.set(nom, h);
  }
  const titres = [...corps.querySelectorAll("h1,h2,h3,h4,h5,h6,figcaption")];
  // Un titre garde le centrage du livre, même hérité ; il n'est jamais étiré.
  function regler(o) {
    regles.textContent = miseEnPage(o);
    if (o.justifie) titres.filter(t => fenetre.getComputedStyle(t).textAlign === "justify").forEach(t => { t.style.textAlign = "start"; });
    void corps.offsetWidth;
  }
  regler(options);
  await Promise.all([doc.fonts.ready, ...Array.from(doc.images, image => image.decode().catch(() => {}))]);
  return { doc, fenetre, corps, liens, longueur, indice, trouverRect, debut, surligner, regler };
}
