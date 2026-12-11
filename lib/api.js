'use strict';
// Logique de l'API REST (JSON). Chaque fonction lève une erreur avec .status pour le serveur.

const store = require('./store');
const L = require('./logic');

class HttpErreur extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const str = (v) => String(v ?? '').trim();
const db = () => store.get();
const vide = (x) => x === undefined || x === null || x === '';

function introuvable(liste, id, libelle) {
  const x = liste.find((i) => i.id === id);
  if (!x) throw new HttpErreur(404, `${libelle} introuvable.`);
  return x;
}

function clientNom(id) {
  const c = db().clients.find((x) => x.id === id);
  return c ? c.nom : '—';
}

function chantierTitre(id) {
  const c = db().chantiers.find((x) => x.id === id);
  return c ? c.titre : '—';
}

// ---------- Vues enrichies ----------

function devisVue(dv) {
  const facture = dv.factureId ? db().factures.find((f) => f.id === dv.factureId) : null;
  return {
    ...dv,
    clientNom: clientNom(dv.clientId),
    chantierTitre: chantierTitre(dv.chantierId),
    totaux: L.computeTotaux(dv.lignes, dv.remisePct),
    factureNumero: facture ? facture.numero : null,
  };
}

function factureVue(f) {
  const totaux = L.computeTotaux(f.lignes, f.remisePct);
  const paye = L.sommePaiements(f);
  return {
    ...f,
    clientNom: clientNom(f.clientId),
    chantierTitre: chantierTitre(f.chantierId),
    totaux,
    paye,
    reste: L.round2(totaux.ttc - paye),
    statut: L.statutFacture(f),
    enRetard: L.estEnRetard(f),
  };
}

function chantierVue(c) {
  const d = db();
  return {
    ...c,
    clientNom: clientNom(c.clientId),
    transitions: L.STATUTS_CHANTIER[c.statut].next,
    devis: d.devis.filter((x) => x.chantierId === c.id).map(devisVue),
    factures: d.factures.filter((x) => x.chantierId === c.id).map(factureVue),
  };
}

// ---------- Validation ----------

function validerClient(b) {
  const nom = str(b.nom);
  if (!nom) throw new L.ErreurValidation('Le nom du client est obligatoire.');
  if (!L.TYPES_CLIENT[b.type]) throw new L.ErreurValidation('Type de client invalide.');
  return {
    nom,
    type: b.type,
    contact: str(b.contact),
    telephone: str(b.telephone),
    email: str(b.email),
    adresse: str(b.adresse),
    ville: str(b.ville),
    ice: str(b.ice),
    notes: str(b.notes),
  };
}

function validerChantier(b) {
  const titre = str(b.titre);
  if (!titre) throw new L.ErreurValidation('Le titre du chantier est obligatoire.');
  if (b.nature && !L.NATURES[b.nature]) throw new L.ErreurValidation('Nature de travaux invalide.');
  if (b.urgence && !L.URGENCES[b.urgence]) throw new L.ErreurValidation("Niveau d'urgence invalide.");
  for (const k of ['dateDemande', 'dateDebut', 'dateFin']) {
    if (!vide(b[k]) && !L.estDateValide(b[k])) throw new L.ErreurValidation(`Date invalide : ${k}.`);
  }
  return {
    titre,
    nature: b.nature || 'travaux',
    urgence: b.urgence || 'normale',
    site: str(b.site),
    contactSite: str(b.contactSite),
    telephoneSite: str(b.telephoneSite),
    description: str(b.description),
    dateDemande: b.dateDemande || L.aujourdhui(),
    dateDebut: b.dateDebut || null,
    dateFin: b.dateFin || null,
  };
}

function validerDevis(b) {
  const remisePct = vide(b.remisePct) ? 0 : Number(b.remisePct);
  if (!(remisePct >= 0 && remisePct <= 100)) throw new L.ErreurValidation('La remise doit être comprise entre 0 et 100 %.');
  const validiteJours = vide(b.validiteJours) ? 30 : Number(b.validiteJours);
  if (!(validiteJours > 0)) throw new L.ErreurValidation('La validité doit être supérieure à 0 jour.');
  if (!vide(b.date) && !L.estDateValide(b.date)) throw new L.ErreurValidation('Date du devis invalide.');
  return {
    date: b.date || L.aujourdhui(),
    validiteJours,
    remisePct,
    notes: str(b.notes),
    lignes: L.normaliserLignes(b.lignes),
  };
}

// ---------- Clients ----------

