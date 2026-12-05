// Logica dell'app che lavora sui dati locali (catalogo scaricato + coda delle vendite).
// Funzioni pure, provate in tests/locale.test.mjs.
const T = globalThis.TataCore;

/** Data di oggi a Roma, AAAA-MM-GG (NFR-02). */
export function oggi(d = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(d);
}

export function nomeProdotto(p) {
  return p ? p.nome + (p.variante ? ' · ' + p.variante : '') : 'Prodotto';
}

/** Pezzi già impegnati da vendite in coda non ancora assorbite dai dati del server. */
export function pezziImpegnati(coda) {
  const s = new Set();
  (coda || []).forEach(op => {
    if (op.tipo !== 'vendita.registra' || op.assorbita) return;
    (op.dati.righe || []).forEach(r => r.pezzi.forEach(pz => s.add(pz.produzione + '#' + pz.idx)));
  });
  return s;
}

/**
 * Pezzi disponibili di un prodotto sul telefono, dal lotto più vecchio (FIFO), già esclusi
 * quelli delle vendite in coda: così lo stock locale si scala una sola volta (OFF-03).
 */
export function pezziDisponibili(dati, coda, prodotto) {
  const impegnati = pezziImpegnati(coda);
  const out = [];
  (dati.produzioni || []).filter(l => l.prodotto === prodotto)
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : (a.numero || 0) - (b.numero || 0)))
    .forEach(l => [...(l.liberi || [])].sort((a, b) => a - b).forEach(idx => {
      if (!impegnati.has(l.id + '#' + idx)) out.push({ produzione: l.id, idx, C: T.costoPezzo(l, idx), lotto: l });
    }));
  return out;
}

export function giacenza(dati, coda, prodotto) {
  return pezziDisponibili(dati, coda, prodotto).length;
}

/** Costo di produzione di riferimento del prodotto: quello del prossimo pezzo, o la stima dalla distinta. */
export function costoRiferimento(dati, coda, p) {
  const disp = pezziDisponibili(dati, coda, p.id);
  if (disp.length) return disp[0].C;
  return stimaCosto(dati, p.distinta, p.ore, p.autore);
}

export function costoUnitarioMateriale(m) {
  return m.unita === 'g' ? (m.prezzoRif || 0) / 1000 : (m.prezzoRif || 0);
}

/** Stima del costo per pezzo dalla distinta ai prezzi di riferimento (UX-02). */
export function stimaCosto(dati, distinta, ore, autore) {
  const righe = (distinta || []).map(r => {
    const m = (dati.materiali || []).find(x => x.id === r.materiale);
    return { quantita: r.quantita || 0, costoUnitario: m ? costoUnitarioMateriale(m) : 0 };
  });
  const tariffa = autore === 'D' ? (dati.impostazioni?.tariffaCorrente ?? T.TARIFFA_CORRENTE_INIZIALE) : 0;
  return T.stimaCostoPezzo(righe, autore === 'D' ? ore || 0 : 0, tariffa);
}

export function giacenzaMateriale(dati, materiale) {
  return Math.round((dati.lottiAcquisto || []).filter(l => l.materiale === materiale)
    .reduce((t, l) => t + (l.rimanente || 0), 0) * 1000) / 1000;
}

/**
 * Prepara la vendita dal carrello: allocazione dei pezzi FIFO e calcolo delle quote.
 * carrello = { righe: [{ id, prodotto, quantita, prezzoUnitario }], sconto, prezzoFinale }
 */
export function preparaCarrello(dati, coda, carrello) {
  const errori = [];
  const righe = carrello.righe.map(r => {
    const p = (dati.prodotti || []).find(x => x.id === r.prodotto);
    const disp = pezziDisponibili(dati, coda, r.prodotto);
    if (!p) errori.push('Prodotto non più disponibile.');
    if (disp.length < r.quantita) errori.push(`${nomeProdotto(p)}: in magazzino ${disp.length} pezzi.`);
    return { id: r.id, prodotto: r.prodotto, autore: p ? p.autore : 'N', prezzoUnitario: r.prezzoUnitario, nome: nomeProdotto(p),
      pezzi: disp.slice(0, r.quantita).map(x => ({ produzione: x.produzione, idx: x.idx, lotto: x.produzione, C: x.C })) };
  });
  if (errori.length) return { ok: false, errori, righe };
  const calc = T.calcolaVendita({
    righe: righe.map(r => ({ id: r.id, autore: r.autore, prezzoUnitario: r.prezzoUnitario, pezzi: r.pezzi })),
    sconto: carrello.sconto || 0,
    prezzoFinale: carrello.prezzoFinale,
  });
  return { ok: calc.ok, errori: calc.errori, righe, calcolo: calc };
}

/** Saldo ufficiale + anteprima delle quote ancora in coda (mostrate a parte, OFF-11). */
export function saldi(dati, coda) {
  const ufficiale = T.saldo(dati.conto || []);
  const inAttesa = (coda || []).filter(op => op.tipo === 'vendita.registra' && !op.assorbita && op.stato !== 'da_verificare')
    .reduce((t, op) => t + (op.dati.anteprima?.QD || 0), 0);
  return { ufficiale, inAttesa };
}

/** Pezzi effettivamente venduti di una riga (esclusi i resi). */
function pezziValidi(r) {
  return (r.pezzi || []).filter((_, i) => !(r.resi || []).includes(i));
}

/**
 * Resoconto (REP-02, REP-03): incassi, costo dei prodotti venduti, margine di prodotto e spese separate.
 * filtro = { dal, al, mercatino }. Usa solo i dati che il server ha reso visibili all'utente.
 */
