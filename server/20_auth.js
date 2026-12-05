/*
 * Accesso: due soli account (D = Daniele, N = Natascia), nessuna registrazione (ACC-01).
 * Password conservate come PBKDF2-HMAC-SHA256 con sale casuale (SIC-01).
 * Sessione: gettone firmato con un segreto che vive solo nelle proprietà dello script.
 * Primo accesso e recupero: codice monouso generato dalla proprietaria del Foglio (ACC-03).
 *
 * ctx.p è la "piattaforma": funzioni crittografiche, cache, proprietà, orologio.
 */
var UTENTI_VALIDI = { D: 'Daniele', N: 'Natascia' };
var ITERAZIONI_PASSWORD = 2000;
var DURATA_SESSIONE_GIORNI = 30;
var DURATA_CODICE_ORE = 48;
var MAX_TENTATIVI = 5;
var BLOCCO_MINUTI = 15;

function Errore(codice, messaggio) {
  var e = new Error(messaggio);
  e.codice = codice;
  return e;
}

function utf8(s) {
  var out = [], str = unescape(encodeURIComponent(String(s)));
  for (var i = 0; i < str.length; i++) out.push(str.charCodeAt(i));
  return out;
}
function esadecimale(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function daEsadecimale(h) {
  var out = [];
  for (var i = 0; i < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
  return out;
}
function b64url(s) {
  var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var b = utf8(s), out = '';
  for (var i = 0; i < b.length; i += 3) {
    var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (i + 1 < b.length ? B[(n >> 6) & 63] : '') + (i + 2 < b.length ? B[n & 63] : '');
  }
  return out;
}
function daB64url(s) {
  var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var bytes = [], buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = B.indexOf(s[i]);
    if (v < 0) throw Errore('SESSIONE', 'Sessione non valida');
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 0xff); }
  }
  var str = '';
  bytes.forEach(function (b) { str += String.fromCharCode(b); });
  return decodeURIComponent(escape(str));
}

