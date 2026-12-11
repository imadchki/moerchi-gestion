# MOERCHI Gestion — version 1

Application locale de gestion pour MOERCHI (travaux divers et maintenance, Casablanca) :
clients, chantiers, devis, ordres de travail, factures et encaissements.

Interface en français. Données d'exemple **fictives**. Aucune connexion internet, aucune dépendance à installer.

## Lancer l'application

Prérequis : Node.js 18 ou plus récent (testé avec Node 24).

```powershell
cd "C:\Users\hp\Desktop\Imad IA\moerchi-gestion"
npm start
```

Puis ouvrir <http://localhost:3000>. Le serveur n'écoute que sur `127.0.0.1` (accès depuis cette machine uniquement).

### Connexion par mot de passe (obligatoire en ligne)

L'accès est protégé dès que la variable `MOERCHI_MOT_DE_PASSE` est définie. Sans elle, l'app est ouverte (usage local uniquement).

```powershell
$env:MOERCHI_MOT_DE_PASSE = "choisir-un-mot-de-passe-long"
npm start
```

- Toute page et toute route `/api` renvoient vers la connexion sans cookie valide.
- Après 10 essais ratés depuis une même adresse, les essais sont bloqués 15 minutes.
- Les sessions durent 12 heures et sont perdues au redémarrage du serveur.
- En ligne, derrière HTTPS, définir aussi `MOERCHI_HTTPS=1` pour que le cookie ne circule que chiffré.
- Pas encore de bouton de déconnexion dans l'interface (l'API `POST /api/deconnexion` existe).

Tests de la logique métier :

```powershell
npm test
```

## Données

- Fichier : `data/db.json` (créé au premier lancement avec les données d'exemple).
- Pour repartir de zéro : arrêter le serveur, supprimer `data/db.json`, relancer. Ou utiliser « Réinitialiser » via l'API `POST /api/reinitialiser`.
- Sauvegarde : copier `data/db.json`. C'est le seul fichier à sauvegarder.

## Ce que couvre la version 1

| Écran | Contenu |
|---|---|
| Tableau de bord | Facturé TTC, encaissé, reste à encaisser, factures en retard, devis en attente, chantiers en cours, liste « À traiter » |
| Chantiers | Liste filtrable par statut, création, fiche détail, changement de statut, émission de l'OT |
| Clients | Liste, création, modification, suppression (refusée si le client a des chantiers) |
| Devis | Liste filtrable, lignes avec quantité, unité, prix HT, TVA (0, 7, 10, 14, 20 %), remise ; envoi, acceptation, refus, annulation, impression |
| Factures | Liste filtrable, création depuis un devis accepté, encaissements (virement, chèque, espèces, carte), suppression d'un encaissement (chèque rejeté), annulation, modification de l'échéance |

### Flux suivi (aligné sur le processus opérationnel MOERCHI)

Demande → Visite technique → Devis envoyé → Devis accepté → OT émis (en cours) → Réceptionné → Facturé → Soldé

- **Numérotation** : devis `DEV-AAAA-NNNN`, factures `FAC-AAAA-NNNN`, ordres de travail `OT-AAAA-NNNN`, chantiers `CH-AAAA-NNNN`. Un compteur ne revient jamais en arrière. Une facture annulée garde son numéro. Un brouillon de devis n'a pas de numéro : il est attribué à l'envoi. Cela évite les doublons et les trous observés dans les classeurs actuels (ex. numéro 520261 utilisé deux fois).
- **Acceptation** : un devis accepté fait passer le chantier à « Devis accepté ». L'OT ne peut être émis qu'après acceptation.
- **Facturation** : une facture ne peut être créée que depuis un devis accepté, sur un chantier en cours ou réceptionné. Un devis ne donne qu'une facture (voir limites).
- **Paiements** : un encaissement ne peut pas dépasser le reste à payer. Quand toutes les factures d'un chantier sont payées, le chantier passe à « Soldé ».

## Décisions prises sans validation (à confirmer)

1. Un devis = une facture. Pas d'acompte ni de facturation partielle pour l'instant.
2. La TVA se calcule par ligne, après remise.
3. Les échéances sont fixées à 30 jours après la date de facture.
4. Un devis accepté peut faire passer un chantier « Demande reçue » ou « Visite » directement à « Devis accepté ».
5. Pas d'authentification : l'application est destinée à un poste, sur réseau local uniquement.

## Ce qui n'est pas couvert (liste à traiter, par ordre de valeur)

**Indispensable avant usage réel**
- Génération de PDF pour devis et factures, aux en-têtes MOERCHI, avec ICE, IF, RC, patente et CNSS, et mentions légales. Aujourd'hui : impression du navigateur seulement.
- Facturation partielle : acomptes (ex. 50 % à la commande, comme sur le chantier LAM des classeurs) et solde. Il faut aussi les avoirs.
- Import des données existantes (`Suivi travaux et charges MOERCHI.xlsx`, grand livre des tiers) et contrôle des doublons de numéros déjà émis.
- Sauvegarde automatique et contrôle des accès (plusieurs utilisateurs, connexion).

**Utile dans les mois suivants**
- Fiche d'ordre de travail (OT) et fiche de demande client au format de l'entreprise, avec le planning des techniciens.
- Procès-verbal de réception (le PV de réception est aujourd'hui un document Word séparé).
- Achats et fournisseurs : consultation de 2 à 3 fournisseurs, bons de commande, paiement fournisseur après réception.
- Charges par chantier et marge réelle (la version 1 ne suit pas les charges).
- Relances de paiement et rapprochement avec le relevé bancaire.
- Contrats de maintenance récurrents et facility management (visites périodiques, rappels d'échéance).
- Saisie des demandes depuis le site moerchi.com (formulaire de contact) et WhatsApp.
- Export vers Sage (écritures ventes et achats) et suivi de la TVA.
- Personnel et sous-traitants (techniciens, effectifs, affectations).

**Technique**
- Pas de tests d'interface automatisés : seule la logique métier (calculs, statuts, dates) est testée.
- Le stockage est un fichier JSON : suffisant pour un poste, à remplacer par une base de données si plusieurs utilisateurs.
- L'émission de l'OT demande la date de début via une fenêtre `prompt` : à remplacer par un formulaire.

## Structure

```
moerchi-gestion/
├─ server.js          serveur HTTP local (interface + API)
├─ lib/logic.js       règles métier : totaux, statuts, dates
├─ lib/api.js         opérations de l'API (clients, chantiers, devis, factures, paiements)
├─ lib/store.js       stockage JSON et numérotation
├─ lib/seed.js        données d'exemple fictives
├─ public/            interface (index.html, app.js, styles.css)
├─ test/logic.test.js tests unitaires
└─ data/db.json       données (créé au lancement)
```
