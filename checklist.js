// Onglet 3 : « Checklist » (générée depuis la fiche choisie)
const CHOIX = {
  std:    [{ v: "ok", lKey: "etat.ok" }, { v: "chef", lKey: "etat.chef" }, { v: "ko", lKey: "etat.ko" }],
  diag:   [{ v: "ok", lKey: "etat.ok" }, { v: "ko", lKey: "etat.ko" }],
  pms:    [{ v: "afaire", lKey: "etat.afaire" }, { v: "ok", lKey: "etat.ok" }],
  amelio: [{ v: "afaire", lKey: "etat.afaire" }, { v: "fait", lKey: "etat.fait" }]
};
// Une valeur qui demande une intervention -> on propose « Fin travaux »
function besoinTravaux(type, v) {
  return (type === "std" && (v === "chef" || v === "ko")) ||
         (type === "diag" && v === "ko") ||
         ((type === "pms" || type === "amelio") && v === "afaire");
}
// Sections qui comptent dans l'avancement (les améliorations sont facultatives)
const compte = s => s.type === "std" || s.type === "diag" || s.type === "pms";
const openCats = new Set();

// --- Quantité / viscosité PMS : quasi toujours la même valeur d'un véhicule à l'autre, mémorisée globalement
// sur l'appareil (par nom de point, partagée entre fiches) et proposée en suggestion pour éviter de retaper ---
const CLE_QTE_PMS = "controle-vehicule-qte-pms-v1";
function chargerQtePms() {
  try { const o = JSON.parse(localStorage.getItem(CLE_QTE_PMS) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
let QTE_PMS = chargerQtePms();
function sauverQtePms() { try { localStorage.setItem(CLE_QTE_PMS, JSON.stringify(QTE_PMS)); } catch (e) { /* stockage indisponible : tant pis */ } }

// --- Suggestions de pièces (depuis l'onglet « Pièces à débiter ») ---
const norm = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();

// Cherche les pièces dont le nom commence à correspondre à la fin du texte tapé.
function suggestions(text) {
  const base = text.trimEnd();
  const pieces = piecesConnues();
  if (!base || !pieces.length) return [];
  const mots = base.split(/\s+/);
  const res = [];
  pieces.forEach((p, i) => {
    const noms = nomsPiece(p).map(norm).filter(n => n.trim());
    for (let k = 0; k < mots.length; k++) {        // plus longue fin de phrase qui colle
      const brut = mots.slice(k).join(" "), fin = norm(brut);
      if (fin.length < 2) continue;
      const nom = noms.find(n => n.includes(fin));
      if (nom) { res.push({ i, cut: brut.length, pref: nom.startsWith(fin) ? 0 : 1 }); break; }
    }
  });
  return res.sort((a, b) => a.pref - b.pref).slice(0, 6);
}
function texteInsere(p) { return p.nom; }   // pas de référence dans le texte inséré

function showSugg(ta) {
  const box = ta.closest(".note-wrap")?.nextElementSibling;
  if (!box || !box.classList.contains("sugg")) return;
  box.innerHTML = suggestions(ta.value).map(m => {
    const p = piecesConnues()[m.i];
    const detail = [p.groupe, p.ref].filter(Boolean).join(" · ");
    return `<button type="button" data-pick="${m.i}" data-cut="${m.cut}">🔧 ${esc(p.nom)}${detail ? ` <small>· ${esc(detail)}</small>` : ""}</button>`;
  }).join("");
}

// --- Reconnaissance des pièces de la feuille « Pièces à débiter » dans le texte d'un commentaire ---
// Insensible aux accents et à la casse ; un nom ne compte que s'il est isolé (pas au milieu d'un autre mot).
const estMot = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
function normAvecCarte(t) {
  let n = "";
  const carte = [];   // carte[k] = position, dans le texte d'origine, du k-ème caractère normalisé
  for (let i = 0; i < t.length; i++) {
    const c = norm(t[i]);
    for (let k = 0; k < c.length; k++) { n += c[k]; carte.push(i); }
  }
  return { n, carte };
}
function occurrences(n, nom) {
  const res = [];
  for (let i = n.indexOf(nom); i !== -1; i = n.indexOf(nom, i + 1))
    if (!estMot(n[i - 1]) && !estMot(n[i + nom.length])) res.push(i);
  return res;
}
// Plages [début, fin[ du texte d'origine où apparaît le nom d'une des pièces données
function plagesPieces(t, pieces) {
  const { n, carte } = normAvecCarte(t);
  const noms = [...new Set(pieces.flatMap(nomsPiece).map(x => norm(x).trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);   // les noms les plus longs d'abord (évite qu'un nom court en coupe un plus long)
  const res = [];
  noms.forEach(nom => occurrences(n, nom).forEach(s => {
    const a = carte[s], b = carte[s + nom.length - 1] + 1;
    if (!res.some(([x, y]) => a < y && b > x)) res.push([a, b]);
  }));
  return res.sort((p, q) => p[0] - q[0]);
}
// Sélectionne (quantité 1) toute pièce citée en toutes lettres dans le texte. Un nom porté par plusieurs pièces
// (ex. « Collier », « coin G ») reste ambigu : on choisit alors la bonne dans les suggestions.
function reconnaitrePieces(texte) {
  const t = String(texte ?? "");
  if (!t.trim()) return false;
  const { n } = normAvecCarte(t);
  const parNom = new Map();
  piecesConnues().forEach(p => nomsPiece(p).forEach(x => {
    const k = norm(x).trim();
    if (k) parNom.set(k, (parNom.get(k) || new Set()).add(p));
  }));
  let change = false;
  parNom.forEach((ps, nom) => {
    if (ps.size !== 1) return;
    const p = [...ps][0];
    if (!state.selection[p.id] && occurrences(n, nom).length && selectionnerPiece(p.id)) change = true;
  });
  return change;
}

// --- Lien inverse feuille de débit → rapport : une pièce mise sur la feuille (quantité) est aussi notée dans le champ
// « Pièce à débiter / à commander » du point de checklist correspondant (cherché par son nom dans la fiche en cours) ;
// la retirer de la feuille la retire du champ. Une pièce n'est reliée que si elle figure ici (id de la case → point de checklist).
// Si le nom du point existe plusieurs fois dans la fiche (ex. « PORTE + BAS DE PORTE + POIGNEE » : côté gauche puis côté droit),
// c'est la première occurrence (côté gauche) qui reçoit la pièce. Si la fiche n'a pas ce point, rien n'est écrit.
const POINT_DE_PIECE = {
  p1l1g: "RESERVOIRS GO + SANGLE",                               // Bouch gasoil
  p1l2g: "RESERVOIR ADBLUE + PLAQUE SUPERIEUR",                  // Bouch ADblue
  p1l3g: "PORTE + BAS DE PORTE + POIGNEE",                       // Tirant porte
  p1l4g: "PARE BRISE + BALAIS ESSUIS GLACE",                     // Essuie-glace
  p1l5g: "TESTS ( FREINS / SCR /SUIE / EMBRAYAGE)",              // Plaq de frein
  p1l6g: "MAIN ROUGE / JAUNE + FLEXIBLE",                       // Main rouge
  p1l7g: "MAIN ROUGE / JAUNE + FLEXIBLE",                       // Main jaune
  p1l33g: "MAIN ROUGE / JAUNE + FLEXIBLE",                      // Tuyau d'air
  p1l8g: "VIDANGE MOTEUR",                                      // Kit moteur
  p1l24g: "VIDANGE MOTEUR",                                     // Kit EVO
  p1l9g: "FILTRATIONS",                                         // Filtre à air
  p1l25g: "FILTRATIONS",                                        // Air EVO
  p1l3d: "BATTERIES",                                           // Batterie 225AH
  p1l4d: "BATTERIES",                                           // Batterie AGM
  p1l5d: "BATTERIES",                                           // Bat GEL REG
  p1l6d: "FILTRATIONS",                                         // Mise air libre
  p1l10d: "FILTRATIONS",                                        // Filtre direction
  p1l11d: "FILTRATIONS",                                        // Filtre de clim
  p1l12d: "FILTRATIONS",                                        // Filtre dessicat
  p1l13d: "FILTRATIONS",                                        // Filtre d'hab
  p1l14d: "FILTRATIONS",                                        // Silencieux APM
  p1l9d: ["SIEGE CONDUCTEUR + CEINTURE", "ASSISE DE SIEGE PAS ABIME"],   // Assise (Plan image / Bamy)
  p1l15d: "EXTINCTEUR NEUF",                                    // Extincteur 2kg (rubrique PMS)
  p1l16d: "EXTINCTEUR NEUF",                                    // Extincteur 6kg (rubrique PMS)
  p1l10g: "VIDANGE BOITE",                                      // Filtrer BV (boîte de vitesses)
  p1l11g: ["FEUX", "FEUX + ECLAIRAGE"],                         // Feu gabarit (« FEUX » sur Plan image, « FEUX + ECLAIRAGE » sur Prépa access)
  p1l19g: "RESERVOIR ADBLUE + PLAQUE SUPERIEUR",                // G ADBLUE
  p1l20g: "RESERVOIR ADBLUE + PLAQUE SUPERIEUR",                // P ADBLUE
  p1l23g: "DEFLECTEUR LATERAL",                                 // Serrure DEF (côté gauche cabine : 1re occurrence)
  p1l29g: { tous: "PARE BOUE + ROUE" },                         // Enjoliveurs (côtés gauche ET droit de la cabine)
  p1l30g: { tous: "PARE BOUE + ROUE" },                         // C écrous Av
  p1l31g: { tous: "PARE BOUE + ROUE" },                         // C écrous Ar
  p1l32g: "FUITE D'HUILE MOTEUR + GOULOTTE",                    // Goulotte inf
  p1l34g: "CORDON ABS / ECLAIRAGE",                             // Cordon 7 b
  p1l35g: "CORDON ABS / ECLAIRAGE",                             // Cordon Y
  p1l36g: "CORDON ABS / ECLAIRAGE",                             // Cordon 15 B
  p1l37g: "PASSERELLES",                                        // Passerelles
  p1l38g: "PLAQUE CATA LATERALE ET SUPERIEURE",                 // Plaque Sup E
  p2l1g: "PLAQUE CATA LATERALE ET SUPERIEURE",                  // Plaque Lat E
  p2l2g: "VOLANT + SOUFFLET",                                   // Volant
  p2l3g: { point: "PORTE SOUTE + INTERIEUR SOUTE", rubrique: "COTE DROIT CABINE" },   // Lot de bord (côté DROIT cabine)
  p2l4g: { point: "PORTE SOUTE + INTERIEUR SOUTE", rubrique: "COTE DROIT CABINE" },   // Kit triangles (côté DROIT cabine)
  p2l5g: "DEMI AILE + PARE BOUES",                              // Ailes AR AR
  p2l6g: "DEMI AILE + PARE BOUES",                              // Calot d'aile
  p2l7g: "SOCLE BOUTEILLE DESHY",                               // Support desy
  p2l8g: "CONTRÔLE COUSSIN DE SUSPENSION",                      // Coussins d'air
  p2l9g: "KIT GALETS COURROIES",                                // Kit courroie
  p2l10g: "KIT GALETS COURROIES",                               // Kit courroie (2e case)
  p1l29d: "DEMI AILE + PARE BOUES",                             // Capot DROIT (arrière châssis)
  p1l30d: "DEMI AILE + PARE BOUES",                             // Capot COUDÉ
  p1l31d: "CHEMINEE + SUPPORT",                                 // Sup cheminée
  p1l32d: { point: "PORTE SOUTE + INTERIEUR SOUTE", rubrique: "COTE DROIT CABINE" },   // Crick
  p1l33d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE GAUCHE CABINE" }, // Joint porte G
  p1l34d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE GAUCHE CABINE" }, // Cache pous G
  p1l35d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE GAUCHE CABINE" }, // Leche vit G
  p1l36d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE GAUCHE CABINE" }, // Reflechissant G
  p1l37d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE GAUCHE CABINE" }, // insono G
  p1l38d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE DROIT CABINE" },  // Joint porte D
  p2l1d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE DROIT CABINE" },   // Cache pous D
  p2l2d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE DROIT CABINE" },   // Leche vit D
  p2l3d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE DROIT CABINE" },   // Reflechissant D
  p2l4d: { point: "PORTE + BAS DE PORTE + POIGNEE", rubrique: "COTE DROIT CABINE" },   // insono D
  p2l7d: "SIEGE CONDUCTEUR + CEINTURE",                         // Ceinture chauf
  p1l17d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // Ampoule 21w
  p1l18d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // Navettes
  p1l19d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // Sans culot 5w
  p1l20d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // Avec culot 5w
  p1l21d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // H 7
  p1l22d: { point: "ECLAIRAGE", rubrique: "FACE AVANT" },       // H 11
  p2l27g: "TAPIS ET HOUSSES",                                   // H pass
  p2l28g: "TAPIS ET HOUSSES",                                   // H chauf AVEC
  p2l29g: "TAPIS ET HOUSSES",                                   // SANS ap tête
  p2l30g: "TAPIS ET HOUSSES",                                   // Tapis MOQ
  p2l31g: "TAPIS ET HOUSSES",                                   // Tapis C
  p2l8d: "PAVILLON DE TOIT + ANTENNE",                          // Antenne
  p2l11d: { point: "PMT", rubrique: "DEMANDE D'AMELIORATIONS" },     // Kit PMT S
  p2l12d: { point: "FRIGO", rubrique: "DEMANDE D'AMELIORATIONS" },   // Kit frigo
  p2l19g: "MARCHE PIEDS AVANT",                                 // Par choc av (Ancien T)
  p2l19d: "MARCHE PIEDS AVANT",                                 // Par choc av (T EVO)
  p2l20g: "OPTIQUES ET CONTOUR DE PHARES",                      // Coin G (Ancien T)
  p2l20d: "OPTIQUES ET CONTOUR DE PHARES",                      // Coin G (T EVO)
  p2l21d: "OPTIQUES ET CONTOUR DE PHARES",                      // Cache G
  p2l22g: "OPTIQUES ET CONTOUR DE PHARES",                      // Coin D (Ancien T)
  p2l22d: "OPTIQUES ET CONTOUR DE PHARES",                      // Coin D (T EVO)
  p2l23d: "OPTIQUES ET CONTOUR DE PHARES",                      // Cache D
  p2l25d: "OPTIQUES ET CONTOUR DE PHARES",                      // Enjoliveur G
  p2l27d: "OPTIQUES ET CONTOUR DE PHARES",                      // Enjoliveur D
  p2l28d: "OPTIQUES ET CONTOUR DE PHARES",                      // Enjo de phare G
  p2l29d: "OPTIQUES ET CONTOUR DE PHARES",                      // Enjo de phare D
  p2l11g: { point: "VISCOPE", rubrique: "DEMANDE D'AMELIORATIONS" }   // Kit viscope (« VISCOPE » existe aussi dans EQUIPEMENTS : on vise la demande d'amélioration)
};
// Points de checklist reliés à une liaison : texte → 1re occurrence ; liste → 1er nom présent dans la fiche ;
// { tous: "NOM" } → toutes les occurrences (ex. « PARE BOUE + ROUE » côté gauche ET côté droit de la cabine).
function pointsDeLiaison(spec, f) {
  const cherche = (n, tous, rubrique) => {
    const cible = norm(n), res = [];
    f.sections.forEach((sec, si) => {
      if (rubrique && norm(sec.titre) !== norm(rubrique)) return;     // limité à une rubrique (nom de point présent dans plusieurs rubriques)
      sec.items.forEach((nom, i) => { if (norm(nom) === cible && (tous || !res.length)) res.push(si + ":" + i); });
    });
    return res;
  };
  if (spec && spec.tous) return cherche(spec.tous, true);
  if (spec && spec.point) return cherche(spec.point, false, spec.rubrique);
  for (const n of [].concat(spec)) { const r = cherche(n, false); if (r.length) return r; }
  return [];
}
function lierPieceAuRapport(id, actif) {
  const spec = POINT_DE_PIECE[id], f = curFiche();
  if (!spec || !f) return;
  const piece = piecesConnues().find(p => p.id === id);
  if (!piece) return;
  const nom = texteInsere(piece), nn = norm(nom).trim();
  pointsDeLiaison(spec, f).forEach(cle => {
    const e = (fdata().items[cle] ||= {});
    const note = String(e.note || ""), lignes = note.split("\n");
    if (actif) {
      if (occurrences(norm(note), nn).length) return;            // déjà citée dans le champ
      e.note = [note.trimEnd(), nom].filter(Boolean).join("\n");
      e.open = true;                                              // le champ s'affiche même si le point n'est pas KO
      // La pièce à changer met aussi le point en défaut : KO (OK / CHEF / KO), « À faire » (entretien PMS), « À faire » (demande d'amélioration).
      // On retient l'état d'avant (e.auto) pour le rétablir si la pièce est retirée tant que personne n'a touché au point.
      const sec = f.sections[+cle.split(":")[0]];
      if (!e.auto) {
        if (sec.type === "pms") { if (!e.afaire) { e.auto = { avant: { afaire: false } }; e.afaire = true; } }
        else if (sec.type === "amelio") { if (e.v !== "afaire") { e.auto = { avant: { v: e.v } }; e.v = "afaire"; } }
        else if (e.v !== "ko") { e.auto = { avant: { v: e.v } }; e.v = "ko"; }
      }
    } else if (lignes.some(l => norm(l).trim() === nn) &&
               !piecesConnues().some(p => p.id !== id && POINT_DE_PIECE[p.id] && state.selection[p.id] && norm(texteInsere(p)).trim() === nn)) {   // 2 cases du même nom (Kit courroie) : on garde tant que l'autre est cochée
      e.note = lignes.filter(l => norm(l).trim() !== nn).join("\n").trim();
      if (!e.note && e.auto) {                                    // plus aucune pièce : le point retrouve son état d'avant (sauf si on l'a changé à la main)
        const av = e.auto.avant;
        if ("afaire" in av) e.afaire = av.afaire; else e.v = av.v;
        if (!e.v && !e.afaire) e.fin = undefined;
        delete e.auto;
      }
    }
  });
}

// --- Surlignage : pièce déjà « à débiter » en bleu, reste du texte (= deviendra une pièce à commander) en rouge ---
function surlignerPieces(texte) {
  const t = String(texte ?? "");
  if (!t) return "";
  let out = "", pos = 0;
  const marque = (s, cls) => s ? `<span class="${cls}">${esc(s)}</span>` : "";
  plagesPieces(t, piecesADebiter()).forEach(([a, b]) => {
    out += marque(t.slice(pos, a), "piece-a-commander") + marque(t.slice(a, b), "piece-trouvee");
    pos = b;
  });
  return out + marque(t.slice(pos), "piece-a-commander");
}
// --- Points « Contrôle niveau » : commentaire toujours en vert, jamais une pièce à commander (les points PMS, eux, se comportent comme les autres : bleu = débit, rouge = commande) ---
function estInfoVerte(cle) {
  if (!cle) return false;
  const f = curFiche();
  const [si, i] = cle.split(":").map(Number);
  const sec = f && f.sections[si];
  if (!sec) return false;
  const nom = sec.items && sec.items[i];
  return !!nom && norm(nom).includes("controle niveau");
}
function noteHL(cle, texte) {
  const t = String(texte ?? "");
  if (!t) return "";
  return estInfoVerte(cle) ? `<span class="note-verte">${esc(t)}</span>` : surlignerPieces(t);
}
function rafraichirSurlignage(ta) {
  const hl = ta.closest(".note-wrap")?.querySelector(".note-hl");
  if (!hl) return;
  hl.innerHTML = noteHL(ta.dataset.note, ta.value);
}

// --- Pièces à commander : tout mot, phrase ou lettre d'un commentaire qui ne cite aucune pièce déjà « à débiter »,
// même mêlé dans le même champ à une pièce reconnue (et sauf sur un point « Contrôle niveau » / « Entretien selon PMS »,
// toujours exclu de cette liste). Un retour à la ligne ou un « / » sépare plusieurs pièces à commander dans le même champ
// (ex. « Calandre / Vis de calandre » = 2 pièces, chacune avec sa propre quantité). ---
function segmentsACommander(cle, texte) {
  if (estInfoVerte(cle)) return [];
  const t = String(texte ?? "");
  if (!t.trim()) return [];
  let reste = "", pos = 0;
  plagesPieces(t, piecesADebiter()).forEach(([a, b]) => { reste += t.slice(pos, a); pos = b; });
  reste += t.slice(pos);
  return reste.split(/\r?\n|\//).map(s => s.replace(/[ \t]+/g, " ").replace(/^[\s,;.\-–—]+|[\s,;.\-–—]+$/g, "").trim()).filter(Boolean);
}
function estACommander(cle, texte) { return segmentsACommander(cle, texte).length > 0; }
function commandeHTML(cle, texte) {
  const segs = segmentsACommander(cle, texte);
  const lignes = segs.map((s, k) => `
    <div class="commande-ligne"><span class="commande-nom">${esc(s)}</span>
      <input type="number" class="qty" data-qte-commande="${cle}:${k}" min="1" inputmode="numeric"
        placeholder="${t("checklist.qte")}" value="${esc(state.qteCommande[cle + ":" + k] || "")}"></div>`).join("");
  return `<div class="commande-qte" data-commande="${cle}" ${segs.length ? "" : "hidden"}>${lignes}</div>`;
}
function rafraichirCommande(cle, texte) {
  const div = document.querySelector(`[data-commande="${cle}"]`);
  if (!div) return;
  const segs = segmentsACommander(cle, texte);
  div.hidden = !segs.length;
  div.innerHTML = segs.map((s, k) => `
    <div class="commande-ligne"><span class="commande-nom">${esc(s)}</span>
      <input type="number" class="qty" data-qte-commande="${cle}:${k}" min="1" inputmode="numeric"
        placeholder="${t("checklist.qte")}" value="${esc(state.qteCommande[cle + ":" + k] || "")}"></div>`).join("");
}

function itemHTML(f, si, i) {
  const sec = f.sections[si];
  const key = si + ":" + i;
  const e = fdata().items[key] || {};
  // PMS : « À faire » et « OK » sont deux cases indépendantes (les deux peuvent rester cochées).
  const pms = sec.type === "pms";
  const btns = CHOIX[sec.type].map(c =>
    `<button type="button" data-key="${key}" data-v="${c.v}" class="${(pms ? e[c.v] : e.v === c.v) ? "sel" : ""}">${t(c.lKey)}</button>`).join("");
  const travaux = pms ? !!e.afaire : (e.v && besoinTravaux(sec.type, e.v));

  let extra = "";
  if (sec.type === "pms") {
    extra += `<input class="qty" data-qty="${key}" value="${esc(e.qty)}" placeholder="${t("checklist.qteViscosite")}">`;
    const sugg = QTE_PMS[sec.items[i]];
    if (sugg) extra += `<button type="button" class="qty-sugg" data-qty-sugg="${key}" data-val="${esc(sugg)}" ${e.qty ? "hidden" : ""}
      aria-label="${t("checklist.reprendreValeur")} : ${esc(sugg)}">↺ ${esc(sugg)}</button>`;
  }
  if (f.finTravaux && travaux) {
    extra += `<div class="fin"><span>${t("checklist.finTravaux")}</span>
      <button type="button" data-fin="${key}" data-f="ok" class="${e.fin === "ok" ? "sel" : ""}">${t("checklist.ok")}</button>
      <button type="button" data-fin="${key}" data-f="nok" class="${e.fin === "nok" ? "sel" : ""}">${t("checklist.pasOk")}</button></div>`;
  }
  const ko = e.v === "ko";
  const noteVisible = travaux || e.note || e.commentaire || e.open || ko;
  extra += noteVisible
    ? `<div class="note-split">
        <div class="note-col">
          <div class="col-label">${t("checklist.colPiece")}</div>
          <div class="note-wrap"><div class="note-hl" aria-hidden="true">${noteHL(key, e.note)}</div>
            <textarea data-note="${key}" placeholder="${t("checklist.nomPiece")}">${esc(e.note)}</textarea></div>
          <div class="sugg"></div>
          ${commandeHTML(key, e.note)}
        </div>
        <div class="commentaire-col">
          <div class="col-label">${t("checklist.colCommentaire")}</div>
          <textarea data-commentaire="${key}" class="${ko ? "ko-note" : ""}" placeholder="${ko ? t("checklist.defautKO") : t("checklist.exReglage")}">${esc(e.commentaire)}</textarea>
        </div>
      </div>`
    : `<button type="button" class="link" data-addnote="${key}">${t("checklist.ajouterCommentaire")}</button>`;

  return `<div class="item" id="it-${si}-${i}"><div class="name">${esc(sec.items[i])}</div>
    <div class="choices">${btns}</div>${extra}</div>`;
}

function renderChecklist() {
  const root = document.getElementById("tab-checklist");
  const f = curFiche();
  if (!f) {
    root.innerHTML = `<div class="card empty">
      <p>${t("commun.choisirDabord")}</p>
      <button class="primary-btn" type="button" id="back-choix2">${t("commun.choisirControle")}</button></div>`;
    document.getElementById("back-choix2").addEventListener("click", () => showTab("choix"));
    updateBadge();
    return;
  }
  const d = fdata();
  const secs = f.sections.map((sec, si) => {
    let corps;
    if (sec.type === "travaux") {
      // Texte libre : jamais analysé, ne définit ni pièce à débiter ni pièce à commander.
      if (d.travauxCommentaire) {   // anciens rapports : les deux champs sont réunis en un seul
        d.travaux = [d.travaux, d.travauxCommentaire].filter(Boolean).join("\n");
        delete d.travauxCommentaire;
      }
      corps = `<div class="item"><textarea data-travaux placeholder="${t("checklist.travauxPlaceholder")}">${esc(d.travaux)}</textarea></div>`;
    } else {
      corps = sec.items.map((_, i) => itemHTML(f, si, i)).join("");
    }
    const cnt = sec.type === "travaux" ? "" : `<span class="count" data-count="${si}"></span>`;
    return `<details class="cat" data-cat="${si}" ${openCats.has(si) ? "open" : ""}>
      <summary><span>${esc(sec.titre)}</span>${cnt}</summary>${corps}</details>`;
  }).join("");

  const notes = f.notes.length
    ? `<div class="card notes">${f.notes.map(n => `<div>${esc(n)}</div>`).join("")}</div>` : "";

  root.innerHTML = `
    <div class="card" id="summary-card"></div>
    <div class="toolbar">
      <button type="button" id="all-ok">${t("checklist.toutOk")}</button>
      <button type="button" id="pdf" class="accent">${t("checklist.exporter")}</button>
    </div>
    ${secs}${notes}
    <button type="button" id="valider" class="valider-btn"></button>`;
  majBoutonValider();
  updateAll();
}

// Bouton « Validé » en bas du contrôle : passe le rapport au vert dans l'historique (2e appui = annule).
function majBoutonValider() {
  const b = document.getElementById("valider");
  if (!b) return;
  b.textContent = t(state.valide ? "checklist.valide" : "checklist.valider");
  b.classList.toggle("fait", !!state.valide);
}

function stats() {
  const f = curFiche(), d = fdata();
  const s = { koSans: 0, ok: 0, chef: 0, ko: 0, afaire: 0, fait: 0, total: 0, done: 0, fin: 0, aTraiter: 0 };
  f.sections.forEach((sec, si) => {
    sec.items.forEach((_, i) => {
      const e = d.items[si + ":" + i] || {};
      if (sec.type === "pms") {                  // « À faire » et « OK » comptent indépendamment
        if (compte(sec)) { s.total++; if (e.afaire || e.ok) s.done++; }
        if (e.ok) s.ok++;
        if (e.afaire) { s.afaire++; s.aTraiter++; if (e.fin === "ok") s.fin++; }
        return;
      }
      if (compte(sec)) { s.total++; if (e.v) s.done++; }
      if (e.v) {
        if (e.v === "ok") s.ok++;
        else if (e.v === "chef") s.chef++;
        else if (e.v === "ko") { s.ko++; if (!(e.commentaire || "").trim() && !e.auto) s.koSans++; }   // KO posé par une pièce cochée : la pièce fait office de précision
        else if (e.v === "afaire") s.afaire++;
        else if (e.v === "fait") s.fait++;
        if (besoinTravaux(sec.type, e.v)) { s.aTraiter++; if (e.fin === "ok") s.fin++; }
      }
    });
  });
  return s;
}

function updateAll() {
  const f = curFiche();
  if (!f) return;
  const d = fdata();
  f.sections.forEach((sec, si) => {
    if (sec.type === "travaux") return;
    const done = sec.items.filter((_, i) => {
      const e = d.items[si + ":" + i];
      return sec.type === "pms" ? !!(e && (e.afaire || e.ok)) : !!e?.v;
    }).length;
    const el = document.querySelector(`[data-count="${si}"]`);
    if (el) el.textContent = `${done}/${sec.items.length}`;
  });
  const s = stats();
  const pct = s.total ? Math.round(s.done / s.total * 100) : 0;
  let verdict = "";
  if (s.done === s.total) {
    verdict = s.ko > 0 ? t("checklist.verdictKo")
      : s.chef > 0 ? t("checklist.verdictChef")
      : t("checklist.verdictOk");
  }
  const card = document.getElementById("summary-card");
  if (card) card.innerHTML = `
    <h2>${esc(f.nom)} — ${s.done}/${s.total} (${pct}%)</h2>
    <div class="progress"><div style="width:${pct}%"></div></div>
    <div class="summary">
      <span class="pill ok">${s.ok} OK</span>
      <button type="button" class="pill chef" data-pill="chef" ${s.chef ? "" : "disabled"}>${s.chef} ${t("checklist.pillChef")}</button>
      <button type="button" class="pill ko" data-pill="ko" ${s.ko ? "" : "disabled"}>${s.ko} KO</button>
      <span class="pill afaire">${s.afaire} ${t("checklist.pillAfaire")}</span>
    </div>
    ${f.finTravaux && s.aTraiter ? `<div class="hint">${t("checklist.finTravauxValides", { fin: s.fin, total: s.aTraiter })}</div>` : ""}
    ${s.koSans ? `<div class="warn-line">${t("checklist.koSans", { n: s.koSans })}</div>` : ""}
    <div class="verdict">${verdict}</div>`;
  updateBadge();
}

function updateBadge() {
  const badge = document.getElementById("badge");
  if (!curFiche()) { badge.hidden = true; return; }
  const s = stats();
  const n = s.ko + s.chef;
  badge.hidden = n === 0;
  badge.textContent = n;
}

function refreshItem(si, i) {
  const f = curFiche();
  const el = document.getElementById(`it-${si}-${i}`);
  if (el) el.outerHTML = itemHTML(f, si, i);
  updateAll();
}

// --- Pop-up « points KO » / « points pour le chef » : liste des points dans cet état, clic = y aller directement ---
function pointsParEtat(etat) {
  const f = curFiche(); if (!f) return [];
  const d = fdata();
  const res = [];
  f.sections.forEach((sec, si) => {
    if (sec.type === "travaux") return;
    sec.items.forEach((nom, i) => {
      const e = d.items[si + ":" + i] || {};
      if (e.v === etat) res.push({ si, i, section: sec.titre, nom, commentaire: (e.commentaire || e.note || "").trim() });
    });
  });
  return res;
}
function fermerPointsModal() {
  const m = document.getElementById("points-modal");
  if (m) m.hidden = true;
}
function allerAuPoint(si, i) {
  openCats.add(si);
  const det = document.querySelector(`details.cat[data-cat="${si}"]`);
  if (det) det.open = true;
  const el = document.getElementById(`it-${si}-${i}`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("item-surligne");
  setTimeout(() => el.classList.remove("item-surligne"), 1600);
}
function ouvrirPointsModal(etat) {
  const liste = pointsParEtat(etat);
  const m = document.getElementById("points-modal"), card = document.getElementById("points-modal-card");
  if (!m || !card) return;
  card.innerHTML = `<h2>${t(etat === "ko" ? "checklist.popupKo" : "checklist.popupChef", { n: liste.length })}</h2>
    ${liste.length ? `<div class="points-liste">${liste.map(p => `
      <button type="button" class="points-ligne" data-aller="${p.si}:${p.i}">
        <span class="points-section">${esc(p.section)}</span>
        <span class="points-nom">${esc(p.nom)}</span>
        ${p.commentaire ? `<span class="points-commentaire">${esc(p.commentaire)}</span>` : ""}
      </button>`).join("")}</div>` : `<p class="hint">${t("checklist.popupVide")}</p>`}
    <button type="button" class="link" id="points-fermer">${t("commun.fermer")}</button>`;
  card.querySelectorAll("[data-aller]").forEach(b => b.addEventListener("click", () => {
    const [si, i] = b.dataset.aller.split(":").map(Number);
    fermerPointsModal();
    allerAuPoint(si, i);
  }));
  document.getElementById("points-fermer").addEventListener("click", fermerPointsModal);
  m.hidden = false;
}
document.getElementById("points-modal")?.addEventListener("click", ev => {
  if (ev.target.id === "points-modal") fermerPointsModal();
});

function initChecklist() {
  const root = document.getElementById("tab-checklist");

  root.addEventListener("click", ev => {
    const f = curFiche(); if (!f) return;
    const d = fdata();
    const t = ev.target.closest("button"); if (!t) return;

    if (t.dataset.pick) {                     // insertion d'une pièce suggérée
      const box = t.closest(".sugg");
      const ta = box.previousElementSibling.querySelector("textarea");
      const base = ta.value.trimEnd();
      const piece = piecesConnues()[Number(t.dataset.pick)];
      ta.value = base.slice(0, base.length - Number(t.dataset.cut)) + texteInsere(piece);
      selectionnerPiece(piece.id);             // la pièce passe sur la feuille « Pièces à débiter » en quantité 1 (avant le surlignage)
      ta.dispatchEvent(new Event("input", { bubbles: true }));   // enregistre dans l'état + surligne
      updatePiecesBadge();
      box.innerHTML = "";
      ta.focus();
      return;
    }
    if (t.dataset.qtySugg) {                  // reprend la quantité / viscosité mémorisée pour ce point
      const inp = document.querySelector(`[data-qty="${t.dataset.qtySugg}"]`);
      if (inp) { inp.value = t.dataset.val; inp.dispatchEvent(new Event("input", { bubbles: true })); }
      return;
    }
    if (t.dataset.pill) {                     // pastille KO / chef : liste des points concernés
      ouvrirPointsModal(t.dataset.pill);
      return;
    }
    if (t.dataset.v) {                        // choix d'un état
      const [si, i] = t.dataset.key.split(":").map(Number);
      const sec = f.sections[si];
      const e = d.items[t.dataset.key] || (d.items[t.dataset.key] = {});
      delete e.auto;                              // l'état est choisi à la main : plus de rétablissement automatique
      if (sec.type === "pms") {                 // « À faire » et « OK » : cases indépendantes
        e[t.dataset.v] = !e[t.dataset.v];
        if (!e.afaire) e.fin = undefined;
      } else {
        e.v = e.v === t.dataset.v ? undefined : t.dataset.v;  // 2e clic = désélection
        if (!e.v) e.fin = undefined;
      }
      refreshItem(si, i);
      if (e.v === "ko") document.querySelector(`[data-commentaire="${t.dataset.key}"]`)?.focus();  // saisie directe du commentaire
    } else if (t.dataset.fin) {               // fin de travaux
      const [si, i] = t.dataset.fin.split(":").map(Number);
      const e = d.items[t.dataset.fin];
      e.fin = e.fin === t.dataset.f ? undefined : t.dataset.f;
      refreshItem(si, i);
    } else if (t.dataset.addnote) {           // ouvrir le commentaire
      const [si, i] = t.dataset.addnote.split(":").map(Number);
      (d.items[t.dataset.addnote] ||= {}).open = true;
      refreshItem(si, i);
      document.querySelector(`[data-commentaire="${t.dataset.addnote}"]`)?.focus();
    } else if (t.id === "all-ok") {
      f.sections.forEach((sec, si) => {
        if (sec.type !== "std" && sec.type !== "diag") return;
        sec.items.forEach((_, i) => {
          const e = d.items[si + ":" + i] || (d.items[si + ":" + i] = {});
          if (!e.v) e.v = "ok";
        });
      });
      renderChecklist();
    } else if (t.id === "pdf") {
      ouvrirExportModal();
    } else if (t.id === "valider") {
      state.valide = !state.valide;
      majBoutonValider();
      sauverRapportCourant();
    }
  });

  root.addEventListener("input", ev => {
    const el = ev.target, d = fdata();
    if (el.dataset.note && !estInfoVerte(el.dataset.note) && reconnaitrePieces(el.value)) updatePiecesBadge();   // pièce citée en toutes lettres : quantité 1
    if (el.dataset.note) { (d.items[el.dataset.note] ||= {}).note = el.value; rafraichirCommande(el.dataset.note, el.value); }
    else if (el.dataset.commentaire) { (d.items[el.dataset.commentaire] ||= {}).commentaire = el.value; updateAll(); }
    else if (el.dataset.qty) {
      (d.items[el.dataset.qty] ||= {}).qty = el.value;
      const chip = document.querySelector(`[data-qty-sugg="${el.dataset.qty}"]`);
      const v = el.value.trim();
      if (chip) chip.hidden = !!v;
      if (v) {
        const [si, i] = el.dataset.qty.split(":").map(Number);
        const nom = curFiche()?.sections[si]?.items[i];
        if (nom && QTE_PMS[nom] !== v) { QTE_PMS[nom] = v; sauverQtePms(); }
      }
    }
    else if ("travaux" in el.dataset) d.travaux = el.value;
    else if (el.dataset.qteCommande) {
      const v = el.value.trim();
      if (v) state.qteCommande[el.dataset.qteCommande] = v; else delete state.qteCommande[el.dataset.qteCommande];
    }
    if (el.tagName === "TEXTAREA") { showSugg(el); rafraichirSurlignage(el); }
  });

  // Le surlignage doit suivre le défilement du texte dans la zone de commentaire.
  root.addEventListener("scroll", ev => {
    const ta = ev.target; if (ta.tagName !== "TEXTAREA") return;
    const hl = ta.closest(".note-wrap")?.querySelector(".note-hl");
    if (hl) { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; }
  }, true);

  root.addEventListener("toggle", ev => {
    const det = ev.target;
    if (det.matches && det.matches("details.cat")) {
      const si = Number(det.dataset.cat);
      det.open ? openCats.add(si) : openCats.delete(si);
    }
  }, true);

  // Impression : déplier toutes les rubriques
  let ouverts = [];
  window.addEventListener("beforeprint", () => {
    ouverts = [...root.querySelectorAll("details.cat:not([open])")];
    ouverts.forEach(d => d.setAttribute("open", ""));
  });
  window.addEventListener("afterprint", () => ouverts.forEach(d => d.removeAttribute("open")));
}
