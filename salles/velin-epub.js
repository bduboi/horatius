import { archive } from "./velin-zip.js";

// Lecture XML inerte, également dans l’ouvrier. Ni résolution de DTD ni chargement de ressources.
// Aucune balise source n’est injectée dans une page, même pendant l’analyse.
const entites = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: "\u00a0", shy: "\u00ad", hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", oelig: "œ", eacute: "é" };
function decoder(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (original, k) => {
    if (k[0] !== "#") return Object.hasOwn(entites, k) ? entites[k] : original;
    const n = Number("0" + k.slice(1));
    return n && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "�";
  });
}
const vide = new Set("meta link br hr img input source wbr area base col embed param track".split(" "));
function xml(s, html = false) {
  const racine = { enfants: [] }, pile = [racine];
  const mal = () => { throw new Error("Document EPUB mal formé."); };
  s = s.replace(/\r\n?/g, "\n");
  let i = 0, nombre = 0;
  while (i < s.length) {
    const parent = pile.at(-1);
    if (s[i] !== "<") {
      let j = s.indexOf("<", i); if (j < 0) j = s.length;
      parent.enfants.push(decoder(s.slice(i, j))); i = j; continue;
    }
    const fin = s.startsWith("<!--", i) ? "-->" : s.startsWith("<![CDATA[", i) ? "]]>" : s.startsWith("<?", i) ? "?>" : "";
    if (fin) {
      const j = s.indexOf(fin, i + 2); if (j < 0) mal();
      if (fin === "]]>") parent.enfants.push(s.slice(i + 9, j));
      i = j + fin.length; continue;
    }
    let j = i + 1;
    for (; j < s.length && s[j] !== ">"; j++) {
      if (s[j] === '"' || s[j] === "'") { j = s.indexOf(s[j], j + 1); if (j < 0) mal(); }
    }
    if (j === s.length || j - i > 65536) mal();
    const balise = s.slice(i + 1, j); i = j + 1;
    if (balise.startsWith("!")) continue;
    const m = /^(\/?)([\w:.-]+)/.exec(balise); if (!m) mal();
    const nom = m[2].split(":").at(-1).toLowerCase();
    if (m[1]) {
      if (html && vide.has(nom)) continue;
      if (pile.length < 2 || pile.pop().nom !== nom) mal();
      continue;
    }
    if (++nombre > 180000 || pile.length > 160) mal();
    const a = Object.create(null);
    for (const [, k, d, u, b] of balise.slice(m[0].length).matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      a[k.toLowerCase()] = decoder(d ?? u ?? b);
    const element = { nom, a, enfants: [] };
    parent.enfants.push(element);
    if (!balise.endsWith("/") && !(html && vide.has(nom))) pile.push(element);
  }
  if (pile.length !== 1) mal();
  return racine;
}
function* elements(x, nom) {
  for (const n of x.enfants) if (typeof n !== "string") {
    if (!nom || n.nom === nom) yield n;
    yield* elements(n, nom);
  }
}
const premier = (x, nom) => elements(x, nom).next().value;
const contenu = x => typeof x === "string" ? x : x?.enfants.map(contenu).join("") ?? "";
const titre = x => contenu(x).replace(/\s+/g, " ").trim();
const type = x => (x.a["epub:type"] || x.a.role || "").toLowerCase();

// Les chemins sont des clés du ZIP, jamais des URL à visiter.
export function adresse(base, lien) {
  if (!lien) return null;
  try {
    const [chemin, ancre = ""] = lien.trim().split("#", 2), nom = decodeURIComponent(chemin.split("?")[0]);
    if (/^[\s/]|[:\\\x00-\x1f]/.test(nom)) return null;
    const segments = base.split("/");
    if (nom) {
      segments.pop();
      for (const part of nom.split("/")) {
        if (part === "..") { if (!segments.length) return null; segments.pop(); }
        else if (part !== "." && part) segments.push(part);
      }
    }
    return { chemin: segments.join("/"), ancre: decodeURIComponent(ancre) };
  } catch { return null; }
}
export async function publication(fichier) {
  const z = await archive(fichier);
  if (z.entrees.has("META-INF/rights.xml") || z.entrees.has("META-INF/license.lcpl")) throw new Error("Livre protégé par DRM.");
  if (z.entrees.has("META-INF/encryption.xml")) {
    const alg = [...elements(xml(await z.texte("META-INF/encryption.xml")), "encryptionmethod")];
    if (!alg.length || alg.some(x => !/^(http:\/\/www.idpf.org\/2008\/embedding|http:\/\/ns.adobe.com\/pdf\/enc#RC)$/.test(x.a.algorithm)))
      throw new Error("Livre protégé par DRM.");
  }
  if (!z.entrees.has("META-INF/container.xml") || (z.entrees.has("mimetype") && (await z.texte("mimetype")).trim() !== "application/epub+zip"))
    throw new Error("Ce fichier n’est pas un EPUB.");
  const opf = premier(xml(await z.texte("META-INF/container.xml")), "rootfile")?.a["full-path"];
  const paquet = xml(await z.texte(opf)), meta = premier(paquet, "metadata"), spine = premier(paquet, "spine");
  if (!meta || !spine) throw new Error("Description du livre incomplète.");
  const items = new Map(), chapitres = [], table = [];
  let nav, ncx, image;
  for (const { a } of elements(paquet, "item")) {
    const chemin = adresse(opf, a.href)?.chemin;
    if (!chemin) continue;
    items.set(a.id, chemin);
    if (/\bnav\b/.test(a.properties)) nav = chemin;
    if (a["media-type"] === "application/x-dtbncx+xml") ncx = chemin;
    if (/\bcover-image\b/.test(a.properties)) image = chemin;
  }
  for (const { a } of elements(spine, "itemref")) {
    const chemin = items.get(a.idref), entree = z.entrees.get(chemin);
    if (!entree?.poids || entree.poids > 6 * 1024 ** 2) throw new Error("Chapitre absent ou trop volumineux.");
    chapitres.push({ chemin, poids: entree.poids });
  }
  if (!chapitres.length || chapitres.length > 8000) throw new Error("Sommaire de lecture invalide.");
  const rangs = new Map(chapitres.map((c, i) => [c.chemin, i]));
  function ligne(base, href, texte) {
    const cible = adresse(base, href), chapitre = rangs.get(cible?.chemin);
    if (chapitre != null && texte) table.push({ chapitre, ancre: cible.ancre, titre: texte });
  }
  if (nav && z.entrees.has(nav)) {
    const plan = xml(await z.texte(nav), true);
    const toc = [...elements(plan, "nav")].find(x => /\btoc\b/.test(type(x))) ?? premier(plan, "nav");
    if (toc) for (const a of elements(toc, "a")) ligne(nav, a.a.href, titre(a));
  }
  if (!table.length && ncx && z.entrees.has(ncx)) {
    for (const n of elements(xml(await z.texte(ncx)), "navpoint"))
      ligne(ncx, premier(n, "content")?.a.src, titre(premier(n, "navlabel")));
  }
  for (const t of table) chapitres[t.chapitre].titre ??= t.titre;
  chapitres.forEach((c, i) => { c.titre ??= "Chapitre " + (i + 1); if (!nav && !ncx) table.push({ chapitre: i, titre: c.titre }); });
  const cles = [...elements(meta, "meta")], propriete = k => cles.find(x => x.a.property === k), calibre = k => cles.find(x => x.a.name === k)?.a.content;
  const collection = propriete("belongs-to-collection");
  const serie = titre(collection) || calibre("calibre:series") || "";
  const tome = Number(titre(cles.find(x => x.a.property === "group-position" && (!collection?.a.id || x.a.refines === "#" + collection.a.id))) || calibre("calibre:series_index")) || 0;
  image ??= items.get(calibre("cover"));
  image ??= [...items.values()].find(p => /(?:^|\/)cover\.(jpe?g|png|webp)$/i.test(p));
  const couverture = image && z.entrees.has(image) && mime(image)?.startsWith("image/") ? await ressource(z, image) : null;
  const auteur = [...elements(meta, "creator")].map(titre).filter(Boolean).join(", ");
  const livre = { titre: titre(premier(meta, "title")) || fichier.name || "Sans titre", auteur, serie, tome, couverture,
    langue: titre(premier(meta, "language")) || "fr", editeur: titre(premier(meta, "publisher")), chapitres, table };
  // Dans l’ouvrier, vérifier aussi la fin du livre avant de l’admettre dans la bibliothèque.
  for (const c of chapitres) chapitre(await z.texte(c.chemin), c.chemin);
  return livre;
}

export async function ressource(zip, nom) {
  const type = mime(nom);
  if (type === "image/svg+xml") {
    // Une illustration SVG autonome peut contenir du code et des liens. N’accepter que le dessin statique.
    const svg = await zip.texte(nom);
    if (/<(?:[\w.-]+:)?(?:script|style|foreignObject|image|animate\w*|set|use|a)\b|\bon\w+\s*=|(?:href|src|style)\s*=|url\s*\(|<!ENTITY|<\?xml-stylesheet/i.test(svg)) return null;
    return new Blob([svg], { type });
  }
  return new Blob([await zip.octets(nom)], { type });
}

const permis = new Set(("p div section article aside nav header footer h1 h2 h3 h4 h5 h6 blockquote pre code ol ul li dl dt dd figure figcaption span " +
  "i b em strong small sub sup u s ins del cite q abbr ruby rt rp bdi bdo time br wbr hr table colgroup col thead tbody tfoot tr td th caption a img").split(" "));
const blocs = /^(?:p|div|h[1-6]|blockquote|pre|li|dt|dd|aside|article|section|figcaption|td|th|tr|hr|br)$/;
const exclus = /^(?:script|style|iframe|frame|object|embed|form|button|input|textarea|select|template|audio|video|canvas|noscript|link|meta|base)$/;
export function chapitre(s, base) {
  const doc = xml(s, true), corps = premier(doc, "body"), styles = [], paragraphes = [], ancres = new Map();
  if (!corps) throw new Error("Texte du chapitre illisible.");
  for (const n of elements(doc)) {
    if (n.nom === "style") styles.push({ css: contenu(n), base });
    if (n.nom === "link" && /\bstylesheet\b/i.test(n.a.rel)) {
      const chemin = adresse(base, n.a.href)?.chemin;
      if (chemin) styles.push({ base: chemin });
    }
  }
  let longueur = 0, texte = "";
  function couper() {
    if (texte.trim()) paragraphes.push({ debut: longueur - texte.length, texte });
    texte = "";
  }
  function filtrer(x) {
    if (typeof x === "string") { texte += x; longueur += x.length; return x; }
    const { a, nom } = x;
    if (exclus.test(nom)) return null;
    if (blocs.test(nom)) couper();
    const balise = nom === "image" ? "img" : permis.has(nom) ? nom : "span";
    const attributs = {};
    for (const k of ["id", "class", "lang", "title", "alt", "colspan", "rowspan", "start", "dir"]) if (a[k]) attributs[k] = a[k];
    const n = { balise, attributs, debut: longueur, enfants: [] };
    if (a.style) n.style = a.style;
    if (nom === "a") {
      n.lien = adresse(base, a.href);
      n.note = /\b(?:noteref|doc-noteref)\b/.test(type(x));
      attributs.id ??= a.name;
    }
    if (balise === "img") n.image = adresse(base, a.src || a["xlink:href"] || a.href)?.chemin;
    if (attributs.id) ancres.set(attributs.id, n);
    if (/\b(?:footnote|endnote|doc-footnote|doc-endnote)\b/.test(type(x))) n.bas = true;
    if (!vide.has(balise)) for (const enfant of x.enfants) {
      const y = filtrer(enfant); if (y != null) n.enfants.push(y);
    }
    n.fin = longueur;
    if (blocs.test(nom)) couper();
    return n;
  }
  const arbre = filtrer(corps); couper();
  return { arbre, longueur, paragraphes, ancres, styles };
}
export function mime(nom) {
  const types = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml", ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
  const k = nom?.split(".").at(-1).toLowerCase();
  return Object.hasOwn(types, k) ? types[k] : null;
}
