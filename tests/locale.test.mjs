// Logica locale dell'app: stock con vendite in coda (OFF-03), carrello, resoconti, CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.TataCore = createRequire(import.meta.url)('../docs/js/core.js');
const L = await import('../docs/js/locale.js');

const dati = {
  impostazioni: { tariffaCorrente: 10 },
  materiali: [{ id: 'm1', unita: 'g', prezzoRif: 2000 }, { id: 'm2', unita: 'pz', prezzoRif: 80 }],
  prodotti: [
    { id: 'd', autore: 'D', nome: 'Drago', prezzo: 2000, distinta: [{ materiale: 'm1', quantita: 100 }, { materiale: 'm2', quantita: 1 }], ore: 4 },
    { id: 'n', autore: 'N', nome: 'Coniglio', variante: 'rosa', prezzo: 1000 },
  ],
  produzioni: [
    { id: 'L2', prodotto: 'd', data: '2026-12-02', numero: 2, costoBase: 400, resto: 0, liberi: [0, 1] },
    { id: 'L1', prodotto: 'd', data: '2026-11-20', numero: 1, costoBase: 333, resto: 1, liberi: [2] },
    { id: 'L3', prodotto: 'n', data: '2026-11-01', numero: 3, costoBase: 240, resto: 0, liberi: [0, 1, 2] },
  ],
  conto: [{ importo: 4000 }, { importo: -1000 }],
};

test('FIFO tra lotti e stock locale scalato una sola volta dalle vendite in coda', () => {
  const disp = L.pezziDisponibili(dati, [], 'd');
  assert.deepEqual(disp.map(p => [p.produzione, p.idx, p.C]), [['L1', 2, 333], ['L2', 0, 400], ['L2', 1, 400]]);
  const prep = L.preparaCarrello(dati, [], { righe: [{ id: 'r1', prodotto: 'd', quantita: 2, prezzoUnitario: 2000 }] });
  assert.ok(prep.ok);
  const coda = [{ tipo: 'vendita.registra', dati: { righe: prep.righe.map(r => ({ ...r, pezzi: r.pezzi.map(({ produzione, idx }) => ({ produzione, idx })) })), anteprima: { totale: 4000, QD: prep.calcolo.QD } } }];
  assert.equal(L.giacenza(dati, coda, 'd'), 1);
  // riaprendo l'app la coda è la stessa: lo stock non si scala di nuovo
  assert.equal(L.giacenza(dati, JSON.parse(JSON.stringify(coda)), 'd'), 1);
  const troppi = L.preparaCarrello(dati, coda, { righe: [{ id: 'r2', prodotto: 'd', quantita: 2, prezzoUnitario: 2000 }] });
  assert.equal(troppi.ok, false);
  // saldo ufficiale e anteprima separati
  const s = L.saldi(dati, coda);
  assert.equal(s.ufficiale, 3000);
  assert.equal(s.inAttesa, prep.calcolo.QD);
  // una volta assorbita dai dati del server, la vendita non conta più due volte
  coda[0].assorbita = true;
  assert.equal(L.giacenza(dati, coda, 'd'), 3);
});

test('Stima del costo dalla distinta (senza lavoro personale)', () => {
  // 100 g a 20 €/kg = 2,00 + componente 0,80 + 4 h × 0,10 = 0,40
  assert.equal(L.stimaCosto(dati, dati.prodotti[0].distinta, 4, 'D'), 320);
  assert.equal(L.stimaCosto(dati, dati.prodotti[0].distinta, 4, 'N'), 280, 'nessuna corrente per i prodotti di Natascia');
});

test('Resoconto per periodo e mercatino; esclusi i resi', () => {
  const d = {
    vendite: [
      { stato: 'contabilizzata', data: '2026-12-01', mercatino: 'm', righe: [{ pezzi: [{ P: 1000, C: 300, QD: 650, QN: 350 }, { P: 1000, C: 300, QD: 650, QN: 350 }], resi: [1] }] },
      { stato: 'da_verificare', data: '2026-12-01', mercatino: 'm', righe: [{ pezzi: [{ P: 5000, C: 0, QD: 0, QN: 5000 }] }] },
      { stato: 'contabilizzata', data: '2026-11-01', righe: [{ pezzi: [{ P: 700, C: 100, QD: 0, QN: 700 }] }] },
    ],
    spese: [{ data: '2026-12-01', importo: 3000, mercatino: 'm' }, { data: '2026-12-02', importo: 500 }],
  };
  const r = L.resoconto(d, { mercatino: 'm' });
  assert.deepEqual([r.incassi, r.costo, r.margine, r.spese, r.quoteD], [1000, 300, 700, 3000, 650]);
  const dic = L.resoconto(d, { dal: '2026-12-01', al: '2026-12-31' });
  assert.equal(dic.incassi, 1000);
  assert.equal(dic.spese, 3500);
});

test('CSV per Excel italiano', () => {
  assert.equal(L.euroCsv(123456), '1234,56');
  assert.equal(L.euroCsv(-5), '-0,05');
  const c = L.csv(['a', 'b'], [['x;y', 'di "lui"']]);
  assert.equal(c, '﻿a;b\r\n"x;y";"di ""lui"""');
});

test('Filtri dello storico', () => {
  const v = [
    { data: '2026-12-01', metodo: 'contanti', righe: [{ autore: 'D', nome: 'Drago' }] },
    { data: '2026-12-03', metodo: 'elettronico', mercatino: 'x', righe: [{ autore: 'N', nome: 'Coniglio' }] },
  ];
  assert.equal(L.filtraVendite(v, { testo: 'drag' }).length, 1);
  assert.equal(L.filtraVendite(v, { dal: '2026-12-02' }).length, 1);
  assert.equal(L.filtraVendite(v, { metodo: 'contanti', autore: 'N' }).length, 0);
  assert.equal(L.filtraVendite(v, { mercatino: 'x' }).length, 1);
});

test('Data di oggi a Roma', () => {
  assert.equal(L.oggi(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(L.oggi(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
});
