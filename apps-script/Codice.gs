/*
 * tata handmade creations — codice del server (Google Apps Script).
 * FILE GENERATO da scripts/build-gs.mjs: non modificarlo a mano, modifica i sorgenti e rigenera.
 * Incollalo per intero nel file Codice.gs dell'editor di Apps Script.
 */

// ===== docs/js/core.js =====
/*
 * Regole economiche di tata handmade creations.
 *
 * Questo file è condiviso, identico, da:
 *  - l'app sul telefono (caricato come <script> classico),
 *  - il server Google Apps Script (copiato in apps-script/Codice.gs da scripts/build-gs.mjs),
 *  - i test automatici (tests/*.test.mjs).
 *
 * Tutti gli importi sono in CENTESIMI interi (niente virgola mobile per il denaro).
 * Le quantità di materiale sono in unità base: grammi ("g") oppure pezzi ("pz").
 */
var TataCore = (function () {
  'use strict';

  /** Versione delle regole economiche salvata su ogni produzione e vendita (DAT-02). */
  var REGOLE_VERSIONE = 'ECO-2026.1';

  /** Tariffa iniziale della corrente per la stampa 3D: 0,10 €/ora = 10 centesimi (PRO-02). */
  var TARIFFA_CORRENTE_INIZIALE = 10;

  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }

  /**
   * Arrotonda al centesimo con metà verso l'alto un valore in centesimi con decimali
   * (precisione interna superiore ai centesimi, ECO-05 punto 1-2).
   * Il piccolo epsilon assorbe gli errori della virgola mobile (es. 0,1 + 0,2).
   */
  function arrotonda(x) {
    if (!isFinite(x)) throw new Error('Valore non numerico');
    var s = x < 0 ? -1 : 1;
    var r = Math.floor(Math.abs(x) + 0.5 + 1e-7);
    return r === 0 ? 0 : s * r;
  }

  /** Metà verso l'alto di un intero non negativo di centesimi: 1067 -> 534, 999 -> 500. */
  function metaArrotondata(c) {
    if (!isInt(c) || c < 0) throw new Error('Importo non valido');
    return Math.floor((c + 1) / 2);
  }

  /**
   * ECO-01 / ECO-02 / ECO-03: quote di un singolo pezzo.
   * P = prezzo effettivo dopo sconti, C = costo di produzione del pezzo, autore 'D' o 'N'.
   * QN si arrotonda al centesimo (metà verso l'alto), QD è il residuo P - QN (ECO-05 punti 6-7).
   */
  function quote(P, C, autore) {
    if (!isInt(P) || P < 0) throw new Error('Prezzo effettivo non valido');
    if (!isInt(C) || C < 0) throw new Error('Costo di produzione non valido');
    var M = P - C;
    if (autore === 'N') {
      return { P: P, C: C, M: M, ramo: 'natascia', QD: 0, QN: P };
    }
    if (autore !== 'D') throw new Error('Autore sconosciuto');
    var QN, ramo;
    if (P >= C) { // a prezzo esattamente pari al costo si applica questo ramo (ECO-02)
      QN = metaArrotondata(P - C);
      ramo = 'sopra';
    } else {
      QN = metaArrotondata(P);
      ramo = 'sotto';
    }
    return { P: P, C: C, M: M, ramo: ramo, QD: P - QN, QN: QN };
  }

  /**
   * Ripartisce un totale intero di centesimi in proporzione alle basi, col metodo dei
   * maggiori resti e parità risolte dall'ordine (prima viene, prima riceve) (VEN-04, VEN-05).
   * Aritmetica esclusivamente intera: nessun centesimo perso.
   */
  function ripartisci(basi, totale) {
    if (!isInt(totale) || totale < 0) throw new Error('Totale da ripartire non valido');
    var somma = 0, i;
    for (i = 0; i < basi.length; i++) {
      if (!isInt(basi[i]) || basi[i] < 0) throw new Error('Base non valida');
      somma += basi[i];
    }
    var out = basi.map(function () { return 0; });
    if (totale === 0) return out;
    if (somma === 0) throw new Error('Base complessiva zero: impossibile ripartire in proporzione');
    if (totale > somma) throw new Error('Lo sconto supera la base disponibile');
    var resti = [], usati = 0;
    for (i = 0; i < basi.length; i++) {
      var num = totale * basi[i];
      out[i] = Math.floor(num / somma);
      usati += out[i];
      resti.push({ i: i, r: num - out[i] * somma });
    }
    resti.sort(function (a, b) { return b.r - a.r || a.i - b.i; });
    for (var k = 0; k < totale - usati; k++) out[resti[k].i] += 1;
    return out;
  }

  /**
   * Calcola una vendita completa: sconto per riga, per pezzo, prezzi effettivi e quote.
   * input = {
   *   righe: [{ id, autore: 'D'|'N', prezzoUnitario: cent, pezzi: [{ lotto, idx, C }] }],
   *   sconto: cent (facoltativo)  oppure  prezzoFinale: cent (prezzo finale concordato)
   * }
   * Restituisce { ok, errori, base, sconto, totale, QD, QN, righe: [...] }.
   */
  function calcolaVendita(input) {
    var errori = [];
    var righe = (input && input.righe) || [];
    if (!righe.length) errori.push('Aggiungi almeno un prodotto.');
    var basi = [];
    righe.forEach(function (r) {
      var n = (r.pezzi || []).length;
      if (n < 1) errori.push('Quantità non valida per un prodotto.');
      if (!isInt(r.prezzoUnitario) || r.prezzoUnitario < 0) errori.push('Prezzo non valido.');
      if (r.autore !== 'D' && r.autore !== 'N') errori.push('Autore del prodotto sconosciuto.');
      (r.pezzi || []).forEach(function (p) {
        if (!isInt(p.C) || p.C < 0) errori.push('Costo di produzione mancante per un pezzo.');
      });
      basi.push(isInt(r.prezzoUnitario) ? r.prezzoUnitario * n : 0);
    });
    var base = basi.reduce(function (a, b) { return a + b; }, 0);
    var sconto = 0;
    if (input && input.prezzoFinale != null && input.prezzoFinale !== '') {
      if (!isInt(input.prezzoFinale) || input.prezzoFinale < 0) errori.push('Prezzo finale non valido.');
      else if (input.prezzoFinale > base) errori.push('Il prezzo finale supera il totale di listino.');
      else sconto = base - input.prezzoFinale;
    } else if (input && input.sconto) {
      if (!isInt(input.sconto) || input.sconto < 0) errori.push('Lo sconto non può essere negativo.');
      else sconto = input.sconto;
    }
    if (sconto > base) errori.push('Lo sconto supera il totale (' + formatEuro(base) + ').');
    if (base === 0 && sconto > 0) errori.push('Non si può scontare una vendita a 0 €.');
    if (errori.length) return { ok: false, errori: errori };

    var scontiRighe = ripartisci(basi, sconto);
    var QD = 0, QN = 0;
    var out = righe.map(function (r, i) {
      var n = r.pezzi.length;
      var scontiPezzi = ripartisci(r.pezzi.map(function () { return r.prezzoUnitario; }), scontiRighe[i]);
      var rq = { id: r.id, autore: r.autore, prezzoUnitario: r.prezzoUnitario, quantita: n,
        base: basi[i], sconto: scontiRighe[i], netto: 0, costo: 0, QD: 0, QN: 0, pezzi: [] };
      r.pezzi.forEach(function (p, j) {
        var P = r.prezzoUnitario - scontiPezzi[j];
        var q = quote(P, p.C, r.autore);
        rq.pezzi.push({ lotto: p.lotto, idx: p.idx, C: p.C, P: P, sconto: scontiPezzi[j],
          M: q.M, ramo: q.ramo, QD: q.QD, QN: q.QN });
        rq.netto += P; rq.costo += p.C; rq.QD += q.QD; rq.QN += q.QN;
      });
      QD += rq.QD; QN += rq.QN;
      return rq;
    });
    return { ok: true, errori: [], base: base, sconto: sconto, totale: base - sconto, QD: QD, QN: QN, righe: out };
  }

  /**
   * Verifica le quadrature obbligatorie (DAT-03) di una vendita calcolata.
   * Restituisce un elenco di problemi (vuoto se tutto torna).
   */
  function verificaVendita(v) {
    var prob = [];
    var somma = 0;
    v.righe.forEach(function (r) {
      var sp = 0, sqd = 0, sqn = 0;
      r.pezzi.forEach(function (p) {
        sp += p.P; sqd += p.QD; sqn += p.QN;
        if (p.QD + p.QN !== p.P) prob.push('QD + QN diverso da P');
        if (r.autore === 'N' && (p.QD !== 0 || p.QN !== p.P)) prob.push('Prodotto Natascia con quota Daniele');
        if (p.P < 0) prob.push('Prezzo negativo');
      });
      if (sp !== r.netto) prob.push('Somma dei pezzi diversa dalla riga');
      if (sqd !== r.QD || sqn !== r.QN) prob.push('Quote della riga non quadrano');
      somma += r.netto;
    });
    if (somma !== v.totale) prob.push('Somma delle righe diversa dall\'incasso');
    if (v.QD + v.QN !== v.totale) prob.push('Quote totali diverse dall\'incasso');
    return prob;
  }

  // ---------------------------------------------------------------- materiali e costi

  /** MAT-03: costo unitario = costo totale del lotto / quantità acquistata (centesimi, con decimali). */
  function costoUnitario(costoTotale, quantita) {
    if (!(quantita > 0)) throw new Error('La quantità deve essere maggiore di zero');
    if (!isInt(costoTotale) || costoTotale < 0) throw new Error('Costo totale non valido');
    return costoTotale / quantita;
  }

  /** Converte una quantità nell'unità base: kg -> g, g -> g, pz -> pz (MAT-02). */
  function inUnitaBase(quantita, unita) {
    if (!(quantita > 0)) throw new Error('La quantità deve essere maggiore di zero');
    if (unita === 'kg') return Math.round(quantita * 1000 * 1000) / 1000;
    if (unita === 'g' || unita === 'pz') return quantita;
    throw new Error('Unità non consentita');
  }

  /** Valore di una quantità prelevata da un lotto d'acquisto (centesimi con decimali). */
  function valorePrelievo(qta, lotto) {
    return qta * lotto.costoTotale / lotto.quantita;
  }

  /**
   * Preleva una quantità dai lotti di un materiale, dal più vecchio (FIFO, PRO-04).
   * lotti: [{ id, quantita, costoTotale, rimanente }] già in ordine di acquisto.
   * Non modifica i lotti: restituisce { prelievi: [{ lotto, quantita, valore }], mancante }.
   */
  function prelievoFIFO(lotti, qta) {
    var resta = qta, prelievi = [];
    for (var i = 0; i < lotti.length && resta > 1e-9; i++) {
      var l = lotti[i];
      if (!(l.rimanente > 1e-9)) continue;
      var q = Math.min(l.rimanente, resta);
      q = Math.round(q * 1000) / 1000;
      prelievi.push({ lotto: l.id, quantita: q, valore: valorePrelievo(q, l) });
      resta = Math.round((resta - q) * 1000) / 1000;
    }
    return { prelievi: prelievi, mancante: resta > 1e-9 ? resta : 0 };
  }

  /**
   * Stima del costo di produzione per pezzo da una distinta, ai prezzi di riferimento
   * (usata nella creazione guidata del prodotto, UX-02 / PRO-02).
   * distinta: [{ quantita, costoUnitario }] dove costoUnitario è in centesimi per unità base;
   * ore: ore di stampa per pezzo; tariffa: centesimi per ora.
   */
  function stimaCostoPezzo(distinta, ore, tariffa) {
    var tot = 0;
    (distinta || []).forEach(function (r) { tot += r.quantita * r.costoUnitario; });
    tot += (ore || 0) * (tariffa || 0);
    return arrotonda(tot);
  }

  /**
   * Costo di un lotto di produzione (PRO-02, PRO-03, ECO-05 punti 2-4).
   * fabbisogno: [{ materiale, quantita }] per UN pezzo; lottiPerMateriale: { materiale: [lotti FIFO] }.
   * Restituisce { ok, mancanze, prelievi, costoMateriali, costoCorrente, costoTotale, costoBase, resto }.
   * Il costo complessivo è riconciliato al centesimo e ripartito sui pezzi: i primi "resto"
   * pezzi costano costoBase + 1 centesimo, gli altri costoBase.
   */
  function calcolaProduzione(opts) {
    var n = opts.pezzi;
    if (!isInt(n) || n < 1) return { ok: false, errori: ['Il numero di pezzi deve essere un intero maggiore di zero.'] };
    var ore = opts.ore || 0;
    if (ore < 0) return { ok: false, errori: ['Le ore non possono essere negative.'] };
    var tariffa = opts.tariffa || 0;
    var mancanze = [], prelievi = [], costoMateriali = 0;
    (opts.fabbisogno || []).forEach(function (f) {
      if (!(f.quantita > 0)) return;
      var serve = Math.round(f.quantita * n * 1000) / 1000;
      var lotti = (opts.lottiPerMateriale || {})[f.materiale] || [];
      var r = prelievoFIFO(lotti, serve);
      if (r.mancante > 0) mancanze.push({ materiale: f.materiale, serve: serve, mancano: r.mancante });
      r.prelievi.forEach(function (p) {
        prelievi.push({ materiale: f.materiale, lotto: p.lotto, quantita: p.quantita, valore: p.valore });
        costoMateriali += p.valore;
      });
    });
    var costoCorrente = ore * n * tariffa;
    var costoTotale = arrotonda(costoMateriali + costoCorrente);
    var costoBase = Math.floor(costoTotale / n);
    return {
      ok: mancanze.length === 0,
      errori: mancanze.length ? ['Materiale insufficiente.'] : [],
      mancanze: mancanze, prelievi: prelievi,
      costoMateriali: costoMateriali, costoCorrente: costoCorrente,
      costoTotale: costoTotale, costoBase: costoBase, resto: costoTotale - costoBase * n,
      tariffa: tariffa, ore: ore, pezzi: n
    };
  }

  /** Costo congelato del pezzo numero idx (0..n-1) di un lotto di produzione. */
  function costoPezzo(lotto, idx) {
    return lotto.costoBase + (idx < lotto.resto ? 1 : 0);
  }

  // ---------------------------------------------------------------- conti

  /**
   * Saldo = somma dei movimenti del libro (CON-01). Ogni movimento ha un importo con segno:
   * positivo aumenta quanto Natascia deve a Daniele (quote, storni di versamenti/abbuoni),
   * negativo lo riduce (versamenti, abbuoni, resi).
   */
  function saldo(movimenti) {
    return (movimenti || []).reduce(function (t, m) { return t + m.importo; }, 0);
  }

  // ---------------------------------------------------------------- formati

  function formatEuro(c) {
    if (c == null || !isFinite(c)) return '—';
    var neg = c < 0;
    var a = Math.abs(Math.round(c));
    var euro = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : '') + euro + ',' + String(a % 100).padStart(2, '0') + ' €';
  }

  /** "12,5" / "12.50" / "1.234,56" / "€ 3" -> centesimi interi; null se non valido. */
  function parseEuro(s) {
    if (typeof s === 'number') return isFinite(s) ? arrotonda(s * 100) : null;
    if (s == null) return null;
    var t = String(s).replace(/[€\s]/g, '');
    if (!t) return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return arrotonda(parseFloat(t) * 100);
  }

  /** "12,5" -> 12.5 ; null se non valido. */
  function parseNumero(s) {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    if (s == null) return null;
    var t = String(s).replace(/\s/g, '');
    if (!t) return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return parseFloat(t);
  }

  function formatNumero(n, dec) {
    if (n == null || !isFinite(n)) return '—';
    var d = dec == null ? 3 : dec;
    var s = (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toString();
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return parts.join(',');
  }

  /** JSON con chiavi ordinate: serve a confrontare i dati di due invii con la stessa chiave (OFF-06). */
  function jsonCanonico(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(jsonCanonico).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ':' + jsonCanonico(v[k]); }).join(',') + '}';
  }

  return {
    REGOLE_VERSIONE: REGOLE_VERSIONE,
    TARIFFA_CORRENTE_INIZIALE: TARIFFA_CORRENTE_INIZIALE,
    arrotonda: arrotonda,
    quote: quote,
    ripartisci: ripartisci,
    calcolaVendita: calcolaVendita,
    verificaVendita: verificaVendita,
    costoUnitario: costoUnitario,
    inUnitaBase: inUnitaBase,
    prelievoFIFO: prelievoFIFO,
    stimaCostoPezzo: stimaCostoPezzo,
    calcolaProduzione: calcolaProduzione,
    costoPezzo: costoPezzo,
    saldo: saldo,
    formatEuro: formatEuro,
    parseEuro: parseEuro,
    parseNumero: parseNumero,
    formatNumero: formatNumero,
    jsonCanonico: jsonCanonico
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TataCore;

// ===== server/10_schema.js =====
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

// ===== server/20_auth.js =====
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

// ===== server/30_operazioni.js =====
/*
 * Operazioni di scrittura. Ognuna:
 *  - controlla identità, ruolo e proprietà sul server (AUT-01);
 *  - è idempotente: stessa chiave e stessi dati = stesso esito (OFF-06);
 *  - scrive tutto insieme alla fine (VEN-06), sotto il blocco dello script.
 */

// ------------------------------------------------------------------ utilità di validazione

function richiedi(cond, codice, msg) { if (!cond) throw Errore(codice, msg); }

function testo(v, nome, max, obbligatorio) {
  var s = v == null ? '' : String(v).trim();
  if (obbligatorio) richiedi(s.length > 0, 'DATI', 'Manca ' + nome + '.');
  richiedi(s.length <= (max || 200), 'DATI', nome.charAt(0).toUpperCase() + nome.slice(1) + ' troppo lungo.');
  return s;
}
function intero(v, nome, min) {
  richiedi(typeof v === 'number' && isFinite(v) && Math.floor(v) === v, 'DATI', nome + ' non valido.');
  richiedi(v >= (min == null ? 0 : min), 'DATI', nome + ' non valido.');
  return v;
}
function numero(v, nome, min) {
  richiedi(typeof v === 'number' && isFinite(v), 'DATI', nome + ' non valido.');
  richiedi(v >= (min == null ? 0 : min), 'DATI', nome + ' non valido.');
  return Math.round(v * 1000) / 1000;
}
function data(v, ctx) {
  if (v == null || v === '') return ctx.p.oggi();
  richiedi(/^\d{4}-\d{2}-\d{2}$/.test(String(v)), 'DATI', 'Data non valida.');
  return String(v);
}
function idValido(v, nome) {
  richiedi(typeof v === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(v), 'DATI', 'Identificativo ' + (nome || '') + ' non valido.');
  return v;
}
function soloNatascia(u) { richiedi(u.id === 'N', 'VIETATO', 'Operazione riservata a Natascia.'); }
function soloDaniele(u) { richiedi(u.id === 'D', 'VIETATO', 'Operazione riservata a Daniele.'); }
function proprio(u, chi, cosa) { richiedi(chi === u.id, 'VIETATO', 'Non puoi modificare ' + (cosa || 'questo elemento') + ' di un altro utente.'); }
function controllaVersione(entita, dati) {
  if (dati.versioneBase != null) {
    richiedi(dati.versioneBase === (entita.versione || 0), 'CONCORRENZA',
      'Nel frattempo è stato modificato da un altro dispositivo: aggiorna e riprova.');
  }
}
function ora(ctx) { return ctx.p.adesso().toISOString(); }
function r3(x) { return Math.round(x * 1000) / 1000; }

function impostazione(ctx, chiave, predefinito) {
  var r = ctx.db.trova('Impostazioni', chiave) || ctx.db.tutti('Impostazioni').filter(function (x) { return x.chiave === chiave; })[0];
  return r && r.valore !== '' ? r.valore : predefinito;
}
function tariffaCorrente(ctx) {
  var v = parseFloat(impostazione(ctx, 'tariffaCorrente', String(TataCore.TARIFFA_CORRENTE_INIZIALE)));
  return isFinite(v) ? v : TataCore.TARIFFA_CORRENTE_INIZIALE;
}

function movimentoMagazzino(ctx, m, op) {
  m.id = m.id || ctx.p.uuid();
  m.creato = ora(ctx);
  m.op = op;
  ctx.db.inserisci('MovimentiMagazzino', m);
  return m;
}
function movimentoConto(ctx, m, op) {
  m.id = m.id || ctx.p.uuid();
  m.creato = ora(ctx);
  m.op = op;
  ctx.db.inserisci('Conto', m);
  return m;
}
function saldoUfficiale(ctx) { return TataCore.saldo(ctx.db.tutti('Conto')); }

// ------------------------------------------------------------------ categorie

function opCategoriaSalva(ctx, u, d) {
  var id = idValido(d.id, 'categoria');
  var nome = testo(d.nome, 'il nome', 40, true);
  var c = ctx.db.trova('Categorie', id);
  if (c) {
    proprio(u, c.autore, 'la categoria');
    c.nome = nome; c.archiviata = !!d.archiviata;
    ctx.db.aggiorna('Categorie', c);
  } else {
    c = ctx.db.inserisci('Categorie', { id: id, autore: u.id, nome: nome, archiviata: false, creato: ora(ctx) });
  }
  return { id: id };
}

// ------------------------------------------------------------------ prodotti

function validaDistinta(ctx, u, distinta) {
  richiedi(Array.isArray(distinta || []), 'DATI', 'Distinta non valida.');
  return (distinta || []).map(function (r) {
    var m = ctx.db.trova('Materiali', r.materiale);
    richiedi(m, 'DATI', 'Materiale della distinta inesistente.');
    richiedi(m.proprietario === u.id, 'VIETATO', 'Puoi usare solo i tuoi materiali.');
    return { materiale: m.id, quantita: numero(r.quantita, 'Quantità di ' + m.nome, 0.001) };
  });
}

function opProdottoSalva(ctx, u, d) {
  var id = idValido(d.id, 'prodotto');
  var p = ctx.db.trova('Prodotti', id);
  var nuovo = !p;
  if (p) { proprio(u, p.autore, 'il prodotto'); controllaVersione(p, d); }
  var bozza = !!d.bozza;
  var nome = testo(d.nome, 'il nome', 80, true);
  var prezzo = d.prezzo == null || d.prezzo === '' ? null : intero(d.prezzo, 'Prezzo');
  if (!bozza) richiedi(prezzo != null, 'DATI', 'Manca il prezzo di vendita.');
  if (p && p.bozza === false && bozza) bozza = false; // un prodotto vendibile non torna bozza
  var categoria = d.categoria ? String(d.categoria) : '';
  if (categoria) {
    var c = ctx.db.trova('Categorie', categoria);
    richiedi(c && c.autore === u.id, 'DATI', 'Categoria non valida.');
  }
  var ore = u.id === 'D' ? numero(d.ore || 0, 'Ore di stampa') : 0;
  var soglia = d.sogliaScorta == null || d.sogliaScorta === '' ? 2 : intero(d.sogliaScorta, 'Soglia scorta');
  var campi = {
    nome: nome, variante: testo(d.variante, 'la variante', 60), categoria: categoria, prezzo: prezzo,
    bozza: bozza, distinta: validaDistinta(ctx, u, d.distinta), ore: ore, sogliaScorta: soglia,
    note: testo(d.note, 'le note', 500), aggiornato: ora(ctx)
  };
  if (nuovo) {
    p = { id: id, autore: u.id, archiviato: false, foto: '', versione: 0, creato: ora(ctx) };
    Object.keys(campi).forEach(function (k) { p[k] = campi[k]; });
    p.versione = 1;
    ctx.db.inserisci('Prodotti', p);
  } else {
    Object.keys(campi).forEach(function (k) { p[k] = campi[k]; });
    p.versione = (p.versione || 0) + 1;
    ctx.db.aggiorna('Prodotti', p);
  }
  return { id: id, versione: p.versione };
}

function opProdottoArchivia(ctx, u, d) {
  var p = ctx.db.trova('Prodotti', d.id);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  p.archiviato = !!d.archiviato;
  p.versione = (p.versione || 0) + 1;
  p.aggiornato = ora(ctx);
  ctx.db.aggiorna('Prodotti', p);
  return { id: p.id, archiviato: p.archiviato };
}

/** DAT-04: si può eliminare definitivamente solo una bozza senza riferimenti (resta nascosta nel foglio). */
function opProdottoElimina(ctx, u, d) {
  var p = ctx.db.trova('Prodotti', d.id);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  richiedi(p.bozza, 'VIETATO', 'Si possono eliminare solo le bozze: archivia il prodotto.');
  var usato = ctx.db.tutti('Produzioni').some(function (x) { return x.prodotto === p.id; });
  richiedi(!usato, 'VIETATO', 'Il prodotto ha già movimenti: archivialo.');
  p.archiviato = true; p.eliminato = true; p.aggiornato = ora(ctx);
  p.versione = (p.versione || 0) + 1;
  ctx.db.aggiorna('Prodotti', p);
  return { id: p.id };
}

function base64Testa(b64) {
  var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var s = String(b64).replace(/^data:[^,]*,/, '').slice(0, 16), out = [], buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = B.indexOf(s[i]);
    if (v < 0) break;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return out;
}

function tipoImmagine(b64) {
  var testa = base64Testa(b64);
  if (testa[0] === 0xff && testa[1] === 0xd8 && testa[2] === 0xff) return 'image/jpeg';
  if (testa[0] === 0x89 && testa[1] === 0x50 && testa[2] === 0x4e && testa[3] === 0x47) return 'image/png';
  if (testa[0] === 0x52 && testa[1] === 0x49 && testa[2] === 0x46 && testa[3] === 0x46 &&
      testa[8] === 0x57 && testa[9] === 0x45 && testa[10] === 0x42 && testa[11] === 0x50) return 'image/webp';
  return null;
}
var FOTO_MAX_BYTE = 1500000;

/** UX-04 / SIC-02: foto del prodotto, controllata per tipo effettivo e dimensione. */
function opProdottoFoto(ctx, u, d) {
  var p = ctx.db.trova('Prodotti', d.prodotto);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  var vecchia = p.foto ? ctx.db.trova('Foto', p.foto) : null;
  if (d.rimuovi) {
    p.foto = '';
  } else {
    richiedi(typeof d.dati === 'string' && d.dati.length > 20, 'DATI', 'Immagine mancante.');
    var dimensione = Math.floor(d.dati.length * 3 / 4);
    richiedi(dimensione <= FOTO_MAX_BYTE, 'DATI', 'Immagine troppo grande (massimo 1,5 MB).');
    var mime = tipoImmagine(d.dati);
    richiedi(mime, 'DATI', 'Formato immagine non riconosciuto (JPEG, PNG o WebP).');
    var fileId = ctx.p.salvaFoto(d.dati, mime, 'prodotto-' + p.id);
    var f = ctx.db.inserisci('Foto', { id: ctx.p.uuid(), prodotto: p.id, autore: u.id, fileId: fileId, mime: mime,
      dimensione: dimensione, creato: ora(ctx), rimossa: false });
    p.foto = f.id;
  }
  if (vecchia) {
    vecchia.rimossa = true;
    ctx.db.aggiorna('Foto', vecchia);
    ctx.p.eliminaFoto(vecchia.fileId);
  }
  p.versione = (p.versione || 0) + 1;
  p.aggiornato = ora(ctx);
  ctx.db.aggiorna('Prodotti', p);
  return { id: p.id, foto: p.foto, versione: p.versione };
}

// ------------------------------------------------------------------ materiali e acquisti

var TIPI_MATERIALE = ['filamento', 'filato', 'componente', 'confezione', 'altro'];

function opMaterialeSalva(ctx, u, d) {
  var id = idValido(d.id, 'materiale');
  var m = ctx.db.trova('Materiali', id);
  if (m) { proprio(u, m.proprietario, 'il materiale'); controllaVersione(m, d); }
  var tipo = String(d.tipo || '');
  richiedi(TIPI_MATERIALE.indexOf(tipo) >= 0, 'DATI', 'Tipo di materiale non valido.');
  var unita = String(d.unita || '');
  richiedi(unita === 'g' || unita === 'pz', 'DATI', 'Unità non valida: grammi o pezzi.');
  if (m && m.unita !== unita) {
    var haLotti = ctx.db.tutti('LottiAcquisto').some(function (l) { return l.materiale === id; });
    richiedi(!haLotti, 'VIETATO', 'Non puoi cambiare l\'unità di un materiale già acquistato.');
  }
  var campi = {
    tipo: tipo, nome: testo(d.nome, 'il nome', 80, true), colore: testo(d.colore, 'il colore', 40),
    unita: unita, prezzoRif: d.prezzoRif == null || d.prezzoRif === '' ? (m ? m.prezzoRif : 0) : numero(d.prezzoRif, 'Prezzo'),
    sogliaMinima: d.sogliaMinima == null || d.sogliaMinima === '' ? 0 : numero(d.sogliaMinima, 'Soglia'),
    confezione: testo(d.confezione, 'la confezione', 60), aggiornato: ora(ctx)
  };
  if (!m) {
    m = { id: id, proprietario: u.id, archiviato: false, creato: ora(ctx), versione: 0 };
    Object.keys(campi).forEach(function (k) { m[k] = campi[k]; });
    m.versione = 1;
    ctx.db.inserisci('Materiali', m);
  } else {
    Object.keys(campi).forEach(function (k) { m[k] = campi[k]; });
    m.versione = (m.versione || 0) + 1;
    ctx.db.aggiorna('Materiali', m);
  }
  return { id: id, versione: m.versione };
}

function opMaterialeArchivia(ctx, u, d) {
  var m = ctx.db.trova('Materiali', d.id);
  richiedi(m, 'NON_TROVATO', 'Materiale inesistente.');
  proprio(u, m.proprietario, 'il materiale');
  m.archiviato = !!d.archiviato;
  m.versione = (m.versione || 0) + 1;
  ctx.db.aggiorna('Materiali', m);
  return { id: m.id, archiviato: m.archiviato };
}

/** Prezzo di riferimento: €/kg per i materiali a peso, €/pezzo per gli altri (centesimi). */
function costoUnitarioRif(m) { return m.unita === 'g' ? (m.prezzoRif || 0) / 1000 : (m.prezzoRif || 0); }

/** MAT-01 / MAT-03 / PRO-07: acquisto (o giacenza iniziale) di un lotto di materiale. */
function opMaterialeAcquisto(ctx, u, d, op) {
  var m = ctx.db.trova('Materiali', d.materiale);
  richiedi(m, 'NON_TROVATO', 'Materiale inesistente.');
  proprio(u, m.proprietario, 'il materiale');
  var unitaIns = String(d.unita || m.unita);
  if (m.unita === 'g') richiedi(unitaIns === 'g' || unitaIns === 'kg', 'DATI', 'Per questo materiale usa grammi o chilogrammi.');
  else richiedi(unitaIns === 'pz', 'DATI', 'Per questo materiale usa i pezzi.');
  richiedi(typeof d.quantita === 'number' && d.quantita > 0, 'DATI', 'La quantità deve essere maggiore di zero.');
  var q = r3(TataCore.inUnitaBase(d.quantita, unitaIns));
  var costo = intero(d.costoTotale, 'Costo totale');
  var tipo = d.iniziale ? 'iniziale' : 'acquisto';
  var id = idValido(d.id || op, 'lotto');
  richiedi(!ctx.db.trova('LottiAcquisto', id), 'DATI', 'Lotto già registrato.');
  var l = ctx.db.inserisci('LottiAcquisto', {
    id: id, materiale: m.id, proprietario: u.id, data: data(d.data, ctx), lotto: testo(d.lotto, 'il lotto', 40),
    quantita: q, costoTotale: costo, rimanente: q, tipo: tipo, nota: testo(d.nota, 'la nota', 200), creato: ora(ctx), op: op
  });
  movimentoMagazzino(ctx, { data: l.data, tipo: tipo, autore: u.id, materiale: m.id, lottoAcquisto: l.id,
    quantita: q, valore: costo, causale: tipo === 'iniziale' ? 'Giacenza iniziale' : 'Acquisto' }, op);
  // Il prezzo di riferimento segue l'ultimo acquisto (serve solo alle stime dei nuovi prodotti).
  var cu = TataCore.costoUnitario(costo, q);
  m.prezzoRif = Math.round((m.unita === 'g' ? cu * 1000 : cu) * 1000) / 1000;
  m.versione = (m.versione || 0) + 1;
  ctx.db.aggiorna('Materiali', m);
  return { id: l.id, costoUnitario: cu };
}

function lottiDisponibili(ctx, materiale) {
  return ctx.db.tutti('LottiAcquisto').filter(function (l) { return l.materiale === materiale && l.rimanente > 1e-9; })
    .sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.creato < b.creato ? -1 : a.creato > b.creato ? 1 : 0); });
}
function giacenzaMateriale(ctx, materiale) {
  return r3(lottiDisponibili(ctx, materiale).reduce(function (t, l) { return t + l.rimanente; }, 0));
}

