// Test del server: permessi (TST-01), accesso (TST-02), costi (TST-03), conti (TST-06),
// ritrasmissioni (TST-08), concorrenza (TST-09) e integrità (TST-10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { creaServer } from './server-harness.mjs';

const uid = () => crypto.randomUUID();
// Password di prova generate a ogni esecuzione: nessuna credenziale scritta nel codice.
const pw = () => 'prova-' + crypto.randomBytes(8).toString('hex');

function pezzi(dati, prodotto, n) {
  const out = [];
  dati.produzioni.filter(l => l.prodotto === prodotto)
    .sort((a, b) => a.numero - b.numero)
    .forEach(l => [...l.liberi].sort((a, b) => a - b).forEach(idx => { if (out.length < n) out.push({ produzione: l.id, idx }); }));
  return out;
}

/** Mondo di prova: Daniele con un drago 3D da 20 € (costo 3,50), Natascia con un coniglio da 10 € (costo 2,40). */
function mondo() {
  const s = creaServer();
  const D = s.accedi('D');
  const N = s.accedi('N');
  const mat = (c, tipo, nome, unita, quantita, unitaIns, costoTotale) => {
    const id = uid();
    c.ok('materiale.salva', { id, tipo, nome, unita });
    c.ok('materiale.acquisto', { id: uid(), materiale: id, quantita, unita: unitaIns, costoTotale, lotto: 'L1' });
    return id;
  };
  const nero = mat(D, 'filamento', 'PLA nero', 'g', 1, 'kg', 2000);
  const bianco = mat(D, 'filamento', 'PLA bianco', 'g', 1000, 'g', 2500);
  const anello = mat(D, 'componente', 'Anellini', 'pz', 10, 'pz', 800);
  const sacchetto = mat(D, 'confezione', 'Sacchetti', 'pz', 50, 'pz', 1000);
  const drago = uid();
  D.ok('prodotto.salva', { id: drago, nome: 'Drago', prezzo: 2000, ore: 4,
    distinta: [{ materiale: nero, quantita: 80 }, { materiale: bianco, quantita: 20 }, { materiale: anello, quantita: 1 }, { materiale: sacchetto, quantita: 1 }] });
  const prodD = D.ok('produzione.registra', { prodotto: drago, pezzi: 10 });
  const lana = mat(N, 'filato', 'Lana rosa', 'g', 1000, 'g', 4000);
  const coniglio = uid();
  N.ok('prodotto.salva', { id: coniglio, nome: 'Coniglio', prezzo: 1000, distinta: [{ materiale: lana, quantita: 60 }] });
  N.ok('produzione.registra', { prodotto: coniglio, pezzi: 4 });
  return { s, D, N, nero, bianco, anello, sacchetto, drago, coniglio, lana, prodD };
}

function vendi(N, righe, extra = {}, id = uid()) {
  const d = N.dati();
  const req = {
    id, data: '2026-12-05', metodo: 'contanti',
    righe: righe.map(([prodotto, qta, prezzo]) => ({ id: uid(), prodotto, prezzoUnitario: prezzo, pezzi: pezzi(d, prodotto, qta) })),
    ...extra,
  };
  return { req, esito: N.op('vendita.registra', req, id) };
}

test('PBKDF2 conforme allo standard', () => {
  const s = creaServer();
  const salt = crypto.randomBytes(16).toString('hex');
  const atteso = crypto.pbkdf2Sync('segreto è', Buffer.from(salt, 'hex'), 50, 32, 'sha256').toString('hex');
  assert.equal(s.pbkdf2('segreto è', salt, 50), atteso);
});