/** Confronto a tempo costante di due stringhe esadecimali. */
function ugualeSicuro(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** PBKDF2-HMAC-SHA256, un blocco da 32 byte. p.hmac(chiaveBytes, messaggioBytes) -> bytes 0..255. */
function pbkdf2(p, password, saltHex, iterazioni) {
  var chiave = utf8(password);
  var u = p.hmac(chiave, daEsadecimale(saltHex).concat([0, 0, 0, 1]));
  var t = u.slice();
  for (var i = 1; i < iterazioni; i++) {
    u = p.hmac(chiave, u);
    for (var j = 0; j < t.length; j++) t[j] ^= u[j];
  }
  return esadecimale(t);
}

function validaNuovaPassword(nuova, conferma) {
  if (typeof nuova !== 'string' || nuova.length < 8) throw Errore('PASSWORD', 'La nuova password deve avere almeno 8 caratteri.');
  if (nuova.length > 200) throw Errore('PASSWORD', 'Password troppo lunga.');
  if (nuova !== conferma) throw Errore('PASSWORD', 'La conferma non coincide con la nuova password.');
}

function impostaPassword(ctx, utente, nuova) {
  utente.salt = ctx.p.casuale(16);
  utente.iterazioni = ITERAZIONI_PASSWORD;
  utente.hash = pbkdf2(ctx.p, nuova, utente.salt, utente.iterazioni);
  utente.versioneToken = (utente.versioneToken || 0) + 1; // invalida le altre sessioni
  utente.codiceHash = '';
  utente.codiceScadenza = '';
  utente.aggiornato = ctx.p.adesso().toISOString();
  ctx.db.aggiorna('Utenti', utente);
}

function segreto(ctx) {
  var s = ctx.p.proprieta('SEGRETO_SESSIONI');
  if (!s) throw Errore('CONFIGURAZIONE', 'Il foglio non è ancora stato preparato (menu Tata Handmade › Prepara il foglio).');
  return s;
}

function creaGettone(ctx, utente) {
  var scade = ctx.p.adesso().getTime() + DURATA_SESSIONE_GIORNI * 86400000;
  var corpo = b64url(JSON.stringify({ u: utente.id, v: utente.versioneToken || 0, s: scade }));
  var firma = esadecimale(ctx.p.hmac(utf8(segreto(ctx)), utf8(corpo)));
  return { gettone: corpo + '.' + firma, scade: new Date(scade).toISOString() };
}

/** Verifica il gettone e restituisce la riga utente. Lancia SESSIONE se non valido o scaduto. */
function verificaGettone(ctx, gettone) {
  if (typeof gettone !== 'string' || gettone.indexOf('.') < 0) throw Errore('SESSIONE', 'Accedi di nuovo.');
  var parti = gettone.split('.');
  var atteso = esadecimale(ctx.p.hmac(utf8(segreto(ctx)), utf8(parti[0])));
  if (!ugualeSicuro(atteso, parti[1])) throw Errore('SESSIONE', 'Accedi di nuovo.');
  var dati = JSON.parse(daB64url(parti[0]));
  if (!(dati.s > ctx.p.adesso().getTime())) throw Errore('SESSIONE', 'Sessione scaduta: accedi di nuovo.');
  var u = ctx.db.trova('Utenti', dati.u);
  if (!u || !UTENTI_VALIDI[u.id] || (u.versioneToken || 0) !== dati.v) throw Errore('SESSIONE', 'Sessione non più valida: accedi di nuovo.');
  return u;
}

function controllaBlocco(ctx, chiave) {
  var n = parseInt(ctx.p.cacheLeggi('tentativi_' + chiave) || '0', 10);
  if (n >= MAX_TENTATIVI) throw Errore('BLOCCATO', 'Troppi tentativi sbagliati. Riprova tra ' + BLOCCO_MINUTI + ' minuti.');
  return n;
}
function registraErrore(ctx, chiave, n) {
  ctx.p.cacheScrivi('tentativi_' + chiave, String(n + 1), BLOCCO_MINUTI * 60);
}

function utentePubblico(u) { return { id: u.id, nome: UTENTI_VALIDI[u.id] }; }

function accedi(ctx, dati) {
  var id = dati && dati.utente;
  if (!UTENTI_VALIDI[id]) throw Errore('CREDENZIALI', 'Utente o password non corretti.');
  var n = controllaBlocco(ctx, 'login_' + id);
  var u = ctx.db.trova('Utenti', id);
  var ok = u && u.hash && u.salt && ugualeSicuro(pbkdf2(ctx.p, String(dati.password || ''), u.salt, u.iterazioni || ITERAZIONI_PASSWORD), u.hash);
  if (!ok) {
    registraErrore(ctx, 'login_' + id, n);
    if (u && !u.hash) throw Errore('CREDENZIALI', 'Password non ancora impostata: usa il codice di primo accesso.');
    throw Errore('CREDENZIALI', 'Utente o password non corretti.');
  }
  ctx.p.cacheScrivi('tentativi_login_' + id, '0', 1);
  var g = creaGettone(ctx, u);
  return { gettone: g.gettone, scade: g.scade, utente: utentePubblico(u) };
}

/** Primo accesso o recupero: codice monouso + nuova password (ACC-03). */
function usaCodice(ctx, dati) {
  var id = dati && dati.utente;
  if (!UTENTI_VALIDI[id]) throw Errore('CODICE', 'Codice non valido o scaduto.');
  var n = controllaBlocco(ctx, 'codice_' + id);
  var u = ctx.db.trova('Utenti', id);
  var codice = String(dati.codice || '').replace(/[\s-]/g, '').toUpperCase();
  var valido = u && u.codiceHash && u.codiceScadenza && new Date(u.codiceScadenza).getTime() > ctx.p.adesso().getTime() &&
    ugualeSicuro(ctx.p.sha256(codice + ':' + u.salt), u.codiceHash);
  if (!valido) {
    registraErrore(ctx, 'codice_' + id, n);
    throw Errore('CODICE', 'Codice non valido o scaduto.');
  }
  validaNuovaPassword(dati.nuova, dati.conferma);
  impostaPassword(ctx, u, dati.nuova);
  audit(ctx, u.id, 'password.codice', u.id, 'Password impostata con codice monouso');
  ctx.db.salva();
  var g = creaGettone(ctx, u);
  return { gettone: g.gettone, scade: g.scade, utente: utentePubblico(u) };
}

/** ACC-02: cambio della propria password con password corrente, nuova e conferma. */
function cambiaPassword(ctx, utente, dati) {
  var n = controllaBlocco(ctx, 'login_' + utente.id);
  var ok = ugualeSicuro(pbkdf2(ctx.p, String(dati.attuale || ''), utente.salt, utente.iterazioni || ITERAZIONI_PASSWORD), utente.hash);
  if (!ok) {
    registraErrore(ctx, 'login_' + utente.id, n);
    throw Errore('PASSWORD', 'La password attuale non è corretta.');
  }
  validaNuovaPassword(dati.nuova, dati.conferma);
  impostaPassword(ctx, utente, dati.nuova);
  audit(ctx, utente.id, 'password.cambio', utente.id, 'Password cambiata');
  ctx.db.salva();
  var g = creaGettone(ctx, utente);
  return { gettone: g.gettone, scade: g.scade, utente: utentePubblico(utente) };
}

/**
 * Genera un codice monouso per il primo accesso o il recupero (solo dal menu del Foglio).
 * Invalida subito le sessioni dell'utente. Il codice in chiaro non viene salvato.
 */
function generaCodice(ctx, id) {
  if (!UTENTI_VALIDI[id]) throw Errore('UTENTE', 'Utente sconosciuto');
  var u = ctx.db.trova('Utenti', id);
  if (!u) throw Errore('CONFIGURAZIONE', 'Prepara prima il foglio.');
  var alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var casuale = daEsadecimale(ctx.p.casuale(10));
  var codice = casuale.map(function (b) { return alfabeto[b % alfabeto.length]; }).join('');
  if (!u.salt) u.salt = ctx.p.casuale(16);
  u.codiceHash = ctx.p.sha256(codice + ':' + u.salt);
  u.codiceScadenza = new Date(ctx.p.adesso().getTime() + DURATA_CODICE_ORE * 3600000).toISOString();
  u.versioneToken = (u.versioneToken || 0) + 1;
  u.aggiornato = ctx.p.adesso().toISOString();
  ctx.db.aggiorna('Utenti', u);
  audit(ctx, 'N', 'codice.generato', id, 'Codice monouso per ' + UTENTI_VALIDI[id]);
  ctx.db.salva();
  return codice.slice(0, 5) + '-' + codice.slice(5);
}

function audit(ctx, utente, azione, riferimento, dettagli) {
  ctx.db.inserisci('Audit', {
    ora: ctx.p.adesso().toISOString(), utente: utente, azione: azione,
    riferimento: riferimento || '', dettagli: dettagli || ''
  });
}