/** Rettifica della quantità rimasta di un materiale (con causale, PRO-06). */
function opMaterialeRettifica(ctx, u, d, op) {
  var m = ctx.db.trova('Materiali', d.materiale);
  richiedi(m, 'NON_TROVATO', 'Materiale inesistente.');
  proprio(u, m.proprietario, 'il materiale');
  var nuova = numero(d.nuovaQuantita, 'Quantità rimasta');
  var causale = testo(d.causale, 'la causale', 200, true);
  var attuale = giacenzaMateriale(ctx, m.id);
  var delta = r3(nuova - attuale);
  if (delta === 0) return { delta: 0 };
  if (delta < 0) {
    var r = TataCore.prelievoFIFO(lottiDisponibili(ctx, m.id), -delta);
    r.prelievi.forEach(function (p) {
      var l = ctx.db.trova('LottiAcquisto', p.lotto);
      l.rimanente = r3(l.rimanente - p.quantita);
      ctx.db.aggiorna('LottiAcquisto', l);
      movimentoMagazzino(ctx, { data: data(d.data, ctx), tipo: 'rettifica', autore: u.id, materiale: m.id,
        lottoAcquisto: l.id, quantita: -p.quantita, valore: -TataCore.arrotonda(p.valore), causale: causale }, op);
    });
  } else {
    var costo = TataCore.arrotonda(delta * costoUnitarioRif(m));
    var l2 = ctx.db.inserisci('LottiAcquisto', { id: ctx.p.uuid(), materiale: m.id, proprietario: u.id, data: data(d.data, ctx),
      lotto: 'rettifica', quantita: delta, costoTotale: costo, rimanente: delta, tipo: 'rettifica', nota: causale, creato: ora(ctx), op: op });
    movimentoMagazzino(ctx, { data: l2.data, tipo: 'rettifica', autore: u.id, materiale: m.id, lottoAcquisto: l2.id,
      quantita: delta, valore: costo, causale: causale }, op);
  }
  return { delta: delta };
}