export function resoconto(dati, filtro = {}) {
  const dentro = d => (!filtro.dal || d >= filtro.dal) && (!filtro.al || d <= filtro.al);
  let incassi = 0, costo = 0, quoteD = 0, quoteN = 0, pezzi = 0;
  (dati.vendite || []).forEach(v => {
    if (v.stato !== 'contabilizzata' && v.stato !== 'stornata') return;
    if (!dentro(v.data)) return;
    if (filtro.mercatino && v.mercatino !== filtro.mercatino) return;
    (v.righe || []).forEach(r => pezziValidi(r).forEach(pz => {
      incassi += pz.P; costo += pz.C; quoteD += pz.QD; quoteN += pz.QN; pezzi++;
    }));
  });
  const spese = (dati.spese || []).filter(s => dentro(s.data) && (!filtro.mercatino || s.mercatino === filtro.mercatino))
    .reduce((t, s) => t + s.importo, 0);
  return { incassi, costo, margine: incassi - costo, spese, quoteD, quoteN, pezzi };
}

/**
 * Guadagni di Natascia (quote QN) nel periodo, prima delle spese separate.
 * propri: incasso dei suoi prodotti (QN = P); costoPropri: costo dei materiali di quei pezzi;
 * meta: la sua metà di margine sui prodotti di Daniele. vendite: le vendite con una sua quota, dalla più recente.
 */
export function guadagniNatascia(dati, filtro = {}) {
  const dentro = d => (!filtro.dal || d >= filtro.dal) && (!filtro.al || d <= filtro.al);
  let propri = 0, costoPropri = 0, meta = 0;
  const vendite = [];
  (dati.vendite || []).forEach(v => {
    if (v.stato !== 'contabilizzata' && v.stato !== 'stornata') return;
    if (!dentro(v.data)) return;
    let quota = 0;
    const nomi = [];
    (v.righe || []).forEach(r => {
      const pz = pezziValidi(r);
      if (!pz.length) return;
      pz.forEach(x => {
        quota += x.QN;
        if (r.autore === 'N') { propri += x.QN; costoPropri += x.C; } else meta += x.QN;
      });
      nomi.push(r.nome + (pz.length > 1 ? ' ×' + pz.length : ''));
    });
    if (nomi.length) vendite.push({ id: v.id, numero: v.numero, data: v.data, mercatino: v.mercatino, nomi, quota, creato: v.creato });
  });
  vendite.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.numero || 0) - (a.numero || 0)));
  return { propri, costoPropri, meta, totale: propri + meta, vendite };
}

/** Valore delle giacenze di prodotti finiti al costo congelato. */
export function valoreMagazzino(dati) {
  let pezzi = 0, valore = 0;
  (dati.produzioni || []).forEach(l => (l.liberi || []).forEach(i => { pezzi++; valore += T.costoPezzo(l, i); }));
  return { pezzi, valore };
}

/** Storico filtrabile (VEN-07). */
export function filtraVendite(vendite, f = {}) {
  const q = (f.testo || '').trim().toLowerCase();
  return vendite.filter(v => {
    if (f.dal && v.data < f.dal) return false;
    if (f.al && v.data > f.al) return false;
    if (f.metodo && v.metodo !== f.metodo) return false;
    if (f.mercatino && v.mercatino !== f.mercatino) return false;
    if (f.autore && !(v.righe || []).some(r => r.autore === f.autore)) return false;
    if (q && !(v.righe || []).some(r => (r.nome || '').toLowerCase().includes(q))) return false;
    return true;
  });
}

// ------------------------------------------------------------------ esportazione CSV (REP-04)

function cella(v) {
  const s = v == null ? '' : String(v);
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** Importo per Excel italiano: 12,34 (senza simbolo). */
export function euroCsv(c) {
  if (c == null) return '';
  const neg = c < 0, a = Math.abs(c);
  return (neg ? '-' : '') + Math.floor(a / 100) + ',' + String(a % 100).padStart(2, '0');
}
export function csv(intestazioni, righe) {
  return '﻿' + [intestazioni, ...righe].map(r => r.map(cella).join(';')).join('\r\n');
}

export function csvVendite(dati) {
  const merc = id => (dati.mercatini || []).find(m => m.id === id)?.nome || '';
  const righe = [];
  (dati.vendite || []).forEach(v => (v.righe || []).forEach(r => {
    righe.push([v.numero, v.data, v.stato, v.metodo, merc(v.mercatino), r.autore === 'D' ? 'Daniele' : 'Natascia', r.nome, r.quantita,
      (r.resi || []).length, euroCsv(r.prezzoUnitario), euroCsv(r.sconto), euroCsv(r.netto), euroCsv(r.costo),
      euroCsv((r.netto ?? 0) - (r.costo ?? 0)), euroCsv(r.QD), euroCsv(r.QN)]);
  }));
  return csv(['Vendita', 'Data', 'Stato', 'Metodo', 'Mercatino', 'Autore', 'Prodotto', 'Pezzi', 'Resi', 'Prezzo unitario',
    'Sconto', 'Incasso', 'Costo di produzione', 'Margine di prodotto', 'Quota Daniele', 'Quota Natascia'], righe);
}

export function csvConto(dati) {
  return csv(['Data', 'Tipo', 'Descrizione', 'Importo', 'Stornato'],
    (dati.conto || []).map(m => [m.data, m.tipo, m.causale, euroCsv(m.importo), m.stornato ? 'sì' : '']));
}

export function csvSpese(dati) {
  const merc = id => (dati.mercatini || []).find(m => m.id === id)?.nome || '';
  return csv(['Data', 'Categoria', 'Descrizione', 'Pagata da', 'Mercatino', 'Importo'],
    (dati.spese || []).map(s => [s.data, s.categoria, s.nota, s.pagante === 'D' ? 'Daniele' : 'Natascia', merc(s.mercatino), euroCsv(s.importo)]));
}