test('ACC-02 / TST-02 accesso, cambio password e sessioni', () => {
  const s = creaServer();
  const prima = pw(), nuova = pw(), diversa = pw(), sbagliata = pw();
  const N = s.accedi('N', prima);
  assert.equal(s.chiama('accedi', { utente: 'N', password: sbagliata }).codice, 'CREDENZIALI');
  assert.ok(s.chiama('accedi', { utente: 'N', password: prima }).ok);
  assert.equal(s.chiama('accedi', { utente: 'X', password: pw() }).ok, false);
  // password attuale errata o conferma diversa: nessuna modifica
  assert.equal(N.chiama('password', { attuale: sbagliata, nuova: nuova, conferma: nuova }).codice, 'PASSWORD');
  assert.equal(N.chiama('password', { attuale: prima, nuova: nuova, conferma: diversa }).codice, 'PASSWORD');
  assert.equal(N.chiama('password', { attuale: prima, nuova: 'corta', conferma: 'corta' }).codice, 'PASSWORD');
  const r = N.chiama('password', { attuale: prima, nuova: nuova, conferma: nuova });
  assert.ok(r.ok);
  assert.equal(s.chiama('accedi', { utente: 'N', password: prima }).ok, false, 'la vecchia password non funziona più');
  assert.ok(s.chiama('accedi', { utente: 'N', password: nuova }).ok);
  assert.equal(N.chiama('dati', {}).codice, 'SESSIONE', 'le altre sessioni sono invalidate');
  assert.ok(s.client(r.gettone).dati());
  // gettone manomesso
  const [corpo, firma] = r.gettone.split('.');
  const falso = Buffer.from(JSON.stringify({ u: 'N', v: 99, s: 9e15 })).toString('base64url');
  assert.equal(s.client(falso + '.' + firma).chiama('dati', {}).codice, 'SESSIONE');
  assert.equal(s.client(corpo + '.00').chiama('dati', {}).codice, 'SESSIONE');
  // sessione scaduta
  s.avanza(31 * 86400000);
  assert.equal(s.client(r.gettone).chiama('dati', {}).codice, 'SESSIONE');
});

test('SIC-01 blocco dopo troppi tentativi e codici monouso', () => {
  const s = creaServer();
  const giusta = pw();
  s.accedi('D', giusta);
  for (let i = 0; i < 5; i++) assert.equal(s.chiama('accedi', { utente: 'D', password: pw() }).codice, 'CREDENZIALI');
  assert.equal(s.chiama('accedi', { utente: 'D', password: giusta }).codice, 'BLOCCATO');
  const cod = s.codiceAccesso('N');
  const p1 = pw(), p2 = pw(), p3 = pw();
  assert.ok(s.chiama('codice', { utente: 'N', codice: cod, nuova: p1, conferma: p1 }).ok);
  assert.equal(s.chiama('codice', { utente: 'N', codice: cod, nuova: p2, conferma: p2 }).codice, 'CODICE', 'monouso');
  const cod2 = s.codiceAccesso('N');
  s.avanza(49 * 3600000);
  assert.equal(s.chiama('codice', { utente: 'N', codice: cod2, nuova: p3, conferma: p3 }).codice, 'CODICE', 'scaduto');
  // nessun segreto in chiaro nell'archivio
  const utenti = JSON.stringify(s.dati.Utenti);
  assert.ok(!utenti.includes(p1) && !utenti.includes(cod.replace('-', '')));
});

test('TST-03 / PRO-02 costo di produzione 3D e congelamento', () => {
  const m = mondo();
  const d = m.D.dati();
  const lotto = d.produzioni.find(l => l.prodotto === m.drago);
  assert.equal(lotto.costoTotale, 3500);
  assert.equal(lotto.costoBase, 350);
  assert.equal(lotto.tariffa, 10);
  // materiali scaricati una volta sola
  const nero = d.lottiAcquisto.find(l => l.materiale === m.nero);
  assert.equal(nero.rimanente, 1000 - 800);
  // cambio prezzi e tariffa: la produzione esistente non cambia
  m.D.ok('materiale.acquisto', { materiale: m.nero, quantita: 1, unita: 'kg', costoTotale: 3000 });
  m.D.ok('impostazioni.tariffa', { valore: 20 });
  m.D.ok('materiale.salva', { id: m.nero, tipo: 'filamento', nome: 'PLA nero opaco', unita: 'g', prezzoRif: 5000 });
  const dopo = m.D.dati().produzioni.find(l => l.id === lotto.id);
  assert.equal(dopo.costoTotale, 3500);
  assert.equal(dopo.tariffa, 10);
  // la nuova produzione usa la nuova tariffa e il FIFO sui lotti: 2 pezzi = 160 g dal primo lotto
  const anelli = m.D.ok('materiale.acquisto', { materiale: m.anello, quantita: 10, unita: 'pz', costoTotale: 1000 });
  void anelli;
  const p2 = m.D.ok('produzione.registra', { prodotto: m.drago, pezzi: 2 });
  // 160 g nero a 2 c/g = 320; 40 g bianco = 100; corrente 2*4*20 = 160; anelli FIFO: 0 rimasti dal primo? (10-10=0) -> secondo lotto 2*100 = 200; sacchetti 2*20 = 40
  assert.equal(p2.costoTotale, 320 + 100 + 160 + 200 + 40);
  // materiale insufficiente: produzione bloccata
  const troppo = m.D.op('produzione.registra', { prodotto: m.drago, pezzi: 100 });
  assert.equal(troppo.codice, 'MATERIALE_INSUFFICIENTE');
  assert.deepEqual(m.s.integrita(), []);
});