// ------------------------------------------------------------------ produzioni e prodotti finiti

function prossimoNumero(ctx, tab) {
  return ctx.db.tutti(tab).reduce(function (mx, r) { return Math.max(mx, r.numero || 0); }, 0) + 1;
}

/** PRO-03: lotto di produzione con consumi, tariffe e costi congelati. */
function opProduzioneRegistra(ctx, u, d, op) {
  var p = ctx.db.trova('Prodotti', d.prodotto);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  richiedi(!p.bozza, 'DATI', 'Completa la bozza prima di produrla.');
  var n = intero(d.pezzi, 'Numero di pezzi', 1);
  richiedi(n <= 2000, 'DATI', 'Numero di pezzi troppo alto.');
  var fabbisogno = p.distinta || [];
  var lottiPer = {};
  fabbisogno.forEach(function (f) { lottiPer[f.materiale] = lottiDisponibili(ctx, f.materiale); });
  var tariffa = u.id === 'D' ? tariffaCorrente(ctx) : 0;
  var ore = u.id === 'D' ? (p.ore || 0) : 0;
  var calc = TataCore.calcolaProduzione({ pezzi: n, ore: ore, tariffa: tariffa, fabbisogno: fabbisogno, lottiPerMateriale: lottiPer });
  if (!calc.ok) {
    var dett = (calc.mancanze || []).map(function (x) {
      var m = ctx.db.trova('Materiali', x.materiale);
      return (m ? m.nome : 'materiale') + ': mancano ' + TataCore.formatNumero(x.mancano) + ' ' + (m ? m.unita : '');
    }).join('; ');
    throw Errore('MATERIALE_INSUFFICIENTE', (calc.errori[0] || 'Dati non validi.') + (dett ? ' ' + dett + '.' : ''));
  }
  var id = idValido(d.id || op, 'produzione');
  richiedi(!ctx.db.trova('Produzioni', id), 'DATI', 'Produzione già registrata.');
  var giorno = data(d.data, ctx);
  calc.prelievi.forEach(function (pr) {
    var l = ctx.db.trova('LottiAcquisto', pr.lotto);
    l.rimanente = r3(l.rimanente - pr.quantita);
    ctx.db.aggiorna('LottiAcquisto', l);
    movimentoMagazzino(ctx, { data: giorno, tipo: 'consumo', autore: u.id, materiale: pr.materiale, lottoAcquisto: pr.lotto,
      produzione: id, quantita: -pr.quantita, valore: -Math.round(pr.valore * 1000) / 1000, causale: 'Produzione' }, op);
  });
  var liberi = [];
  for (var i = 0; i < n; i++) liberi.push(i);
  var lotto = ctx.db.inserisci('Produzioni', {
    id: id, numero: prossimoNumero(ctx, 'Produzioni'), prodotto: p.id, autore: u.id, data: giorno, pezzi: n,
    fabbisogno: fabbisogno, prelievi: calc.prelievi.map(function (x) { return { materiale: x.materiale, lotto: x.lotto, quantita: x.quantita, valore: Math.round(x.valore * 1000) / 1000 }; }),
    ore: ore, tariffa: tariffa, costoMateriali: Math.round(calc.costoMateriali * 1000) / 1000, costoCorrente: calc.costoCorrente,
    costoTotale: calc.costoTotale, costoBase: calc.costoBase, resto: calc.resto, liberi: liberi, iniziale: false,
    regole: TataCore.REGOLE_VERSIONE, nota: testo(d.nota, 'la nota', 200), creato: ora(ctx), op: op
  });
  movimentoMagazzino(ctx, { data: giorno, tipo: 'carico', autore: u.id, prodotto: p.id, produzione: id, quantita: n,
    pezzi: liberi, valore: calc.costoTotale, causale: 'Produzione' }, op);
  return { id: id, numero: lotto.numero, costoTotale: calc.costoTotale, costoBase: calc.costoBase, resto: calc.resto };
}

