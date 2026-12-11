'use strict';
// Serveur local MOERCHI Gestion : sert l'interface (public/) et l'API JSON (/api). Aucune dépendance externe.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./lib/store');
const api = require('./lib/api');
const { ErreurValidation } = require('./lib/logic');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const routes = [];
function route(method, modele, handler) {
  const noms = [];
  const motif = modele.replace(/:(\w+)/g, (_, n) => {
    noms.push(n);
    return '([^/]+)';
  });
  routes.push({ method, re: new RegExp('^' + motif + '/?$'), noms, handler });
}

const CREE = (data) => ({ status: 201, data });
const OK = (data) => ({ status: 200, data });

route('GET', '/api/meta', () => OK(api.meta()));
route('GET', '/api/tableau-de-bord', () => OK(api.tableauDeBord()));

route('GET', '/api/clients', () => OK(api.listeClients()));
route('POST', '/api/clients', (p, b) => CREE(api.creerClient(b)));
route('PUT', '/api/clients/:id', (p, b) => OK(api.majClient(p.id, b)));
route('DELETE', '/api/clients/:id', (p) => OK(api.supprimerClient(p.id)));

route('GET', '/api/chantiers', (p, b, q) => OK(api.listeChantiers(q)));
route('POST', '/api/chantiers', (p, b) => CREE(api.creerChantier(b)));
route('GET', '/api/chantiers/:id', (p) => OK(api.getChantier(p.id)));
route('PUT', '/api/chantiers/:id', (p, b) => OK(api.majChantier(p.id, b)));
route('POST', '/api/chantiers/:id/statut', (p, b) => OK(api.changerStatutChantier(p.id, b)));
route('POST', '/api/chantiers/:id/ot', (p, b) => OK(api.emettreOT(p.id, b)));

route('GET', '/api/devis', (p, b, q) => OK(api.listeDevis(q)));
route('POST', '/api/devis', (p, b) => CREE(api.creerDevis(b)));
route('GET', '/api/devis/:id', (p) => OK(api.getDevis(p.id)));
route('PUT', '/api/devis/:id', (p, b) => OK(api.majDevis(p.id, b)));
route('DELETE', '/api/devis/:id', (p) => OK(api.supprimerDevis(p.id)));
route('POST', '/api/devis/:id/statut', (p, b) => OK(api.changerStatutDevis(p.id, b)));
route('POST', '/api/devis/:id/facture', (p, b) => CREE(api.facturerDevis(p.id, b)));

route('GET', '/api/factures', (p, b, q) => OK(api.listeFactures(q)));
route('GET', '/api/factures/:id', (p) => OK(api.getFacture(p.id)));
route('PUT', '/api/factures/:id', (p, b) => OK(api.majFacture(p.id, b)));
route('POST', '/api/factures/:id/paiements', (p, b) => CREE(api.enregistrerPaiement(p.id, b)));
route('DELETE', '/api/factures/:id/paiements/:pid', (p) => OK(api.supprimerPaiement(p.id, p.pid)));
route('POST', '/api/factures/:id/annuler', (p) => OK(api.annulerFacture(p.id)));

route('POST', '/api/reinitialiser', () => {
  store.reset();
  return OK({ ok: true });
});

function lireCorps(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) {
        req.destroy();
        reject(new api.HttpErreur(413, 'Requête trop volumineuse.'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new api.HttpErreur(400, 'Corps JSON invalide.'));
      }
    });
    req.on('error', reject);
  });
}

function envoyerJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function traiterApi(req, res, url) {
  const trouve = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
  if (!trouve) {
    const memePath = routes.some((r) => r.re.test(url.pathname));
    return envoyerJson(res, memePath ? 405 : 404, { erreur: memePath ? 'Méthode non autorisée.' : 'Route inconnue.' });
  }
  const m = url.pathname.match(trouve.re);
  const params = Object.fromEntries(trouve.noms.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
  const corps = req.method === 'GET' ? {} : await lireCorps(req);
  const query = Object.fromEntries(url.searchParams.entries());
  const { status, data } = trouve.handler(params, corps, query, req);
  envoyerJson(res, status, data);
}

function servirStatique(req, res, url) {
  const relatif = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const chemin = path.normalize(path.join(PUBLIC_DIR, relatif));
  if (!chemin.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Interdit');
  }
  fs.readFile(chemin, (err, contenu) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Introuvable');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(chemin)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(contenu);
  });
}

// ---------- Connexion (activée si MOERCHI_MOT_DE_PASSE est défini) ----------
const MOT_DE_PASSE = process.env.MOERCHI_MOT_DE_PASSE || '';

// Connexion Google (OAuth 2.0, code flow). Seules les adresses listées dans MOERCHI_EMAILS_AUTORISES entrent.
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const URL_PUBLIQUE = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const EMAILS_AUTORISES = (process.env.MOERCHI_EMAILS_AUTORISES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const GOOGLE_ACTIF = Boolean(GOOGLE_ID && GOOGLE_SECRET && URL_PUBLIQUE && EMAILS_AUTORISES.length);
const ETATS_GOOGLE = new Map(); // état anti-falsification -> échéance

const AUTH_ACTIVE = MOT_DE_PASSE.length > 0 || GOOGLE_ACTIF;
const SECRET = crypto.randomBytes(32); // les sessions sont perdues au redémarrage du serveur
const COOKIE = 'moerchi_session';
const JETON_VALIDE = crypto.createHmac('sha256', SECRET).update('session-ok').digest('hex');

function estAuthentifie(req) {
  if (!AUTH_ACTIVE) return true;
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]+)`));
  return Boolean(m) && m[1].length === JETON_VALIDE.length && crypto.timingSafeEqual(Buffer.from(m[1]), Buffer.from(JETON_VALIDE));
}

function motDePasseCorrect(saisie) {
  const a = crypto.createHash('sha256').update(String(saisie)).digest();
  const b = crypto.createHash('sha256').update(MOT_DE_PASSE).digest();
  return crypto.timingSafeEqual(a, b);
}

const LIMITE_ESSAIS = new Map(); // IP -> { n, depuis } : ralentit les essais répétés
function essaiAutorise(ip) {
  const e = LIMITE_ESSAIS.get(ip);
  if (!e || Date.now() - e.depuis > 15 * 60e3) {
    LIMITE_ESSAIS.set(ip, { n: 1, depuis: Date.now() });
    return true;
  }
  e.n += 1;
  return e.n <= 10;
}

route('POST', '/api/connexion', (p, b, q, req) => {
  if (!AUTH_ACTIVE) return OK({ ok: true });
  if (!essaiAutorise(req.socket.remoteAddress)) throw new api.HttpErreur(429, 'Trop d\'essais. Réessayez dans 15 minutes.');
  if (!motDePasseCorrect(b.motDePasse)) throw new api.HttpErreur(401, 'Mot de passe incorrect.');
  return OK({ ok: true, cookie: `${COOKIE}=${JETON_VALIDE}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${process.env.MOERCHI_HTTPS === '1' ? '; Secure' : ''}` });
});

route('POST', '/api/deconnexion', () => OK({ ok: true, cookie: `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` }));
route('GET', '/api/connexion/options', () => OK({ google: GOOGLE_ACTIF, motDePasse: MOT_DE_PASSE.length > 0 }));

function envoyerTexte(res, status, texte) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(texte);
}

function cookieSession() {
  return `${COOKIE}=${JETON_VALIDE}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${process.env.MOERCHI_HTTPS === '1' ? '; Secure' : ''}`;
}

function demarrerGoogle(res) {
  const etat = crypto.randomBytes(16).toString('hex');
  ETATS_GOOGLE.set(etat, Date.now() + 10 * 60e3);
  const params = new URLSearchParams({
    client_id: GOOGLE_ID,
    redirect_uri: `${URL_PUBLIQUE}/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email',
    state: etat,
    prompt: 'select_account',
  });
  res.writeHead(302, { Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
  res.end();
}

async function retourGoogle(url, res) {
  const code = url.searchParams.get('code');
  const etat = url.searchParams.get('state') || '';
  const echeance = ETATS_GOOGLE.get(etat);
  ETATS_GOOGLE.delete(etat);
  if (!code || !echeance || echeance < Date.now()) {
    return envoyerTexte(res, 400, 'Session de connexion expirée. Retournez à la page de connexion et réessayez.');
  }
  const rep = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_ID,
      client_secret: GOOGLE_SECRET,
      redirect_uri: `${URL_PUBLIQUE}/auth/google/callback`,
      grant_type: 'authorization_code',
    }),
  });
  if (!rep.ok) return envoyerTexte(res, 502, 'Google n\'a pas validé la connexion. Réessayez.');
  const { id_token: idToken } = await rep.json();
  // Le jeton vient directement du point de terminaison Google en HTTPS : on contrôle l'émetteur, l'audience et l'échéance.
  const payload = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8'));
  const emetteurOk = ['https://accounts.google.com', 'accounts.google.com'].includes(payload.iss);
  if (!emetteurOk || payload.aud !== GOOGLE_ID || payload.exp * 1000 < Date.now()) {
    return envoyerTexte(res, 401, 'Jeton Google invalide.');
  }
  const email = String(payload.email || '').toLowerCase();
  if (!payload.email_verified || !EMAILS_AUTORISES.includes(email)) {
    return envoyerTexte(res, 403, 'Ce compte Google n\'est pas autorisé à accéder à MOERCHI Gestion.');
  }
  res.writeHead(302, { Location: '/', 'Set-Cookie': cookieSession() });
  res.end();
}