test('TST-04 / TST-05 vendita mista con sconto: esempio del capitolo 8', () => {
  const m = mondo();
  // il coniglio a 10 €, il drago a 20 € con C = 3,50: sconto 5 €
  const { esito } = vendi(m.N, [[m.drago, 1, 2000], [m.coniglio, 1, 1000]], { sconto: 500 });
  assert.ok(esito.ok, esito.errore);
  assert.equal(esito.esito.stato, 'contabilizzata');
  assert.equal(esito.esito.totale, 2500);
  const v = m.N.dati().vendite[0];
  const [rd, rn] = v.righe;
  assert.equal(rd.netto, 1667);
  assert.equal(rn.netto, 833);
  // P = 16,67, C = 3,50, M = 13,17 -> QN = 6,59 (6,585 per eccesso), QD = 10,08
  assert.deepEqual([rd.QN, rd.QD], [659, 1008]);
  assert.equal(m.N.dati().saldo, 1008);
  assert.deepEqual(m.s.integrita(), []);
});

test('TST-01 / AUT-02 Daniele non riceve nulla della parte di Natascia', () => {
  const m = mondo();
  // foto del coniglio
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5]).toString('base64');
  const f = m.N.ok('prodotto.foto', { prodotto: m.coniglio, dati: jpeg });
  m.N.ok('spesa.registra', { importo: 3000, categoria: 'stand', nota: 'Stand Natale' });
  m.D.ok('spesa.registra', { importo: 1800, categoria: 'viaggio', nota: 'Benzina' });
  vendi(m.N, [[m.drago, 1, 2000], [m.coniglio, 2, 1000]], { sconto: 300, note: 'cliente Rossi' });
  const d = m.D.dati();
  const testo = JSON.stringify(d);
  assert.ok(!testo.includes('Coniglio'), 'nessun nome dei prodotti di Natascia');
  assert.ok(!testo.includes('Lana'), 'nessun materiale di Natascia');
  assert.ok(!testo.includes('cliente Rossi'), 'nessuna nota della vendita');
  assert.ok(!testo.includes('Stand Natale'), 'nessuna spesa di Natascia');
  assert.equal(d.vendite.length, 1);
  const v = d.vendite[0];
  assert.equal(v.totale, undefined, 'nessun totale complessivo');
  assert.equal(v.QN, undefined);
  assert.equal(v.sconto, undefined);
  assert.equal(v.righe.length, 1);
  assert.equal(v.righe[0].autore, 'D');
  assert.ok(d.prodotti.every(p => p.autore === 'D'));
  assert.ok(d.produzioni.every(p => p.autore === 'D'));
  assert.ok(d.spese.every(s => s.pagante === 'D'));
  // accesso diretto alla foto per ID
  assert.equal(m.D.chiama('foto', { foto: f.foto }).codice, 'NON_TROVATO');
  assert.ok(m.N.chiama('foto', { foto: f.foto }).ok);
  // Natascia vede tutto, compresi i prodotti di Daniele in sola lettura
  const n = m.N.dati();
  assert.ok(n.prodotti.some(p => p.autore === 'D'));
  assert.equal(n.vendite[0].totale, 3700);
  // permessi di scrittura
  assert.equal(m.D.op('vendita.registra', { righe: [] }).codice, 'VIETATO');
  assert.equal(m.N.op('prodotto.salva', { id: m.drago, nome: 'Rubato', prezzo: 1 }).codice, 'VIETATO');
  assert.equal(m.N.op('materiale.salva', { id: m.nero, tipo: 'filamento', nome: 'x', unita: 'g' }).codice, 'VIETATO');
  assert.equal(m.N.op('produzione.registra', { prodotto: m.drago, pezzi: 1 }).codice, 'VIETATO');
  assert.equal(m.D.op('prodotto.foto', { prodotto: m.coniglio, dati: jpeg }).codice, 'VIETATO');
  assert.equal(m.D.op('conto.versamento', { importo: 100 }).codice, 'VIETATO');
  assert.equal(m.N.op('conto.abbuono', { importo: 100, motivazione: 'x' }).codice, 'VIETATO');
  assert.equal(m.D.op('vendita.reso', { vendita: n.vendite[0].id, tutto: true, causale: 'x' }).codice, 'VIETATO');
  // Daniele non può usare materiali di Natascia nelle distinte
  assert.equal(m.D.op('prodotto.salva', { id: uid(), nome: 'x', prezzo: 100, distinta: [{ materiale: m.lana, quantita: 1 }] }).codice, 'VIETATO');
});