/** PRO-07: giacenza iniziale di prodotti finiti con costo documentato, senza vendite fittizie. */
function opProduzioneIniziale(ctx, u, d, op) {
  var p = ctx.db.trova('Prodotti', d.prodotto);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  var n = intero(d.pezzi, 'Numero di pezzi', 1);
  var costoPezzo = intero(d.costoPezzo, 'Costo per pezzo');
  var gia = ctx.db.tutti('Produzioni').some(function (x) { return x.prodotto === p.id && x.iniziale; });
  richiedi(!gia || d.conferma === true, 'DUPLICATO_INIZIALE',
    'Esiste già una giacenza iniziale per questo prodotto. Conferma se vuoi aggiungerne un\'altra.');
  var id = idValido(d.id || op, 'produzione');
  var liberi = [];
  for (var i = 0; i < n; i++) liberi.push(i);
  var giorno = data(d.data, ctx);
  ctx.db.inserisci('Produzioni', {
    id: id, numero: prossimoNumero(ctx, 'Produzioni'), prodotto: p.id, autore: u.id, data: giorno, pezzi: n,
    fabbisogno: [], prelievi: [], ore: 0, tariffa: 0, costoMateriali: costoPezzo * n, costoCorrente: 0,
    costoTotale: costoPezzo * n, costoBase: costoPezzo, resto: 0, liberi: liberi, iniziale: true,
    regole: TataCore.REGOLE_VERSIONE, nota: testo(d.nota, 'la nota', 200) || 'Giacenza iniziale', creato: ora(ctx), op: op
  });
  movimentoMagazzino(ctx, { data: giorno, tipo: 'iniziale', autore: u.id, prodotto: p.id, produzione: id, quantita: n,
    pezzi: liberi, valore: costoPezzo * n, causale: 'Giacenza iniziale' }, op);
  return { id: id };
}

function lottiProdotto(ctx, prodotto) {
  return ctx.db.tutti('Produzioni').filter(function (x) { return x.prodotto === prodotto && (x.liberi || []).length; })
    .sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.numero || 0) - (b.numero || 0); });
}

/** Pezzi finiti da prelevare, dal lotto più vecchio (FIFO). */
function prelevaPezzi(ctx, prodotto, n) {
  var out = [];
  lottiProdotto(ctx, prodotto).forEach(function (l) {
    (l.liberi || []).slice().sort(function (a, b) { return a - b; }).forEach(function (idx) {
      if (out.length < n) out.push({ produzione: l.id, idx: idx });
    });
  });
  return out;
}

var TIPI_RETTIFICA_PRODOTTO = ['difetto', 'scarto', 'omaggio', 'perdita', 'rettifica'];

/** PRO-06: difetti, scarti, omaggi e rettifiche dei prodotti finiti, sempre motivati. */
function opProdottoRettifica(ctx, u, d, op) {
  var p = ctx.db.trova('Prodotti', d.prodotto);
  richiedi(p, 'NON_TROVATO', 'Prodotto inesistente.');
  proprio(u, p.autore, 'il prodotto');
  var tipo = String(d.tipo || '');
  richiedi(TIPI_RETTIFICA_PRODOTTO.indexOf(tipo) >= 0, 'DATI', 'Motivo non valido.');
  var causale = testo(d.causale, 'la causale', 200, tipo !== 'omaggio');
  var n = intero(d.pezzi, 'Numero di pezzi', 1);
  var pezzi = prelevaPezzi(ctx, p.id, n);
  richiedi(pezzi.length === n, 'SCORTE', 'In magazzino ci sono solo ' + pezzi.length + ' pezzi.');
  var perLotto = {};
  pezzi.forEach(function (x) { (perLotto[x.produzione] = perLotto[x.produzione] || []).push(x.idx); });
  Object.keys(perLotto).forEach(function (lid) {
    var l = ctx.db.trova('Produzioni', lid);
    l.liberi = l.liberi.filter(function (i) { return perLotto[lid].indexOf(i) < 0; });
    ctx.db.aggiorna('Produzioni', l);
    var valore = perLotto[lid].reduce(function (t, i) { return t + TataCore.costoPezzo(l, i); }, 0);
    movimentoMagazzino(ctx, { data: data(d.data, ctx), tipo: tipo, autore: u.id, prodotto: p.id, produzione: lid,
      quantita: -perLotto[lid].length, pezzi: perLotto[lid], valore: -valore, causale: causale || 'Omaggio' }, op);
  });
  return { pezzi: n };
}

// ------------------------------------------------------------------ vendite

var METODI = ['contanti', 'elettronico', 'altro'];

/** Controlla la richiesta di vendita contro le giacenze attuali. Restituisce { problemi, righe } senza scrivere. */
function preparaVendita(ctx, d) {
  var problemi = [];
  var usati = {};
  var righe = (d.righe || []).map(function (r) {
    var p = ctx.db.trova('Prodotti', r.prodotto);
    if (!p) { problemi.push('Prodotto non trovato.'); return null; }
    var pezzi = (r.pezzi || []).map(function (pz) {
      var l = ctx.db.trova('Produzioni', pz.produzione);
      var chiave = pz.produzione + '#' + pz.idx;
      if (usati[chiave]) problemi.push('Lo stesso pezzo compare due volte.');
      usati[chiave] = true;
      if (!l || l.prodotto !== p.id) { problemi.push(p.nome + ': lotto non trovato.'); return null; }
      if ((l.liberi || []).indexOf(pz.idx) < 0) {
        problemi.push(p.nome + ': il pezzo del lotto ' + (l.numero || '') + ' non è più disponibile.');
        return null;
      }
      return { lotto: l.id, idx: pz.idx, C: TataCore.costoPezzo(l, pz.idx) };
    });
    return { id: r.id, prodotto: p, autore: p.autore, prezzoUnitario: r.prezzoUnitario, pezzi: pezzi, nome: p.nome + (p.variante ? ' · ' + p.variante : '') };
  });
  var ok = problemi.length === 0 && righe.every(function (r) { return r && r.pezzi.every(Boolean); });
  var calcolo = null;
  if (ok) {
    calcolo = TataCore.calcolaVendita({
      righe: righe.map(function (r) { return { id: r.id, autore: r.autore, prezzoUnitario: r.prezzoUnitario, pezzi: r.pezzi }; }),
      sconto: d.sconto || 0, prezzoFinale: d.prezzoFinale
    });
    if (!calcolo.ok) problemi = problemi.concat(calcolo.errori);
    else {
      if (calcolo.totale === 0 && !d.gratuita) problemi.push('Vendita a 0 € non indicata come gratuita.');
      if (d.anteprima && (d.anteprima.totale !== calcolo.totale || d.anteprima.QD !== calcolo.QD)) {
        problemi.push('I conti del telefono non coincidono con quelli del server (incasso ' +
          TataCore.formatEuro(d.anteprima.totale) + ' sul telefono, ' + TataCore.formatEuro(calcolo.totale) + ' ricalcolato).');
      }
    }
  }
  return { problemi: problemi, righe: righe, calcolo: calcolo };
}

