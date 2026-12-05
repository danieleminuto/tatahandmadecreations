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
