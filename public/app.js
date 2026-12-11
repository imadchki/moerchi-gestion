(() => {
  'use strict';

  const vue = document.getElementById('vue');
  const modal = document.getElementById('modal');
  const modalTitre = document.getElementById('modal-titre');
  const modalCorps = document.getElementById('modal-corps');
  const toastEl = document.getElementById('toast');

  let meta = null;
  const filtres = { chantiers: '', devis: '', factures: '' };

  // ---------- Utilitaires ----------

  const fmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => `${fmt.format(Number(n) || 0)} MAD`;
  const dateFr = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const vide = (v) => v === undefined || v === null || v === '';

  async function api(methode, url, corps) {
    const r = await fetch('/api' + url, {
      method: methode,
      headers: { 'Content-Type': 'application/json' },
      body: corps ? JSON.stringify(corps) : undefined,
    });
    if (r.status === 401) {
      location.replace('/connexion.html');
      throw new Error('Connexion requise.');
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.erreur || 'Une erreur est survenue.');
    return data;
  }

  function toast(message, type = 'ok') {
    toastEl.textContent = message;
    toastEl.className = `toast ${type}`;
    toastEl.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { toastEl.hidden = true; }, 3500);
  }

  function badgeChantier(s) {
    const classe = { en_cours: 'bleu', reception: 'orange', solde: 'vert', facture: 'vert', annule: 'rouge', demande: 'orange' }[s] || '';
    return `<span class="badge ${classe}">${esc(meta.STATUTS_CHANTIER[s].label)}</span>`;
  }
  function badgeDevis(s) {
    const classe = { accepte: 'vert', refuse: 'rouge', annule: 'rouge', envoye: 'bleu' }[s] || '';
    return `<span class="badge ${classe}">${esc(meta.STATUTS_DEVIS[s].label)}</span>`;
  }
  function badgeFacture(s) {
    const classe = { payee: 'vert', partiellement_payee: 'orange', annulee: 'rouge', emise: 'bleu' }[s] || '';
    return `<span class="badge ${classe}">${esc(meta.STATUTS_FACTURE[s].label)}</span>`;
  }

  function optionsSelect(objet, valeur) {
    return Object.entries(objet).map(([k, v]) => {
      const libelle = typeof v === 'string' ? v : v.label;
      return `<option value="${esc(k)}" ${k === valeur ? 'selected' : ''}>${esc(libelle)}</option>`;
    }).join('');
  }

  function ouvrirModal(titre, html) {
    modalTitre.textContent = titre;
    modalCorps.innerHTML = html;
    modal.hidden = false;
    const premier = modalCorps.querySelector('input, select, textarea');
    if (premier) premier.focus();
  }
  function fermerModal() {
    modal.hidden = true;
    modalCorps.innerHTML = '';
  }

  // ---------- Pages ----------

  function kpi(label, valeur, classe = '', sous = '') {
    return `<div class="kpi ${classe}"><div class="kpi-label">${label}</div><div class="kpi-valeur">${valeur}</div>${sous ? `<div class="kpi-sous">${sous}</div>` : ''}</div>`;
  }

  async function pageTableau() {
    const t = await api('GET', '/tableau-de-bord');
    const items = [];
    for (const c of t.demandesATraiter) {
      items.push(`<li><a href="#/chantiers/${c.id}">${esc(c.reference)} · ${esc(c.titre)}</a><span class="badge">${esc(c.clientNom)} · ${esc(c.statutLabel)}</span></li>`);
    }
    for (const dv of t.devisAFacturer) {
      items.push(`<li><a href="#/devis/${dv.id}">Devis ${esc(dv.numero)} accepté, à facturer</a><span class="gris">${money(dv.totaux.ttc)}</span></li>`);
    }
    for (const f of t.facturesEnRetard) {
      items.push(`<li><a href="#/factures/${f.id}">Facture ${esc(f.numero)} en retard (échéance ${dateFr(f.dateEcheance)})</a><span class="alerte-texte">${money(f.reste)} dû</span></li>`);
    }
    for (const dv of t.devisEnAttente.liste) {
      items.push(`<li><a href="#/devis/${dv.id}">Devis ${esc(dv.numero)} en attente de réponse · ${esc(dv.clientNom)}</a><span class="gris">${money(dv.totaux.ttc)}</span></li>`);
    }
    const parStatut = Object.entries(meta.STATUTS_CHANTIER)
      .filter(([k]) => t.parStatut[k] > 0)
      .map(([k, v]) => `<tr><td>${esc(v.label)}</td><td class="total">${t.parStatut[k]}</td></tr>`).join('');

    return `
      <div class="barre"><h1>Tableau de bord</h1><span class="gris">Au ${dateFr(t.date)}</span></div>
      <section class="kpis">
        ${kpi('Facturé (TTC)', money(t.ca), '', 'Factures non annulées')}
        ${kpi('Encaissé', money(t.encaisse))}
        ${kpi('Reste à encaisser', money(t.reste), t.reste > 0.005 ? 'alerte' : '')}
        ${kpi('Factures en retard', t.facturesEnRetard.length, t.facturesEnRetard.length ? 'alerte' : '', money(t.montantEnRetard))}
        ${kpi('Devis en attente', t.devisEnAttente.nombre, '', money(t.devisEnAttente.montant))}
        ${kpi('Chantiers en cours', t.chantiersEnCours)}
      </section>
      <div class="deux-colonnes">
        <section class="carte">
          <h2>À traiter</h2>
          ${items.length ? `<ul class="liste-a-traiter">${items.join('')}</ul>` : '<p class="vide">Rien à traiter.</p>'}
        </section>
        <section class="carte">
          <h2>Chantiers par statut</h2>
          <table class="table-carte"><tbody>${parStatut || '<tr><td class="vide">Aucun chantier.</td></tr>'}</tbody></table>
        </section>
      </div>`;
  }

  async function pageChantiers() {
    const liste = await api('GET', `/chantiers${filtres.chantiers ? `?statut=${filtres.chantiers}` : ''}`);
    const lignes = liste.map((c) => `
      <tr class="cliquable" data-lien="#/chantiers/${c.id}">
        <td class="nb">${esc(c.reference)}</td>
        <td><strong>${esc(c.titre)}</strong><div class="a-part">${esc(meta.NATURES[c.nature])}</div></td>
        <td>${esc(c.clientNom)}</td>
        <td>${esc(meta.URGENCES[c.urgence])}</td>
        <td>${badgeChantier(c.statut)}</td>
        <td class="nb">${dateFr(c.dateDemande)}</td>
      </tr>`).join('');
    return `
      <div class="barre">
        <h1>Chantiers</h1>
        <label class="filtre">Statut
          <select data-change="filtre" data-liste="chantiers">
            <option value="">Tous</option>${optionsSelect(Object.fromEntries(Object.entries(meta.STATUTS_CHANTIER).map(([k, v]) => [k, v.label])), filtres.chantiers)}
          </select>
        </label>
        <button class="btn btn-principal" data-action="nouveau-chantier">Nouveau chantier</button>
      </div>
      <table class="table-carte">
        <thead><tr><th>Réf.</th><th>Chantier</th><th>Client</th><th>Urgence</th><th>Statut</th><th>Demande</th></tr></thead>
        <tbody>${lignes || '<tr><td colspan="6" class="vide">Aucun chantier.</td></tr>'}</tbody>
      </table>`;
  }

  async function pageChantier(id) {
    const c = await api('GET', `/chantiers/${id}`);
    const transitions = c.transitions.filter((s) => s !== 'en_cours');
    const boutonsStatut = transitions.map((s) => {
      const classe = s === 'annule' ? 'btn btn-danger btn-petit' : 'btn btn-petit';
      return `<button class="${classe}" data-action="statut-chantier" data-id="${c.id}" data-statut="${s}">${esc(meta.STATUTS_CHANTIER[s].label)}</button>`;
    }).join('');
    const peutDevis = !['annule', 'solde'].includes(c.statut);

    const devisLignes = c.devis.map((dv) => `
      <tr class="cliquable" data-lien="#/devis/${dv.id}">
        <td class="nb">${dv.numero ? esc(dv.numero) : '<span class="gris">Brouillon</span>'}</td>
        <td class="nb">${dateFr(dv.date)}</td>
        <td>${badgeDevis(dv.statut)}</td>
        <td class="total">${money(dv.totaux.ttc)}</td>
      </tr>`).join('');
    const facturesLignes = c.factures.map((f) => `
      <tr class="cliquable" data-lien="#/factures/${f.id}">
        <td class="nb">${esc(f.numero)}</td>
        <td class="nb">${dateFr(f.date)}</td>
        <td>${badgeFacture(f.statut)}</td>
        <td class="total">${money(f.totaux.ttc)}</td>
        <td class="total">${money(f.reste)}</td>
      </tr>`).join('');

    return `
      <div class="barre">
        <h1>${esc(c.titre)}</h1>
        <button class="btn" data-action="modifier-chantier" data-id="${c.id}">Modifier</button>
      </div>
      <div class="deux-colonnes">
        <section class="carte">
          <h2>Informations</h2>
          <dl class="grille-info">
            <dt>Référence</dt><dd class="nb">${esc(c.reference)}</dd>
            <dt>Client</dt><dd><a href="#/clients" data-lien-client="1">${esc(c.clientNom)}</a></dd>
            <dt>Nature</dt><dd>${esc(meta.NATURES[c.nature])}</dd>
            <dt>Urgence</dt><dd>${esc(meta.URGENCES[c.urgence])}</dd>
            <dt>Site</dt><dd>${esc(c.site) || '—'}</dd>
            <dt>Contact sur site</dt><dd>${esc(c.contactSite) || '—'} ${c.telephoneSite ? `· ${esc(c.telephoneSite)}` : ''}</dd>
            <dt>Date de demande</dt><dd>${dateFr(c.dateDemande)}</dd>
            <dt>Début / fin</dt><dd>${dateFr(c.dateDebut)} → ${dateFr(c.dateFin)}</dd>
            <dt>Ordre de travail</dt><dd class="nb">${c.numeroOT ? esc(c.numeroOT) : '—'}</dd>
            <dt>Description</dt><dd>${esc(c.description).replace(/\n/g, '<br>') || '—'}</dd>
          </dl>
        </section>
        <section class="carte">
          <h2>Statut : ${badgeChantier(c.statut)}</h2>
          <div class="actions">
            ${c.statut === 'valide' ? '<button class="btn btn-principal btn-petit" data-action="emettre-ot" data-id="' + c.id + '">Émettre l\'OT et démarrer</button>' : ''}
            ${boutonsStatut}
          </div>
          <p class="a-part" style="margin-top:14px">Le passage au statut « Facturé » et « Soldé » se fait automatiquement avec la facturation et les encaissements.</p>
        </section>
      </div>

      <section class="carte">
        <div class="barre" style="margin-bottom:8px">
          <h2 style="margin:0;margin-right:auto">Devis</h2>
          ${peutDevis ? `<button class="btn btn-petit btn-principal" data-action="nouveau-devis" data-id="${c.id}">Nouveau devis</button>` : ''}
        </div>
        <table>
          <thead><tr><th>N°</th><th>Date</th><th>Statut</th><th class="total">Total TTC</th></tr></thead>
          <tbody>${devisLignes || '<tr><td colspan="4" class="vide">Aucun devis.</td></tr>'}</tbody>
        </table>
      </section>

      <section class="carte">
        <h2>Factures</h2>
        <table>
          <thead><tr><th>N°</th><th>Date</th><th>Statut</th><th class="total">Total TTC</th><th class="total">Reste</th></tr></thead>
          <tbody>${facturesLignes || '<tr><td colspan="5" class="vide">Aucune facture.</td></tr>'}</tbody>
        </table>
      </section>`;
  }

  async function pageClients() {
    const liste = await api('GET', '/clients');
    const lignes = liste.map((c) => `
      <tr>
        <td><strong>${esc(c.nom)}</strong><div class="a-part">${esc(meta.TYPES_CLIENT[c.type])}</div></td>
        <td>${esc(c.contact)}</td>
        <td class="nb">${esc(c.telephone)}</td>
        <td>${esc(c.email)}</td>
        <td>${esc(c.ville)}</td>
        <td class="total">${c.nbChantiers}</td>
        <td class="droite actions" style="justify-content:flex-end">
          <button class="btn btn-petit" data-action="modifier-client" data-id="${c.id}">Modifier</button>
          <button class="btn btn-petit btn-danger" data-action="supprimer-client" data-id="${c.id}">Supprimer</button>
        </td>
      </tr>`).join('');
    return `
      <div class="barre">
        <h1>Clients</h1>
        <button class="btn btn-principal" data-action="nouveau-client">Nouveau client</button>
      </div>
      <table class="table-carte">
        <thead><tr><th>Client</th><th>Contact</th><th>Téléphone</th><th>E-mail</th><th>Ville</th><th class="total">Chantiers</th><th></th></tr></thead>
        <tbody>${lignes || '<tr><td colspan="7" class="vide">Aucun client.</td></tr>'}</tbody>
      </table>`;
  }

  async function pageDevisListe() {
    const liste = await api('GET', `/devis${filtres.devis ? `?statut=${filtres.devis}` : ''}`);
    const lignes = liste.map((dv) => `
      <tr class="cliquable" data-lien="#/devis/${dv.id}">
        <td class="nb">${dv.numero ? esc(dv.numero) : '<span class="gris">Brouillon</span>'}</td>
        <td class="nb">${dateFr(dv.date)}</td>
        <td>${esc(dv.clientNom)}<div class="a-part">${esc(dv.chantierTitre)}</div></td>
        <td>${badgeDevis(dv.statut)}</td>
        <td class="total">${money(dv.totaux.ttc)}</td>
      </tr>`).join('');
    return `
      <div class="barre">
        <h1>Devis</h1>
        <label class="filtre">Statut
          <select data-change="filtre" data-liste="devis">
            <option value="">Tous</option>${optionsSelect(Object.fromEntries(Object.entries(meta.STATUTS_DEVIS).map(([k, v]) => [k, v.label])), filtres.devis)}
          </select>
        </label>
        <span class="gris">Un devis se crée depuis la fiche d'un chantier.</span>
      </div>
      <table class="table-carte">
        <thead><tr><th>N°</th><th>Date</th><th>Client / chantier</th><th>Statut</th><th class="total">Total TTC</th></tr></thead>
        <tbody>${lignes || '<tr><td colspan="5" class="vide">Aucun devis.</td></tr>'}</tbody>
      </table>`;
  }

  function tableauTotaux(t) {
    return `
      <tr><td>Montant brut HT</td><td class="total nb">${money(t.brutHT)}</td></tr>
      ${t.remise > 0 ? `<tr><td>Remise (${t.remisePct} %)</td><td class="total nb">- ${money(t.remise)}</td></tr>` : ''}
      <tr><td>Total HT</td><td class="total nb">${money(t.ht)}</td></tr>
      <tr><td>TVA</td><td class="total nb">${money(t.tva)}</td></tr>
      <tr class="total-ligne"><td>Total TTC</td><td class="total nb">${money(t.ttc)}</td></tr>`;
  }

  function tableLignes(lignes) {
    return `
      <table>
        <thead><tr><th>Désignation</th><th>Unité</th><th class="total">Qté</th><th class="total">P.U. HT</th><th class="total">TVA</th><th class="total">Montant HT</th></tr></thead>
        <tbody>${lignes.map((l) => `
          <tr>
            <td>${esc(l.designation)}</td>
            <td>${esc(l.unite)}</td>
            <td class="total nb">${fmt.format(l.quantite)}</td>
            <td class="total nb">${fmt.format(l.prixUnitaire)}</td>
            <td class="total nb">${l.tva} %</td>
            <td class="total nb">${fmt.format(Math.round(l.quantite * l.prixUnitaire * 100) / 100)}</td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  }

  async function pageDevis(id) {
    const dv = await api('GET', `/devis/${id}`);
    let actions = '';
    if (dv.statut === 'brouillon') {
      actions += `<button class="btn btn-principal btn-petit" data-action="modifier-devis" data-id="${dv.id}">Modifier</button>
        <button class="btn btn-petit" data-action="statut-devis" data-id="${dv.id}" data-statut="envoye">Marquer envoyé</button>
        <button class="btn btn-petit btn-danger" data-action="supprimer-devis" data-id="${dv.id}">Supprimer le brouillon</button>`;
    }
    if (dv.statut === 'envoye') {
      actions += `<button class="btn btn-principal btn-petit" data-action="statut-devis" data-id="${dv.id}" data-statut="accepte">Accepté par le client</button>
        <button class="btn btn-petit" data-action="statut-devis" data-id="${dv.id}" data-statut="refuse">Refusé</button>`;
    }
    if (dv.statut === 'accepte' && !dv.factureId) {
      actions += `<button class="btn btn-principal btn-petit" data-action="facturer-devis" data-id="${dv.id}">Créer la facture</button>`;
    }
    if (dv.factureId) {
      actions += `<a class="btn btn-petit" href="#/factures/${dv.factureId}">Voir la facture ${esc(dv.factureNumero)}</a>`;
    }
    if (['brouillon', 'envoye', 'accepte'].includes(dv.statut) && !dv.factureId) {
      actions += `<button class="btn btn-petit btn-danger" data-action="statut-devis" data-id="${dv.id}" data-statut="annule">Annuler</button>`;
    }
    return `
      <div class="barre no-print">
        <h1>Devis ${dv.numero ? esc(dv.numero) : '(brouillon, sans numéro)'}</h1>
        ${badgeDevis(dv.statut)}
      </div>
      <div class="actions no-print" style="margin-bottom:16px">
        ${actions}
        <button class="btn btn-petit" data-action="imprimer">Imprimer</button>
      </div>
      <section class="carte">
        <div class="deux-colonnes">
          <dl class="grille-info">
            <dt>Client</dt><dd>${esc(dv.clientNom)}</dd>
            <dt>Chantier</dt><dd><a href="#/chantiers/${dv.chantierId}">${esc(dv.chantierTitre)}</a></dd>
          </dl>
          <dl class="grille-info">
            <dt>Date</dt><dd>${dateFr(dv.date)}</dd>
            <dt>Validité</dt><dd>${dv.validiteJours} jours</dd>
            <dt>Accepté le</dt><dd>${dateFr(dv.dateAcceptation)}</dd>
          </dl>
        </div>
        <div style="margin-top:16px">${tableLignes(dv.lignes)}</div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px">
          <table style="width:360px">${tableauTotaux(dv.totaux)}</table>
        </div>
        ${dv.notes ? `<p><strong>Notes :</strong> ${esc(dv.notes)}</p>` : ''}
      </section>`;
  }

  async function pageFactures() {
    const liste = await api('GET', `/factures${filtres.factures ? `?statut=${filtres.factures}` : ''}`);
    const lignes = liste.map((f) => `
      <tr class="cliquable" data-lien="#/factures/${f.id}">
        <td class="nb">${esc(f.numero)}</td>
        <td class="nb">${dateFr(f.date)}</td>
        <td>${esc(f.clientNom)}<div class="a-part">${esc(f.chantierTitre)}</div></td>
        <td class="nb ${f.enRetard ? 'alerte-texte' : ''}">${dateFr(f.dateEcheance)}${f.enRetard ? ' (en retard)' : ''}</td>
        <td>${badgeFacture(f.statut)}</td>
        <td class="total">${money(f.totaux.ttc)}</td>
        <td class="total">${money(f.reste)}</td>
      </tr>`).join('');
    return `
      <div class="barre">
        <h1>Factures</h1>
        <label class="filtre">Statut
          <select data-change="filtre" data-liste="factures">
            <option value="">Toutes</option>${optionsSelect(meta.STATUTS_FACTURE, filtres.factures)}
          </select>
        </label>
        <span class="gris">Une facture se crée depuis un devis accepté.</span>
      </div>
      <table class="table-carte">
        <thead><tr><th>N°</th><th>Date</th><th>Client / chantier</th><th>Échéance</th><th>Statut</th><th class="total">Total TTC</th><th class="total">Reste</th></tr></thead>
        <tbody>${lignes || '<tr><td colspan="7" class="vide">Aucune facture.</td></tr>'}</tbody>
      </table>`;
  }

  async function pageFacture(id) {
    const f = await api('GET', `/factures/${id}`);
    const paiements = f.paiements.map((p) => `
      <tr>
        <td class="nb">${dateFr(p.date)}</td>
        <td>${esc(meta.MODES_PAIEMENT[p.mode] || p.mode)}</td>
        <td>${esc(p.reference)}</td>
        <td class="total">${money(p.montant)}</td>
        <td class="droite no-print">${f.annulee ? '' : `<button class="btn btn-petit btn-danger" data-action="supprimer-paiement" data-id="${f.id}" data-paiement="${p.id}">Supprimer</button>`}</td>
      </tr>`).join('');
    const peutAnnuler = !f.annulee && f.paiements.length === 0;
    return `
      <div class="barre no-print">
        <h1>Facture ${esc(f.numero)}</h1>
        ${badgeFacture(f.statut)}
      </div>
      <div class="actions no-print" style="margin-bottom:16px">
        ${f.annulee ? '' : `<button class="btn btn-petit" data-action="modifier-facture" data-id="${f.id}">Modifier l'échéance</button>`}
        ${peutAnnuler ? `<button class="btn btn-petit btn-danger" data-action="annuler-facture" data-id="${f.id}">Annuler la facture</button>` : ''}
        <button class="btn btn-petit" data-action="imprimer">Imprimer</button>
      </div>
      <section class="carte">
        <div class="deux-colonnes">
          <dl class="grille-info">
            <dt>Client</dt><dd>${esc(f.clientNom)}</dd>
            <dt>Chantier</dt><dd><a href="#/chantiers/${f.chantierId}">${esc(f.chantierTitre)}</a></dd>
            <dt>Devis d'origine</dt><dd>${f.devisNumero ? esc(f.devisNumero) : '—'}</dd>
          </dl>
          <dl class="grille-info">
            <dt>Date</dt><dd>${dateFr(f.date)}</dd>
            <dt>Échéance</dt><dd class="${f.enRetard ? 'alerte-texte' : ''}">${dateFr(f.dateEcheance)}${f.enRetard ? ' · en retard' : ''}</dd>
          </dl>
        </div>
        <div style="margin-top:16px">${tableLignes(f.lignes)}</div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px">
          <table style="width:360px">${tableauTotaux(f.totaux)}
            <tr><td>Encaissé</td><td class="total nb">${money(f.paye)}</td></tr>
            <tr class="total-ligne"><td>Reste à payer</td><td class="total nb">${money(f.reste)}</td></tr>
          </table>
        </div>
        ${f.notes ? `<p><strong>Notes :</strong> ${esc(f.notes)}</p>` : ''}
      </section>

      <section class="carte">
        <h2>Encaissements</h2>
        <table>
          <thead><tr><th>Date</th><th>Mode</th><th>Référence</th><th class="total">Montant</th><th class="no-print"></th></tr></thead>
          <tbody>${paiements || '<tr><td colspan="5" class="vide">Aucun encaissement.</td></tr>'}</tbody>
        </table>
        ${!f.annulee && f.reste > 0.005 ? `
        <form data-form="paiement" data-facture-id="${f.id}" class="no-print" style="margin-top:14px">
          <div class="champs">
            <label>Date<input type="date" name="date" value="${meta.AUJOURDHUI}" required></label>
            <label>Montant (MAD)<input type="number" name="montant" step="0.01" min="0.01" max="${f.reste}" value="${f.reste}" required></label>
            <label>Mode<select name="mode">${optionsSelect(meta.MODES_PAIEMENT, 'virement')}</select></label>
            <label>Référence (n° de chèque, virement…)<input name="reference"></label>
          </div>
          <div class="actions"><button class="btn btn-principal" type="submit">Enregistrer l'encaissement</button></div>
        </form>` : ''}
        ${f.annulee ? '<p class="alerte-texte">Facture annulée : elle reste dans le registre avec son numéro.</p>' : ''}
      </section>`;
  }

  // ---------- Formulaires ----------

  function formClient(c = {}) {
    return `
      <form data-form="client" data-id="${esc(c.id || '')}">
        <div class="champs">
          <label class="pleine">Nom *<input name="nom" value="${esc(c.nom)}" required></label>
          <label>Type<select name="type">${optionsSelect(meta.TYPES_CLIENT, c.type || 'entreprise')}</select></label>
          <label>Identifiant commun d'entreprise (ICE)<input name="ice" value="${esc(c.ice)}"></label>
          <label>Personne de contact<input name="contact" value="${esc(c.contact)}"></label>
          <label>Téléphone<input name="telephone" value="${esc(c.telephone)}"></label>
          <label>E-mail<input type="email" name="email" value="${esc(c.email)}"></label>
          <label>Ville<input name="ville" value="${esc(c.ville)}"></label>
          <label>Adresse<input name="adresse" value="${esc(c.adresse)}"></label>
          <label class="pleine">Notes<textarea name="notes">${esc(c.notes)}</textarea></label>
        </div>
        <div class="modal-pied"><button type="button" class="btn" data-action="fermer-modal">Annuler</button><button class="btn btn-principal" type="submit">Enregistrer</button></div>
      </form>`;
  }

  async function formChantier(c = null) {
    const clients = await api('GET', '/clients');
    const v = c || {};
    return `
      <form data-form="chantier" data-id="${esc(v.id || '')}">
        <div class="champs">
          <label class="pleine">Client *<select name="clientId" required ${v.id ? 'disabled' : ''}>
            ${clients.map((cl) => `<option value="${cl.id}" ${cl.id === v.clientId ? 'selected' : ''}>${esc(cl.nom)}</option>`).join('')}
          </select></label>
          <label class="pleine">Intitulé du chantier *<input name="titre" value="${esc(v.titre)}" required></label>
          <label>Nature des travaux<select name="nature">${optionsSelect(meta.NATURES, v.nature || 'travaux')}</select></label>
          <label>Urgence<select name="urgence">${optionsSelect(meta.URGENCES, v.urgence || 'normale')}</select></label>
          <label>Site d'intervention<input name="site" value="${esc(v.site)}"></label>
          <label>Date de la demande<input type="date" name="dateDemande" value="${v.dateDemande || meta.AUJOURDHUI}"></label>
          <label>Contact sur site<input name="contactSite" value="${esc(v.contactSite)}"></label>
          <label>Téléphone sur site<input name="telephoneSite" value="${esc(v.telephoneSite)}"></label>
          <label class="pleine">Description de la demande<textarea name="description">${esc(v.description)}</textarea></label>
        </div>
        <div class="modal-pied"><button type="button" class="btn" data-action="fermer-modal">Annuler</button><button class="btn btn-principal" type="submit">Enregistrer</button></div>
      </form>`;
  }

  function ligneHtml(l = { designation: '', unite: '', quantite: 1, prixUnitaire: 0, tva: 20 }) {
    return `
      <tr class="ligne">
        <td><input name="designation" value="${esc(l.designation)}" placeholder="Ex. : Vidange groupe électrogène" required></td>
        <td><input name="unite" value="${esc(l.unite)}" size="6" placeholder="u, ml, forfait"></td>
        <td><input name="quantite" type="number" step="any" min="0" value="${l.quantite}" required></td>
        <td><input name="prixUnitaire" type="number" step="0.01" min="0" value="${l.prixUnitaire}" required></td>
        <td><select name="tva">${meta.TVA_TAUX.map((t) => `<option value="${t}" ${Number(t) === Number(l.tva) ? 'selected' : ''}>${t} %</option>`).join('')}</select></td>
        <td><button type="button" class="btn-icone" data-action="supprimer-ligne" title="Supprimer la ligne" aria-label="Supprimer la ligne">×</button></td>
      </tr>`;
  }

  function formDevis(chantierId, dv = null) {
    const v = dv || { validiteJours: 30, remisePct: 0, lignes: [] };
    const lignes = v.lignes.length ? v.lignes : [undefined];
    return `
      <form data-form="devis" data-chantier-id="${chantierId || ''}" data-id="${dv ? dv.id : ''}">
        <div class="champs">
          <label>Date du devis<input type="date" name="date" value="${dv ? dv.date : meta.AUJOURDHUI}"></label>
          <label>Validité (jours)<input type="number" name="validiteJours" min="1" value="${v.validiteJours}"></label>
          <label>Remise (%)<input type="number" name="remisePct" min="0" max="100" step="0.5" value="${v.remisePct}"></label>
          <label>Notes (conditions de paiement, délai…)<input name="notes" value="${esc(v.notes)}"></label>
        </div>
        <div class="lignes-entete"><strong>Lignes du devis</strong><button type="button" class="btn btn-petit" data-action="ajouter-ligne">+ Ajouter une ligne</button></div>
        <table class="lignes">
          <thead><tr><th>Désignation</th><th>Unité</th><th>Qté</th><th>P.U. HT (MAD)</th><th>TVA</th><th></th></tr></thead>
          <tbody id="lignes-devis">${lignes.map((l) => ligneHtml(l)).join('')}</tbody>
        </table>
        <p class="a-part">Les totaux (HT, TVA, TTC) sont calculés à l'enregistrement. Un devis brouillon n'a pas de numéro : il est attribué à l'envoi.</p>
        <div class="modal-pied"><button type="button" class="btn" data-action="fermer-modal">Annuler</button><button class="btn btn-principal" type="submit">Enregistrer le brouillon</button></div>
      </form>`;
  }

  function formEcheance(f) {
    return `
      <form data-form="facture-edit" data-id="${f.id}">
        <label>Date d'échéance<input type="date" name="dateEcheance" value="${f.dateEcheance}" required></label>
        <label>Notes<textarea name="notes">${esc(f.notes)}</textarea></label>
        <div class="modal-pied"><button type="button" class="btn" data-action="fermer-modal">Annuler</button><button class="btn btn-principal" type="submit">Enregistrer</button></div>
      </form>`;
  }

  // ---------- Lecture des formulaires ----------

  function lireLignes(form) {
    return [...form.querySelectorAll('#lignes-devis tr.ligne')].map((tr) => ({
      designation: tr.querySelector('[name=designation]').value,
      unite: tr.querySelector('[name=unite]').value,
      quantite: tr.querySelector('[name=quantite]').value,
      prixUnitaire: tr.querySelector('[name=prixUnitaire]').value,
      tva: tr.querySelector('[name=tva]').value,
    }));
  }

  function donnees(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  // ---------- Routage ----------

  async function rendre() {
    if (!meta) meta = await api('GET', '/meta');
    const [section, id] = location.hash.replace(/^#\/?/, '').split('/');
    document.querySelectorAll('#nav a').forEach((a) => {
      a.classList.toggle('actif', a.dataset.nav === (section || 'tableau-de-bord') || (section === 'chantiers' && a.dataset.nav === 'chantiers'));
    });
    vue.innerHTML = '<p class="chargement">Chargement…</p>';
    try {
      let html;
      if (section === 'chantiers') html = id ? await pageChantier(id) : await pageChantiers();
      else if (section === 'clients') html = await pageClients();
      else if (section === 'devis') html = id ? await pageDevis(id) : await pageDevisListe();
      else if (section === 'factures') html = id ? await pageFacture(id) : await pageFactures();
      else html = await pageTableau();
      vue.innerHTML = html;
      window.scrollTo(0, 0);
    } catch (err) {
      vue.innerHTML = `<section class="carte"><h2>Erreur</h2><p class="alerte-texte">${esc(err.message)}</p><a href="#/tableau-de-bord">Retour au tableau de bord</a></section>`;
    }
  }

  // ---------- Actions (clics) ----------

  async function executer(fn, messageOk) {
    try {
      await fn();
      if (messageOk) toast(messageOk, 'ok');
      await rendre();
    } catch (err) {
      toast(err.message, 'erreur');
    }
  }

  const actions = {
    'fermer-modal': () => fermerModal(),
    imprimer: () => window.print(),

    'nouveau-client': () => ouvrirModal('Nouveau client', formClient()),
    'modifier-client': async (b) => {
      const liste = await api('GET', '/clients');
      ouvrirModal('Modifier le client', formClient(liste.find((c) => c.id === b.dataset.id)));
    },
    'supprimer-client': (b) => {
      if (!confirm('Supprimer ce client ? Cette action est définitive.')) return;
      executer(() => api('DELETE', `/clients/${b.dataset.id}`), 'Client supprimé.');
    },

    'nouveau-chantier': async () => ouvrirModal('Nouveau chantier', await formChantier()),
    'modifier-chantier': async (b) => {
      const c = await api('GET', `/chantiers/${b.dataset.id}`);
      ouvrirModal('Modifier le chantier', await formChantier(c));
    },
    'statut-chantier': (b) => {
      const label = meta.STATUTS_CHANTIER[b.dataset.statut].label;
      if (b.dataset.statut === 'annule' && !confirm('Annuler ce chantier ?')) return;
      executer(() => api('POST', `/chantiers/${b.dataset.id}/statut`, { statut: b.dataset.statut }), `Statut : ${label}.`);
    },
    'emettre-ot': (b) => {
      const date = prompt("Date de début d'intervention (AAAA-MM-JJ) :", meta.AUJOURDHUI);
      if (!date) return;
      executer(() => api('POST', `/chantiers/${b.dataset.id}/ot`, { dateDebut: date }), 'Ordre de travail émis.');
    },

    'nouveau-devis': (b) => ouvrirModal('Nouveau devis (brouillon)', formDevis(b.dataset.id)),
    'modifier-devis': async (b) => {
      const dv = await api('GET', `/devis/${b.dataset.id}`);
      ouvrirModal(`Modifier le brouillon`, formDevis(dv.chantierId, dv));
    },
    'ajouter-ligne': () => {
      document.getElementById('lignes-devis').insertAdjacentHTML('beforeend', ligneHtml());
    },
    'supprimer-ligne': (b) => {
      const tbody = document.getElementById('lignes-devis');
      if (tbody.querySelectorAll('tr.ligne').length <= 1) return toast('Un devis doit avoir au moins une ligne.', 'erreur');
      b.closest('tr').remove();
    },
    'supprimer-devis': async (b) => {
      if (!confirm('Supprimer ce brouillon ?')) return;
      await api('DELETE', `/devis/${b.dataset.id}`);
      toast('Brouillon supprimé.', 'ok');
      location.hash = '#/devis';
    },
    'statut-devis': (b) => {
      const s = b.dataset.statut;
      const questions = {
        envoye: 'Marquer ce devis comme envoyé ? Un numéro lui sera attribué.',
        annule: 'Annuler ce devis ?',
        refuse: 'Marquer ce devis comme refusé ?',
        accepte: 'Confirmer que le client a accepté ce devis (écrit ou signé) ?',
      };
      if (questions[s] && !confirm(questions[s])) return;
      executer(() => api('POST', `/devis/${b.dataset.id}/statut`, { statut: s }), `Devis : ${meta.STATUTS_DEVIS[s].label.toLowerCase()}.`);
    },
    'facturer-devis': (b) => {
      if (!confirm('Créer la facture à partir de ce devis ? Le numéro de facture est définitif.')) return;
      executer(async () => {
        const f = await api('POST', `/devis/${b.dataset.id}/facture`, {});
        location.hash = `#/factures/${f.id}`;
      }, 'Facture créée.');
    },

    'modifier-facture': async (b) => {
      const f = await api('GET', `/factures/${b.dataset.id}`);
      ouvrirModal('Modifier la facture', formEcheance(f));
    },
    'supprimer-paiement': (b) => {
      if (!confirm('Supprimer cet encaissement (ex. : chèque rejeté) ?')) return;
      executer(() => api('DELETE', `/factures/${b.dataset.id}/paiements/${b.dataset.paiement}`), 'Encaissement supprimé.');
    },
    'annuler-facture': (b) => {
      if (!confirm('Annuler cette facture ? Son numéro reste au registre et le devis pourra être refacturé.')) return;
      executer(() => api('POST', `/factures/${b.dataset.id}/annuler`), 'Facture annulée.');
    },
  };

  const formulaires = {
    client: async (form) => {
      const corps = donnees(form);
      const id = form.dataset.id;
      await (id ? api('PUT', `/clients/${id}`, corps) : api('POST', '/clients', corps));
      fermerModal();
      return 'Client enregistré.';
    },
    chantier: async (form) => {
      const corps = donnees(form);
      const id = form.dataset.id;
      if (id) await api('PUT', `/chantiers/${id}`, corps);
      else {
        const c = await api('POST', '/chantiers', corps);
        location.hash = `#/chantiers/${c.id}`;
      }
      fermerModal();
      return 'Chantier enregistré.';
    },
    devis: async (form) => {
      const corps = { ...donnees(form), lignes: lireLignes(form) };
      const id = form.dataset.id;
      if (id) await api('PUT', `/devis/${id}`, corps);
      else {
        const dv = await api('POST', '/devis', { ...corps, chantierId: form.dataset.chantierId });
        location.hash = `#/devis/${dv.id}`;
      }
      fermerModal();
      return 'Brouillon de devis enregistré.';
    },
    'facture-edit': async (form) => {
      await api('PUT', `/factures/${form.dataset.id}`, donnees(form));
      fermerModal();
      return 'Facture mise à jour.';
    },
    paiement: async (form) => {
      await api('POST', `/factures/${form.dataset.factureId}/paiements`, donnees(form));
      return 'Encaissement enregistré.';
    },
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b) {
      e.preventDefault();
      const fn = actions[b.dataset.action];
      if (fn) Promise.resolve(fn(b)).catch((err) => toast(err.message, 'erreur'));
      return;
    }
    if (e.target === modal) return fermerModal();
    const ligne = e.target.closest('tr[data-lien]');
    if (ligne && !e.target.closest('a,button,select,input')) location.hash = ligne.dataset.lien;
  });

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form.dataset.form) return;
    e.preventDefault();
    const fn = formulaires[form.dataset.form];
    const bouton = form.querySelector('button[type=submit]');
    if (bouton) bouton.disabled = true;
    fn(form)
      .then((message) => { toast(message, 'ok'); return rendre(); })
      .catch((err) => toast(err.message, 'erreur'))
      .finally(() => { if (bouton) bouton.disabled = false; });
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.change === 'filtre') {
      filtres[el.dataset.liste] = el.value;
      rendre();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) fermerModal();
  });

  window.addEventListener('hashchange', rendre);
  rendre();
})();
