'use strict';
// Données d'exemple FICTIVES (aucun vrai client MOERCHI). Dates relatives à aujourd'hui.

const { aujourdhui, ajouterJours, computeTotaux } = require('./logic');

function seedDb() {
  const A = new Date().getFullYear();
  const J = (n) => ajouterJours(aujourdhui(), n);
  const L = (designation, unite, quantite, prixUnitaire, tva = 20) => ({ designation, unite, quantite, prixUnitaire, tva });

  const clients = [
    { id: 'cl-1', nom: 'Résidence Les Oliviers (exemple)', type: 'syndic', contact: 'M. Hamid Tazi', telephone: '+212 600 000 001', email: 'syndic@exemple.ma', adresse: '1 rue des Oliviers', ville: 'Casablanca', ice: '', notes: 'Donnée fictive.' },
    { id: 'cl-2', nom: 'Cabinet Atlas Conseil (exemple)', type: 'entreprise', contact: 'Mme Salma Idrissi', telephone: '+212 600 000 002', email: 'contact@exemple.ma', adresse: '12 boulevard Exemple', ville: 'Casablanca', ice: '', notes: '' },
    { id: 'cl-3', nom: 'Karim Benali (exemple)', type: 'particulier', contact: 'Karim Benali', telephone: '+212 600 000 003', email: '', adresse: '5 avenue Test', ville: 'Rabat', ice: '', notes: '' },
    { id: 'cl-4', nom: 'Clinique El Amal (exemple)', type: 'entreprise', contact: 'M. Youssef Alaoui', telephone: '+212 600 000 004', email: 'achats@exemple.ma', adresse: '8 rue Fictive', ville: 'Casablanca', ice: '', notes: '' },
    { id: 'cl-5', nom: 'Direction régionale (exemple)', type: 'administration', contact: 'Service technique', telephone: '+212 600 000 005', email: '', adresse: 'Avenue Exemple 3', ville: 'Meknès', ice: '', notes: 'Paiement sur bon de commande.' },
  ];

  const chantiers = [
    { id: 'ch-1', reference: `CH-${A}-0001`, clientId: 'cl-1', titre: "Fuite d'eau au parking, niveau -1", nature: 'depannage', urgence: 'urgente', statut: 'en_cours', site: 'Parking niveau -1', contactSite: 'Gardien (exemple)', telephoneSite: '+212 600 000 011', dateDemande: J(-20), dateDebut: J(-12), dateFin: null, numeroOT: `OT-${A}-0003`, description: 'Recherche et réparation de la fuite sur la canalisation principale.' },
    { id: 'ch-2', reference: `CH-${A}-0002`, clientId: 'cl-2', titre: 'Aménagement de deux bureaux avec stores', nature: 'amenagement', urgence: 'normale', statut: 'devis_envoye', site: 'Bureaux 3e étage', contactSite: 'Mme Idrissi', telephoneSite: '+212 600 000 012', dateDemande: J(-9), dateDebut: null, dateFin: null, numeroOT: null, description: 'Fourniture et pose de stores intérieurs et revêtement de sol.' },
    { id: 'ch-3', reference: `CH-${A}-0003`, clientId: 'cl-3', titre: 'Réparation de deux climatiseurs', nature: 'maintenance', urgence: 'normale', statut: 'visite', site: 'Appartement', contactSite: 'Karim Benali', telephoneSite: '+212 600 000 003', dateDemande: J(-3), dateDebut: null, dateFin: null, numeroOT: null, description: 'Climatiseur salon ne refroidit plus.' },
    { id: 'ch-4', reference: `CH-${A}-0004`, clientId: 'cl-4', titre: 'Contrat de maintenance des groupes électrogènes (trimestre)', nature: 'maintenance', urgence: 'normale', statut: 'solde', site: 'Local technique', contactSite: 'Chef technique', telephoneSite: '+212 600 000 014', dateDemande: J(-70), dateDebut: J(-60), dateFin: J(-55), numeroOT: `OT-${A}-0001`, description: 'Vérification et vidange.' },
    { id: 'ch-5', reference: `CH-${A}-0005`, clientId: 'cl-1', titre: "Peinture de la cage d'escalier", nature: 'travaux', urgence: 'normale', statut: 'annule', site: 'Cage d\'escalier B', contactSite: 'Gardien (exemple)', telephoneSite: '+212 600 000 011', dateDemande: J(-40), dateDebut: null, dateFin: null, numeroOT: null, description: 'Abandonné par le client.' },
    { id: 'ch-6', reference: `CH-${A}-0006`, clientId: 'cl-5', titre: 'Remplacement de 6 lampes LED', nature: 'travaux', urgence: 'normale', statut: 'reception', site: 'Tour technique', contactSite: 'Service technique', telephoneSite: '+212 600 000 005', dateDemande: J(-30), dateDebut: J(-25), dateFin: J(-10), numeroOT: `OT-${A}-0002`, description: 'Fourniture et pose de 6 lampes LED.' },
  ];

  const lignesDevis1 = [L('Vérification groupe électrogène 250 kVA', 'forfait', 1, 1500), L('Vidange et filtres', 'forfait', 1, 2400), L('Déplacement', 'forfait', 1, 300)];
  const lignesDevis2 = [L('Recherche de fuite (détection acoustique)', 'forfait', 1, 1200), L('Réparation canalisation', 'ml', 3, 350), L("Main-d'œuvre", 'jour', 2, 800)];
  const lignesDevis3 = [L('Stores intérieurs (fourniture)', 'm²', 20, 450), L('Pose et réglage des stores', 'm²', 20, 150), L('Revêtement décor bois (Gerflex)', 'm²', 30, 210)];
  const lignesDevis4 = [L('Lampe LED industrielle', 'u', 6, 265), L('Pose et raccordement', 'u', 6, 95)];
  const lignesDevis5 = [L('Peinture cage d\'escalier', 'forfait', 1, 9800)];
  const lignesDevis6 = [L('Diagnostic climatiseur', 'forfait', 2, 250), L('Recharge gaz', 'u', 2, 600)];

  const t1 = computeTotaux(lignesDevis1).ttc;
  const t2 = computeTotaux(lignesDevis2).ttc;

  const devis = [
    { id: 'dv-1', numero: `DEV-${A}-0001`, chantierId: 'ch-4', clientId: 'cl-4', date: J(-75), validiteJours: 30, statut: 'accepte', remisePct: 0, notes: '', lignes: lignesDevis1, factureId: 'fa-1', dateAcceptation: J(-72) },
    { id: 'dv-2', numero: `DEV-${A}-0002`, chantierId: 'ch-1', clientId: 'cl-1', date: J(-18), validiteJours: 30, statut: 'accepte', remisePct: 0, notes: 'Acompte de 50 % à la commande.', lignes: lignesDevis2, factureId: 'fa-2', dateAcceptation: J(-16) },
    { id: 'dv-3', numero: `DEV-${A}-0003`, chantierId: 'ch-2', clientId: 'cl-2', date: J(-4), validiteJours: 30, statut: 'envoye', remisePct: 5, notes: '', lignes: lignesDevis3, factureId: null, dateAcceptation: null },
    { id: 'dv-4', numero: `DEV-${A}-0004`, chantierId: 'ch-6', clientId: 'cl-5', date: J(-28), validiteJours: 30, statut: 'accepte', remisePct: 0, notes: 'Paiement sur bon de commande.', lignes: lignesDevis4, factureId: null, dateAcceptation: J(-26) },
    { id: 'dv-5', numero: `DEV-${A}-0005`, chantierId: 'ch-5', clientId: 'cl-1', date: J(-38), validiteJours: 30, statut: 'refuse', remisePct: 0, notes: '', lignes: lignesDevis5, factureId: null, dateAcceptation: null },
    { id: 'dv-6', numero: null, chantierId: 'ch-3', clientId: 'cl-3', date: J(-1), validiteJours: 30, statut: 'brouillon', remisePct: 0, notes: 'À compléter après la visite.', lignes: lignesDevis6, factureId: null, dateAcceptation: null },
  ];

  const factures = [
    { id: 'fa-1', numero: `FAC-${A}-0001`, devisId: 'dv-1', devisNumero: `DEV-${A}-0001`, chantierId: 'ch-4', clientId: 'cl-4', date: J(-50), dateEcheance: J(-20), remisePct: 0, notes: '', lignes: lignesDevis1, annulee: false, paiements: [{ id: 'pa-1', date: J(-25), montant: t1, mode: 'virement', reference: 'VIR-EX-001' }] },
    { id: 'fa-2', numero: `FAC-${A}-0002`, devisId: 'dv-2', devisNumero: `DEV-${A}-0002`, chantierId: 'ch-1', clientId: 'cl-1', date: J(-15), dateEcheance: J(-5), remisePct: 0, notes: '', lignes: lignesDevis2, annulee: false, paiements: [{ id: 'pa-2', date: J(-14), montant: Math.round(t2 / 2 * 100) / 100, mode: 'cheque', reference: 'CHQ-EX-001' }] },
  ];

  return {
    version: 1,
    compteurs: { [`chantier-${A}`]: 6, [`devis-${A}`]: 5, [`facture-${A}`]: 2, [`ot-${A}`]: 3 },
    clients,
    chantiers,
    devis,
    factures,
  };
}

module.exports = { seedDb };
