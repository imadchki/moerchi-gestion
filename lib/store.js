'use strict';
// Stockage local : un fichier JSON (data/db.json). Écriture atomique (fichier temporaire puis renommage).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { seedDb } = require('./seed');
const { aujourdhui } = require('./logic');

const DATA_DIR = process.env.MOERCHI_DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let db = null;

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function load() {
  if (!fs.existsSync(DB_FILE)) {
    db = seedDb();
    save();
  } else {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  }
  return db;
}

function get() {
  if (!db) load();
  return db;
}

// Numérotation sans trou ni réutilisation : le compteur ne redescend jamais, même si un document est annulé.
// kind : 'devis' | 'facture' | 'ot' | 'chantier' ; prefix : 'DEV' | 'FAC' | 'OT' | 'CH'
function nextNumero(kind, prefix) {
  const annee = new Date().getFullYear();
  const cle = `${kind}-${annee}`;
  const d = get();
  d.compteurs[cle] = (d.compteurs[cle] || 0) + 1;
  return `${prefix}-${annee}-${String(d.compteurs[cle]).padStart(4, '0')}`;
}

function uid() {
  return crypto.randomUUID();
}

function reset() {
  db = seedDb();
  save();
}

module.exports = { get, save, load, nextNumero, uid, reset, aujourdhui, DB_FILE };
