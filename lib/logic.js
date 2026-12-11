'use strict';
// Règles métier pures : calculs, statuts, numérotation des dates. Aucune lecture de fichier ici.

class ErreurValidation extends Error {
  constructor(message) {
    super(message);
    this.name = 'ErreurValidation';
    this.status = 400;
  }
}

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const TYPES_CLIENT = {
  particulier: 'Particulier',
  entreprise: 'Entreprise',
  syndic: 'Syndic de copropriété',
  administration: 'Administration publique',
};

const NATURES = {
  travaux: 'Travaux divers',
  maintenance: 'Maintenance',
  amenagement: 'Aménagement',
  depannage: 'Dépannage / urgence',
};

const URGENCES = { normale: 'Normale', urgente: 'Urgente', critique: 'Critique' };

const MODES_PAIEMENT = { virement: 'Virement', cheque: 'Chèque', especes: 'Espèces', carte: 'Carte bancaire' };

// Taux de TVA applicables au Maroc.
const TVA_TAUX = [0, 7, 10, 14, 20];

// Flux : Demande → Visite → Devis envoyé → Devis validé → En cours (OT) → Réceptionné → Facturé → Soldé.
// « next » liste les passages autorisés par l'action manuelle. Le passage vers « valide » se fait à l'acceptation
// du devis, le passage vers « en_cours » à l'émission de l'OT, le passage vers « facture » à la facturation.
const STATUTS_CHANTIER = {
  demande: { label: 'Demande reçue', next: ['visite', 'devis_envoye', 'annule'] },
  visite: { label: 'Visite technique', next: ['devis_envoye', 'annule'] },
  devis_envoye: { label: 'Devis envoyé', next: ['valide', 'annule'] },
  valide: { label: 'Devis accepté', next: ['annule'] },
  en_cours: { label: 'En cours', next: ['reception', 'annule'] },
  reception: { label: 'Réceptionné', next: ['en_cours'] },
  facture: { label: 'Facturé', next: [] },
  solde: { label: 'Soldé', next: [] },
  annule: { label: 'Annulé', next: [] },
};

const STATUTS_DEVIS = {
  brouillon: { label: 'Brouillon', next: ['envoye', 'annule'] },
  envoye: { label: 'Envoyé', next: ['accepte', 'refuse', 'annule'] },
  accepte: { label: 'Accepté', next: ['annule'] },
  refuse: { label: 'Refusé', next: [] },
  annule: { label: 'Annulé', next: [] },
};

const STATUTS_FACTURE = {
  emise: { label: 'Émise' },
  partiellement_payee: { label: 'Partiellement payée' },
  payee: { label: 'Payée' },
  annulee: { label: 'Annulée' },
};

function aujourdhui(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function ajouterJours(iso, n) {
  const [y, m, j] = iso.split('-').map(Number);
  return aujourdhui(new Date(y, m - 1, j + n));
}

function estDateValide(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + 'T00:00:00').getTime());
}

// Valide les lignes d'un devis et renvoie une copie propre (nombres typés).
function normaliserLignes(lignes) {
  if (!Array.isArray(lignes) || lignes.length === 0) {
    throw new ErreurValidation('Ajoutez au moins une ligne au devis.');
  }
  return lignes.map((l, i) => {
    const numero = i + 1;
    const designation = String(l.designation ?? '').trim();
    const quantite = Number(l.quantite);
    const prixUnitaire = Number(l.prixUnitaire);
    const tva = Number(l.tva ?? 20);
    if (!designation) throw new ErreurValidation(`Ligne ${numero} : la désignation est obligatoire.`);
    if (!(quantite > 0)) throw new ErreurValidation(`Ligne ${numero} : la quantité doit être supérieure à 0.`);
    if (!(prixUnitaire >= 0)) throw new ErreurValidation(`Ligne ${numero} : le prix unitaire ne peut pas être négatif.`);
    if (!TVA_TAUX.includes(tva)) throw new ErreurValidation(`Ligne ${numero} : taux de TVA non reconnu.`);
    return {
      designation,
      unite: String(l.unite ?? '').trim(),
      quantite,
      prixUnitaire: round2(prixUnitaire),
      tva,
    };
  });
}

// Totaux d'un document. La remise s'applique à chaque ligne ; la TVA est calculée ligne par ligne selon son taux.
function computeTotaux(lignes, remisePct = 0) {
  const remise = Math.min(Math.max(Number(remisePct) || 0, 0), 100);
  let brutHT = 0;
  let ht = 0;
  let tva = 0;
  for (const l of lignes) {
    const ligneBrut = round2(Number(l.quantite) * Number(l.prixUnitaire));
    const ligneNet = round2(ligneBrut * (1 - remise / 100));
    brutHT += ligneBrut;
    ht += ligneNet;
    tva += round2(ligneNet * (Number(l.tva) / 100));
  }
  brutHT = round2(brutHT);
  ht = round2(ht);
  tva = round2(tva);
  return {
    brutHT,
    remise: round2(brutHT - ht),
    remisePct: remise,
    ht,
    tva,
    ttc: round2(ht + tva),
  };
}

function sommePaiements(facture) {
  return round2((facture.paiements || []).reduce((s, p) => s + Number(p.montant), 0));
}

function statutFacture(facture) {
  if (facture.annulee) return 'annulee';
  const total = computeTotaux(facture.lignes, facture.remisePct).ttc;
  const paye = sommePaiements(facture);
  if (total > 0 && paye >= total - 0.005) return 'payee';
  if (paye > 0) return 'partiellement_payee';
  return 'emise';
}

function estEnRetard(facture, today = aujourdhui()) {
  const s = statutFacture(facture);
  return s !== 'payee' && s !== 'annulee' && facture.dateEcheance < today;
}

module.exports = {
  ErreurValidation,
  round2,
  TYPES_CLIENT,
  NATURES,
  URGENCES,
  MODES_PAIEMENT,
  TVA_TAUX,
  STATUTS_CHANTIER,
  STATUTS_DEVIS,
  STATUTS_FACTURE,
  aujourdhui,
  ajouterJours,
  estDateValide,
  normaliserLignes,
  computeTotaux,
  sommePaiements,
  statutFacture,
  estEnRetard,
};
