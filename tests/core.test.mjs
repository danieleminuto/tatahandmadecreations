// Test delle regole economiche (capitolo 8 dei requisiti, TST-03 / TST-04 / TST-05).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../docs/js/core.js');

const pezzi = (n, C, lotto = 'L1') => Array.from({ length: n }, (_, idx) => ({ lotto, idx, C }));

test('ECO-01 casi numerici del paragrafo 8.5', () => {
  const casi = [
    // [C, P, M, QD, QN]
    [600, 2000, 1400, 1300, 700],   // sopra costo
    [1000, 800, -200, 400, 400],    // sotto costo
    [1000, 1000, 0, 1000, 0],       // esattamente a costo: tutto a Daniele
    [1000, 999, -1, 499, 500],      // un centesimo sotto costo
  ];
  for (const [C, P, M, QD, QN] of casi) {
    const q = T.quote(P, C, 'D');
    assert.deepEqual([q.M, q.QD, q.QN], [M, QD, QN], `C=${C} P=${P}`);
    assert.equal(q.QD + q.QN, P);
  }
});

test('ECO-02 discontinuità voluta tra 9,99 € e 10,00 €', () => {
  assert.equal(T.quote(1000, 1000, 'D').ramo, 'sopra');
  assert.equal(T.quote(999, 1000, 'D').ramo, 'sotto');
  assert.equal(T.quote(1000, 1000, 'D').QD, 1000);
  assert.equal(T.quote(999, 1000, 'D').QD, 499);
});

test('ECO-03 prodotti Natascia: tutto a Natascia, margine esposto', () => {
  const q = T.quote(2200, 550, 'N');
  assert.deepEqual([q.QD, q.QN, q.M], [0, 2200, 1650]);
  const sotto = T.quote(100, 550, 'N');
  assert.deepEqual([sotto.QD, sotto.QN], [0, 100]);
});

test('ECO-05 centesimo dispari: QN arrotondata per eccesso, QD residuo', () => {
  const q = T.quote(1001, 0, 'D'); // margine 10,01: metà 5,005 -> 5,01
  assert.deepEqual([q.QN, q.QD], [501, 500]);
  const s = T.quote(1, 5, 'D'); // sotto costo, P = 0,01
  assert.deepEqual([s.QN, s.QD], [1, 0]);
  const z = T.quote(0, 5, 'D');
  assert.deepEqual([z.QN, z.QD], [0, 0]);
});

test('Quote: input non validi rifiutati', () => {
  assert.throws(() => T.quote(-1, 0, 'D'));
  assert.throws(() => T.quote(10.5, 0, 'D'));
  assert.throws(() => T.quote(10, 0, 'X'));
});

test('VEN-04 esempio di sconto misto del paragrafo 8.5', () => {
  const v = T.calcolaVendita({
    righe: [
      { id: 'd', autore: 'D', prezzoUnitario: 2000, pezzi: pezzi(1, 600) },
      { id: 'n', autore: 'N', prezzoUnitario: 1000, pezzi: pezzi(1, 300) },
    ],
    sconto: 500,
  });
  assert.equal(v.ok, true);
  const [d, n] = v.righe;
  assert.equal(d.sconto, 333);
  assert.equal(n.sconto, 167);
  assert.equal(d.netto, 1667);
  assert.equal(n.netto, 833);
  assert.equal(d.pezzi[0].M, 1067);
  assert.equal(d.QN, 534);
  assert.equal(d.QD, 1133);
  assert.equal(v.QN, 534 + 833); // 13,67 €
  assert.equal(v.QD + v.QN, 2500);
  assert.equal(v.totale, 2500);
  assert.deepEqual(T.verificaVendita(v), []);
});

test('VEN-05 maggiori resti con parità risolte in ordine stabile', () => {
  assert.deepEqual(T.ripartisci([100, 100, 100], 100), [34, 33, 33]);
  assert.deepEqual(T.ripartisci([100, 100, 100], 200), [67, 67, 66]);
  assert.deepEqual(T.ripartisci([1, 1], 1), [1, 0]);
  assert.deepEqual(T.ripartisci([0, 500], 100), [0, 100]);
  assert.deepEqual(T.ripartisci([700, 300], 0), [0, 0]);
  // nessuna distribuzione in parti uguali se le basi sono diverse
  assert.deepEqual(T.ripartisci([900, 100], 100), [90, 10]);
});