test('SIC-02 foto: tipo effettivo controllato', () => {
  const m = mondo();
  const finto = Buffer.from('<svg onload=alert(1)>').toString('base64');
  assert.equal(m.N.op('prodotto.foto', { prodotto: m.coniglio, dati: finto }).codice, 'DATI');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
  const r1 = m.N.ok('prodotto.foto', { prodotto: m.coniglio, dati: png });
  const r2 = m.N.ok('prodotto.foto', { prodotto: m.coniglio, dati: png });
  assert.notEqual(r1.foto, r2.foto);
  assert.equal(m.N.chiama('foto', { foto: r1.foto }).codice, 'NON_TROVATO', 'la foto sostituita non è più leggibile');
  m.N.ok('prodotto.foto', { prodotto: m.coniglio, rimuovi: true });
  assert.equal(m.N.chiama('foto', { foto: r2.foto }).codice, 'NON_TROVATO');
});

test('TST-08 / OFF-06 doppio invio, ritrasmissione e dati diversi', () => {
  const m = mondo();
  const id = uid();
  const { req, esito } = vendi(m.N, [[m.drago, 1, 2000]], {}, id);
  assert.equal(esito.esito.stato, 'contabilizzata');
  // stessa chiave e stessi dati (es. timeout dopo il commit): stesso esito, nessun duplicato
  const di_nuovo = m.N.op('vendita.registra', req, id);
  assert.equal(di_nuovo.ripetuta, true);
  assert.deepEqual(di_nuovo.esito, esito.esito);
  const d = m.N.dati();
  assert.equal(d.vendite.length, 1);
  assert.equal(d.conto.filter(c => c.tipo === 'quota').length, 1);
  assert.equal(pezzi(d, m.drago, 100).length, 9, 'un solo scarico');
  // stessa chiave e dati diversi: errore esplicito
  const diverso = m.N.op('vendita.registra', { ...req, note: 'cambiata' }, id);
  assert.equal(diverso.codice, 'OP_CONFLITTO');
  // stato dell'operazione interrogabile
  assert.equal(m.N.chiama('stato', { id }).trovata, true);
  assert.equal(m.N.chiama('stato', { id: uid() }).trovata, false);
  assert.deepEqual(m.s.integrita(), []);
});

