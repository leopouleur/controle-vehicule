// Mémoire des rapports : permet de reprendre un contrôle commencé (ou déjà exporté) plus tard.
// Sauvegarde automatique et continue dans le navigateur de cet appareil (comme le catalogue).
const CLE_RAPPORTS = "controle-vehicule-rapports-v1";

function nouvelIdRapport() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function chargerRapports() {
  try { return JSON.parse(localStorage.getItem(CLE_RAPPORTS) || "{}") || {}; }
  catch (e) { return {}; }
}
function listeRapports() {
  return Object.values(chargerRapports()).sort((a, b) => b.majLe - a.majLe);
}

// Enregistre l'état courant sous state.rapportId (rien à faire tant qu'aucune fiche n'est choisie).
function sauverRapportCourant() {
  if (!state.fiche || !state.rapportId) return;
  const tous = chargerRapports();
  tous[state.rapportId] = {
    id: state.rapportId, fiche: state.fiche,
    vehicule: state.vehicule, selection: state.selection, qtePieces: state.qtePieces,
    qteCommande: state.qteCommande, commandeManuelle: state.commandeManuelle, testBatterie: state.testBatterie, notesFeuille: state.notesFeuille,
    qteNotesFeuille: state.qteNotesFeuille, valide: state.valide, data: state.data,
    majLe: Date.now(),
    exporteLe: tous[state.rapportId]?.exporteLe || null
  };
  try { localStorage.setItem(CLE_RAPPORTS, JSON.stringify(tous)); } catch (e) { /* stockage indisponible : tant pis */ }
}

// Marque le rapport courant comme exporté en PDF (reste dans la liste pour le rouvrir/le ré-exporter).
function marquerExporte() {
  if (!state.rapportId) return;
  const tous = chargerRapports();
  if (!tous[state.rapportId]) return;
  tous[state.rapportId].exporteLe = Date.now();
  try { localStorage.setItem(CLE_RAPPORTS, JSON.stringify(tous)); } catch (e) { /* stockage indisponible */ }
}

function supprimerRapport(id) {
  const tous = chargerRapports();
  delete tous[id];
  try { localStorage.setItem(CLE_RAPPORTS, JSON.stringify(tous)); } catch (e) { /* stockage indisponible */ }
  if (state.rapportId === id) {
    nouveauRapport();
    updateFicheName();
    updateBadge();
    updatePiecesBadge();
  }
}

// Remet l'état à zéro (utilisé par « Nouveau » et par la suppression du rapport en cours).
function nouveauRapport() {
  state.fiche = null;
  state.vehicule = {};
  state.data = {};
  state.selection = {};
  state.qtePieces = {};
  state.qteCommande = {};
  state.commandeManuelle = [];
  state.testBatterie = {};
  state.notesFeuille = {};
  state.qteNotesFeuille = {};
  state.valide = false;
  state.admin = false;
  state.rapportId = null;
  openCats.clear();
}

function reprendreRapport(id) {
  const r = chargerRapports()[id];
  if (!r) return;
  state.rapportId = r.id;
  state.fiche = r.fiche;
  state.vehicule = r.vehicule || {};
  state.selection = r.selection || {};
  state.qtePieces = r.qtePieces || {};
  state.qteCommande = r.qteCommande || {};
  state.commandeManuelle = r.commandeManuelle || [];
  state.testBatterie = r.testBatterie || {};
  state.notesFeuille = r.notesFeuille || {};
  state.qteNotesFeuille = r.qteNotesFeuille || {};
  state.valide = !!r.valide;
  state.data = r.data || {};
  state.admin = false;
  openCats.clear();
  updateFicheName();
  updateBadge();
  updatePiecesBadge();
  showTab("vehicule");
}

// --- Onglet « Historique » ---------------------------------------------------
function rapportLigneHTML(r) {
  const f = FICHES.find(x => x.id === r.fiche);
  const immat = (r.vehicule && r.vehicule.immat) ? r.vehicule.immat : t("historique.sansImmat");
  const dateC = r.vehicule && r.vehicule.date ? t("historique.controleDu", { date: dateFR(r.vehicule.date) }) : "";
  const courant = r.id === state.rapportId;
  const meta = [dateC, t(r.valide ? "historique.valide" : "historique.nonValide"), r.exporteLe ? t("historique.pdfExporte") : "", courant ? t("historique.enCours") : ""].filter(Boolean).join(" · ");
  const etat = r.valide ? "valide" : "encours";   // vert si validé, rouge tant que le contrôle est en cours
  return `<div class="rapport-row ${etat} ${courant ? "courant" : ""}" data-reprendre="${r.id}">
    <span class="rapport-pastille" title="${t(r.valide ? "historique.valide" : "historique.nonValide")}"></span>
    <div class="rapport-info">
      <span class="rapport-titre">${esc(f ? f.nom : r.fiche)} · ${esc(immat)}</span>
      <span class="rapport-meta">${esc(meta)}</span>
    </div>
    <button type="button" class="del" data-suppr-rapport="${r.id}" aria-label="${t("historique.supprimer")}">✕</button>
  </div>`;
}