test('VEN-03 sconto eccessivo e base zero', () => {
  const troppo = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 500, pezzi: pezzi(1, 100) }], sconto: 501 });
  assert.equal(troppo.ok, false);
  const zero = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 0, pezzi: pezzi(1, 100) }], sconto: 1 });
  assert.equal(zero.ok, false);
  assert.throws(() => T.ripartisci([0, 0], 5));
  const gratis = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 0, pezzi: pezzi(2, 100) }] });
  assert.equal(gratis.ok, true);
  assert.equal(gratis.totale, 0);
  assert.equal(gratis.QD, 0);
  const vuota = T.calcolaVendita({ righe: [] });
  assert.equal(vuota.ok, false);
  const neg = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 500, pezzi: pezzi(1, 100) }], sconto: -5 });
  assert.equal(neg.ok, false);
});

test('VEN-01 prezzo finale concordato', () => {
  const v = T.calcolaVendita({
    righe: [
      { id: 'a', autore: 'D', prezzoUnitario: 600, pezzi: pezzi(2, 120) },
      { id: 'b', autore: 'N', prezzoUnitario: 1200, pezzi: pezzi(1, 240) },
    ],
    prezzoFinale: 2000,
  });
  assert.equal(v.ok, true);
  assert.equal(v.sconto, 400);
  assert.equal(v.totale, 2000);
  assert.deepEqual(T.verificaVendita(v), []);
  const oltre = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 600, pezzi: pezzi(1, 120) }], prezzoFinale: 700 });
  assert.equal(oltre.ok, false);
});

test('TST-05 quantità multiple: lo sconto raggiunge i singoli pezzi e quadra', () => {
  const v = T.calcolaVendita({
    righe: [
      { id: 'a', autore: 'D', prezzoUnitario: 333, pezzi: pezzi(3, 100) },
      { id: 'b', autore: 'N', prezzoUnitario: 777, pezzi: pezzi(2, 50) },
      { id: 'c', autore: 'D', prezzoUnitario: 1000, pezzi: pezzi(1, 1000) },
    ],
    sconto: 101,
  });
  assert.equal(v.ok, true);
  const scontiPezzi = v.righe.flatMap(r => r.pezzi.map(p => p.sconto));
  assert.equal(scontiPezzi.reduce((a, b) => a + b, 0), 101);
  assert.equal(v.righe.reduce((t, r) => t + r.netto, 0), v.totale);
  assert.deepEqual(T.verificaVendita(v), []);
  // I pezzi di una riga hanno basi uguali: differiscono al massimo di un centesimo
  const a = v.righe[0].pezzi.map(p => p.sconto);
  assert.ok(Math.max(...a) - Math.min(...a) <= 1);
});

test('PRO-05 costi diversi nella stessa riga: soglia valutata per pezzo', () => {
  // Due pezzi a 10,00 € con costi 9,00 e 11,00: uno sopra, uno sotto costo
  const v = T.calcolaVendita({
    righe: [{ id: 'a', autore: 'D', prezzoUnitario: 1000, pezzi: [{ lotto: 'A', idx: 0, C: 900 }, { lotto: 'B', idx: 0, C: 1100 }] }],
  });
  const [p1, p2] = v.righe[0].pezzi;
  assert.equal(p1.ramo, 'sopra');
  assert.deepEqual([p1.QD, p1.QN], [950, 50]);
  assert.equal(p2.ramo, 'sotto');
  assert.deepEqual([p2.QD, p2.QN], [500, 500]);
  // con il costo medio (10,00) il risultato sarebbe stato 1000/0 per pezzo: non è quello che facciamo
  assert.equal(v.QD, 1450);
});

test('Verifica quadrature rileva errori introdotti a mano', () => {
  const v = T.calcolaVendita({ righe: [{ id: 'a', autore: 'D', prezzoUnitario: 2000, pezzi: pezzi(1, 600) }] });
  v.righe[0].pezzi[0].QD += 1;
  assert.ok(T.verificaVendita(v).length > 0);
});

test('MAT-03 costo unitario e unità', () => {
  assert.equal(T.costoUnitario(1200, 100), 12);
  assert.throws(() => T.costoUnitario(1200, 0));
  assert.throws(() => T.costoUnitario(1200, -3));
  assert.equal(T.inUnitaBase(1, 'kg'), 1000);
  assert.equal(T.inUnitaBase(0.25, 'kg'), 250);
  assert.throws(() => T.inUnitaBase(5, 'm'));
});

