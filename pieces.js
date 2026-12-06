// Onglet 4 : « Pièces à débiter » = la feuille papier « PIECES » (recto + verso), case par case.
//  - 1re petite colonne : toujours vide (case à cocher de la feuille papier)
//  - 2e petite colonne : quantité, à saisir ; une pièce écrite dans un commentaire de la checklist s'y met seule en quantité 1
//  - cases vides : note libre (clavier au toucher), imprimée sur la feuille (state.notesFeuille), avec sa propre
//    quantité dans la 2e petite colonne (state.qteNotesFeuille)
//  - modification des noms / références : protégée par mot de passe
function updatePiecesBadge() {
  const b = document.getElementById("badge-pieces");
  const n = piecesADebiter().length;
  b.hidden = n === 0;
  b.textContent = n;
}

const ECHELLE_LIGNE = 0.7;   // pixels d'écran par pixel du scan d'origine (hauteur mini d'une ligne)

function texteCelluleHTML(c) {
  const segs = segmentsCellule(c).map(s => {
    const cls = [s.gras ? "b" : "", s.rouge ? "r" : ""].filter(Boolean).join(" ");
    return cls ? `<span class="${cls}">${esc(s.t)}</span>` : esc(s.t);
  }).join("");
  return segs + (c.trait ? `<span class="fe-trait" style="width:${(c.trait / 4).toFixed(1)}em"></span>` : "");
}

// Les deux petites cases (coche + quantité) d'un côté de la feuille
function petitesCasesHTML(c) {
  const piece = !c.etiquette && !c.speciale && c.nom.trim();
  const libre = !c.etiquette && !c.speciale && !c.nom.trim();   // case vide : note libre, a aussi sa quantité
  const choisie = !!(piece && state.selection[c.id]);
  let qte = "";
  if (piece && !state.admin) {
    qte = `<input type="number" data-qte="${c.id}" min="1" inputmode="numeric" value="${choisie ? esc(state.qtePieces[c.id] || qteDefaut(c.id)) : ""}" aria-label="${t("checklist.qte")} : ${esc(c.nom)}">`;
  } else if (libre && !state.admin) {
    qte = `<input type="number" data-qte-note="${c.id}" min="1" inputmode="numeric" value="${esc(state.qteNotesFeuille[c.id] || "")}" aria-label="${t("checklist.qte")}">`;
  }
  return `<div class="fe-c fe-case"></div><div class="fe-c fe-qte">${qte}</div>`;
}

// La grande case (référence + dénomination)
function grandeCaseHTML(c) {
  if (c.absorbee) return "";
  const cls = ["fe-c", "fe-nom", c.taille ? "fe-grand" : "", ...(c.gras || "").split("").map(x => "g-" + x)].filter(Boolean).join(" ");
  if (c.speciale === "batterie") {
    const tb = state.testBatterie;
    return `<div class="${cls} fe-batterie" style="grid-row: span 2">
      <div><b>${t("pieces.testBatterie")}</b> ${t("pieces.cocherChoix")}</div>
      <div class="fe-bat-choix">
        <span class="fe-bat"><input type="checkbox" id="bat-changee" data-bat="changee" ${tb.changee ? "checked" : ""}><label for="bat-changee">${t("pieces.changee")}</label></span>
        <span class="fe-bat"><input type="checkbox" id="bat-ok" data-bat="ok" ${tb.ok ? "checked" : ""}><label for="bat-ok">${t("pieces.testOk")}</label></span>
      </div></div>`;
  }
  if (!state.admin && !c.etiquette && !c.nom.trim())   // case vide : note libre, imprimée sur la feuille
    return `<div class="${cls} fe-libre"><input type="text" maxlength="80" data-note-feuille="${c.id}" value="${esc(state.notesFeuille[c.id] || "")}" aria-label="${t("pieces.noteLibre")}" autocomplete="off"></div>`;
  if (state.admin && !c.etiquette)
    return `<div class="${cls}"><input data-edit="${c.id}" data-champ="nom" value="${esc(c.nom)}" placeholder="${t("pieces.nomPlaceholder")}" aria-label="${t("pieces.nomPlaceholder")}">
      <input data-edit="${c.id}" data-champ="ref" value="${esc(c.ref)}" placeholder="${t("pieces.refPlaceholder")}" aria-label="${t("pieces.refPlaceholder")}"></div>`;
  return `<div class="${cls}"><span class="fe-txt">${texteCelluleHTML(c)}</span></div>`;
}

function grilleHTML(page) {
  const lignes = page.map(l => `minmax(${Math.round(l.h * ECHELLE_LIGNE)}px, auto)`).join(" ");
  const cases = page.map(l => petitesCasesHTML(l.g) + grandeCaseHTML(l.g) + petitesCasesHTML(l.d) + grandeCaseHTML(l.d)).join("");
  return `<div class="fe-grille" style="grid-template-rows: ${lignes}">${cases}</div>`;
}

// En-tête de la feuille : NOM (contrôleur), OR magasin et OR atelier viennent de l'onglet « Véhicule »
function enteteHTML() {
  const v = state.vehicule;
  const sous = [v.immat, v.date && dateFR(v.date)].filter(Boolean).join(" · ");
  return `<div class="fe-entete">
    <div class="fe-boite fe-boite-nom"><b>${t("pieces.nom")}</b> ${esc(v.controleur || "")}${sous ? `<div class="fe-sous">${esc(sous)}</div>` : ""}</div>
    <div class="fe-boite fe-boite-or"><b>${t("pieces.orMagasin")}</b> ${esc(v.orMagasin || "")}
      <div class="fe-or2"><b>${t("pieces.orAtelier")}</b> ${esc(v.vin || "")}</div></div>
    <div class="fe-boite fe-titre">${t("pieces.titreFeuille")}</div>
  </div>`;
}

