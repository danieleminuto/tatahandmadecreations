// Prova completa nel browser (Chromium via Playwright) con un server finto in memoria.
// Uso: node scripts/prova-browser.mjs [cartella-screenshot]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { creaServer } from '../tests/server-harness.mjs';
import { randomBytes } from 'node:crypto';

// Password di prova generate a ogni esecuzione: nessuna credenziale scritta nel codice.
const pwN = 'prova-' + randomBytes(8).toString('hex');
const pwD = 'prova-' + randomBytes(8).toString('hex');

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const radice = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const shot = process.argv[2] || '/tmp/prova';
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const http = createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html');
  try { const b = await readFile(join(radice, p)); res.writeHead(200, { 'Content-Type': TIPI[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
}).listen(8765);

const srv = creaServer();
let reteGiu = false;
const API = 'https://script.google.com/macros/s/PROVA/exec';
const errori = [];
const ok = (c, msg) => { if (!c) { errori.push(msg); console.log('  ✗ ' + msg); } else console.log('  ✓ ' + msg); };

async function pagina(browser, nome) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.route('https://script.google.com/**', async route => {
    if (reteGiu) return route.abort('internetdisconnected');
    const r = srv.gestisci(JSON.parse(route.request().postData()));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r), headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errori.push(nome + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('  [console]', m.text()); });
  return page;
}
const clic = (page, testo) => page.getByRole('button', { name: testo, exact: false }).first().click();
const scrivi = (page, etichetta, v) => page.getByLabel(etichetta, { exact: false }).first().fill(v);

const browser = await chromium.launch();
try {
  // ---------------- Natascia
  const N = await pagina(browser, 'Natascia');
  await N.goto('http://localhost:8765/#api=' + encodeURIComponent(API));
  await clic(N, 'Primo accesso');
  await clic(N, 'Natascia');
  await scrivi(N, 'Codice ricevuto', srv.codiceAccesso('N'));
  await scrivi(N, 'Nuova password', pwN);
  await scrivi(N, 'Conferma password', pwN);
  await clic(N, 'Imposta password');
  await N.getByRole('heading', { name: 'Vendi' }).waitFor();
  ok(true, 'Natascia entra con il codice monouso');
  await N.screenshot({ path: shot + '-01-vendi-vuoto.png' });

  // materiale + acquisto
  await N.getByRole('navigation').getByRole('button', { name: 'Prodotti' }).click();
  await clic(N, 'Materiali');
  await clic(N, '+ Nuovo materiale');
  await scrivi(N, 'Nome', 'Lana merino rosa');
  await scrivi(N, 'Prezzo', '40');
  await clic(N, 'Crea');
  await N.getByText('Materiale creato').waitFor();
  await scrivi(N, 'Quantità', '500');
  await N.getByLabel('Unità').selectOption('g');
  await scrivi(N, 'Costo totale', '20');
  await clic(N, 'Salva acquisto');
  await N.getByText('Acquisto salvato').waitFor();
  ok(await N.getByText('Restano 500 g').isVisible(), 'acquisto registrato: restano 500 g');
  await N.screenshot({ path: shot + '-02-materiali.png' });

  // prodotto guidato
  await clic(N, 'Indietro');
  await clic(N, '+ Nuovo prodotto');
  await scrivi(N, 'Nome', 'Coniglio amigurumi');
  await clic(N, 'Avanti');
  await clic(N, '+ Aggiungi materiale');
  await N.getByLabel('Materiale').first().selectOption({ label: 'Lana merino rosa' });
  await scrivi(N, 'Quantità', '60');
  await N.getByText('2,40 €').first().waitFor();
  ok(true, 'costo di produzione calcolato: 2,40 €');
  await N.screenshot({ path: shot + '-03-costi.png' });
  await clic(N, 'Avanti');
  await scrivi(N, 'Prezzo di vendita', '22');
  await N.screenshot({ path: shot + '-04-prezzo.png' });
  await N.getByRole('button', { name: 'Salva prodotto' }).click();
  await N.getByText('Coniglio amigurumi salvato').waitFor();
  await clic(N, 'Produci');
  await N.getByRole('button', { name: 'Più' }).click();
  await N.getByRole('button', { name: 'Più' }).click();
  await clic(N, 'Registra produzione');
  await N.getByText('3 × Coniglio amigurumi in magazzino').waitFor();
  ok(true, 'produzione di 3 pezzi registrata');

  // ---------------- Daniele: prodotto 3D
  const Dp = await pagina(browser, 'Daniele');
  await Dp.goto('http://localhost:8765/#api=' + encodeURIComponent(API));
  await clic(Dp, 'Primo accesso');
  await clic(Dp, 'Daniele');
  await scrivi(Dp, 'Codice ricevuto', srv.codiceAccesso('D'));
  await scrivi(Dp, 'Nuova password', pwD);
  await scrivi(Dp, 'Conferma password', pwD);
  await clic(Dp, 'Imposta password');
  await Dp.getByRole('heading', { name: 'Le tue vendite' }).waitFor();
  await Dp.getByRole('navigation').getByRole('button', { name: 'Prodotti' }).click();
  await clic(Dp, 'Materiali');
  await clic(Dp, '+ Nuovo materiale');
  await scrivi(Dp, 'Nome', 'PLA nero');
  await scrivi(Dp, 'Prezzo', '20');
  await clic(Dp, 'Crea');
  await Dp.getByText('Materiale creato').waitFor();
  await scrivi(Dp, 'Quantità', '1');
  await scrivi(Dp, 'Costo totale', '20');
  await clic(Dp, 'Salva acquisto');
  await Dp.getByText('Acquisto salvato').waitFor();
  await clic(Dp, 'Indietro');
  await clic(Dp, '+ Nuovo prodotto');
  await scrivi(Dp, 'Nome', 'Portachiavi drago');
  await clic(Dp, 'Avanti');
  await clic(Dp, '+ Aggiungi materiale');
  await Dp.getByLabel('Materiale').first().selectOption({ label: 'PLA nero' });
  await scrivi(Dp, 'Quantità', '50');
  await scrivi(Dp, 'Ore di stampa', '2');
  await clic(Dp, 'Avanti');
  await scrivi(Dp, 'Prezzo di vendita', '6');
  await Dp.screenshot({ path: shot + '-05-prezzo-daniele.png' });
  await Dp.getByRole('button', { name: 'Salva prodotto' }).click();
  await Dp.getByText('Portachiavi drago salvato').waitFor();
  await clic(Dp, 'Produci');
  for (let i = 0; i < 4; i++) await Dp.getByRole('button', { name: 'Più' }).click();
  await clic(Dp, 'Registra produzione');
  await Dp.getByText('5 × Portachiavi drago in magazzino a 1,20 €').waitFor();
  ok(true, 'Daniele: 5 portachiavi a 1,20 € (1,00 di PLA + 0,20 di corrente)');

  // ---------------- Natascia vende (online), vendita mista con sconto
  await N.getByRole('navigation').getByRole('button', { name: 'Vendi' }).click();
  await N.reload();
  await N.getByRole('heading', { name: 'Vendi' }).waitFor();
  await N.getByRole('button', { name: 'Aggiungi Portachiavi drago' }).click();
  await N.getByRole('button', { name: 'Aggiungi Coniglio amigurumi' }).click();
  await N.screenshot({ path: shot + '-06-vendi.png' });
  await clic(N, 'Carrello ·');
  await clic(N, '− 2 €');
  await N.getByText('Ripartizione dell’incasso').click();
  await N.screenshot({ path: shot + '-07-carrello.png' });
  await clic(N, 'Conferma vendita');
  await N.getByText('Vendita n. 1 registrata: 26,00 €').waitFor();
  ok(true, 'vendita mista online registrata: 26,00 €');

  // ---------------- offline: vendita in coda, riapertura, invio
  reteGiu = true;
  await N.getByRole('button', { name: 'Aggiungi Coniglio amigurumi' }).click();
  await clic(N, 'Carrello ·');
  await clic(N, 'Conferma vendita');
  await N.getByText('Verrà inviata appena torna la rete').waitFor();
  ok(await N.getByText('Offline · 1').isVisible(), 'vendita offline in coda (Offline · 1)');
  await N.screenshot({ path: shot + '-08-offline.png' });
  await N.reload();
  await N.getByRole('heading', { name: 'Vendi' }).waitFor();
  const testo = await N.getByRole('button', { name: 'Aggiungi Coniglio amigurumi' }).innerText();
  ok(testo.includes('Scorta bassa: 1'), 'dopo la riapertura lo stock locale è scalato una sola volta (1 rimasto)');
  ok(await N.getByText('1 in attesa').or(N.getByText('Offline · 1')).first().isVisible(), 'la vendita è ancora in coda dopo la riapertura');
  reteGiu = false;
  await clic(N, 'Offline · 1').catch(() => clic(N, '1 in attesa'));
  await clic(N, 'Sincronizza');
  await N.getByText('Tutto inviato').waitFor();
  ok(true, 'coda inviata al ritorno della rete');

  // conti
  await N.getByRole('navigation').getByRole('button', { name: 'Conti' }).click();
  await N.getByText('I tuoi guadagni').waitFor();
  await N.screenshot({ path: shot + '-09-guadagni.png' });
  const guadagni = await N.locator('.saldo.guadagni .cifra').innerText();
  ok(/\d/.test(guadagni) && !guadagni.startsWith('0,00'), 'guadagni di Natascia in primo piano: ' + guadagni);
  await clic(N, 'Quanto devo a Daniele');
  await N.screenshot({ path: shot + '-09-conti.png' });
  const saldo = await N.locator('.saldo .cifra').innerText();
  ok(saldo.includes('3,38'), 'saldo dovuto a Daniele (sconto proporzionale, QD 3,38 €): ' + saldo);
  await clic(N, 'Salda tutto');
  await N.getByText('Siete pari').first().waitFor();
  ok(true, 'Salda tutto');

  // storico
  await N.getByRole('navigation').getByRole('button', { name: 'Vendi' }).click();
  await clic(N, 'Storico');
  await N.screenshot({ path: shot + '-10-storico.png' });

  // ---------------- Daniele: vede solo i suoi dati
  await Dp.getByRole('navigation').getByRole('button', { name: 'Vendi' }).click();
  await Dp.reload();
  await Dp.getByRole('heading', { name: 'Le tue vendite' }).waitFor();
  await Dp.screenshot({ path: shot + '-11-daniele-vendite.png' });
  const tuttoD = await Dp.evaluate(async () => {
    const dbs = await indexedDB.databases();
    return document.body.innerText + JSON.stringify(dbs) + localStorage.length;
  });
  ok(!tuttoD.includes('Coniglio') && !tuttoD.includes('Lana'), 'Daniele non vede nulla di Natascia (schermo e archivio locale)');
  await Dp.getByRole('navigation').getByRole('button', { name: 'Conti' }).click();
  await Dp.screenshot({ path: shot + '-12-daniele-conti.png' });
  ok(await Dp.getByText('Siete pari').first().isVisible(), 'Daniele vede il saldo comune');
  console.log('\nIntegrità del server:', JSON.stringify(srv.integrita()));
  if (srv.integrita().length) errori.push('integrità');
} catch (e) {
  errori.push(e.message);
  console.log(e);
} finally {
  await browser.close();
  http.close();
}
console.log(errori.length ? '\nPROBLEMI:\n' + errori.join('\n') : '\nTutto ok');
process.exit(errori.length ? 1 : 0);