function validaStrutturaVendita(d) {
  richiedi(Array.isArray(d.righe) && d.righe.length > 0, 'DATI', 'Aggiungi almeno un prodotto.');
  richiedi(d.righe.length <= 100, 'DATI', 'Troppe righe.');
  d.righe.forEach(function (r) {
    idValido(r.id, 'riga');
    richiedi(typeof r.prodotto === 'string', 'DATI', 'Prodotto mancante.');
    intero(r.prezzoUnitario, 'Prezzo');
    richiedi(Array.isArray(r.pezzi) && r.pezzi.length > 0 && r.pezzi.length <= 1000, 'DATI', 'Quantità non valida.');
    r.pezzi.forEach(function (pz) {
      richiedi(typeof pz.produzione === 'string', 'DATI', 'Lotto mancante.');
      intero(pz.idx, 'Pezzo');
    });
  });
  if (d.sconto != null) intero(d.sconto, 'Sconto');
  if (d.prezzoFinale != null && d.prezzoFinale !== '') intero(d.prezzoFinale, 'Prezzo finale');
  if (d.commissioni != null && d.commissioni !== '') intero(d.commissioni, 'Commissioni');
  richiedi(!d.metodo || METODI.indexOf(d.metodo) >= 0, 'DATI', 'Metodo di pagamento non valido.');
}

/** VEN-06: scarico dei pezzi, righe, quote e libro dei movimenti confermati insieme. */
function contabilizzaVendita(ctx, u, v, prep, op) {
  var c = prep.calcolo;
  var problemi = TataCore.verificaVendita(c);
  richiedi(problemi.length === 0, 'QUADRATURA', 'Errore di quadratura: ' + problemi.join(', '));
  var mod = {};
  c.righe.forEach(function (rc, i) {
    var r = prep.righe[i];
    rc.pezzi.forEach(function (pz) {
      var l = mod[pz.lotto] || ctx.db.trova('Produzioni', pz.lotto);
      mod[pz.lotto] = l;
      l.liberi = l.liberi.filter(function (x) { return x !== pz.idx; });
    });
    ctx.db.inserisci('RigheVendita', {
      id: rc.id, vendita: v.id, prodotto: r.prodotto.id, autore: r.autore, nome: r.nome, quantita: rc.quantita,
      prezzoListino: r.prodotto.prezzo, prezzoUnitario: rc.prezzoUnitario, base: rc.base, sconto: rc.sconto,
      netto: rc.netto, costo: rc.costo, QD: rc.QD, QN: rc.QN, pezzi: rc.pezzi, resi: []
    });
    var perLotto = {};
    rc.pezzi.forEach(function (pz) { (perLotto[pz.lotto] = perLotto[pz.lotto] || []).push(pz); });
    Object.keys(perLotto).forEach(function (lid) {
      movimentoMagazzino(ctx, { data: v.data, tipo: 'vendita', autore: u.id, prodotto: r.prodotto.id, produzione: lid,
        quantita: -perLotto[lid].length, pezzi: perLotto[lid].map(function (x) { return x.idx; }),
        valore: -perLotto[lid].reduce(function (t, x) { return t + x.C; }, 0), causale: 'Vendita n. ' + v.numero, riferimento: v.id }, op);
    });
  });
  Object.keys(mod).forEach(function (k) { ctx.db.aggiorna('Produzioni', mod[k]); });
  v.base = c.base; v.sconto = c.sconto; v.totale = c.totale; v.QD = c.QD; v.QN = c.QN;
  v.stato = 'contabilizzata'; v.motivo = ''; v.contabilizzata = ora(ctx);
  if (c.QD !== 0) {
    movimentoConto(ctx, { data: v.data, tipo: 'quota', importo: c.QD, autore: u.id, causale: 'Quota vendita n. ' + v.numero,
      vendita: v.id }, op);
  }
  if (v.commissioni > 0 && !ctx.db.tutti('Spese').some(function (s) { return s.vendita === v.id; })) {
    ctx.db.inserisci('Spese', { id: ctx.p.uuid(), data: v.data, importo: v.commissioni, categoria: 'commissioni', pagante: 'N',
      mercatino: v.mercatino, nota: 'Commissioni vendita n. ' + v.numero, stornata: false, vendita: v.id, creato: ora(ctx), op: op });
  }
}

/**
 * OFF-11: la vendita viene sempre ricevuta e conservata (ricevuta tecnica). Se pezzi, lotti o
 * conti non tornano resta "da verificare", senza scarichi né quote nel saldo ufficiale.
 */
function opVenditaRegistra(ctx, u, d, op) {
  soloNatascia(u);
  validaStrutturaVendita(d);
  var id = idValido(d.id || op, 'vendita');
  richiedi(!ctx.db.trova('Vendite', id), 'DATI', 'Vendita già registrata.');
  var mercatino = d.mercatino ? String(d.mercatino) : '';
  if (mercatino) richiedi(ctx.db.trova('Mercatini', mercatino), 'DATI', 'Mercatino non trovato.');
  var v = {
    id: id, numero: prossimoNumero(ctx, 'Vendite'), data: data(d.data, ctx), registrataDa: u.id,
    metodo: d.metodo || 'contanti', mercatino: mercatino, note: testo(d.note, 'le note', 300),
    commissioni: d.commissioni || 0, scontoRichiesto: d.sconto || 0,
    prezzoFinale: d.prezzoFinale == null || d.prezzoFinale === '' ? null : d.prezzoFinale,
    base: 0, sconto: 0, totale: 0, QD: 0, QN: 0, stato: 'da_verificare', motivo: '', gratuita: !!d.gratuita,
    regole: TataCore.REGOLE_VERSIONE, oraLocale: testo(d.oraLocale, 'l\'ora', 40), ricevuta: ora(ctx),
    contabilizzata: '', richiesta: d, risoluzione: '', op: op
  };
  var prep = preparaVendita(ctx, d);
  if (prep.problemi.length) {
    v.motivo = prep.problemi.join(' ');
    // anteprima conservata ma esclusa dal saldo ufficiale
    if (d.anteprima) { v.totale = d.anteprima.totale || 0; v.QD = d.anteprima.QD || 0; v.QN = (d.anteprima.totale || 0) - (d.anteprima.QD || 0); }
    ctx.db.inserisci('Vendite', v);
    return { id: id, numero: v.numero, stato: v.stato, motivo: v.motivo };
  }
  ctx.db.inserisci('Vendite', v);
  contabilizzaVendita(ctx, u, v, prep, op);
  ctx.db.aggiorna('Vendite', v);
  return { id: id, numero: v.numero, stato: v.stato, totale: v.totale, QD: v.QD };
}

/** OFF-12: risoluzione assistita e tracciata di una vendita da verificare. */
function opVenditaRisolvi(ctx, u, d, op) {
  soloNatascia(u);
  var v = ctx.db.trova('Vendite', d.vendita);
  richiedi(v, 'NON_TROVATO', 'Vendita inesistente.');
  richiedi(v.stato === 'da_verificare', 'DATI', 'La vendita non è da verificare.');
  var causale = testo(d.causale, 'la causale', 300, true);
  if (d.azione === 'annulla') {
    v.stato = 'annullata';
    v.risoluzione = 'Annullata senza contabilizzazione: ' + causale;
    ctx.db.aggiorna('Vendite', v);
    return { id: v.id, stato: v.stato };
  }
  richiedi(d.azione === 'rialloca', 'DATI', 'Azione non valida.');
  var orig = v.richiesta || {};
  var nuova = JSON.parse(JSON.stringify(orig));
  richiedi(Array.isArray(d.righe) && d.righe.length === (orig.righe || []).length, 'DATI', 'Righe non coerenti con la vendita.');
  nuova.righe = orig.righe.map(function (r, i) {
    var nr = d.righe[i];
    richiedi(nr.id === r.id && nr.pezzi && nr.pezzi.length === r.pezzi.length, 'DATI', 'Quantità o prodotti diversi dall\'incasso originale.');
    return { id: r.id, prodotto: r.prodotto, prezzoUnitario: r.prezzoUnitario, pezzi: nr.pezzi };
  });
  nuova.anteprima = d.anteprima;
  validaStrutturaVendita(nuova);
  var prep = preparaVendita(ctx, nuova);
  richiedi(prep.problemi.length === 0, 'SCORTE', prep.problemi.join(' '));
  v.richiesta = { originale: orig, riallocata: nuova };
  contabilizzaVendita(ctx, u, v, prep, op);
  v.risoluzione = 'Riallocata ai lotti disponibili: ' + causale;
  ctx.db.aggiorna('Vendite', v);
  return { id: v.id, stato: v.stato, totale: v.totale, QD: v.QD };
}

/**
 * RES-01..04: reso parziale per pezzi o annullamento totale, ai valori originali.
 * Il prodotto rientra in magazzino solo se rivendibile; il saldo può diventare negativo.
 */
function opVenditaReso(ctx, u, d, op) {
  soloNatascia(u);
  var v = ctx.db.trova('Vendite', d.vendita);
  richiedi(v, 'NON_TROVATO', 'Vendita inesistente.');
  richiedi(v.stato === 'contabilizzata', 'DATI', 'Si possono rendere solo vendite contabilizzate.');
  var causale = testo(d.causale, 'la causale', 300, true);
  var righe = ctx.db.tutti('RigheVendita').filter(function (r) { return r.vendita === v.id; });
  var richieste = d.tutto ? righe.map(function (r) {
    var pos = [];
    for (var i = 0; i < r.pezzi.length; i++) if ((r.resi || []).indexOf(i) < 0) pos.push(i);
    return { riga: r.id, posizioni: pos };
  }).filter(function (x) { return x.posizioni.length; }) : (d.resi || []);
  richiedi(richieste.length > 0, 'DATI', 'Indica i pezzi da rendere.');
  var rivendibile = !!d.rivendibile;
  var giorno = data(d.data, ctx);
  var QD = 0, rimborso = 0, pezziResi = 0;
  richieste.forEach(function (rq) {
    var r = righe.filter(function (x) { return x.id === rq.riga; })[0];
    richiedi(r, 'DATI', 'Riga non trovata.');
    var resi = (r.resi || []).slice();
    (rq.posizioni || []).forEach(function (pos) {
      intero(pos, 'Pezzo');
      richiedi(pos < r.pezzi.length, 'DATI', 'Pezzo inesistente.');
      richiedi(resi.indexOf(pos) < 0, 'DATI', 'Pezzo già reso.');
      resi.push(pos);
      var pz = r.pezzi[pos];
      QD += pz.QD; rimborso += pz.P; pezziResi++;
      var l = ctx.db.trova('Produzioni', pz.lotto);
      if (rivendibile && l) {
        l.liberi = (l.liberi || []).concat([pz.idx]).sort(function (a, b) { return a - b; });
        ctx.db.aggiorna('Produzioni', l);
      }
      movimentoMagazzino(ctx, { data: giorno, tipo: rivendibile ? 'reso' : 'reso_scarto', autore: u.id, prodotto: r.prodotto,
        produzione: pz.lotto, quantita: rivendibile ? 1 : 0, pezzi: [pz.idx], valore: rivendibile ? pz.C : 0,
        causale: causale + ' (rimborso ' + TataCore.formatEuro(pz.P) + ')', riferimento: v.id }, op);
    });
    r.resi = resi;
    ctx.db.aggiorna('RigheVendita', r);
  });
  if (QD !== 0) {
    movimentoConto(ctx, { data: giorno, tipo: 'reso', importo: -QD, autore: u.id,
      causale: (d.tutto ? 'Annullamento' : 'Reso') + ' vendita n. ' + v.numero + ': ' + causale, metodo: d.metodoRimborso || '', vendita: v.id }, op);
  }
  var tuttiResi = righe.every(function (r) { return (r.resi || []).length === r.pezzi.length; });
  if (tuttiResi) { v.stato = 'stornata'; v.risoluzione = (d.tutto ? 'Annullata: ' : 'Resa per intero: ') + causale; ctx.db.aggiorna('Vendite', v); }
  return { pezzi: pezziResi, rimborso: rimborso, QD: QD, stato: v.stato };
}