test('PRO-02 esempio del costo 3D: 3,50 € per pezzo', () => {
  const stima = T.stimaCostoPezzo([
    { quantita: 80, costoUnitario: 2000 / 1000 },  // 80 g a 20 €/kg
    { quantita: 20, costoUnitario: 2500 / 1000 },  // 20 g a 25 €/kg
    { quantita: 1, costoUnitario: 80 },            // componenti 0,80 €
    { quantita: 1, costoUnitario: 20 },            // confezione 0,20 €
  ], 4, 10);                                       // 4 ore a 0,10 €/ora
  assert.equal(stima, 350);

  const prod = T.calcolaProduzione({
    pezzi: 10, ore: 4, tariffa: 10,
    fabbisogno: [{ materiale: 'nero', quantita: 80 }, { materiale: 'bianco', quantita: 20 },
      { materiale: 'comp', quantita: 1 }, { materiale: 'conf', quantita: 1 }],
    lottiPerMateriale: {
      nero: [{ id: 'n1', quantita: 1000, costoTotale: 2000, rimanente: 1000 }],
      bianco: [{ id: 'b1', quantita: 1000, costoTotale: 2500, rimanente: 1000 }],
      comp: [{ id: 'c1', quantita: 10, costoTotale: 800, rimanente: 10 }],
      conf: [{ id: 'f1', quantita: 50, costoTotale: 1000, rimanente: 50 }],
    },
  });
  assert.equal(prod.ok, true);
  assert.equal(prod.costoTotale, 3500);
  assert.equal(prod.costoBase, 350);
  assert.equal(prod.resto, 0);
  assert.equal(prod.costoCorrente, 400);
});

test('PRO-04 prelievo FIFO tra lotti con prezzi diversi e carenze', () => {
  const lotti = [
    { id: 'vecchio', quantita: 1000, costoTotale: 2000, rimanente: 50 },
    { id: 'nuovo', quantita: 1000, costoTotale: 3000, rimanente: 1000 },
  ];
  const r = T.prelievoFIFO(lotti, 80);
  assert.deepEqual(r.prelievi.map(p => [p.lotto, p.quantita]), [['vecchio', 50], ['nuovo', 30]]);
  assert.equal(r.prelievi[0].valore + r.prelievi[1].valore, 100 + 90);
  assert.equal(r.mancante, 0);
  const carente = T.calcolaProduzione({
    pezzi: 20, fabbisogno: [{ materiale: 'x', quantita: 80 }],
    lottiPerMateriale: { x: lotti },
  });
  assert.equal(carente.ok, false);
  assert.equal(carente.mancanze[0].mancano, 1600 - 1050);
});

test('ECO-05 costo del lotto riconciliato al centesimo e ripartito sui pezzi', () => {
  const prod = T.calcolaProduzione({
    pezzi: 3, fabbisogno: [{ materiale: 'x', quantita: 1 }],
    lottiPerMateriale: { x: [{ id: 'l', quantita: 3, costoTotale: 100, rimanente: 3 }] },
  });
  assert.equal(prod.costoTotale, 100);
  const costi = [0, 1, 2].map(i => T.costoPezzo(prod, i));
  assert.deepEqual(costi, [34, 33, 33]);
  assert.equal(costi.reduce((a, b) => a + b, 0), 100);
});

test('Numero pezzi non valido bloccato (PRO-03)', () => {
  assert.equal(T.calcolaProduzione({ pezzi: 0, fabbisogno: [] }).ok, false);
  assert.equal(T.calcolaProduzione({ pezzi: 1.5, fabbisogno: [] }).ok, false);
});

test('Formati italiani', () => {
  assert.equal(T.formatEuro(123456), '1.234,56 €');
  assert.equal(T.formatEuro(-1300), '−13,00 €');
  assert.equal(T.parseEuro('12,5'), 1250);
  assert.equal(T.parseEuro('1.234,56'), 123456);
  assert.equal(T.parseEuro('0.10'), 10);
  assert.equal(T.parseEuro('€ 3'), 300);
  assert.equal(T.parseEuro('abc'), null);
  assert.equal(T.parseNumero('12,5'), 12.5);
  assert.equal(T.formatNumero(1234.5), '1.234,5');
  assert.equal(T.arrotonda(0.1 * 3 * 100 / 2), 15);
  assert.equal(T.arrotonda(2.5), 3);
});

test('JSON canonico indipendente dall\'ordine delle chiavi', () => {
  assert.equal(T.jsonCanonico({ b: 1, a: [2, { d: 1, c: 2 }] }), T.jsonCanonico({ a: [2, { c: 2, d: 1 }], b: 1 }));
});

test('apps-script/Codice.gs è aggiornato rispetto ai sorgenti', async () => {
  const { readFileSync } = await import('node:fs');
  const { componiCodice } = await import('../scripts/build-gs.mjs');
  const attuale = readFileSync(new URL('../apps-script/Codice.gs', import.meta.url), 'utf8');
  assert.equal(attuale, componiCodice(), 'Esegui: node scripts/build-gs.mjs');
});