test('TST-09 / OFF-10 due telefoni vendono l\'ultimo pezzo: niente perso, niente duplicato', () => {
  const m = mondo();
  const d = m.N.dati();
  const ultimo = pezzi(d, m.coniglio, 4);
  // vendo 3 pezzi, poi entrambi i telefoni (con lo stesso catalogo) vendono il quarto
  m.N.ok('vendita.registra', { righe: [{ id: uid(), prodotto: m.coniglio, prezzoUnitario: 1000, pezzi: ultimo.slice(0, 3) }] });
  const a = m.N.ok('vendita.registra', { righe: [{ id: uid(), prodotto: m.coniglio, prezzoUnitario: 1000, pezzi: [ultimo[3]] }] });
  const b = m.N.ok('vendita.registra', { righe: [{ id: uid(), prodotto: m.coniglio, prezzoUnitario: 900, pezzi: [ultimo[3]] }],
    anteprima: { totale: 900, QD: 0 } });
  assert.equal(a.stato, 'contabilizzata');
  assert.equal(b.stato, 'da_verificare');
  assert.match(b.motivo, /non è più disponibile/);
  const dati = m.N.dati();
  const sospesa = dati.vendite.find(v => v.id === b.id);
  assert.equal(sospesa.totale, 900, 'l\'incasso registrato non si perde');
  assert.equal(dati.saldo, 0);
  // Stessa cosa con un prodotto di Daniele: la quota non entra nel saldo ufficiale finché non si risolve
  const dr = pezzi(dati, m.drago, 1);
  m.N.ok('vendita.registra', { righe: [{ id: uid(), prodotto: m.drago, prezzoUnitario: 2000, pezzi: dr }] });
  const saldoPrima = m.N.dati().saldo;
  const c = m.N.ok('vendita.registra', { righe: [{ id: uid(), prodotto: m.drago, prezzoUnitario: 2000, pezzi: dr }], anteprima: { totale: 2000, QD: 1175 } });
  assert.equal(c.stato, 'da_verificare');
  assert.equal(m.N.dati().saldo, saldoPrima);
  // Daniele vede che c'è un suo pezzo in verifica, senza dati di Natascia
  const vD = m.D.dati().vendite.find(v => v.id === c.id);
  assert.equal(vD.stato, 'da_verificare');
  assert.equal(vD.righe[0].inAttesa, true);
  // risoluzione: rialloca a un altro pezzo disponibile dopo verifica esplicita
  const nuovo = pezzi(m.N.dati(), m.drago, 1);
  const r = m.N.ok('vendita.risolvi', { vendita: c.id, azione: 'rialloca', causale: 'Pezzo dal lotto successivo',
    righe: [{ id: m.N.dati().vendite.find(v => v.id === c.id).richiesta.righe[0].id, pezzi: nuovo }] });
  assert.equal(r.stato, 'contabilizzata');
  assert.equal(r.totale, 2000, 'prezzo non alterato');
  assert.equal(m.N.dati().saldo, saldoPrima + r.QD);
  // il coniglio esaurito: la vendita resta in verifica; si annulla solo con causale e traccia
  assert.equal(m.N.op('vendita.risolvi', { vendita: b.id, azione: 'annulla' }).codice, 'DATI');
  m.N.ok('vendita.risolvi', { vendita: b.id, azione: 'annulla', causale: 'Vendita doppia: stesso cliente registrato due volte' });
  const annullata = m.N.dati().vendite.find(v => v.id === b.id);
  assert.equal(annullata.stato, 'annullata');
  assert.match(annullata.risoluzione, /Vendita doppia/);
  assert.deepEqual(m.s.integrita(), []);
});

test('TST-06 conti: versamenti, salda tutto, abbuoni e storni', () => {
  const m = mondo();
  m.N.ok('conto.iniziale', { importo: 4000, nota: 'Saldo al 1° dicembre' });
  assert.equal(m.N.op('conto.iniziale', { importo: 100 }).codice, 'DUPLICATO_INIZIALE');
  assert.equal(m.N.dati().saldo, 4000);
  m.N.ok('conto.versamento', { importo: 1500 });
  assert.equal(m.N.dati().saldo, 2500);
  const tutto = m.N.ok('conto.versamento', { saldaTutto: true });
  assert.equal(tutto.importo, 2500);
  assert.equal(m.N.dati().saldo, 0);
  assert.equal(m.N.op('conto.versamento', { saldaTutto: true }).codice, 'SALDO', 'nessun pagamento automatico a saldo zero');
});

test('CON-04 / CON-05 abbuoni: limite, permessi e storno', () => {
  const m = mondo();
  m.N.ok('conto.iniziale', { importo: 2000 });
  assert.equal(m.D.op('conto.abbuono', { importo: 2001, motivazione: 'troppo' }).codice, 'SALDO');
  assert.equal(m.D.op('conto.abbuono', { importo: 700, motivazione: '' }).codice, 'DATI', 'motivazione obbligatoria');
  const a = m.D.ok('conto.abbuono', { importo: 700, motivazione: 'Regalo per la fiera' });
  assert.equal(a.saldo, 1300);
  assert.equal(m.N.op('conto.storno', { movimento: a.id, causale: 'no' }).codice, 'VIETATO');
  const quote = m.D.dati().conto.filter(c => c.tipo === 'quota');
  assert.equal(quote.length, 0);
  m.D.ok('conto.storno', { movimento: a.id, causale: 'Errore di importo' });
  assert.equal(m.D.dati().saldo, 2000);
  assert.equal(m.D.op('conto.storno', { movimento: a.id, causale: 'ancora' }).codice, 'DATI', 'non si storna due volte');
  // abbuono esattamente al limite
  m.D.ok('conto.abbuono', { importo: 2000, motivazione: 'Tutto' });
  assert.equal(m.D.dati().saldo, 0);
  assert.equal(m.D.op('conto.abbuono', { importo: 1, motivazione: 'oltre' }).codice, 'SALDO');
  // le quote non si stornano a mano
  vendi(m.N, [[m.drago, 1, 2000]]);
  const q = m.N.dati().conto.find(c => c.tipo === 'quota');
  assert.equal(m.N.op('conto.storno', { movimento: q.id, causale: 'x' }).codice, 'VIETATO');
});