function listeClients() {
  const d = db();
  return d.clients
    .map((c) => ({ ...c, nbChantiers: d.chantiers.filter((x) => x.clientId === c.id).length }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

function creerClient(b) {
  const c = { id: store.uid(), ...validerClient(b) };
  db().clients.push(c);
  store.save();
  return c;
}

function majClient(id, b) {
  const c = introuvable(db().clients, id, 'Client');
  Object.assign(c, validerClient(b));
  store.save();
  return c;
}

function supprimerClient(id) {
  const d = db();
  introuvable(d.clients, id, 'Client');
  if (d.chantiers.some((x) => x.clientId === id) || d.devis.some((x) => x.clientId === id) || d.factures.some((x) => x.clientId === id)) {
    throw new HttpErreur(409, 'Ce client a des chantiers, devis ou factures : impossible de le supprimer.');
  }
  d.clients = d.clients.filter((x) => x.id !== id);
  store.save();
  return { ok: true };
}

// ---------- Chantiers ----------

function listeChantiers(query) {
  let liste = db().chantiers;
  if (query.statut) liste = liste.filter((c) => c.statut === query.statut);
  return liste
    .map((c) => ({ ...c, clientNom: clientNom(c.clientId), statutLabel: L.STATUTS_CHANTIER[c.statut].label }))
    .sort((a, b) => (a.dateDemande < b.dateDemande ? 1 : -1));
}

function creerChantier(b) {
  const d = db();
  introuvable(d.clients, b.clientId, 'Client');
  const c = {
    id: store.uid(),
    reference: store.nextNumero('chantier', 'CH'),
    clientId: b.clientId,
    ...validerChantier(b),
    statut: 'demande',
    numeroOT: null,
  };
  d.chantiers.push(c);
  store.save();
  return chantierVue(c);
}

function getChantier(id) {
  return chantierVue(introuvable(db().chantiers, id, 'Chantier'));
}

function majChantier(id, b) {
  const c = introuvable(db().chantiers, id, 'Chantier');
  Object.assign(c, validerChantier({ ...c, ...b }));
  store.save();
  return chantierVue(c);
}

function changerStatutChantier(id, b) {
  const c = introuvable(db().chantiers, id, 'Chantier');
  const cible = b.statut;
  if (!L.STATUTS_CHANTIER[cible]) throw new L.ErreurValidation('Statut inconnu.');
  if (!L.STATUTS_CHANTIER[c.statut].next.includes(cible)) {
    throw new L.ErreurValidation(`Passage impossible de « ${L.STATUTS_CHANTIER[c.statut].label} » à « ${L.STATUTS_CHANTIER[cible].label} ».`);
  }
  c.statut = cible;
  store.save();
  return chantierVue(c);
}

// Émission de l'ordre de travail : seulement après acceptation écrite du devis.
function emettreOT(id, b) {
  const c = introuvable(db().chantiers, id, 'Chantier');
  if (c.statut !== 'valide') throw new L.ErreurValidation("L'OT ne peut être émis qu'après acceptation du devis.");
  const dateDebut = b.dateDebut || L.aujourdhui();
  if (!L.estDateValide(dateDebut)) throw new L.ErreurValidation('Date de début invalide.');
  c.numeroOT = store.nextNumero('ot', 'OT');
  c.dateDebut = dateDebut;
  c.statut = 'en_cours';
  store.save();
  return chantierVue(c);
}

// ---------- Devis ----------

function listeDevis(query) {
  let liste = db().devis;
  if (query.statut) liste = liste.filter((x) => x.statut === query.statut);
  return liste
    .map(devisVue)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

function getDevis(id) {
  return devisVue(introuvable(db().devis, id, 'Devis'));
}

function creerDevis(b) {
  const d = db();
  const chantier = introuvable(d.chantiers, b.chantierId, 'Chantier');
  if (['annule', 'solde'].includes(chantier.statut)) throw new L.ErreurValidation("Impossible de créer un devis pour un chantier clos ou annulé.");
  const dv = {
    id: store.uid(),
    numero: null, // attribué à l'envoi : pas de trou dans la numérotation pour les brouillons
    chantierId: chantier.id,
    clientId: chantier.clientId,
    ...validerDevis(b),
    statut: 'brouillon',
    factureId: null,
    dateAcceptation: null,
  };
  d.devis.push(dv);
  store.save();
  return devisVue(dv);
}

function majDevis(id, b) {
  const dv = introuvable(db().devis, id, 'Devis');
  if (dv.statut !== 'brouillon') throw new L.ErreurValidation('Seul un devis brouillon peut être modifié.');
  Object.assign(dv, validerDevis({ ...dv, ...b }));
  store.save();
  return devisVue(dv);
}

function supprimerDevis(id) {
  const d = db();
  const dv = introuvable(d.devis, id, 'Devis');
  if (dv.statut !== 'brouillon') throw new L.ErreurValidation('Seul un devis brouillon peut être supprimé. Un devis envoyé se refuse ou s\'annule.');
  d.devis = d.devis.filter((x) => x.id !== id);
  store.save();
  return { ok: true };
}

function changerStatutDevis(id, b) {
  const d = db();
  const dv = introuvable(d.devis, id, 'Devis');
  const cible = b.statut;
  if (!L.STATUTS_DEVIS[cible]) throw new L.ErreurValidation('Statut inconnu.');
  if (!L.STATUTS_DEVIS[dv.statut].next.includes(cible)) {
    throw new L.ErreurValidation(`Passage impossible de « ${L.STATUTS_DEVIS[dv.statut].label} » à « ${L.STATUTS_DEVIS[cible].label} ».`);
  }
  if (cible === 'annule' && dv.factureId) throw new L.ErreurValidation('Ce devis est déjà facturé.');
  const chantier = d.chantiers.find((c) => c.id === dv.chantierId);

  if (cible === 'envoye') {
    if (!dv.numero) dv.numero = store.nextNumero('devis', 'DEV');
    if (chantier && ['demande', 'visite'].includes(chantier.statut)) chantier.statut = 'devis_envoye';
  }
  if (cible === 'accepte') {
    dv.dateAcceptation = L.aujourdhui();
    if (chantier && ['demande', 'visite', 'devis_envoye'].includes(chantier.statut)) chantier.statut = 'valide';
  }
  dv.statut = cible;
  store.save();
  return devisVue(dv);
}

// Création de la facture à partir d'un devis accepté. Le numéro est attribué immédiatement et ne se réutilise jamais.
function facturerDevis(id, b) {
  const d = db();
  const dv = introuvable(d.devis, id, 'Devis');
  if (dv.statut !== 'accepte') throw new L.ErreurValidation('Seul un devis accepté peut être facturé.');
  if (dv.factureId) throw new L.ErreurValidation('Ce devis est déjà facturé.');
  const chantier = introuvable(d.chantiers, dv.chantierId, 'Chantier');
  if (!['en_cours', 'reception'].includes(chantier.statut)) {
    throw new L.ErreurValidation('Le chantier doit être en cours ou réceptionné avant facturation.');
  }
  const date = L.aujourdhui();
  const dateEcheance = vide(b.dateEcheance) ? L.ajouterJours(date, 30) : b.dateEcheance;
  if (!L.estDateValide(dateEcheance)) throw new L.ErreurValidation("Date d'échéance invalide.");
  const f = {
    id: store.uid(),
    numero: store.nextNumero('facture', 'FAC'),
    devisId: dv.id,
    devisNumero: dv.numero,
    chantierId: dv.chantierId,
    clientId: dv.clientId,
    date,
    dateEcheance,
    remisePct: dv.remisePct,
    notes: dv.notes,
    lignes: dv.lignes.map((l) => ({ ...l })),
    annulee: false,
    paiements: [],
  };
  d.factures.push(f);
  dv.factureId = f.id;
  chantier.statut = 'facture';
  store.save();
  return factureVue(f);
}

// ---------- Factures ----------

function listeFactures(query) {
  let liste = db().factures;
  if (query.statut) liste = liste.map(factureVue).filter((f) => f.statut === query.statut);
  else liste = liste.map(factureVue);
  return liste.sort((a, b) => (a.date < b.date ? 1 : -1));
}

function getFacture(id) {
  return factureVue(introuvable(db().factures, id, 'Facture'));
}

function majFacture(id, b) {
  const f = introuvable(db().factures, id, 'Facture');
  if (f.annulee) throw new L.ErreurValidation("Une facture annulée ne se modifie pas.");
  if (!L.estDateValide(b.dateEcheance)) throw new L.ErreurValidation("Date d'échéance invalide.");
  f.dateEcheance = b.dateEcheance;
  f.notes = str(b.notes);
  store.save();
  return factureVue(f);
}

function majStatutChantierApresPaiement(chantierId) {
  const d = db();
  const c = d.chantiers.find((x) => x.id === chantierId);
  if (!c) return;
  const actives = d.factures.filter((f) => f.chantierId === chantierId && !f.annulee);
  const toutPaye = actives.length > 0 && actives.every((f) => L.statutFacture(f) === 'payee');
  if (toutPaye && c.statut === 'facture') c.statut = 'solde';
  if (!toutPaye && c.statut === 'solde') c.statut = 'facture';
}

function enregistrerPaiement(id, b) {
  const d = db();
  const f = introuvable(d.factures, id, 'Facture');
  if (f.annulee) throw new L.ErreurValidation("Impossible d'encaisser une facture annulée.");
  const montant = Number(b.montant);
  if (!(montant > 0)) throw new L.ErreurValidation('Le montant doit être supérieur à 0.');
  if (!L.estDateValide(b.date)) throw new L.ErreurValidation('Date du paiement invalide.');
  if (!L.MODES_PAIEMENT[b.mode]) throw new L.ErreurValidation('Mode de paiement invalide.');
  const reste = factureVue(f).reste;
  if (montant > reste + 0.005) {
    throw new L.ErreurValidation(`Le montant dépasse le reste à payer (${reste.toFixed(2)} MAD).`);
  }
  f.paiements.push({ id: store.uid(), date: b.date, montant: L.round2(montant), mode: b.mode, reference: str(b.reference) });
  majStatutChantierApresPaiement(f.chantierId);
  store.save();
  return factureVue(f);
}

function supprimerPaiement(factureId, paiementId) {
  const d = db();
  const f = introuvable(d.factures, factureId, 'Facture');
  if (f.annulee) throw new L.ErreurValidation('Facture annulée : paiements figés.');
  const n = f.paiements.length;
  f.paiements = f.paiements.filter((p) => p.id !== paiementId);
  if (f.paiements.length === n) throw new HttpErreur(404, 'Paiement introuvable.');
  majStatutChantierApresPaiement(f.chantierId);
  store.save();
  return factureVue(f);
}

// Annulation : le numéro reste dans le registre (avec la mention « Annulée »). Le devis redevient facturable.
function annulerFacture(id) {
  const d = db();
  const f = introuvable(d.factures, id, 'Facture');
  if (f.annulee) throw new L.ErreurValidation('Cette facture est déjà annulée.');
  if (f.paiements.length > 0) {
    throw new L.ErreurValidation("Cette facture a des paiements enregistrés : supprimez-les d'abord (ou traitez-la avec un avoir, non géré dans cette version).");
  }
  f.annulee = true;
  const dv = d.devis.find((x) => x.id === f.devisId);
  if (dv && dv.factureId === f.id) dv.factureId = null;
  majStatutChantierApresPaiement(f.chantierId);
  store.save();
  return factureVue(f);
}

// ---------- Tableau de bord ----------

function tableauDeBord() {
  const d = db();
  const today = L.aujourdhui();
  const factures = d.factures.filter((f) => !f.annulee).map(factureVue);
  const ca = L.round2(factures.reduce((s, f) => s + f.totaux.ttc, 0));
  const encaisse = L.round2(factures.reduce((s, f) => s + f.paye, 0));
  const enRetard = factures.filter((f) => f.enRetard);
  const devisEnvoyes = d.devis.filter((x) => x.statut === 'envoye').map(devisVue);
  const aFacturer = d.devis.filter((x) => x.statut === 'accepte' && !x.factureId).map(devisVue);
  const demandes = d.chantiers.filter((c) => ['demande', 'visite'].includes(c.statut));
  const parStatut = {};
  for (const k of Object.keys(L.STATUTS_CHANTIER)) parStatut[k] = 0;
  for (const c of d.chantiers) parStatut[c.statut]++;
  return {
    date: today,
    ca,
    encaisse,
    reste: L.round2(ca - encaisse),
    facturesEnRetard: enRetard,
    montantEnRetard: L.round2(enRetard.reduce((s, f) => s + f.reste, 0)),
    devisEnAttente: {
      nombre: devisEnvoyes.length,
      montant: L.round2(devisEnvoyes.reduce((s, x) => s + x.totaux.ttc, 0)),
      liste: devisEnvoyes,
    },
    devisAFacturer: aFacturer,
    demandesATraiter: demandes.map((c) => ({ ...c, clientNom: clientNom(c.clientId), statutLabel: L.STATUTS_CHANTIER[c.statut].label })),
    chantiersEnCours: d.chantiers.filter((c) => c.statut === 'en_cours').length,
    parStatut,
  };
}

function meta() {
  const labels = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? { label: v } : v]));
  return {
    TYPES_CLIENT: L.TYPES_CLIENT,
    NATURES: L.NATURES,
    URGENCES: L.URGENCES,
    MODES_PAIEMENT: L.MODES_PAIEMENT,
    TVA_TAUX: L.TVA_TAUX,
    STATUTS_CHANTIER: L.STATUTS_CHANTIER,
    STATUTS_DEVIS: L.STATUTS_DEVIS,
    STATUTS_FACTURE: labels(L.STATUTS_FACTURE),
    AUJOURDHUI: L.aujourdhui(),
  };
}

module.exports = {
  HttpErreur,
  listeClients,
  creerClient,
  majClient,
  supprimerClient,
  listeChantiers,
  creerChantier,
  getChantier,
  majChantier,
  changerStatutChantier,
  emettreOT,
  listeDevis,
  getDevis,
  creerDevis,
  majDevis,
  supprimerDevis,
  changerStatutDevis,
  facturerDevis,
  listeFactures,
  getFacture,
  majFacture,
  enregistrerPaiement,
  supprimerPaiement,
  annulerFacture,
  tableauDeBord,
  meta,
};
