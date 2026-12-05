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
