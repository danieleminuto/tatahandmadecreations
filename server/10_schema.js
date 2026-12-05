/*
 * Struttura del Foglio Google: una scheda per tabella, prima riga = intestazioni.
 * Tutte le celle sono testo semplice; i tipi vengono ricostruiti qui.
 * Importi in centesimi interi, quantità in grammi o pezzi, date "AAAA-MM-GG",
 * istanti in formato ISO UTC (NFR-02).
 */
var TABELLE = {
  Utenti: ['id', 'nome', 'salt', 'hash', 'iterazioni:num', 'versioneToken:num', 'codiceHash', 'codiceScadenza', 'aggiornato'],
  Impostazioni: ['chiave', 'valore', 'aggiornato', 'autore'],
  Categorie: ['id', 'autore', 'nome', 'archiviata:bool', 'creato'],
  Prodotti: ['id', 'autore', 'nome', 'variante', 'categoria', 'prezzo:num', 'bozza:bool', 'archiviato:bool', 'eliminato:bool', 'foto',
    'distinta:json', 'ore:num', 'sogliaScorta:num', 'note', 'versione:num', 'creato', 'aggiornato'],
  Materiali: ['id', 'proprietario', 'tipo', 'nome', 'colore', 'unita', 'prezzoRif:num', 'sogliaMinima:num', 'confezione',
    'archiviato:bool', 'versione:num', 'creato', 'aggiornato'],
  LottiAcquisto: ['id', 'materiale', 'proprietario', 'data', 'lotto', 'quantita:num', 'costoTotale:num', 'rimanente:num',
    'tipo', 'nota', 'creato', 'op'],
  Produzioni: ['id', 'numero:num', 'prodotto', 'autore', 'data', 'pezzi:num', 'fabbisogno:json', 'prelievi:json', 'ore:num',
    'tariffa:num', 'costoMateriali:num', 'costoCorrente:num', 'costoTotale:num', 'costoBase:num', 'resto:num',
    'liberi:json', 'iniziale:bool', 'regole', 'nota', 'creato', 'op'],
  MovimentiMagazzino: ['id', 'data', 'tipo', 'autore', 'materiale', 'lottoAcquisto', 'prodotto', 'produzione',
    'quantita:num', 'pezzi:json', 'valore:num', 'causale', 'riferimento', 'creato', 'op'],
  Vendite: ['id', 'numero:num', 'data', 'registrataDa', 'metodo', 'mercatino', 'note', 'commissioni:num',
    'scontoRichiesto:num', 'prezzoFinale:num', 'base:num', 'sconto:num', 'totale:num', 'QD:num', 'QN:num', 'stato',
    'motivo', 'gratuita:bool', 'regole', 'oraLocale', 'ricevuta', 'contabilizzata', 'richiesta:json', 'risoluzione', 'op'],
  RigheVendita: ['id', 'vendita', 'prodotto', 'autore', 'nome', 'quantita:num', 'prezzoListino:num', 'prezzoUnitario:num',
    'base:num', 'sconto:num', 'netto:num', 'costo:num', 'QD:num', 'QN:num', 'pezzi:json', 'resi:json'],
  Conto: ['id', 'data', 'tipo', 'importo:num', 'autore', 'causale', 'metodo', 'vendita', 'riga', 'collegato',
    'stornato:bool', 'creato', 'op'],
  Spese: ['id', 'data', 'importo:num', 'categoria', 'pagante', 'mercatino', 'nota', 'stornata:bool', 'stornoDi',
    'vendita', 'creato', 'op'],
  Mercatini: ['id', 'nome', 'dal', 'al', 'luogo', 'note', 'archiviato:bool', 'autore', 'creato'],
  Foto: ['id', 'prodotto', 'autore', 'fileId', 'mime', 'dimensione:num', 'creato', 'rimossa:bool'],
  Operazioni: ['id', 'utente', 'tipo', 'impronta', 'esito:json', 'ricevuta'],
  Audit: ['ora', 'utente', 'azione', 'riferimento', 'dettagli']
};