const serveur = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/auth/google' || url.pathname === '/auth/google/callback') {
      if (!GOOGLE_ACTIF) return envoyerTexte(res, 404, 'Connexion Google non configurée.');
      return url.pathname === '/auth/google' ? demarrerGoogle(res) : retourGoogle(url, res);
    }
    const publique = url.pathname === '/api/connexion' || url.pathname === '/api/deconnexion' || url.pathname === '/api/connexion/options' || url.pathname === '/connexion.html' || url.pathname === '/connexion.css';
    if (!publique && !estAuthentifie(req)) {
      if (url.pathname.startsWith('/api/')) return envoyerJson(res, 401, { erreur: 'Connexion requise.' });
      res.writeHead(302, { Location: '/connexion.html' });
      return res.end();
    }
    if (url.pathname === '/api/connexion' || url.pathname === '/api/deconnexion') {
      const r = routes.find((x) => x.re.test(url.pathname) && x.method === req.method);
      const corps = await lireCorps(req);
      const { data } = r.handler({}, corps, {}, req);
      if (data.cookie) res.setHeader('Set-Cookie', data.cookie);
      return envoyerJson(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) return await traiterApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      return res.end();
    }
    return servirStatique(req, res, url);
  } catch (err) {
    if (err instanceof ErreurValidation || err instanceof api.HttpErreur) {
      return envoyerJson(res, err.status, { erreur: err.message });
    }
    console.error(err);
    return envoyerJson(res, 500, { erreur: 'Erreur interne du serveur.' });
  }
});

// Au démarrage : chargement (ou création) de la base locale, puis écoute sur 127.0.0.1 uniquement.
if (require.main === module) {
  store.load();
  // En local : 127.0.0.1 seulement. Sur Render, HOST=0.0.0.0 est défini dans render.yaml.
  serveur.listen(PORT, process.env.HOST || '127.0.0.1', () => {
    console.log(`MOERCHI Gestion démarré : http://localhost:${PORT}`);
    console.log(`Données : ${store.DB_FILE}`);
  });
}

module.exports = { serveur };