// ------------------------------------------------------------------ conti

/** CON-02: versamento di Natascia a Daniele, anche "Salda tutto". */
function opContoVersamento(ctx, u, d, op) {
  soloNatascia(u);
  var s = saldoUfficiale(ctx);
  var importo;
  if (d.saldaTutto) {
    richiedi(s > 0, 'SALDO', 'Non c\'è nulla da saldare.');
    importo = s;
  } else {
    importo = intero(d.importo, 'Importo', 1);
  }
  var m = movimentoConto(ctx, { data: data(d.data, ctx), tipo: 'versamento', importo: -importo, autore: u.id,
    causale: testo(d.nota, 'la nota', 200) || (d.saldaTutto ? 'Salda tutto' : 'Versamento'), metodo: d.metodo || 'contanti' }, op);
  return { id: m.id, importo: importo, saldo: s - importo };
}

/** CON-04 / CON-06: abbuono di Daniele, non oltre il saldo positivo esistente. */
function opContoAbbuono(ctx, u, d, op) {
  soloDaniele(u);
  var importo = intero(d.importo, 'Importo', 1);
  var motivo = testo(d.motivazione, 'la motivazione', 200, true);
  var s = saldoUfficiale(ctx);
  richiedi(importo <= s, 'SALDO', 'L\'abbuono non può superare il saldo (' + TataCore.formatEuro(Math.max(0, s)) + ').');
  var m = movimentoConto(ctx, { data: data(d.data, ctx), tipo: 'abbuono', importo: -importo, autore: u.id, causale: motivo,
    vendita: d.vendita || '', riga: d.prodotto || '' }, op);
  return { id: m.id, saldo: s - importo };
}

/** CON-05: storno con movimento inverso collegato (mai cancellazione). */
function opContoStorno(ctx, u, d, op) {
  var m = ctx.db.trova('Conto', d.movimento);
  richiedi(m, 'NON_TROVATO', 'Movimento inesistente.');
  richiedi(!m.stornato, 'DATI', 'Movimento già stornato.');
  var causale = testo(d.causale, 'la causale', 200, true);
  if (m.tipo === 'abbuono') soloDaniele(u);
  else if (m.tipo === 'versamento' || m.tipo === 'iniziale') soloNatascia(u);
  else throw Errore('VIETATO', 'Le quote si correggono con un reso o un annullamento della vendita.');
  m.stornato = true;
  ctx.db.aggiorna('Conto', m);
  var s = movimentoConto(ctx, { data: data(d.data, ctx), tipo: 'storno_' + m.tipo, importo: -m.importo, autore: u.id,
    causale: causale, collegato: m.id }, op);
  return { id: s.id, saldo: saldoUfficiale(ctx) };
}

/** PRO-07: saldo iniziale dovuto a Daniele (o credito di Natascia se negativo), una sola volta. */
function opContoIniziale(ctx, u, d, op) {
  soloNatascia(u);
  var importo = intero(d.importo, 'Importo', -100000000);
  richiedi(importo !== 0, 'DATI', 'Importo non valido.');
  var gia = ctx.db.tutti('Conto').some(function (m) { return m.tipo === 'iniziale' && !m.stornato; });
  richiedi(!gia, 'DUPLICATO_INIZIALE', 'Il saldo iniziale è già stato registrato: stornalo prima di inserirne un altro.');
  var m = movimentoConto(ctx, { data: data(d.data, ctx), tipo: 'iniziale', importo: importo, autore: u.id,
    causale: testo(d.nota, 'la nota', 200) || 'Saldo iniziale' }, op);
  return { id: m.id };
}

// ------------------------------------------------------------------ spese, mercatini, impostazioni

var CATEGORIE_SPESA = ['stand', 'viaggio', 'commissioni', 'altro'];

function opSpesaRegistra(ctx, u, d, op) {
  var id = idValido(d.id || op, 'spesa');
  richiedi(!ctx.db.trova('Spese', id), 'DATI', 'Spesa già registrata.');
  var categoria = String(d.categoria || '');
  richiedi(CATEGORIE_SPESA.indexOf(categoria) >= 0, 'DATI', 'Categoria di spesa non valida.');
  var mercatino = d.mercatino ? String(d.mercatino) : '';
  if (mercatino) richiedi(ctx.db.trova('Mercatini', mercatino), 'DATI', 'Mercatino non trovato.');
  ctx.db.inserisci('Spese', { id: id, data: data(d.data, ctx), importo: intero(d.importo, 'Importo', 1), categoria: categoria,
    pagante: u.id, mercatino: mercatino, nota: testo(d.nota, 'la descrizione', 200, true), stornata: false, creato: ora(ctx), op: op });
  return { id: id };
}

function opSpesaStorna(ctx, u, d, op) {
  var s = ctx.db.trova('Spese', d.spesa);
  richiedi(s, 'NON_TROVATO', 'Spesa inesistente.');
  proprio(u, s.pagante, 'la spesa');
  richiedi(!s.stornata && !s.stornoDi, 'DATI', 'Spesa già stornata.');
  var causale = testo(d.causale, 'la causale', 200, true);
  s.stornata = true;
  ctx.db.aggiorna('Spese', s);
  var id = ctx.p.uuid();
  ctx.db.inserisci('Spese', { id: id, data: data(d.data, ctx), importo: -s.importo, categoria: s.categoria, pagante: s.pagante,
    mercatino: s.mercatino, nota: 'Storno: ' + causale, stornata: false, stornoDi: s.id, creato: ora(ctx), op: op });
  return { id: id };
}

function opMercatinoSalva(ctx, u, d) {
  var id = idValido(d.id, 'mercatino');
  var m = ctx.db.trova('Mercatini', id);
  var campi = { nome: testo(d.nome, 'il nome', 80, true), dal: d.dal ? data(d.dal, ctx) : '', al: d.al ? data(d.al, ctx) : '',
    luogo: testo(d.luogo, 'il luogo', 80), note: testo(d.note, 'le note', 300), archiviato: !!d.archiviato };
  if (campi.dal && campi.al) richiedi(campi.al >= campi.dal, 'DATI', 'La data di fine precede l\'inizio.');
  if (m) {
    Object.keys(campi).forEach(function (k) { m[k] = campi[k]; });
    ctx.db.aggiorna('Mercatini', m);
  } else {
    m = { id: id, autore: u.id, creato: ora(ctx) };
    Object.keys(campi).forEach(function (k) { m[k] = campi[k]; });
    ctx.db.inserisci('Mercatini', m);
  }
  return { id: id };
}

/** PRO-02: tariffa della corrente per le nuove produzioni (le esistenti conservano la loro). */
function opImpostaTariffa(ctx, u, d) {
  soloDaniele(u);
  var v = numero(d.valore, 'Tariffa');
  richiedi(v <= 1000, 'DATI', 'Tariffa troppo alta.');
  var r = ctx.db.tutti('Impostazioni').filter(function (x) { return x.chiave === 'tariffaCorrente'; })[0];
  if (r) { r.valore = String(v); r.aggiornato = ora(ctx); r.autore = u.id; ctx.db.aggiorna('Impostazioni', r); }
  else ctx.db.inserisci('Impostazioni', { chiave: 'tariffaCorrente', valore: String(v), aggiornato: ora(ctx), autore: u.id });
  return { valore: v };
}

// ------------------------------------------------------------------ esecuzione idempotente

var OPERAZIONI = {
  'categoria.salva': opCategoriaSalva,
  'prodotto.salva': opProdottoSalva,
  'prodotto.archivia': opProdottoArchivia,
  'prodotto.elimina': opProdottoElimina,
  'prodotto.foto': opProdottoFoto,
  'prodotto.rettifica': opProdottoRettifica,
  'materiale.salva': opMaterialeSalva,
  'materiale.archivia': opMaterialeArchivia,
  'materiale.acquisto': opMaterialeAcquisto,
  'materiale.rettifica': opMaterialeRettifica,
  'produzione.registra': opProduzioneRegistra,
  'produzione.iniziale': opProduzioneIniziale,
  'vendita.registra': opVenditaRegistra,
  'vendita.risolvi': opVenditaRisolvi,
  'vendita.reso': opVenditaReso,
  'conto.versamento': opContoVersamento,
  'conto.abbuono': opContoAbbuono,
  'conto.storno': opContoStorno,
  'conto.iniziale': opContoIniziale,
  'spesa.registra': opSpesaRegistra,
  'spesa.storna': opSpesaStorna,
  'mercatino.salva': opMercatinoSalva,
  'impostazioni.tariffa': opImpostaTariffa
};

/**
 * OFF-06: stessa chiave e stessi dati -> stesso esito senza duplicati;
 * stessa chiave e dati diversi -> errore esplicito.
 */
function eseguiOperazione(ctx, utente, req) {
  var id = idValido(req && req.id, 'operazione');
  var tipo = String(req.tipo || '');
  var dati = req.dati || {};
  var impronta = ctx.p.sha256(TataCore.jsonCanonico({ tipo: tipo, dati: dati }));
  var prec = ctx.db.trova('Operazioni', id);
  if (prec) {
    richiedi(prec.utente === utente.id && prec.impronta === impronta, 'OP_CONFLITTO',
      'Questa operazione è già stata registrata con dati diversi.');
    return { esito: prec.esito, ripetuta: true };
  }
  var fn = OPERAZIONI[tipo];
  richiedi(fn, 'DATI', 'Operazione sconosciuta.');
  var esito = fn(ctx, utente, JSON.parse(JSON.stringify(dati)), id);
  ctx.db.inserisci('Operazioni', { id: id, utente: utente.id, tipo: tipo, impronta: impronta, esito: esito, ricevuta: ora(ctx) });
  audit(ctx, utente.id, tipo, (esito && esito.id) || id, sintesiAudit(tipo, dati, esito));
  ctx.db.salva();
  return { esito: esito, ripetuta: false };
}

function sintesiAudit(tipo, d, e) {
  var parti = [];
  ['importo', 'pezzi', 'causale', 'motivazione', 'nome', 'azione'].forEach(function (k) {
    if (d && d[k] != null && typeof d[k] !== 'object') parti.push(k + '=' + String(d[k]).slice(0, 80));
  });
  if (e && e.stato) parti.push('stato=' + e.stato);
  return parti.join('; ');
}

// ===== server/40_lettura.js =====
/*
 * Lettura dei dati per il telefono. Il filtro è applicato QUI, sul server (AUT-01, AUT-02):
 * Daniele non riceve mai righe, nomi, foto, totali o spese della parte di Natascia.
 */

function copia(o, campi) {
  var r = {};
  campi.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; });
  return r;
}

var CAMPI_VENDITA_DANIELE = ['id', 'numero', 'data', 'metodo', 'mercatino', 'stato', 'regole'];