// Bandeau du bas : verrou / déverrouillage / rétablissement de la feuille d'origine
function gestionHTML() {
  if (!state.admin) {
    return `<button type="button" class="lock-btn" id="btn-unlock">${t("pieces.verrouBtn")}</button>
      <form id="unlock-form" class="unlock" autocomplete="off" hidden>
        <label for="mdp">${t("pieces.motDePasse")}</label>
        <div class="unlock-line">
          <input id="mdp" type="password" inputmode="numeric" autocomplete="off">
          <button class="primary-btn" type="submit">${t("pieces.debloquer")}</button>
        </div>
        <p id="mdp-err" class="err" hidden>${t("pieces.motDePasseErreur")}</p>
      </form>`;
  }
  return `<div class="admin-bar"><span>${t("pieces.modeModif")}</span>
      <button type="button" class="lock-btn" id="btn-lock">${t("pieces.verrouiller")}</button></div>
    <p class="hint">${t("pieces.hintModif")}</p>
    <button type="button" class="link" id="btn-origine">${t("pieces.retablir")}</button>`;
}

function renderPieces() {
  const root = document.getElementById("tab-pieces");
  root.innerHTML = `
    <p class="hint fe-aide">${t("pieces.aide")}</p>
    <div class="card" id="gestion">${gestionHTML()}</div>
    <button class="primary-btn btn-export" type="button">${t("pieces.exporter")}</button>
    <div id="feuille-zone">
      <div class="feuille">${enteteHTML()}${grilleHTML(FEUILLE[0])}</div>
      <div class="fe-verso">${t("pieces.verso")}</div>
      <div class="feuille">${grilleHTML(FEUILLE[1])}</div>
    </div>
    <button class="primary-btn btn-export mt" type="button">${t("pieces.exporter")}</button>`;
  updatePiecesBadge();
  root.querySelectorAll(".btn-export").forEach(b => b.addEventListener("click", ouvrirExportModal));

  const zone = document.getElementById("feuille-zone");
  let sauveT = null;
  zone.addEventListener("input", ev => {
    const el = ev.target;
    if (el.dataset.noteFeuille) {                           // note libre dans une case vide
      const v = el.value.trim();
      if (v) state.notesFeuille[el.dataset.noteFeuille] = el.value; else delete state.notesFeuille[el.dataset.noteFeuille];
    } else if (el.dataset.qteNote) {                        // quantité associée à une note libre
      const id = el.dataset.qteNote, v = el.value.trim();
      if (v && Number(v) > 0) state.qteNotesFeuille[id] = v; else delete state.qteNotesFeuille[id];
    } else if (el.dataset.qte) {                            // quantité : vide (ou 0) = pas de pièce
      const id = el.dataset.qte, v = el.value.trim();
      if (v && Number(v) > 0) { state.selection[id] = true; state.qtePieces[id] = v; }
      else { delete state.selection[id]; delete state.qtePieces[id]; }
      lierPieceAuRapport(id, !!state.selection[id]);        // notée aussi dans la ligne de checklist correspondante (et mise en KO)
      updateBadge();
      updatePiecesBadge();
    } else if (el.dataset.edit) {                           // mode modification : nom / référence d'une case
      const c = cellulesEditables().find(x => x.id === el.dataset.edit); if (!c) return;
      c[el.dataset.champ] = el.value; c.modifie = true;
      if (el.dataset.champ === "nom") { delete c.aff; delete c.alias; }   // le nouveau nom remplace mise en forme et alias d'origine
      reconstruireCatalogue();                                             // les suggestions et la reconnaissance suivent tout de suite
      clearTimeout(sauveT);
      sauveT = setTimeout(() => {
        if (!sauverFeuille()) toast(t("pieces.enregImpossible"));
        updatePiecesBadge();
      }, 300);
    }
  });
  // Toucher une case quantité vide la remplit d'office (1, ou la quantité habituelle de la pièce) ; on peut aussitôt la retaper.
  zone.addEventListener("focusin", ev => {
    const el = ev.target;
    if (el.tagName !== "INPUT" || el.value.trim()) return;
    if (el.dataset.qte) el.value = qteDefaut(el.dataset.qte);
    else if (el.dataset.qteNote) el.value = "1";
    else return;
    el.dispatchEvent(new Event("input", { bubbles: true }));   // enregistre la pièce / la quantité
    try { el.select(); } catch (e) { /* champ numérique : pas de sélection possible */ }
  });
  zone.addEventListener("change", ev => {
    const k = ev.target.dataset.bat; if (!k) return;
    if (ev.target.checked) state.testBatterie[k] = true; else delete state.testBatterie[k];
  });

  if (!state.admin) {
    const form = document.getElementById("unlock-form");
    document.getElementById("btn-unlock").addEventListener("click", () => {
      form.hidden = !form.hidden;
      if (!form.hidden) document.getElementById("mdp").focus();
    });
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const champ = document.getElementById("mdp"), err = document.getElementById("mdp-err");
      if (await verifierMotDePasse(champ.value)) { state.admin = true; renderPieces(); return; }
      err.hidden = false; champ.value = ""; champ.focus();
    });
    return;
  }
  document.getElementById("btn-lock").addEventListener("click", () => { state.admin = false; renderPieces(); });
  const origine = document.getElementById("btn-origine");
  origine.addEventListener("click", () => {
    if (!origine.dataset.arme) {
      origine.dataset.arme = "1"; origine.textContent = t("pieces.retablirConfirm");
      setTimeout(() => { if (origine.isConnected) { delete origine.dataset.arme; origine.textContent = t("pieces.retablir"); } }, 4000);
      return;
    }
    retablirFeuille();
    renderPieces(); toast(t("pieces.retabliOk"));
  });
}