// --- Dossiers par collaborateur : chaque contrôle est rangé selon le nom saisi dans « Contrôleur » (onglet Véhicule) ---
const COLLABORATEURS = ["Abdulah", "Abel", "Alexis", "Ambre", "David", "Emir", "Guelor", "Louis", "Marco", "Murat", "Sedic", "Tanguy"];
// Dossier d'un nom saisi : « louis », « Louis D. »… → « Louis » ; nom inconnu ou vide → "" (dossier « Autres »)
function collaborateurDe(nom) {
  const n = norm(String(nom || "")).trim().replace(/\s+/g, " ");
  if (!n) return "";
  return COLLABORATEURS.find(c => { const k = norm(c); return n === k || n.startsWith(k + " ") || n.startsWith(k + "-"); }) || "";
}
const dossiersOuverts = new Set();     // dossiers dépliés (mémoire de la session)
let dossiersInit = false;

function dossierHTML(cle, titre, rapports) {
  const nbValides = rapports.filter(r => r.valide).length, nbEnCours = rapports.length - nbValides;
  const pastilles = rapports.length
    ? `${nbEnCours ? `<span class="pastille-n rouge">${nbEnCours}</span>` : ""}${nbValides ? `<span class="pastille-n verte">${nbValides}</span>` : ""}`
    : "";
  return `<details class="cat dossier" data-dossier="${esc(cle)}" ${dossiersOuverts.has(cle) ? "open" : ""}>
    <summary><span>📁 ${esc(titre)}</span><span class="dossier-n">${pastilles}<span class="count">${rapports.length}</span></span></summary>
    ${rapports.length ? rapports.map(rapportLigneHTML).join("") : `<p class="hint dossier-vide">${t("historique.dossierVide")}</p>`}
  </details>`;
}

function renderHistorique() {
  const root = document.getElementById("tab-historique");
  const liste = listeRapports();
  const parDossier = new Map(COLLABORATEURS.map(n => [n, []])), autres = [];
  liste.forEach(r => { const d = collaborateurDe(r.vehicule && r.vehicule.controleur); (d ? parDossier.get(d) : autres).push(r); });
  if (!dossiersInit) {                               // 1re visite : le dossier du contrôle en cours est déplié
    dossiersInit = true;
    const courant = liste.find(r => r.id === state.rapportId);
    if (courant) dossiersOuverts.add(collaborateurDe(courant.vehicule && courant.vehicule.controleur) || "_autres");
  }
  root.innerHTML = `<div class="card">
      <h2>${t("historique.titre")} <span class="count">${liste.length}</span></h2>
      <p class="hint">${t("historique.hint")}</p>
      ${liste.length ? "" : `<p class="hint">${t("historique.vide")}</p>`}
    </div>
    ${COLLABORATEURS.map(n => dossierHTML(n, n, parDossier.get(n))).join("")}
    ${autres.length ? dossierHTML("_autres", t("historique.autres"), autres) : ""}`;
  initRapportsListeners(root);
  root.querySelectorAll("details.dossier").forEach(d => d.addEventListener("toggle", () => {
    if (d.open) dossiersOuverts.add(d.dataset.dossier); else dossiersOuverts.delete(d.dataset.dossier);
  }));
}

function initRapportsListeners(root) {
  root.querySelectorAll("[data-reprendre]").forEach(el =>
    el.addEventListener("click", ev => {
      if (ev.target.closest("[data-suppr-rapport]")) return;
      reprendreRapport(el.dataset.reprendre);
    }));
  root.querySelectorAll("[data-suppr-rapport]").forEach(b =>
    b.addEventListener("click", ev => {
      ev.stopPropagation();
      if (!b.dataset.arme) {
        b.dataset.arme = "1"; b.classList.add("arme");
        toast(t("historique.supprimerConfirm"));
        setTimeout(() => { if (b.isConnected) { delete b.dataset.arme; b.classList.remove("arme"); } }, 3000);
        return;
      }
      supprimerRapport(b.dataset.supprRapport);
      renderHistorique();
    }));
}

// Sauvegarde automatique : débounce sur toute saisie/clic une fois une fiche choisie.
let sauveRapportT = null;
function planifierSauvegardeRapport() {
  clearTimeout(sauveRapportT);
  sauveRapportT = setTimeout(sauverRapportCourant, 400);
}