function datiVisibili(ctx, u) {
  var db = ctx.db;
  var tutto = u.id === 'N';
  var mio = function (chi) { return tutto || chi === u.id; };

  var prodotti = db.tutti('Prodotti').filter(function (p) { return mio(p.autore) && !p.eliminato; });
  var righe = db.tutti('RigheVendita');
  var vendite = [];
  db.tutti('Vendite').forEach(function (v) {
    var rv = righe.filter(function (r) { return r.vendita === v.id; });
    if (tutto) {
      var c = copia(v, Object.keys(v));
      c.righe = rv;
      // una vendita da verificare porta con sé la richiesta originale per la risoluzione
      if (v.stato !== 'da_verificare') delete c.richiesta;
      vendite.push(c);
      return;
    }
    var mie = rv.filter(function (r) { return r.autore === 'D'; });
    if (v.stato === 'da_verificare' || v.stato === 'annullata') {
      // Daniele vede solo che ci sono suoi prodotti in attesa di verifica, nient'altro
      var req = v.richiesta || {};
      var suoi = (req.righe || []).filter(function (r) {
        var p = db.trova('Prodotti', r.prodotto);
        return p && p.autore === 'D';
      });
      if (!suoi.length) return;
      var cv = copia(v, CAMPI_VENDITA_DANIELE);
      cv.righe = suoi.map(function (r) {
        var p = db.trova('Prodotti', r.prodotto);
        return { id: r.id, prodotto: r.prodotto, autore: 'D', nome: p.nome + (p.variante ? ' · ' + p.variante : ''),
          quantita: r.pezzi.length, prezzoUnitario: r.prezzoUnitario, pezzi: [], resi: [], inAttesa: true };
      });
      vendite.push(cv);
      return;
    }
    if (!mie.length) return;
    var cd = copia(v, CAMPI_VENDITA_DANIELE);
    cd.righe = mie;
    vendite.push(cd);
  });

  var spese = db.tutti('Spese').filter(function (s) { return mio(s.pagante); }).map(function (s) {
    if (tutto) return s;
    var c = copia(s, Object.keys(s));
    delete c.vendita;
    return c;
  });

  return {
    utente: utentePubblico(u),
    ora: ctx.p.adesso().toISOString(),
    oggi: ctx.p.oggi(),
    regole: TataCore.REGOLE_VERSIONE,
    impostazioni: { tariffaCorrente: tariffaCorrente(ctx) },
    categorie: db.tutti('Categorie').filter(function (c) { return mio(c.autore); }),
    prodotti: prodotti,
    materiali: db.tutti('Materiali').filter(function (m) { return mio(m.proprietario); }),
    lottiAcquisto: db.tutti('LottiAcquisto').filter(function (l) { return mio(l.proprietario); }),
    produzioni: db.tutti('Produzioni').filter(function (p) { return mio(p.autore); }),
    vendite: vendite,
    conto: db.tutti('Conto'),
    saldo: TataCore.saldo(db.tutti('Conto')),
    spese: spese,
    mercatini: db.tutti('Mercatini')
  };
}

/** SIC-02: una foto si legge solo se il prodotto è visibile a chi la chiede. */
function leggiFoto(ctx, u, d) {
  var f = ctx.db.trova('Foto', d && d.foto);
  richiedi(f && !f.rimossa, 'NON_TROVATO', 'Foto non trovata.');
  var p = ctx.db.trova('Prodotti', f.prodotto);
  richiedi(p && (u.id === 'N' || p.autore === u.id), 'NON_TROVATO', 'Foto non trovata.');
  return { foto: f.id, mime: f.mime, dati: ctx.p.leggiFoto(f.fileId) };
}

/** Stato di un'operazione (per esiti incerti dopo un timeout, OFF-06). */
function statoOperazione(ctx, u, d) {
  var o = ctx.db.trova('Operazioni', d && d.id);
  if (!o || o.utente !== u.id) return { trovata: false };
  return { trovata: true, esito: o.esito };
}

/**
 * DAT-03 / TST-10: verifica di integrità ricostruendo tutto dai movimenti.
 * Restituisce l'elenco dei problemi trovati (vuoto = tutto quadra).
 */
function verificaIntegrita(db) {
  var prob = [];
  var righe = db.tutti('RigheVendita');
  var conto = db.tutti('Conto');
  db.tutti('Vendite').forEach(function (v) {
    if (v.stato !== 'contabilizzata' && v.stato !== 'stornata') return;
    var rv = righe.filter(function (r) { return r.vendita === v.id; });
    var tot = 0, qd = 0, qn = 0, resiQD = 0;
    rv.forEach(function (r) {
      var sp = 0, sqd = 0, sqn = 0;
      (r.pezzi || []).forEach(function (p, i) {
        sp += p.P; sqd += p.QD; sqn += p.QN;
        if (p.QD + p.QN !== p.P) prob.push('Vendita ' + v.numero + ': QD + QN diverso da P');
        if (r.autore === 'N' && p.QD !== 0) prob.push('Vendita ' + v.numero + ': quota Daniele su prodotto Natascia');
        if ((r.resi || []).indexOf(i) >= 0) resiQD += p.QD;
      });
      if (sp !== r.netto) prob.push('Vendita ' + v.numero + ': pezzi diversi dalla riga');
      if (sqd !== r.QD || sqn !== r.QN) prob.push('Vendita ' + v.numero + ': quote della riga');
      tot += r.netto; qd += r.QD; qn += r.QN;
    });
    if (tot !== v.totale) prob.push('Vendita ' + v.numero + ': righe diverse dall\'incasso');
    if (qd !== v.QD || qn !== v.QN) prob.push('Vendita ' + v.numero + ': quote diverse dal totale');
    var quote = conto.filter(function (m) { return m.vendita === v.id && m.tipo === 'quota'; });
    var sommaQuote = quote.reduce(function (t, m) { return t + m.importo; }, 0);
    if (sommaQuote !== v.QD) prob.push('Vendita ' + v.numero + ': quota nel libro ' + sommaQuote + ' invece di ' + v.QD);
    if (quote.length > 1) prob.push('Vendita ' + v.numero + ': quota registrata due volte');
    var resi = conto.filter(function (m) { return m.vendita === v.id && m.tipo === 'reso'; })
      .reduce(function (t, m) { return t - m.importo; }, 0);
    if (resi !== resiQD) prob.push('Vendita ' + v.numero + ': resi nel libro diversi dai pezzi resi');
  });
  db.tutti('Vendite').forEach(function (v) {
    if (v.stato === 'da_verificare' || v.stato === 'annullata') {
      if (conto.some(function (m) { return m.vendita === v.id; })) prob.push('Vendita ' + v.numero + ' non contabilizzata con quote nel saldo');
    }
  });
  // Pezzi finiti: ricostruzione dei pezzi liberi dai movimenti
  var mov = db.tutti('MovimentiMagazzino');
  db.tutti('Produzioni').forEach(function (l) {
    var presenti = {};
    mov.filter(function (m) { return m.produzione === l.id && m.pezzi; }).forEach(function (m) {
      var segno = m.tipo === 'carico' || m.tipo === 'iniziale' || m.tipo === 'reso' ? 1 : m.tipo === 'reso_scarto' ? 0 : -1;
      m.pezzi.forEach(function (i) {
        presenti[i] = (presenti[i] || 0) + segno;
        if (presenti[i] < 0 || presenti[i] > 1) prob.push('Lotto ' + l.numero + ': pezzo ' + i + ' movimentato due volte');
      });
    });
    var attesi = Object.keys(presenti).filter(function (k) { return presenti[k] === 1; }).map(Number).sort(function (a, b) { return a - b; });
    var liberi = (l.liberi || []).slice().sort(function (a, b) { return a - b; });
    if (attesi.join(',') !== liberi.join(',')) prob.push('Lotto ' + l.numero + ': pezzi disponibili non coerenti con i movimenti');
  });
  // Materiali: rimanenze dei lotti coerenti con i movimenti
  db.tutti('LottiAcquisto').forEach(function (l) {
    var q = mov.filter(function (m) { return m.lottoAcquisto === l.id; }).reduce(function (t, m) { return t + m.quantita; }, 0);
    if (Math.abs(q - l.rimanente) > 0.001) prob.push('Materiale ' + l.materiale + ' lotto ' + (l.lotto || l.id) + ': rimanenza non coerente');
    if (l.rimanente < -0.001) prob.push('Materiale ' + l.materiale + ': rimanenza negativa');
  });
  return prob;
}

// ===== server/50_api.js =====
/*
 * Punto di ingresso unico delle richieste del telefono.
 * richiesta = { azione, gettone, dati } ; risposta = { ok, ... } oppure { ok: false, codice, errore }.
 */
function gestisciRichiesta(ctx, req) {
  try {
    req = req || {};
    switch (req.azione) {
      case 'ping':
        return { ok: true, ora: ctx.p.adesso().toISOString() };
      case 'accedi':
        return risposta(accedi(ctx, req.dati));
      case 'codice':
        return ctx.p.conBlocco(function () { return risposta(usaCodice(ctx, req.dati)); });
      case 'password':
        return ctx.p.conBlocco(function () {
          var u = verificaGettone(ctx, req.gettone);
          return risposta(cambiaPassword(ctx, u, req.dati || {}));
        });
      case 'dati':
        return risposta({ dati: datiVisibili(ctx, verificaGettone(ctx, req.gettone)) });
      case 'foto':
        return risposta(leggiFoto(ctx, verificaGettone(ctx, req.gettone), req.dati));
      case 'stato':
        return risposta(statoOperazione(ctx, verificaGettone(ctx, req.gettone), req.dati));
      case 'operazioni':
        return ctx.p.conBlocco(function () {
          var u = verificaGettone(ctx, req.gettone);
          var ops = (req.dati && req.dati.operazioni) || [];
          if (!Array.isArray(ops) || ops.length > 50) throw Errore('DATI', 'Elenco di operazioni non valido.');
          var esiti = ops.map(function (op) {
            try {
              var r = eseguiOperazione(ctx, u, op);
              return { id: op.id, ok: true, esito: r.esito, ripetuta: r.ripetuta };
            } catch (e) {
              ctx.db.annulla();
              return { id: op && op.id, ok: false, codice: e.codice || 'ERRORE', errore: e.codice ? e.message : 'Errore del server.' };
            }
          });
          return { ok: true, esiti: esiti };
        });
      default:
        throw Errore('DATI', 'Richiesta sconosciuta.');
    }
  } catch (e) {
    if (ctx.db && ctx.db.annulla) ctx.db.annulla();
    if (!e.codice && ctx.p.registraErrore) ctx.p.registraErrore(e);
    return { ok: false, codice: e.codice || 'ERRORE', errore: e.codice ? e.message : 'Errore del server. Riprova.' };
  }
}

function risposta(o) {
  o.ok = true;
  return o;
}

// ===== server/90_gas.js =====
/*
 * Parte specifica di Google Apps Script: Foglio, Drive, cache, blocco, menu e web app.
 * Questo file non viene eseguito nei test automatici (usa servizi Google).
 */

var INDIRIZZO_APP_PREDEFINITO = 'https://danieleminuto.github.io/tatahandmadecreations/';

function conSegno(bytes) { return bytes.map(function (b) { b = b & 0xff; return b > 127 ? b - 256 : b; }); }

var PiattaformaGAS = {
  hmac: function (chiave, messaggio) {
    return Utilities.computeHmacSha256Signature(conSegno(messaggio), conSegno(chiave)).map(function (b) { return b & 0xff; });
  },
  sha256: function (s) {
    return esadecimale(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8));
  },
  casuale: function (nbyte) {
    var h = '';
    while (h.length < nbyte * 2) h += Utilities.getUuid().replace(/-/g, '');
    return h.slice(0, nbyte * 2);
  },
  uuid: function () { return Utilities.getUuid(); },
  adesso: function () { return new Date(); },
  oggi: function () { return Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd'); },
  proprieta: function (k) { return PropertiesService.getScriptProperties().getProperty(k); },
  cacheLeggi: function (k) { return CacheService.getScriptCache().get(k); },
  cacheScrivi: function (k, v, secondi) { CacheService.getScriptCache().put(k, v, Math.max(1, secondi)); },
  conBlocco: function (fn) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) throw Errore('OCCUPATO', 'Il server è occupato: riprova tra poco.');
    try { return fn(); } finally { lock.releaseLock(); }
  },
  salvaFoto: function (b64, mime, nome) {
    var cartella = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('CARTELLA_FOTO'));
    var dati = Utilities.base64Decode(String(b64).replace(/^data:[^,]*,/, ''));
    return cartella.createFile(Utilities.newBlob(dati, mime, nome)).getId();
  },
  leggiFoto: function (fileId) {
    return Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes());
  },
  eliminaFoto: function (fileId) {
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { console.warn('Foto non eliminata: ' + fileId); }
  },
  registraErrore: function (e) { console.error(e && e.stack ? e.stack : String(e)); }
};

