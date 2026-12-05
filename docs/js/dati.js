// Archivio locale (IndexedDB, separato per utente), chiamate al server e coda delle vendite.

// ------------------------------------------------------------------ impostazioni del telefono

export const Impostazioni = {
  get api() { return localStorage.getItem('tata.api') || ''; },
  set api(v) { localStorage.setItem('tata.api', v); },
  get ultimoUtente() { return localStorage.getItem('tata.utente') || ''; },
  set ultimoUtente(v) { if (v) localStorage.setItem('tata.utente', v); else localStorage.removeItem('tata.utente'); },
  sessione(u) { try { return JSON.parse(localStorage.getItem('tata.sessione.' + u) || 'null'); } catch { return null; } },
  salvaSessione(u, s) { if (s) localStorage.setItem('tata.sessione.' + u, JSON.stringify(s)); else localStorage.removeItem('tata.sessione.' + u); },
};

/** Indirizzo del server passato nel link di installazione: ...#api=https://script.google.com/... */
export function leggiApiDaLink() {
  const m = location.hash.match(/api=([^&]+)/);
  if (!m) return false;
  const url = decodeURIComponent(m[1]);
  history.replaceState(null, '', location.pathname);
  if (validaApi(url)) { Impostazioni.api = url; return true; }
  return false;
}
/** Solo l'indirizzo pubblicato (…/exec): quello di prova (…/dev) richiede l'accesso Google e dai telefoni fallisce. */
export function validaApi(url) {
  const u = String(url || '').trim();
  return /^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u) && !eIndirizzoDiProva(u);
}
export function eIndirizzoDiProva(url) {
  return /\/dev\/?(\?.*)?$/.test(String(url || '').trim());
}

// ------------------------------------------------------------------ IndexedDB