function colonne(tab) {
  var def = TABELLE[tab];
  if (!def) throw new Error('Tabella sconosciuta: ' + tab);
  return def.map(function (c) {
    var p = c.split(':');
    return { nome: p[0], tipo: p[1] || 'str' };
  });
}

/** Valore JS -> testo da salvare in cella. */
function aCella(v, tipo) {
  if (v === undefined || v === null) return '';
  if (tipo === 'json') return JSON.stringify(v);
  if (tipo === 'bool') return v ? 'SI' : '';
  if (tipo === 'num') return String(v);
  return String(v);
}

/** Testo di cella -> valore JS. */
function daCella(v, tipo) {
  if (tipo === 'json') {
    if (v === '' || v === null || v === undefined) return null;
    return typeof v === 'string' ? JSON.parse(v) : v;
  }
  if (tipo === 'bool') return v === true || v === 'SI' || v === 'TRUE' || v === 'true';
  if (tipo === 'num') {
    if (v === '' || v === null || v === undefined) return null;
    var n = typeof v === 'number' ? v : parseFloat(String(v));
    return isFinite(n) ? n : null;
  }
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function rigaAOggetto(tab, riga) {
  var o = {};
  colonne(tab).forEach(function (c, i) { o[c.nome] = daCella(riga[i], c.tipo); });
  return o;
}

function oggettoARiga(tab, o) {
  return colonne(tab).map(function (c) { return aCella(o[c.nome], c.tipo); });
}

/**
 * Archivio in memoria con la stessa interfaccia dell'archivio su Fogli.
 * Usato dai test e come base dell'implementazione su Fogli (vedi 90_gas.js).
 * Le modifiche restano in sospeso fino a salva(): se l'operazione fallisce, nulla viene scritto.
 */
function ArchivioMemoria(dati) {
  this.dati = dati || {};
  this.cache = {};
  this.nuovi = {};
  this.modificati = {};
}
ArchivioMemoria.prototype.leggiRighe = function (tab) {
  return (this.dati[tab] || []).map(function (r) { return r.slice(); });
};
ArchivioMemoria.prototype.tutti = function (tab) {
  if (!this.cache[tab]) {
    var self = this;
    this.cache[tab] = this.leggiRighe(tab).map(function (r, i) {
      var o = rigaAOggetto(tab, r);
      Object.defineProperty(o, '_r', { value: i, enumerable: false, writable: true });
      return o;
    });
    this.nuovi[tab] = this.nuovi[tab] || [];
    this.modificati[tab] = this.modificati[tab] || {};
    void self;
  }
  return this.cache[tab];
};
ArchivioMemoria.prototype.trova = function (tab, id) {
  var t = this.tutti(tab);
  for (var i = 0; i < t.length; i++) if (t[i].id === id) return t[i];
  return null;
};
ArchivioMemoria.prototype.inserisci = function (tab, o) {
  this.tutti(tab).push(o);
  this.nuovi[tab].push(o);
  return o;
};
ArchivioMemoria.prototype.aggiorna = function (tab, o) {
  this.tutti(tab);
  if (o._r === undefined) return; // nuovo: verrà scritto per intero
  this.modificati[tab][o._r] = o;
};
ArchivioMemoria.prototype.scriviRighe = function (tab, modifiche, aggiunte) {
  var righe = this.dati[tab] = this.dati[tab] || [];
  modifiche.forEach(function (m) { righe[m.indice] = m.riga; });
  aggiunte.forEach(function (r) { righe.push(r); });
};
ArchivioMemoria.prototype.annulla = function () {
  this.cache = {}; this.nuovi = {}; this.modificati = {};
};
ArchivioMemoria.prototype.salva = function () {
  var self = this;
  Object.keys(this.cache).forEach(function (tab) {
    var mod = Object.keys(self.modificati[tab] || {}).map(function (k) {
      var o = self.modificati[tab][k];
      return { indice: o._r, riga: oggettoARiga(tab, o) };
    });
    var agg = (self.nuovi[tab] || []).map(function (o) { return oggettoARiga(tab, o); });
    if (mod.length || agg.length) self.scriviRighe(tab, mod, agg);
  });
  this.cache = {}; this.nuovi = {}; this.modificati = {};
};