// ------------------------------------------------------------------ archivio su Fogli

function ArchivioFoglio(foglio) {
  ArchivioMemoria.call(this, {});
  this.foglio = foglio;
}
ArchivioFoglio.prototype = Object.create(ArchivioMemoria.prototype);
ArchivioFoglio.prototype.scheda = function (tab) {
  var sh = this.foglio.getSheetByName(tab);
  if (!sh) throw Errore('CONFIGURAZIONE', 'Manca la scheda "' + tab + '": usa il menu Tata Handmade › Prepara il foglio.');
  return sh;
};
ArchivioFoglio.prototype.leggiRighe = function (tab) {
  var sh = this.scheda(tab);
  var n = sh.getLastRow() - 1, c = colonne(tab).length;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, c).getDisplayValues();
};
ArchivioFoglio.prototype.scriviRighe = function (tab, modifiche, aggiunte) {
  var sh = this.scheda(tab), c = colonne(tab).length;
  modifiche.forEach(function (m) {
    sh.getRange(m.indice + 2, 1, 1, c).setNumberFormat('@').setValues([m.riga]);
  });
  if (aggiunte.length) {
    var start = sh.getLastRow() + 1;
    sh.getRange(start, 1, aggiunte.length, c).setNumberFormat('@').setValues(aggiunte);
  }
};

function foglioDati() {
  var id = PropertiesService.getScriptProperties().getProperty('ID_FOGLIO');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function contesto(foglio) {
  return { db: new ArchivioFoglio(foglio || foglioDati()), p: PiattaformaGAS };
}

// ------------------------------------------------------------------ web app

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { req = null; }
  var r = req ? gestisciRichiesta(contesto(), req) : { ok: false, codice: 'DATI', errore: 'Richiesta non valida.' };
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('tata handmade creations: il collegamento funziona.');
}

// ------------------------------------------------------------------ menu del Foglio (solo proprietaria)

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Tata Handmade')
    .addItem('1. Prepara il foglio', 'preparaFoglio')
    .addItem('2. Codice di accesso per Natascia', 'codiceNatascia')
    .addItem('3. Codice di accesso per Daniele', 'codiceDaniele')
    .addItem('4. Link per i telefoni', 'mostraLink')
    .addSeparator()
    .addItem('Attiva il backup giornaliero', 'attivaBackup')
    .addItem('Fai un backup adesso', 'backupGiornaliero')
    .addItem('Verifica integrità dei dati', 'menuVerifica')
    .addItem('Confronta con un backup (prova di ripristino)', 'menuConfronta')
    .addItem('Ripristina da un backup…', 'menuRipristina')
    .addToUi();
}

function preparaFoglio() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  Object.keys(TABELLE).forEach(function (tab) {
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    var intest = colonne(tab).map(function (c) { return c.nome; });
    if (sh.getMaxColumns() < intest.length) sh.insertColumnsAfter(sh.getMaxColumns(), intest.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, intest.length).setValues([intest]).setFontWeight('bold');
    sh.getRange(1, 1, sh.getMaxRows(), intest.length).setNumberFormat('@');
    sh.setFrozenRows(1);
  });
  var vuoto = ss.getSheetByName('Foglio1') || ss.getSheetByName('Sheet1');
  if (vuoto && ss.getSheets().length > 1 && vuoto.getLastRow() === 0) ss.deleteSheet(vuoto);
  props.setProperty('ID_FOGLIO', ss.getId());
  if (!props.getProperty('SEGRETO_SESSIONI')) props.setProperty('SEGRETO_SESSIONI', PiattaformaGAS.casuale(32));
  if (!props.getProperty('CARTELLA_FOTO')) props.setProperty('CARTELLA_FOTO', DriveApp.createFolder('tata handmade - foto (non condividere)').getId());
  if (!props.getProperty('CARTELLA_BACKUP')) props.setProperty('CARTELLA_BACKUP', DriveApp.createFolder('tata handmade - backup (non condividere)').getId());
  var ctx = contesto(ss);
  ['N', 'D'].forEach(function (id) {
    if (!ctx.db.trova('Utenti', id)) ctx.db.inserisci('Utenti', { id: id, nome: UTENTI_VALIDI[id], versioneToken: 0, aggiornato: new Date().toISOString() });
  });
  if (!ctx.db.tutti('Impostazioni').some(function (r) { return r.chiave === 'tariffaCorrente'; })) {
    ctx.db.inserisci('Impostazioni', { chiave: 'tariffaCorrente', valore: String(TataCore.TARIFFA_CORRENTE_INIZIALE), aggiornato: new Date().toISOString(), autore: 'N' });
  }
  ctx.db.salva();
  SpreadsheetApp.getUi().alert('Foglio pronto.\n\nOra genera i codici di accesso (punti 2 e 3 del menu) e pubblica lo script come app web (vedi istruzioni).');
}

function mostraCodice(id) {
  var ctx = contesto();
  var codice = PiattaformaGAS.conBlocco(function () { return generaCodice(ctx, id); });
  SpreadsheetApp.getUi().alert('Codice di accesso per ' + UTENTI_VALIDI[id] + ':\n\n' + codice +
    '\n\nVale 48 ore e una sola volta. Nell\'app: "Primo accesso o password dimenticata".\n' +
    'Generare un codice scollega subito ' + UTENTI_VALIDI[id] + ' da tutti i telefoni.');
}
function codiceNatascia() { mostraCodice('N'); }
function codiceDaniele() { mostraCodice('D'); }

function mostraLink() {
  var props = PropertiesService.getScriptProperties();
  var ui = SpreadsheetApp.getUi();
  // getUrl() da un foglio può dare l'indirizzo di prova (…/dev), che dai telefoni non funziona.
  var url = props.getProperty('INDIRIZZO_COLLEGAMENTO') || ScriptApp.getService().getUrl() || '';
  if (!/\/exec$/.test(url)) {
    var r = ui.prompt('Indirizzo del collegamento',
      'Apri Apps Script › Esegui il deployment › Gestisci deployment e copia "URL app web" (finisce con /exec). ' +
      'Controlla che "Chi ha accesso" sia "Chiunque". Incollalo qui:', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    url = String(r.getResponseText() || '').trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { ui.alert('Indirizzo non valido: deve iniziare con https://script.google.com/ e finire con /exec.'); return; }
    props.setProperty('INDIRIZZO_COLLEGAMENTO', url);
  }
  var app = props.getProperty('INDIRIZZO_APP') || INDIRIZZO_APP_PREDEFINITO;
  ui.alert('Link da aprire sui telefoni (una volta sola):\n\n' + app + '#api=' + encodeURIComponent(url) +
    '\n\nSe l\'app chiede il "collegamento", incolla questo indirizzo:\n\n' + url);
}

// ------------------------------------------------------------------ backup (BKP-01, BKP-02)

function backupGiornaliero() {
  var props = PropertiesService.getScriptProperties();
  var cartella = DriveApp.getFolderById(props.getProperty('CARTELLA_BACKUP'));
  var ss = foglioDati();
  var nome = 'backup tata ' + Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd HH.mm');
  DriveApp.getFileById(ss.getId()).makeCopy(nome, cartella);
  var limite = Date.now() - 30 * 86400000;
  var files = cartella.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.getName().indexOf('backup tata ') === 0 && f.getDateCreated().getTime() < limite) f.setTrashed(true);
  }
  return nome;
}

function attivaBackup() {
  var gia = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'backupGiornaliero'; });
  if (!gia) ScriptApp.newTrigger('backupGiornaliero').timeBased().everyDays(1).atHour(3).inTimezone('Europe/Rome').create();
  SpreadsheetApp.getUi().alert('Backup giornaliero attivo (verso le 3 di notte, conservati 30 giorni) nella cartella "tata handmade - backup".');
}

function riepilogoDati(db) {
  var r = {};
  Object.keys(TABELLE).forEach(function (t) { if (t !== 'Audit' && t !== 'Operazioni') r['righe ' + t] = db.tutti(t).length; });
  r['saldo (centesimi)'] = TataCore.saldo(db.tutti('Conto'));
  r['pezzi in magazzino'] = db.tutti('Produzioni').reduce(function (t, l) { return t + (l.liberi || []).length; }, 0);
  r['incassi contabilizzati (centesimi)'] = db.tutti('Vendite').filter(function (v) { return v.stato === 'contabilizzata' || v.stato === 'stornata'; })
    .reduce(function (t, v) { return t + v.totale; }, 0);
  return r;
}

function menuVerifica() {
  var prob = verificaIntegrita(contesto().db);
  SpreadsheetApp.getUi().alert(prob.length ? 'Problemi trovati:\n\n' + prob.slice(0, 30).join('\n') : 'Tutto quadra: vendite, quote, saldo e magazzino sono coerenti.');
}

function chiediBackup(titolo) {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt(titolo, 'Incolla il link del file di backup (dalla cartella "tata handmade - backup"):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var m = r.getResponseText().match(/[-\w]{25,}/);
  if (!m) { ui.alert('Link non valido.'); return null; }
  return SpreadsheetApp.openById(m[0]);
}

function menuConfronta() {
  var copia = chiediBackup('Prova di ripristino');
  if (!copia) return;
  var a = riepilogoDati(contesto().db), b = riepilogoDati(new ArchivioFoglio(copia));
  var prob = verificaIntegrita(new ArchivioFoglio(copia));
  var righe = Object.keys(a).map(function (k) { return k + ': attuale ' + a[k] + ' · backup ' + b[k] + (a[k] === b[k] ? '' : '  ←'); });
  SpreadsheetApp.getUi().alert('Confronto\n\n' + righe.join('\n') + '\n\nIntegrità del backup: ' + (prob.length ? prob.length + ' problemi' : 'tutto quadra'));
}

function menuRipristina() {
  var ui = SpreadsheetApp.getUi();
  var copia = chiediBackup('Ripristino');
  if (!copia) return;
  var ok = ui.alert('Attenzione', 'Prima faccio un backup dello stato attuale, poi sostituisco tutti i dati con quelli del backup scelto. ' +
    'Le vendite registrate dopo il backup andranno reinserite o reinviate dai telefoni. Procedo?', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  PiattaformaGAS.conBlocco(function () {
    backupGiornaliero();
    var ss = foglioDati();
    Object.keys(TABELLE).forEach(function (tab) {
      var src = copia.getSheetByName(tab), dst = ss.getSheetByName(tab);
      if (!src || !dst) return;
      var c = colonne(tab).length;
      if (dst.getLastRow() > 1) dst.getRange(2, 1, dst.getLastRow() - 1, c).clearContent();
      if (src.getLastRow() > 1) {
        var val = src.getRange(2, 1, src.getLastRow() - 1, c).getDisplayValues();
        dst.getRange(2, 1, val.length, c).setNumberFormat('@').setValues(val);
      }
    });
  });
  var prob = verificaIntegrita(contesto().db);
  ui.alert('Ripristino completato. Integrità: ' + (prob.length ? prob.length + ' problemi' : 'tutto quadra') + '.');
}