function apri(nome) {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(nome, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

/** Archivio di un solo utente: Daniele e Natascia non condividono dati locali (OFF-07). */
export class Archivio {
  constructor(utente) { this.nome = 'tata-' + utente; this.db = null; }
  async pronto() { if (!this.db) this.db = await apri(this.nome); return this; }
  async leggi(k) {
    await this.pronto();
    return new Promise((ok, ko) => {
      const r = this.db.transaction('kv').objectStore('kv').get(k);
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    });
  }
  /** Scrive e attende la conferma della transazione: se lo spazio è finito, lancia un errore (OFF-03). */
  async scrivi(k, v) {
    await this.pronto();
    return new Promise((ok, ko) => {
      const tx = this.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => ok();
      tx.onerror = () => ko(tx.error);
      tx.onabort = () => ko(tx.error || new Error('Scrittura annullata'));
    });
  }
  async elimina() {
    if (this.db) this.db.close();
    this.db = null;
    await new Promise(ok => { const r = indexedDB.deleteDatabase(this.nome); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  }
}

export async function chiediSpazioPersistente() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch { /* non supportato */ }
  return false;
}

// ------------------------------------------------------------------ server

/** Il server non ha dato una risposta dell'app. tipo: offline | tempo | bloccato | risposta | http */
export class ErroreRete extends Error {
  constructor(messaggio, tipo) { super(messaggio); this.tipo = tipo || 'bloccato'; }
}
export class ErroreServer extends Error {
  constructor(r) { super(r.errore || 'Errore del server'); this.codice = r.codice; }
}

export async function chiamaServer(azione, dati, gettone, attesaMs = 30000) {
  const api = Impostazioni.api;
  if (!api) throw new ErroreRete('Collegamento non configurato');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), attesaMs);
  let risposta;
  try {
    // text/plain evita la richiesta preliminare CORS, che Apps Script non gestisce
    const r = await fetch(api, { method: 'POST', body: JSON.stringify({ azione, dati, gettone }),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new ErroreRete('Server non raggiungibile (errore ' + r.status + ')', 'http');
    const testo = await r.text();
    try { risposta = JSON.parse(testo); } catch {
      throw new ErroreRete('Il collegamento risponde, ma non con i dati dell\'app', 'risposta');
    }
  } catch (e) {
    if (e instanceof ErroreRete) throw e;
    if (e.name === 'AbortError') throw new ErroreRete('Il server non ha risposto in tempo', 'tempo');
    if (navigator.onLine === false) throw new ErroreRete('Il telefono non è connesso a internet', 'offline');
    // Il browser blocca la risposta: di solito Google chiede di accedere (accesso non "Chiunque" o indirizzo sbagliato).
    throw new ErroreRete('Il server di Google non ha accettato la richiesta', 'bloccato');
  } finally { clearTimeout(timer); }
  if (!risposta.ok) throw new ErroreServer(risposta);
  return risposta;
}

export function nuovoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ------------------------------------------------------------------ sessione dell'utente

/**
 * Tutto ciò che riguarda l'utente collegato: dati scaricati, coda delle vendite, invio.
 * Stati di un'operazione in coda (OFF-04): in_attesa, invio, sincronizzata, da_verificare, errore.
 */
export class Sessione {
  constructor(utente, aggiornaVista) {
    this.utente = utente;
    this.archivio = new Archivio(utente);
    this.dati = null;
    this.coda = [];
    this.online = navigator.onLine;
    this.inCorso = false;
    this.sessioneScaduta = false;
    this.ultimoInvio = null;
    this.aggiornaVista = aggiornaVista || (() => {});
    this.tentativoOnline = null;
  }
  get gettone() { return Impostazioni.sessione(this.utente)?.gettone; }

  async carica() {
    this.dati = (await this.archivio.leggi('dati')) || null;
    this.coda = (await this.archivio.leggi('coda')) || [];
    // un invio interrotto (app chiusa durante l'invio) torna in attesa: la chiave resta la stessa
    this.coda.forEach(op => { if (op.stato === 'invio') op.stato = 'in_attesa'; });
  }
  async salvaCoda() { await this.archivio.scrivi('coda', this.coda); }

  inSospeso() { return this.coda.filter(op => ['in_attesa', 'invio', 'errore'].includes(op.stato)); }
  daVerificare() { return this.coda.filter(op => op.stato === 'da_verificare' && !op.assorbita); }

  /** OFF-03: la vendita è salvata sul telefono PRIMA della conferma all'utente. */
  async accodaVendita(dati) {
    const op = { id: dati.id, tipo: 'vendita.registra', dati, stato: 'in_attesa', creato: new Date().toISOString(), tentativi: 0 };
    this.coda.push(op);
    try {
      await this.salvaCoda();
    } catch (e) {
      this.coda.pop();
      throw new Error('Spazio sul telefono esaurito: la vendita NON è stata salvata. Libera spazio e riprova.');
    }
    return op;
  }

  async scaricaDati() {
    const r = await chiamaServer('dati', {}, this.gettone);
    this.dati = r.dati;
    await this.archivio.scrivi('dati', this.dati);
    // le vendite già elaborate dal server sono ora nei dati scaricati: escono dalla coda
    const prima = this.coda.length;
    this.coda = this.coda.filter(op => !(op.stato === 'sincronizzata' || op.stato === 'da_verificare'));
    if (this.coda.length !== prima) await this.salvaCoda();
    this.online = true;
    return this.dati;
  }

  /** OFF-05: invio automatico della coda e aggiornamento dei dati. */
  async sincronizza({ forza = false } = {}) {
    if (this.inCorso) return;
    if (!this.gettone) { this.sessioneScaduta = true; return; }
    this.inCorso = true;
    this.aggiornaVista();
    try {
      const daInviare = this.coda.filter(op => op.stato === 'in_attesa' || (forza && op.stato === 'errore'));
      for (let i = 0; i < daInviare.length; i += 20) {
        const blocco = daInviare.slice(i, i + 20);
        blocco.forEach(op => { op.stato = 'invio'; op.tentativi = (op.tentativi || 0) + 1; });
        await this.salvaCoda();
        let r;
        try {
          r = await chiamaServer('operazioni', { operazioni: blocco.map(op => ({ id: op.id, tipo: op.tipo, dati: op.dati })) }, this.gettone, 60000);
        } catch (e) {
          blocco.forEach(op => { op.stato = 'in_attesa'; });
          await this.salvaCoda();
          throw e;
        }
        r.esiti.forEach(es => {
          const op = this.coda.find(o => o.id === es.id);
          if (!op) return;
          if (es.ok) {
            op.esito = es.esito;
            op.stato = es.esito && es.esito.stato === 'da_verificare' ? 'da_verificare' : 'sincronizzata';
          } else if (es.codice === 'SESSIONE') {
            op.stato = 'in_attesa';
            this.sessioneScaduta = true;
          } else if (es.codice === 'OCCUPATO') {
            op.stato = 'in_attesa';
          } else {
            op.stato = 'errore';
            op.errore = es.errore;
          }
        });
        await this.salvaCoda();
        if (this.sessioneScaduta) break;
      }
      if (!this.sessioneScaduta) await this.scaricaDati();
      this.ultimoInvio = new Date();
      this.online = true;
    } catch (e) {
      if (e instanceof ErroreRete) this.online = false;
      else if (e instanceof ErroreServer && e.codice === 'SESSIONE') this.sessioneScaduta = true;
      else throw e;
    } finally {
      this.inCorso = false;
      this.aggiornaVista();
    }
  }

  /**
   * Operazioni solo online (OFF-13): prodotti, materiali, produzioni, resi, conti, spese.
   * Se l'esito è incerto (es. timeout), ripetendo la stessa richiesta si riusa la stessa chiave.
   */
  async inviaSubito(tipo, dati) {
    const impronta = JSON.stringify([tipo, dati]);
    let id;
    if (this.tentativoOnline && this.tentativoOnline.impronta === impronta && Date.now() - this.tentativoOnline.quando < 600000) {
      id = this.tentativoOnline.id;
    } else {
      id = nuovoId();
      this.tentativoOnline = { impronta, id, quando: Date.now() };
    }
    let r;
    try {
      r = await chiamaServer('operazioni', { operazioni: [{ id, tipo, dati }] }, this.gettone, 60000);
    } catch (e) {
      if (e instanceof ErroreRete) { this.online = false; throw new Error('Serve la connessione: ' + e.message + '. Riprova: non verrà registrato due volte.'); }
      if (e instanceof ErroreServer && e.codice === 'SESSIONE') this.sessioneScaduta = true;
      throw e;
    }
    this.online = true;
    const es = r.esiti[0];
    if (!es.ok) {
      this.tentativoOnline = null;
      if (es.codice === 'SESSIONE') this.sessioneScaduta = true;
      const err = new Error(es.errore); err.codice = es.codice; throw err;
    }
    this.tentativoOnline = null;
    try { await this.scaricaDati(); } catch { /* i dati si aggiorneranno al prossimo giro */ }
    return es.esito;
  }

  async foto(id) {
    const chiave = 'foto:' + id;
    const c = await this.archivio.leggi(chiave);
    if (c) return c;
    const r = await chiamaServer('foto', { foto: id }, this.gettone);
    const url = 'data:' + r.mime + ';base64,' + r.dati;
    try { await this.archivio.scrivi(chiave, url); } catch { /* spazio: la foto non resta in cache */ }
    return url;
  }
}
