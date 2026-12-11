'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/logic');

test('totaux sans remise : HT, TVA par taux, TTC', () => {
  const t = L.computeTotaux([
    { quantite: 2, prixUnitaire: 100, tva: 20 },
    { quantite: 1, prixUnitaire: 50, tva: 7 },
  ]);
  assert.equal(t.brutHT, 250);
  assert.equal(t.ht, 250);
  // 200 × 20 % = 40 ; 50 × 7 % = 3.5
  assert.equal(t.tva, 43.5);
  assert.equal(t.ttc, 293.5);
});

test('remise appliquée ligne par ligne avant TVA', () => {
  const t = L.computeTotaux([{ quantite: 1, prixUnitaire: 1000, tva: 20 }], 10);
  assert.equal(t.remise, 100);
  assert.equal(t.ht, 900);
  assert.equal(t.tva, 180);
  assert.equal(t.ttc, 1080);
});

test('remise hors bornes est ramenée entre 0 et 100 %', () => {
  assert.equal(L.computeTotaux([{ quantite: 1, prixUnitaire: 100, tva: 20 }], 150).ht, 0);
  assert.equal(L.computeTotaux([{ quantite: 1, prixUnitaire: 100, tva: 20 }], -5).ht, 100);
});

test('normaliserLignes refuse les lignes invalides', () => {
  assert.throws(() => L.normaliserLignes([]), L.ErreurValidation);
  assert.throws(() => L.normaliserLignes([{ designation: ' ', quantite: 1, prixUnitaire: 1, tva: 20 }]), /désignation/);
  assert.throws(() => L.normaliserLignes([{ designation: 'x', quantite: 0, prixUnitaire: 1, tva: 20 }]), /quantité/);
  assert.throws(() => L.normaliserLignes([{ designation: 'x', quantite: 1, prixUnitaire: -1, tva: 20 }]), /négatif/);
  assert.throws(() => L.normaliserLignes([{ designation: 'x', quantite: 1, prixUnitaire: 1, tva: 18 }]), /TVA/);
});

test('normaliserLignes convertit les chaînes saisies en nombres', () => {
  const [l] = L.normaliserLignes([{ designation: ' Pose ', unite: 'u', quantite: '3', prixUnitaire: '12.5', tva: '20' }]);
  assert.deepEqual(l, { designation: 'Pose', unite: 'u', quantite: 3, prixUnitaire: 12.5, tva: 20 });
});

test('statut de facture : émise, partiellement payée, payée, annulée', () => {
  const base = { lignes: [{ quantite: 1, prixUnitaire: 1000, tva: 20 }], remisePct: 0, paiements: [], annulee: false };
  assert.equal(L.statutFacture(base), 'emise');
  assert.equal(L.statutFacture({ ...base, paiements: [{ montant: 600 }] }), 'partiellement_payee');
  assert.equal(L.statutFacture({ ...base, paiements: [{ montant: 1200 }] }), 'payee');
  assert.equal(L.statutFacture({ ...base, annulee: true }), 'annulee');
});

test('facture en retard seulement si non payée et échéance dépassée', () => {
  const f = { lignes: [{ quantite: 1, prixUnitaire: 100, tva: 0 }], remisePct: 0, paiements: [], annulee: false, dateEcheance: '2026-01-10' };
  assert.equal(L.estEnRetard(f, '2026-01-11'), true);
  assert.equal(L.estEnRetard(f, '2026-01-10'), false);
  assert.equal(L.estEnRetard({ ...f, paiements: [{ montant: 100 }] }, '2026-02-01'), false);
});

test('ajouterJours gère le changement d\'année', () => {
  assert.equal(L.ajouterJours('2026-12-31', 1), '2027-01-01');
  assert.equal(L.ajouterJours('2026-02-28', 1), '2026-03-01');
});

test('estDateValide', () => {
  assert.equal(L.estDateValide('2026-11-24'), true);
  assert.equal(L.estDateValide('24/11/2026'), false);
  assert.equal(L.estDateValide('2026-13-45'), false);
});