test('RES-02 reso dopo il pagamento: credito di Natascia', () => {
  const m = mondo();
  // P = 20, C = 6 non disponibile: usiamo il drago (C = 3,50): QD = 3,50 + 8,25 = 11,75
  const { esito } = vendi(m.N, [[m.drago, 1, 2000]]);
  assert.equal(esito.esito.QD, 1175);
  m.N.ok('conto.versamento', { saldaTutto: true });
  assert.equal(m.N.dati().saldo, 0);
  const r = m.N.ok('vendita.reso', { vendita: esito.esito.id, tutto: true, rivendibile: true, causale: 'Cliente ha cambiato idea' });
  assert.equal(r.QD, 1175);
  const d = m.N.dati();
  assert.equal(d.saldo, -1175, 'credito di Natascia');
  assert.equal(d.conto.filter(c => c.tipo === 'versamento').length, 1, 'il versamento resta');
  assert.equal(d.vendite[0].stato, 'stornata');
  assert.equal(pezzi(d, m.drago, 100).length, 10, 'il pezzo rivendibile rientra');
  assert.deepEqual(m.s.integrita(), []);
});

test('RES-03 resi parziali per pezzo, senza doppio rimborso', () => {
  const m = mondo();
  const { esito } = vendi(m.N, [[m.drago, 3, 2000], [m.coniglio, 1, 1000]], { sconto: 100 });
  const v = m.N.dati().vendite[0];
  const rigaD = v.righe.find(r => r.autore === 'D');
  const r = m.N.ok('vendita.reso', { vendita: esito.esito.id, resi: [{ riga: rigaD.id, posizioni: [1] }], rivendibile: false, causale: 'Rotto' });
  assert.equal(r.pezzi, 1);
  assert.equal(r.rimborso, rigaD.pezzi[1].P, 'rimborso al prezzo netto originale');
  assert.equal(m.N.op('vendita.reso', { vendita: esito.esito.id, resi: [{ riga: rigaD.id, posizioni: [1] }], causale: 'ancora' }).codice, 'DATI');
  assert.equal(m.N.op('vendita.reso', { vendita: esito.esito.id, resi: [{ riga: rigaD.id, posizioni: [7] }], causale: 'x' }).codice, 'DATI');
  const d = m.N.dati();
  assert.equal(pezzi(d, m.drago, 100).length, 7, 'il pezzo rotto non rientra');
  assert.equal(d.saldo, esito.esito.QD - rigaD.pezzi[1].QD);
  assert.deepEqual(m.s.integrita(), []);
  // annullamento del resto
  m.N.ok('vendita.reso', { vendita: esito.esito.id, tutto: true, rivendibile: true, causale: 'Annullata' });
  assert.equal(m.N.dati().saldo, 0);
  assert.deepEqual(m.s.integrita(), []);
});

test('PRO-06 / PRO-07 omaggi, rettifiche e giacenze iniziali', () => {
  const m = mondo();
  m.N.ok('prodotto.rettifica', { prodotto: m.coniglio, pezzi: 1, tipo: 'omaggio' });
  assert.equal(m.N.op('prodotto.rettifica', { prodotto: m.coniglio, pezzi: 1, tipo: 'difetto' }).codice, 'DATI', 'causale obbligatoria');
  assert.equal(m.N.op('prodotto.rettifica', { prodotto: m.coniglio, pezzi: 9, tipo: 'scarto', causale: 'x' }).codice, 'SCORTE');
  const d = m.N.dati();
  assert.equal(pezzi(d, m.coniglio, 100).length, 3);
  assert.equal(d.saldo, 0, 'gli omaggi non generano quote');
  // giacenza iniziale protetta da duplicazione accidentale
  const nuovo = uid();
  m.D.ok('prodotto.salva', { id: nuovo, nome: 'Vaso', prezzo: 1800 });
  m.D.ok('produzione.iniziale', { prodotto: nuovo, pezzi: 5, costoPezzo: 480 });
  assert.equal(m.D.op('produzione.iniziale', { prodotto: nuovo, pezzi: 5, costoPezzo: 480 }).codice, 'DUPLICATO_INIZIALE');
  // rettifica materiale con causale
  m.D.ok('materiale.rettifica', { materiale: m.nero, nuovaQuantita: 150, causale: 'Pesata la bobina' });
  m.D.ok('materiale.rettifica', { materiale: m.nero, nuovaQuantita: 175, causale: 'Trovato un avanzo' });
  const dd = m.D.dati();
  const tot = dd.lottiAcquisto.filter(l => l.materiale === m.nero).reduce((t, l) => t + l.rimanente, 0);
  assert.equal(tot, 175);
  assert.deepEqual(m.s.integrita(), []);
});

test('VEN-03 vendita gratuita distinta e commissioni separate', () => {
  const m = mondo();
  const zero = vendi(m.N, [[m.coniglio, 1, 0]]);
  assert.equal(zero.esito.esito.stato, 'da_verificare', 'a 0 € serve l\'indicazione esplicita');
  const gratis = vendi(m.N, [[m.coniglio, 1, 0]], { gratuita: true });
  assert.equal(gratis.esito.esito.stato, 'contabilizzata');
  const mk = uid();
  m.N.ok('mercatino.salva', { id: mk, nome: 'Mercatino di Natale', dal: '2026-12-01', al: '2026-12-08' });
  vendi(m.N, [[m.drago, 1, 2000]], { metodo: 'elettronico', commissioni: 40, mercatino: mk });
  const d = m.N.dati();
  const comm = d.spese.find(s => s.categoria === 'commissioni');
  assert.equal(comm.importo, 40);
  assert.equal(comm.mercatino, mk);
  assert.equal(d.saldo, 1175, 'le commissioni non toccano le quote');
});

test('DAT-04 bozze, archiviazione e concorrenza sulle modifiche', () => {
  const m = mondo();
  const b = uid();
  m.D.ok('prodotto.salva', { id: b, nome: 'Idea', bozza: true });
  assert.equal(m.D.op('produzione.registra', { prodotto: b, pezzi: 1 }).codice, 'DATI', 'una bozza non si produce');
  m.D.ok('prodotto.elimina', { id: b });
  assert.ok(!m.D.dati().prodotti.some(p => p.id === b));
  assert.equal(m.D.op('prodotto.elimina', { id: m.drago }).codice, 'VIETATO');
  const p = m.D.dati().prodotti.find(x => x.id === m.drago);
  m.D.ok('prodotto.salva', { id: m.drago, nome: 'Drago snodato', prezzo: 2200, versioneBase: p.versione, distinta: p.distinta, ore: 4 });
  const vecchio = m.D.op('prodotto.salva', { id: m.drago, nome: 'Altro', prezzo: 1, versioneBase: p.versione });
  assert.equal(vecchio.codice, 'CONCORRENZA');
  m.D.ok('prodotto.archivia', { id: m.drago, archiviato: true });
  const arch = m.D.dati().prodotti.find(x => x.id === m.drago);
  assert.equal(arch.archiviato, true);
  assert.equal(pezzi(m.D.dati(), m.drago, 100).length, 10, 'le giacenze restano');
});

test('TST-10 la verifica di integrità rileva manomissioni', () => {
  const m = mondo();
  vendi(m.N, [[m.drago, 1, 2000]]);
  assert.deepEqual(m.s.integrita(), []);
  // un pezzo venduto rimesso a mano tra i disponibili = scaricato due volte
  const riga = m.s.dati.Produzioni.findIndex(r => r.includes(m.drago));
  const col = m.s.sandbox.colonne('Produzioni').findIndex(c => c.nome === 'liberi');
  m.s.dati.Produzioni[riga][col] = JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(m.s.integrita().length > 0);
});

test('Lotti di richieste: un errore non blocca le altre operazioni', () => {
  const m = mondo();
  const r = m.N.chiama('operazioni', { operazioni: [
    { id: uid(), tipo: 'spesa.registra', dati: { importo: 500, categoria: 'stand', nota: 'Tavolo' } },
    { id: uid(), tipo: 'conto.abbuono', dati: { importo: 5, motivazione: 'x' } },
    { id: uid(), tipo: 'spesa.registra', dati: { importo: 300, categoria: 'viaggio', nota: 'Treno' } },
  ] });
  assert.deepEqual(r.esiti.map(e => e.ok), [true, false, true]);
  assert.equal(m.N.dati().spese.length, 2);
});
