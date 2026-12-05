// tata handmade creations — interfaccia dell'app (Vendi, Prodotti, Conti).
import * as L from './locale.js';
import { Impostazioni, leggiApiDaLink, validaApi, eIndirizzoDiProva, Sessione, chiamaServer, ErroreRete, nuovoId, chiediSpazioPersistente } from './dati.js';

const T = window.TataCore;
const eur = c => T.formatEuro(c);
const NOMI = { D: 'Daniele', N: 'Natascia' };
const VERSIONE = '1.1.0';

// ------------------------------------------------------------------ stato

const S = {
  sess: null,
  vista: { nome: 'vendi' },
  storia: [],
  form: {},
  msg: null,
  carrello: nuovoCarrello(),
  accesso: { utente: Impostazioni.ultimoUtente || 'N', codice: false },
  occupato: false,
  foto: {},
  fotoInCarico: new Set(),
};

function nuovoCarrello() {
  return { righe: [], scontoModo: 'nessuno', sconto: 0, scontoTxt: '', finaleTxt: '', metodo: 'contanti', mercatino: null,
    data: L.oggi(), note: '', commissioniTxt: '', ricevutoTxt: '', gratuita: false };
}

const io = () => S.sess?.utente;
const isN = () => io() === 'N';
const D = () => S.sess?.dati || { prodotti: [], materiali: [], lottiAcquisto: [], produzioni: [], vendite: [], conto: [], spese: [], mercatini: [], categorie: [], impostazioni: {} };
const prodotto = id => D().prodotti.find(p => p.id === id);
const materiale = id => D().materiali.find(m => m.id === id);
const mercatino = id => D().mercatini.find(m => m.id === id);

// ------------------------------------------------------------------ utilità HTML

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataIt = d => { if (!d) return ''; const [a, m, g] = String(d).slice(0, 10).split('-'); return `${+g} ${['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'][+m - 1]}${a !== L.oggi().slice(0, 4) ? ' ' + a : ''}`; };
const numIt = (n, d = 3) => T.formatNumero(n, d);
const unitaPrezzo = m => (m.unita === 'g' ? '€/kg' : '€/pz');

const ICONE = {
  avanti: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  indietro: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  vendi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  prodotti: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5L12 12l8-4.5M12 12v9"/></svg>',
  conti: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14.5h2"/></svg>',
  D: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M20 5l13 7.5v15L20 35 7 27.5v-15z"/><path d="M7 12.5L20 20l13-7.5M20 20v15"/></svg>',
  N: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="20" cy="20" r="14"/><path d="M8 15c8 1 15 6 19 16M12 9c7 3 12 9 14 21M7 23c7-2 14-1 21 4M24 7c-1 6 2 11 9 14"/></svg>',
};

function chip(etichetta, attivo, az, dati = {}) {
  const attr = Object.entries(dati).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button type="button" class="chip" aria-pressed="${attivo ? 'true' : 'false'}" data-az="${az}"${attr}>${esc(etichetta)}</button>`;
}
function campo(id, etichetta, valore, { tipo = 'text', modo, segnaposto, ridisegna, extra = '' } = {}) {
  return `<div class="campo"><label for="${id}">${esc(etichetta)}</label><input id="${id}" type="${tipo}" data-campo="${id.replace(/^f-/, '')}"` +
    `${modo ? ` inputmode="${modo}"` : ''}${segnaposto ? ` placeholder="${esc(segnaposto)}"` : ''}${ridisegna ? ' data-ridisegna' : ''} value="${esc(valore ?? '')}" ${extra}></div>`;
}
function select(id, etichetta, valore, opzioni, { ridisegna } = {}) {
  return `<div class="campo"><label for="${id}">${esc(etichetta)}</label><select id="${id}" data-campo="${id.replace(/^f-/, '')}"${ridisegna ? ' data-ridisegna' : ''}>` +
    opzioni.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(valore ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('') + '</select></div>';
}
function immagine(p, classe = 'foto', stile = '') {
  const url = p.foto ? S.foto[p.foto] : null;
  if (p.foto && !url) caricaFoto(p.foto);
  return `<div class="${classe} foto ${p.autore}"${stile ? ` style="${stile}"` : ''}>${url ? `<img src="${esc(url)}" alt="">` : ICONE[p.autore]}</div>`;
}
const F = (k, d = '') => (S.form[k] ?? d);

// ------------------------------------------------------------------ messaggi e navigazione

function avvisa(testo, tipo = 'ok') { S.msg = { testo, tipo }; render(); }
function errore(e) {
  S.occupato = false;
  avvisa(e?.message || String(e), 'errore');
}

const GENITORE = { carrello: 'vendi', storico: 'vendi', vendita: 'storico', reso: 'vendita', risolvi: 'vendita', prodotto: 'prodotti',
  nuovo: 'prodotti', materiali: 'prodotti', produzione: 'prodotti', spese: 'conti', debito: 'conti', profilo: 'vendi' };
const GRUPPO = { vendi: 'V', carrello: 'V', storico: 'V', vendita: 'V', reso: 'V', risolvi: 'V', prodotti: 'P', prodotto: 'P', nuovo: 'P',
  materiali: 'P', produzione: 'P', conti: 'C', spese: 'C', debito: 'C', profilo: '' };

function vai(nome, param = {}, { form = {} } = {}) {
  S.storia.push({ vista: S.vista, form: S.form });
  S.vista = { nome, ...param };
  S.form = form;
  S.msg = null;
  render();
  document.querySelector('main')?.scrollTo(0, 0);
}
function indietro() {
  const prec = S.storia.pop();
  if (prec) { S.vista = prec.vista; S.form = prec.form; } else { S.vista = { nome: GENITORE[S.vista.nome] || 'vendi' }; S.form = {}; }
  S.msg = null;
  render();
}
function scheda(nome) { S.storia = []; S.vista = { nome }; S.form = {}; S.msg = null; render(); }

// ------------------------------------------------------------------ foto

async function caricaFoto(id) {
  if (!S.sess || S.fotoInCarico.has(id)) return;
  S.fotoInCarico.add(id);
  try { S.foto[id] = await S.sess.foto(id); render(); } catch { /* offline: resta l'icona */ }
}

/** Ridimensiona a 800 px e converte in JPEG (UX-04): base64 senza intestazione. */
function preparaFoto(file) {
  return new Promise((ok, ko) => {
    if (!file || !/^image\//.test(file.type || 'image/')) return ko(new Error('Scegli un\'immagine.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 800, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', 0.82);
      ok({ anteprima: dataUrl, dati: dataUrl.split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Immagine non leggibile.')); };
    img.src = url;
  });
}

// ------------------------------------------------------------------ operazioni online

async function online(tipo, dati, successo) {
  if (S.occupato) return;
  S.occupato = true; S.msg = null; render();
  try {
    const esito = await S.sess.inviaSubito(tipo, dati);
    S.occupato = false;
    if (successo) successo(esito);
    else render();
    return esito;
  } catch (e) {
    S.occupato = false;
    if (S.sess.sessioneScaduta) { render(); return; }
    errore(e);
    return undefined;
  }
}

// ------------------------------------------------------------------ VENDI (Natascia)

function prodottiVendibili() {
  return D().prodotti.filter(p => !p.bozza && !p.archiviato);
}

function vVendi() {
  if (!isN()) return vVenditeDaniele();
  const q = F('q').toLowerCase(), filtro = F('filtro', 'tutti');
  const coda = S.sess.coda;
  const lista = prodottiVendibili().filter(p => (filtro === 'tutti' || p.autore === filtro) && (!q || L.nomeProdotto(p).toLowerCase().includes(q)))
    .map(p => ({ p, disp: L.giacenza(D(), coda, p.id), nelCarrello: S.carrello.righe.find(r => r.prodotto === p.id)?.quantita || 0 }))
    .sort((a, b) => (b.disp > 0) - (a.disp > 0) || L.nomeProdotto(a.p).localeCompare(L.nomeProdotto(b.p)));
  const carte = lista.map(({ p, disp, nelCarrello }) => {
    const resto = disp - nelCarrello;
    const testo = disp === 0 ? 'Da produrre' : disp <= (p.sogliaScorta ?? 2) ? `Scorta bassa: ${disp}` : `${disp} disponibili`;
    return `<button class="carta" data-az="aggiungi" data-id="${esc(p.id)}" aria-label="Aggiungi ${esc(L.nomeProdotto(p))}"${resto <= 0 ? ' aria-disabled="true"' : ''}>
      ${immagine(p)}${nelCarrello ? `<span class="badge">${nelCarrello}</span>` : ''}
      <span class="corpo"><span class="nome">${esc(L.nomeProdotto(p))}</span>
      <span class="riga spazio"><span class="forte num">${eur(p.prezzo)}</span><span class="piccolo ${disp <= (p.sogliaScorta ?? 2) ? 'basso' : 'tenue'}">${esc(testo)}</span></span></span></button>`;
  }).join('');
  return {
    titolo: 'Vendi',
    corpo: `<div class="riga"><input class="cresce" id="f-q" data-campo="q" data-ridisegna placeholder="Cerca prodotto" aria-label="Cerca prodotto" value="${esc(F('q'))}">
      <button class="btn" data-az="vai" data-a="storico">Storico</button></div>
      <div class="chip-gruppo">${chip('Tutti', filtro === 'tutti', 'filtro', { v: 'tutti' })}${chip('Stampa 3D', filtro === 'D', 'filtro', { v: 'D' })}${chip('Crochet', filtro === 'N', 'filtro', { v: 'N' })}</div>
      ${lista.length ? `<div class="griglia">${carte}</div>` : `<div class="vuoto">Nessun prodotto in vendita.<br>Crealo da Prodotti e registra una produzione.</div>`}`,
    barra: barraCarrello(),
  };
}

function barraCarrello() {
  const n = S.carrello.righe.reduce((t, r) => t + r.quantita, 0);
  if (!n) return '';
  const tot = S.carrello.righe.reduce((t, r) => t + r.quantita * r.prezzoUnitario, 0);
  return `<div class="barra-carrello"><button class="btn primario" data-az="vai" data-a="carrello"><span>Carrello · ${n === 1 ? '1 pezzo' : n + ' pezzi'}</span><span class="num">${eur(tot)}</span></button></div>`;
}

function aggiungiAlCarrello(id) {
  const p = prodotto(id);
  if (!p) return;
  const disp = L.giacenza(D(), S.sess.coda, id);
  const r = S.carrello.righe.find(x => x.prodotto === id);
  if ((r?.quantita || 0) + 1 > disp) return avvisa(disp ? `Non ci sono altri pezzi di ${L.nomeProdotto(p)} in magazzino.` : `${L.nomeProdotto(p)} non è in magazzino: registra una produzione.`, 'errore');
  if (r) r.quantita++;
  else S.carrello.righe.push({ id: nuovoId(), prodotto: id, quantita: 1, prezzoUnitario: p.prezzo });
  S.msg = null;
  render();
}

function mercatinoDiOggi() {
  const oggi = L.oggi();
  return D().mercatini.find(m => !m.archiviato && m.dal && m.dal <= oggi && (!m.al || m.al >= oggi))?.id || '';
}

function datiCarrello() {
  const c = S.carrello;
  const input = { righe: c.righe };
  if (c.scontoModo === 'finale') input.prezzoFinale = T.parseEuro(c.finaleTxt);
  else if (c.scontoModo === 'altro') input.sconto = T.parseEuro(c.scontoTxt) ?? -1;
  else input.sconto = c.sconto || 0;
  if (input.prezzoFinale === null) input.prezzoFinale = -1;
  return { input, prep: L.preparaCarrello(D(), S.sess.coda, input) };
}

function vCarrello() {
  const c = S.carrello;
  if (c.mercatino === null) c.mercatino = mercatinoDiOggi();
  if (!c.righe.length) return { titolo: 'Carrello', corpo: '<div class="vuoto">Il carrello è vuoto.</div><button class="btn pieno" data-az="indietro">Torna ai prodotti</button>' };
  const { prep } = datiCarrello();
  const calc = prep.calcolo;
  const righe = c.righe.map(r => {
    const p = prodotto(r.prodotto);
    const modifica = F('prezzoRiga') === r.id;
    return `<div class="voce"><span class="puntino ${p?.autore}"></span><div class="testi"><span class="titolo">${esc(L.nomeProdotto(p))}</span>
      ${modifica ? `<div class="riga"><input id="f-prezzoNuovo" data-campo="prezzoNuovo" inputmode="decimal" aria-label="Prezzo per pezzo" value="${esc(F('prezzoNuovo'))}"><button class="btn piccolo" data-az="prezzoRigaOk" data-id="${r.id}">OK</button></div>`
        : `<button class="link" data-az="prezzoRiga" data-id="${r.id}">${eur(r.prezzoUnitario)} cad.${r.prezzoUnitario !== p?.prezzo ? ' (listino ' + eur(p?.prezzo) + ')' : ''} · modifica</button>`}</div>
      <div class="stepper"><button data-az="qta" data-id="${r.id}" data-d="-1" aria-label="Togli uno">−</button><span class="valore">${r.quantita}</span><button data-az="qta" data-id="${r.id}" data-d="1" aria-label="Aggiungi uno">+</button></div></div>`;
  }).join('');
  const sconti = [['nessuno', 'Nessuno'], ['200', '− 2 €'], ['500', '− 5 €'], ['1000', '− 10 €'], ['altro', 'Altro'], ['finale', 'Prezzo finale']];
  const scontoAttivo = k => (k === 'nessuno' && c.scontoModo === 'nessuno') || (k === c.scontoModo) || (c.scontoModo === 'fisso' && String(c.sconto) === k);
  const merc = D().mercatini.filter(m => !m.archiviato || m.id === c.mercatino);
  const tot = calc?.ok ? calc.totale : null;
  const ricevuto = T.parseEuro(c.ricevutoTxt);
  const errori = prep.ok ? [] : prep.errori;
  return {
    titolo: 'Carrello',
    corpo: `<div class="elenco">${righe}</div>
      <div><span class="etichetta">Sconto sul totale</span><div class="chip-gruppo">${sconti.map(([k, t]) => chip(t, scontoAttivo(k), 'sconto', { v: k })).join('')}</div></div>
      ${c.scontoModo === 'altro' ? campo('f-c-sconto', 'Sconto (€)', c.scontoTxt, { modo: 'decimal', ridisegna: true, segnaposto: 'Es. 3,50' }) : ''}
      ${c.scontoModo === 'finale' ? campo('f-c-finale', 'Prezzo finale concordato (€)', c.finaleTxt, { modo: 'decimal', ridisegna: true, segnaposto: 'Es. 25' }) : ''}
      <div><span class="etichetta">Pagamento</span><div class="chip-gruppo">${[['contanti', 'Contanti'], ['elettronico', 'Carta / elettronico'], ['altro', 'Altro']].map(([k, t]) => chip(t, c.metodo === k, 'metodo', { v: k })).join('')}</div></div>
      ${merc.length ? select('f-c-mercatino', 'Mercatino', c.mercatino, [['', 'Nessuno'], ...merc.map(m => [m.id, m.nome])]) : ''}
      <details><summary>Data, note e commissioni</summary><div class="totali" style="gap:10px;margin-top:8px">
        ${campo('f-c-data', 'Data della vendita', c.data, { tipo: 'date' })}
        ${campo('f-c-note', 'Note', c.note)}
        ${c.metodo !== 'contanti' ? campo('f-c-commissioni', 'Commissioni del pagamento (€, spesa separata)', c.commissioniTxt, { modo: 'decimal' }) : ''}
      </div></details>
      <div class="scheda grigia totali">
        <div><span>Listino</span><span class="num">${eur(calc?.base ?? c.righe.reduce((t, r) => t + r.quantita * r.prezzoUnitario, 0))}</span></div>
        <div><span>Sconto</span><span class="num">${calc?.ok ? (calc.sconto ? '− ' + eur(calc.sconto) : eur(0)) : '—'}</span></div>
        <div class="grande"><span>Incasso</span><span class="num">${tot != null ? eur(tot) : '—'}</span></div>
        ${calc?.ok ? `<details><summary>Ripartizione dell’incasso</summary>
          <div><span><span class="puntino D"></span> A Daniele</span><span class="num">${eur(calc.QD)}</span></div>
          <div><span><span class="puntino N"></span> A Natascia</span><span class="num">${eur(calc.QN)}</span></div>
          <div class="tenue piccolo">Sconto ripartito in proporzione ai prezzi. Le quote non sono profitto.</div></details>` : ''}
      </div>
      ${c.metodo === 'contanti' && tot ? `<div class="riga"><div class="cresce">${campo('f-c-ricevuto', 'Ricevuti dal cliente (€)', c.ricevutoTxt, { modo: 'decimal', ridisegna: true })}</div>
        <div class="destra"><span class="tenue">Resto</span><span class="forte num">${ricevuto != null && ricevuto >= tot ? eur(ricevuto - tot) : '—'}</span></div></div>` : ''}
      ${tot === 0 ? `<label class="riga"><input type="checkbox" data-campo="c-gratuita" ${c.gratuita ? 'checked' : ''}> Vendita gratuita (diversa da un omaggio)</label>` : ''}
      ${errori.length ? `<div class="messaggio errore">${errori.map(esc).join('<br>')}</div>` : ''}
      <button class="btn primario pieno" data-az="confermaVendita" ${errori.length ? 'disabled' : ''}>${S.sess.online ? 'Conferma vendita' : 'Salva vendita (offline)'}</button>`,
  };
}

async function confermaVendita() {
  if (S.occupato) return;
  const c = S.carrello;
  const { input, prep } = datiCarrello();
  if (!prep.ok) return avvisa(prep.errori.join(' '), 'errore');
  const calc = prep.calcolo;
  if (calc.totale === 0 && !c.gratuita) return avvisa('Incasso a 0 €: spunta "Vendita gratuita" oppure registra un omaggio da Prodotti.', 'errore');
  const commissioni = c.metodo !== 'contanti' && c.commissioniTxt ? T.parseEuro(c.commissioniTxt) : 0;
  if (commissioni == null || commissioni < 0) return avvisa('Commissioni non valide.', 'errore');
  const dati = {
    id: nuovoId(), data: c.data || L.oggi(), oraLocale: new Date().toISOString(), metodo: c.metodo, mercatino: c.mercatino || '',
    note: c.note || '', commissioni, gratuita: calc.totale === 0,
    righe: prep.righe.map(r => ({ id: r.id, prodotto: r.prodotto, prezzoUnitario: r.prezzoUnitario, pezzi: r.pezzi.map(({ produzione, idx }) => ({ produzione, idx })) })),
    anteprima: { totale: calc.totale, QD: calc.QD },
  };
  if (input.prezzoFinale != null) dati.prezzoFinale = input.prezzoFinale; else dati.sconto = input.sconto;
  S.occupato = true;
  try {
    await S.sess.accodaVendita(dati);
  } catch (e) { return errore(e); }
  S.occupato = false;
  S.carrello = nuovoCarrello();
  S.carrello.mercatino = c.mercatino;
  S.storia = []; S.vista = { nome: 'vendi' }; S.form = {};
  avvisa(`Vendita di ${eur(calc.totale)} salvata sul telefono. Invio in corso…`, 'info');
  await S.sess.sincronizza();
  const op = S.sess.coda.find(o => o.id === dati.id);
  const v = D().vendite.find(x => x.id === dati.id);
  if (v && v.stato === 'contabilizzata') avvisa(`Vendita n. ${v.numero} registrata: ${eur(v.totale)}.`);
  else if ((v && v.stato === 'da_verificare') || op?.stato === 'da_verificare') avvisa('Vendita ricevuta ma da verificare: apri lo Storico.', 'avviso');
  else if (op?.stato === 'errore') avvisa('Vendita salvata sul telefono, ma il server l\'ha rifiutata: ' + (op.errore || '') + ' Vedi Profilo.', 'errore');
  else avvisa(`Vendita di ${eur(calc.totale)} salvata sul telefono. Verrà inviata appena torna la rete.`, 'avviso');
}

// ------------------------------------------------------------------ storico

const STATI = { contabilizzata: ['Registrata', 'ok'], da_verificare: ['Da verificare', 'errore'], annullata: ['Annullata', 'grigio'],
  stornata: ['Resa / annullata', 'grigio'], in_attesa: ['In attesa di invio', 'attesa'], invio: ['Invio…', 'attesa'],
  sincronizzata: ['Inviata', 'ok'], errore: ['Rifiutata dal server', 'errore'] };
const badge = s => { const [t, c] = STATI[s] || [s, 'grigio']; return `<span class="stato ${c}">${esc(t)}</span>`; };

function venditeConCoda() {
  const locali = S.sess.coda.filter(op => op.tipo === 'vendita.registra' && op.stato !== 'sincronizzata').map(op => ({
    id: op.id, numero: null, data: op.dati.data, metodo: op.dati.metodo, mercatino: op.dati.mercatino, stato: op.stato, locale: true, errore: op.errore,
    totale: op.dati.anteprima?.totale, righe: op.dati.righe.map(r => ({ id: r.id, autore: prodotto(r.prodotto)?.autore, nome: L.nomeProdotto(prodotto(r.prodotto)), quantita: r.pezzi.length, netto: null })),
  }));
  const remote = [...D().vendite].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.numero || 0) - (a.numero || 0)));
  return [...locali, ...remote.filter(v => !locali.some(l => l.id === v.id))];
}

function filtriStorico() {
  const merc = D().mercatini;
  return `<details${F('filtriAperti') ? ' open' : ''}><summary>Filtri</summary><div class="totali" style="gap:10px;margin-top:8px">
    <div class="due">${campo('f-s-dal', 'Dal', F('s-dal'), { tipo: 'date', ridisegna: true })}${campo('f-s-al', 'Al', F('s-al'), { tipo: 'date', ridisegna: true })}</div>
    ${campo('f-s-testo', 'Prodotto', F('s-testo'), { ridisegna: true, segnaposto: 'Nome del prodotto' })}
    <div class="due">${isN() ? select('f-s-autore', 'Autore', F('s-autore'), [['', 'Tutti'], ['D', 'Daniele'], ['N', 'Natascia']], { ridisegna: true }) : ''}
    ${select('f-s-metodo', 'Pagamento', F('s-metodo'), [['', 'Tutti'], ['contanti', 'Contanti'], ['elettronico', 'Elettronico'], ['altro', 'Altro']], { ridisegna: true })}</div>
    ${merc.length ? select('f-s-mercatino', 'Mercatino', F('s-mercatino'), [['', 'Tutti'], ...merc.map(m => [m.id, m.nome])], { ridisegna: true }) : ''}
  </div></details>`;
}
function filtroDaForm() {
  return { dal: F('s-dal'), al: F('s-al'), testo: F('s-testo'), autore: F('s-autore'), metodo: F('s-metodo'), mercatino: F('s-mercatino') };
}

function vStorico() {
  const tutte = L.filtraVendite(venditeConCoda(), filtroDaForm());
  const limite = F('limite', 50);
  const voci = tutte.slice(0, limite).map(v => {
    const tot = v.totale != null ? eur(v.totale) : '';
    return `<button class="scheda" style="text-align:left" data-az="vendita" data-id="${esc(v.id)}"${v.locale ? ' data-locale="1"' : ''}>
      <div class="riga spazio"><span class="forte">${v.numero ? 'Vendita n. ' + v.numero : 'Vendita sul telefono'}</span><span class="forte num">${tot}</span></div>
      <div class="tenue piccolo">${esc(dataIt(v.data))} · ${esc(v.metodo || '')}${v.mercatino && mercatino(v.mercatino) ? ' · ' + esc(mercatino(v.mercatino).nome) : ''}</div>
      ${v.stato !== 'contabilizzata' ? `<div>${badge(v.stato)}</div>` : ''}
      ${(v.righe || []).map(r => `<div class="riga spazio piccolo"><span><span class="puntino ${r.autore}"></span> ${esc(r.nome)} × ${r.quantita}${(r.resi || []).length ? ` (resi ${r.resi.length})` : ''}</span><span class="num">${r.netto != null ? eur(r.netto) : ''}</span></div>`).join('')}
    </button>`;
  }).join('');
  return {
    titolo: 'Storico vendite',
    corpo: `${filtriStorico()}${voci || '<div class="vuoto">Nessuna vendita.</div>'}
      ${tutte.length > limite ? `<button class="btn pieno" data-az="altre">Mostra altre (${tutte.length - limite})</button>` : ''}`,
  };
}

/** Vendite viste da Daniele: solo le righe dei suoi prodotti (AUT-02). */
function vVenditeDaniele() {
  const vendite = L.filtraVendite(D().vendite, filtroDaForm());
  let pezzi = 0, quota = 0;
  const righe = [];
  [...vendite].sort((a, b) => (a.data < b.data ? 1 : -1)).forEach(v => (v.righe || []).forEach(r => {
    const validi = (r.pezzi || []).filter((_, i) => !(r.resi || []).includes(i));
    if (v.stato === 'contabilizzata' || v.stato === 'stornata') { pezzi += validi.length; quota += validi.reduce((t, p) => t + p.QD, 0); }
    righe.push({ v, r, validi });
  }));
  return {
    titolo: 'Le tue vendite',
    corpo: `<div class="due"><div class="scheda grigia"><span class="tenue">Pezzi venduti</span><span class="forte" style="font-size:24px">${pezzi}</span></div>
      <div class="scheda grigia"><span class="tenue">La tua quota</span><span class="forte num" style="font-size:24px">${eur(quota)}</span></div></div>
      <div class="tenue">Le vendite le registra Natascia. Qui vedi solo le righe dei tuoi prodotti.</div>
      ${filtriStorico()}
      <div class="elenco">${righe.slice(0, F('limite', 80)).map(({ v, r, validi }) => `<button class="voce" data-az="vendita" data-id="${esc(v.id)}">
        <div class="testi"><span class="titolo">${esc(r.nome)} × ${r.quantita}</span><span class="tenue piccolo">${esc(dataIt(v.data))}${v.numero ? ' · vendita n. ' + v.numero : ''}${(r.resi || []).length ? ' · resi ' + r.resi.length : ''}</span>
        ${v.stato !== 'contabilizzata' ? badge(v.stato) : ''}</div>
        <div class="destra">${r.inAttesa ? '' : `<span class="num">${eur(validi.reduce((t, p) => t + p.P, 0))}</span><span class="tenue piccolo num">a te ${eur(validi.reduce((t, p) => t + p.QD, 0))}</span>`}</div></button>`).join('') || '<div class="vuoto">Nessuna vendita dei tuoi prodotti.</div>'}</div>`,
  };
}

function vVendita() {
  const v = D().vendite.find(x => x.id === S.vista.id);
  const op = S.sess.coda.find(o => o.id === S.vista.id);
  if (!v && op) {
    return { titolo: 'Vendita sul telefono', corpo: `${badge(op.stato)}${op.errore ? `<div class="messaggio errore">${esc(op.errore)}</div>` : ''}
      <div class="tenue">Salvata il ${esc(dataIt(op.dati.data))}. ${op.stato === 'in_attesa' ? 'Verrà inviata automaticamente appena il server è raggiungibile.' : ''}</div>
      <div class="elenco">${op.dati.righe.map(r => `<div class="voce"><span class="puntino ${prodotto(r.prodotto)?.autore}"></span><div class="testi"><span class="titolo">${esc(L.nomeProdotto(prodotto(r.prodotto)))} × ${r.pezzi.length}</span><span class="tenue piccolo">${eur(r.prezzoUnitario)} cad.</span></div></div>`).join('')}</div>
      <div class="scheda grigia totali"><div class="grande"><span>Incasso</span><span class="num">${eur(op.dati.anteprima?.totale)}</span></div><div><span>Quota Daniele (anteprima)</span><span class="num">${eur(op.dati.anteprima?.QD)}</span></div></div>
      <button class="btn pieno" data-az="sincronizza">Sincronizza adesso</button>` };
  }
  if (!v) return { titolo: 'Vendita', corpo: '<div class="vuoto">Vendita non trovata.</div>' };
  const RAMI = { sopra: 'sopra costo', sotto: 'sotto costo: metà ciascuno', natascia: 'prodotto di Natascia' };
  const righe = (v.righe || []).map(r => `<div class="scheda"><div class="riga spazio"><span class="forte"><span class="puntino ${r.autore}"></span> ${esc(r.nome)} × ${r.quantita}</span><span class="forte num">${r.netto != null ? eur(r.netto) : ''}</span></div>
    ${r.inAttesa ? '<div class="tenue piccolo">In verifica: le quote non sono ancora nel saldo.</div>' : ''}
    ${(r.pezzi || []).map((p, i) => `<div class="piccolo"${(r.resi || []).includes(i) ? ' style="text-decoration:line-through"' : ''}>Pezzo ${i + 1}: prezzo ${eur(p.P)}${p.sconto ? ` (sconto ${eur(p.sconto)})` : ''} · costo ${eur(p.C)} · margine ${eur(p.M)}<br>
      <span class="tenue">${esc(RAMI[p.ramo] || '')} → Daniele ${eur(p.QD)} · Natascia ${eur(p.QN)}</span></div>`).join('')}</div>`).join('');
  const azioni = isN() ? (
    v.stato === 'contabilizzata' ? `<button class="btn pieno" data-az="vai" data-a="reso" data-id="${esc(v.id)}">Reso o annullamento</button>` :
    v.stato === 'da_verificare' ? `<button class="btn primario pieno" data-az="vai" data-a="risolvi" data-id="${esc(v.id)}">Risolvi</button>` : '') : '';
  return {
    titolo: v.numero ? 'Vendita n. ' + v.numero : 'Vendita',
    corpo: `<div>${badge(v.stato)}</div>
      <div class="tenue">${esc(dataIt(v.data))} · ${esc(v.metodo || '')}${v.mercatino && mercatino(v.mercatino) ? ' · ' + esc(mercatino(v.mercatino).nome) : ''}</div>
      ${v.motivo && v.stato === 'da_verificare' ? `<div class="messaggio avviso">${esc(v.motivo)}</div>` : ''}
      ${v.risoluzione ? `<div class="messaggio info">${esc(v.risoluzione)}</div>` : ''}
      ${v.note ? `<div class="tenue">Note: ${esc(v.note)}</div>` : ''}
      ${righe}
      ${v.totale != null ? `<div class="scheda grigia totali"><div><span>Listino</span><span class="num">${eur(v.base)}</span></div><div><span>Sconto</span><span class="num">${eur(v.sconto)}</span></div>
        <div class="grande"><span>Incasso</span><span class="num">${eur(v.totale)}</span></div><div><span>Quota Daniele</span><span class="num">${eur(v.QD)}</span></div><div><span>Quota Natascia</span><span class="num">${eur(v.QN)}</span></div>
        ${v.stato === 'da_verificare' ? '<div class="tenue piccolo">Anteprima dal telefono: non è nel saldo finché non si risolve.</div>' : ''}</div>` : ''}
      ${azioni}`,
  };
}

function vReso() {
  const v = D().vendite.find(x => x.id === S.vista.id);
  if (!v) return { titolo: 'Reso', corpo: '<div class="vuoto">Vendita non trovata.</div>' };
  const scelti = F('pezzi', {});
  const voci = v.righe.map(r => r.pezzi.map((p, i) => (r.resi || []).includes(i) ? '' :
    `<label class="voce"><input type="checkbox" data-az="pezzoReso" data-k="${esc(r.id + ':' + i)}" ${scelti[r.id + ':' + i] ? 'checked' : ''}>
    <span class="testi"><span class="titolo">${esc(r.nome)} · pezzo ${i + 1}</span><span class="tenue piccolo">rimborso ${eur(p.P)} · quota Daniele ${eur(p.QD)}</span></span></label>`).join('')).join('');
  return {
    titolo: 'Reso vendita n. ' + v.numero,
    corpo: `<div class="tenue">Il reso usa i valori originali della vendita. Se Daniele aveva già ricevuto la quota, il saldo può diventare un credito di Natascia.</div>
      <div class="elenco">${voci}</div>
      <label class="riga"><input type="checkbox" data-campo="rivendibile" ${F('rivendibile', true) ? 'checked' : ''}> Il prodotto torna in vendita (altrimenti è uno scarto)</label>
      ${campo('f-causale', 'Motivo', F('causale'), { segnaposto: 'Es. cliente ha cambiato idea' })}
      ${select('f-metodoRimborso', 'Rimborso', F('metodoRimborso', 'contanti'), [['contanti', 'Contanti'], ['elettronico', 'Elettronico'], ['altro', 'Altro / nessun rimborso']])}
      <button class="btn primario pieno" data-az="faiReso" ${S.occupato ? 'disabled' : ''}>Registra il reso dei pezzi scelti</button>
      <button class="btn pericolo pieno" data-az="faiReso" data-tutto="1" ${S.occupato ? 'disabled' : ''}>Annulla tutta la vendita</button>`,
  };
}

function vRisolvi() {
  const v = D().vendite.find(x => x.id === S.vista.id);
  if (!v || v.stato !== 'da_verificare') return { titolo: 'Risolvi', corpo: '<div class="vuoto">Niente da risolvere.</div>' };
  const req = v.richiesta || {};
  // proposta: stessi prodotti, stessi prezzi concordati, pezzi disponibili ora (FIFO)
  const proposta = { righe: (req.righe || []).map(r => ({ id: r.id, prodotto: r.prodotto, quantita: r.pezzi.length, prezzoUnitario: r.prezzoUnitario })) };
  if (req.prezzoFinale != null) proposta.prezzoFinale = req.prezzoFinale; else proposta.sconto = req.sconto || 0;
  const prep = L.preparaCarrello(D(), S.sess.coda, proposta);
  const c = prep.calcolo;
  return {
    titolo: 'Vendita da verificare',
    corpo: `<div class="messaggio avviso">${esc(v.motivo)}</div>
      <div class="tenue">L'incasso è conservato. Scegli come sistemarla: ogni scelta resta tracciata.</div>
      <div class="scheda"><h2>Assegna ai pezzi disponibili adesso</h2>
      ${prep.ok && c.ok ? `${c.righe.map((r, i) => `<div class="piccolo">${esc(prep.righe[i].nome)} × ${r.quantita}: costo ${eur(r.costo)} · Daniele ${eur(r.QD)} · Natascia ${eur(r.QN)}</div>`).join('')}
        <div class="totali"><div><span>Incasso (invariato)</span><span class="num">${eur(c.totale)}</span></div><div><span>Quota Daniele</span><span class="num">${eur(c.QD)}</span></div>
        ${req.anteprima ? `<div class="tenue piccolo"><span>Sul telefono era</span><span class="num">${eur(req.anteprima.QD)}</span></div>` : ''}</div>`
      : `<div class="messaggio errore">${esc((prep.errori || []).join(' '))} Registra prima una produzione o una giacenza iniziale.</div>`}
      </div>
      ${campo('f-causale', 'Motivo (obbligatorio)', F('causale'), { segnaposto: 'Es. pezzo preso dal lotto nuovo' })}
      <button class="btn primario pieno" data-az="risolvi" data-azione="rialloca" ${prep.ok && c.ok ? '' : 'disabled'}>Conferma con questi pezzi</button>
      <button class="btn pericolo pieno" data-az="risolvi" data-azione="annulla">Annulla: la vendita non è avvenuta</button>`,
    _prep: prep,
  };
}

// ------------------------------------------------------------------ PRODOTTI

function testoScorta(p, disp) {
  if (p.bozza) return ['Bozza', 'tenue'];
  if (disp === 0) return ['Da produrre', 'basso'];
  return disp <= (p.sogliaScorta ?? 2) ? [`Scorta bassa: ${disp}`, 'basso'] : [`${disp} disponibili`, 'tenue'];
}

function vProdotti() {
  const q = F('q').toLowerCase(), filtro = F('filtro', 'tutti');
  const bassa = F('bassa', false), archiviati = F('archiviati', false);
  const coda = S.sess.coda;
  const lista = D().prodotti.filter(p => (filtro === 'tutti' || p.autore === filtro) && (!q || L.nomeProdotto(p).toLowerCase().includes(q)) && !!p.archiviato === archiviati)
    .map(p => ({ p, disp: L.giacenza(D(), coda, p.id) }))
    .filter(({ p, disp }) => !bassa || (!p.bozza && disp <= (p.sogliaScorta ?? 2)))
    .sort((a, b) => L.nomeProdotto(a.p).localeCompare(L.nomeProdotto(b.p)));
  const miei = D().materiali.filter(m => m.proprietario === io() && !m.archiviato);
  const lotti = D().produzioni.filter(l => (l.liberi || []).length);
  return {
    titolo: 'Prodotti',
    corpo: `<div class="due"><button class="btn" data-az="vai" data-a="materiali" style="flex-direction:column;align-items:flex-start;min-height:64px">Materiali<span class="tenue piccolo">${miei.length} tuoi${isN() ? ' · ' + D().materiali.filter(m => m.proprietario === 'D' && !m.archiviato).length + ' di Daniele' : ''}</span></button>
      <button class="btn" data-az="vai" data-a="produzione" style="flex-direction:column;align-items:flex-start;min-height:64px">Produzione<span class="tenue piccolo">${lotti.length} lotti in magazzino</span></button></div>
      <input id="f-q" data-campo="q" data-ridisegna placeholder="Cerca prodotto" aria-label="Cerca prodotto" value="${esc(F('q'))}">
      <div class="chip-gruppo">${isN() ? chip('Tutti', filtro === 'tutti', 'filtro', { v: 'tutti' }) + chip('Daniele', filtro === 'D', 'filtro', { v: 'D' }) + chip('Natascia', filtro === 'N', 'filtro', { v: 'N' }) : ''}
        ${chip('Scorte basse', bassa, 'interruttore', { k: 'bassa' })}${chip('Archiviati', archiviati, 'interruttore', { k: 'archiviati' })}</div>
      <div class="elenco">${lista.map(({ p, disp }) => {
        const [st, cl] = testoScorta(p, disp);
        return `<button class="voce" data-az="vai" data-a="prodotto" data-id="${esc(p.id)}">${immagine(p, 'miniatura')}
          <span class="testi"><span class="titolo">${esc(L.nomeProdotto(p))}</span><span class="tenue piccolo">${p.bozza ? 'Bozza · ' : ''}Costo ${eur(L.costoRiferimento(D(), coda, p))}${isN() && p.autore === 'D' ? ' · di Daniele' : ''}</span></span>
          <span class="destra"><span class="forte num">${p.prezzo != null ? eur(p.prezzo) : '—'}</span><span class="piccolo ${cl}">${esc(st)}</span></span></button>`;
      }).join('') || '<div class="vuoto">Nessun prodotto.</div>'}</div>
      <button class="btn primario pieno" data-az="nuovoProdotto">+ Nuovo prodotto</button>`,
  };
}

function vProdotto() {
  const p = prodotto(S.vista.id);
  if (!p) return { titolo: 'Prodotto', corpo: '<div class="vuoto">Prodotto non trovato.</div>' };
  const mio = p.autore === io();
  const disp = L.pezziDisponibili(D(), S.sess.coda, p.id);
  const costo = L.costoRiferimento(D(), S.sess.coda, p);
  const cat = D().categorie.find(c => c.id === p.categoria);
  const lotti = D().produzioni.filter(l => l.prodotto === p.id).sort((a, b) => (b.numero || 0) - (a.numero || 0));
  const az = F('azione');
  const formAzione = az === 'rettifica' ? `<div class="scheda"><h2>Togli dal magazzino</h2>
      ${select('f-r-tipo', 'Motivo', F('r-tipo', 'omaggio'), [['omaggio', 'Omaggio (nessun incasso)'], ['difetto', 'Difetto'], ['scarto', 'Scarto'], ['perdita', 'Perso / rotto'], ['rettifica', 'Rettifica inventario']])}
      ${campo('f-r-pezzi', 'Pezzi', F('r-pezzi', '1'), { modo: 'numeric' })}
      ${campo('f-r-causale', 'Descrizione', F('r-causale'), { segnaposto: 'Es. regalato alla vicina di bancarella' })}
      <div class="due"><button class="btn" data-az="setForm" data-k="azione" data-v="">Annulla</button><button class="btn primario" data-az="rettificaProdotto">Conferma</button></div></div>`
    : az === 'iniziale' ? `<div class="scheda"><h2>Giacenza iniziale</h2><div class="tenue piccolo">Pezzi già fatti prima di usare l'app, con il loro costo documentato.</div>
      <div class="due">${campo('f-i-pezzi', 'Pezzi', F('i-pezzi'), { modo: 'numeric' })}${campo('f-i-costo', 'Costo per pezzo (€)', F('i-costo', (costo / 100).toFixed(2).replace('.', ',')), { modo: 'decimal' })}</div>
      ${F('iniDoppia') ? '<label class="riga"><input type="checkbox" data-campo="i-conferma"> Sì, aggiungi un\'altra giacenza iniziale</label>' : ''}
      <div class="due"><button class="btn" data-az="setForm" data-k="azione" data-v="">Annulla</button><button class="btn primario" data-az="giacenzaIniziale">Registra</button></div></div>`
    : '';
  return {
    titolo: L.nomeProdotto(p),
    corpo: `${immagine(p, 'foto', 'height:180px;border-radius:16px')}
      <div class="riga spazio"><span class="tenue">${esc(NOMI[p.autore])}${cat ? ' · ' + esc(cat.nome) : ''}${p.bozza ? ' · bozza' : ''}${p.archiviato ? ' · archiviato' : ''}</span>${mio ? '' : '<span class="stato grigio">sola consultazione</span>'}</div>
      <div class="scheda grigia totali"><div><span>Prezzo di vendita</span><span class="forte num">${p.prezzo != null ? eur(p.prezzo) : '—'}</span></div>
        <div><span>Costo di produzione</span><span class="num">${eur(costo)}</span></div>
        ${p.prezzo != null ? `<div><span>Margine di prodotto</span><span class="num ${p.prezzo < costo ? 'basso' : ''}">${eur(p.prezzo - costo)}</span></div>` : ''}
        ${p.prezzo != null && p.prezzo < costo ? '<div class="basso piccolo">Prezzo sotto il costo di produzione.</div>' : ''}
        <div><span>In magazzino</span><span class="forte">${disp.length}</span></div></div>
      ${formAzione}
      ${mio && !az ? `<div class="due">${!p.bozza && !p.archiviato ? `<button class="btn primario" data-az="vai" data-a="produzione" data-prodotto="${esc(p.id)}">Produci</button>` : ''}
        <button class="btn" data-az="modificaProdotto" data-id="${esc(p.id)}">Modifica</button>
        ${!p.bozza ? `<button class="btn" data-az="setForm" data-k="azione" data-v="rettifica">Togli pezzi</button><button class="btn" data-az="setForm" data-k="azione" data-v="iniziale">Giacenza iniziale</button>` : ''}
        ${p.bozza ? `<button class="btn pericolo" data-az="eliminaBozza" data-id="${esc(p.id)}">Elimina bozza</button>` : `<button class="btn" data-az="archiviaProdotto" data-id="${esc(p.id)}">${p.archiviato ? 'Riattiva' : 'Archivia'}</button>`}</div>
        ${p.archiviato ? '<div class="tenue piccolo">Archiviato: non compare in Vendi. Le rimanenze restano in magazzino e tornano vendibili se lo riattivi.</div>' : ''}` : ''}
      ${p.distinta?.length ? `<div class="sezione">Distinta per un pezzo</div><div class="elenco">${p.distinta.map(r => { const m = materiale(r.materiale); return `<div class="voce"><span class="testi"><span class="titolo">${esc(m?.nome || 'Materiale')}</span></span><span class="num">${numIt(r.quantita)} ${esc(m?.unita || '')}</span></div>`; }).join('')}${p.autore === 'D' && p.ore ? `<div class="voce"><span class="testi"><span class="titolo">Corrente</span></span><span class="num">${numIt(p.ore, 2)} h</span></div>` : ''}</div>` : ''}
      ${lotti.length ? `<div class="sezione">Lotti</div><div class="elenco">${lotti.map(l => `<div class="voce"><span class="testi"><span class="titolo">Lotto ${l.numero}${l.iniziale ? ' · iniziale' : ''}</span><span class="tenue piccolo">${esc(dataIt(l.data))} · prodotti ${l.pezzi}</span></span><span class="destra"><span class="num">${(l.liberi || []).length} rimasti</span><span class="tenue piccolo num">${eur(l.costoBase)}/pz</span></span></div>`).join('')}</div>` : ''}`,
  };
}

// --- creazione guidata: Oggetto → Costi → Prezzo (UX-02)

function nuovaBozza(p) {
  return p ? { id: p.id, nuovo: false, passo: 1, nome: p.nome, variante: p.variante || '', categoria: p.categoria || '', distinta: (p.distinta || []).map(r => ({ ...r, qTxt: numIt(r.quantita) })),
    oreTxt: p.ore ? numIt(p.ore, 2) : '', prezzoTxt: p.prezzo != null ? (p.prezzo / 100).toFixed(2).replace('.', ',') : '', sogliaTxt: String(p.sogliaScorta ?? 2),
    note: p.note || '', versioneBase: p.versione, eraBozza: p.bozza, foto: null, rimuoviFoto: false, fotoAttuale: p.foto }
    : { id: nuovoId(), nuovo: true, passo: 1, nome: '', variante: '', categoria: '', distinta: [], oreTxt: '', prezzoTxt: '', sogliaTxt: '2', note: '', eraBozza: true, foto: null };
}

function costoBozza(b) {
  const distinta = b.distinta.map(r => ({ materiale: r.materiale, quantita: T.parseNumero(r.qTxt) || 0 }));
  return L.stimaCosto(D(), distinta, io() === 'D' ? T.parseNumero(b.oreTxt) || 0 : 0, io());
}

function vNuovo() {
  const b = S.form.wiz;
  const passi = ['Oggetto', 'Costi', 'Prezzo'].map((t, i) => `<div class="${i < b.passo ? 'fatto' : ''} ${i + 1 === b.passo ? 'attivo' : ''}">${i + 1}. ${t}</div>`).join('');
  let corpo = '';
  const costo = costoBozza(b);
  if (b.passo === 1) {
    const cats = D().categorie.filter(c => c.autore === io() && !c.archiviata);
    const fotoUrl = b.foto?.anteprima || (b.fotoAttuale && !b.rimuoviFoto ? S.foto[b.fotoAttuale] : null);
    corpo = `<div class="scheda grigia" style="align-items:center">${fotoUrl ? `<img src="${esc(fotoUrl)}" alt="" style="width:100%;max-height:200px;object-fit:cover;border-radius:12px">` : '<span class="tenue">Foto facoltativa</span>'}
        <div class="due" style="width:100%"><label class="btn">Scatta foto<input type="file" accept="image/*" capture="environment" data-foto class="sr"></label>
        <label class="btn">Dalla galleria<input type="file" accept="image/*" data-foto class="sr"></label></div>
        ${fotoUrl ? '<button class="link" data-az="togliFoto">Rimuovi la foto</button>' : ''}</div>
      ${campo('f-wiz.nome', 'Nome', b.nome, { segnaposto: io() === 'D' ? 'Es. Drago snodato' : 'Es. Orsetto amigurumi' })}
      ${campo('f-wiz.variante', 'Variante (facoltativa)', b.variante, { segnaposto: 'Es. rosso, taglia M' })}
      <div><span class="etichetta">Categoria</span><div class="chip-gruppo">${cats.map(c => chip(c.nome, b.categoria === c.id, 'categoria', { id: c.id })).join('')}${chip('+ Nuova', false, 'setForm', { k: 'nuovaCat', v: '1' })}</div></div>
      ${F('nuovaCat') ? `<div class="riga"><input class="cresce" id="f-catNome" data-campo="catNome" placeholder="Nome categoria" aria-label="Nome categoria" value="${esc(F('catNome'))}"><button class="btn" data-az="creaCategoria">Aggiungi</button></div>` : ''}
      <div class="tenue">Autore: <strong>${esc(NOMI[io()])}</strong></div>`;
  } else if (b.passo === 2) {
    const mat = D().materiali.filter(m => m.proprietario === io() && !m.archiviato);
    corpo = `<div class="tenue">Materiali per un pezzo. Il lavoro personale non conta.</div>
      ${b.distinta.map((r, i) => {
        const m = materiale(r.materiale);
        const val = m ? (T.parseNumero(r.qTxt) || 0) * L.costoUnitarioMateriale(m) : 0;
        return `<div class="scheda"><div class="riga"><div class="cresce">${select(`f-wiz.distinta.${i}.materiale`, 'Materiale', r.materiale, [['', 'Scegli…'], ...mat.map(x => [x.id, x.nome + (x.colore ? ' · ' + x.colore : '')])], { ridisegna: true })}</div>
          <button class="btn piccolo" data-az="togliRiga" data-i="${i}" aria-label="Togli">✕</button></div>
          <div class="riga"><div class="cresce">${campo(`f-wiz.distinta.${i}.qTxt`, `Quantità (${m?.unita === 'pz' ? 'pezzi' : 'grammi'})`, r.qTxt, { modo: 'decimal', ridisegna: true })}</div>
          <div class="destra"><span class="tenue piccolo">${m ? eur(m.prezzoRif) + ' ' + unitaPrezzo(m) : ''}</span><span class="forte num">${eur(T.arrotonda(val))}</span></div></div></div>`;
      }).join('')}
      ${mat.length ? '<button class="btn pieno" data-az="aggiungiRiga">+ Aggiungi materiale</button>' : '<div class="messaggio avviso">Non hai ancora materiali: registrali da Prodotti › Materiali. Puoi intanto salvare una bozza.</div>'}
      ${io() === 'D' ? `${campo('f-wiz.oreTxt', 'Ore di stampa per pezzo', b.oreTxt, { modo: 'decimal', ridisegna: true, segnaposto: 'Es. 4' })}
        <div class="tenue piccolo">Corrente: ${numIt(D().impostazioni?.tariffaCorrente ?? 10, 2)} centesimi l'ora. Se dettagli le ore per colore, qui metti solo il totale.</div>` : ''}
      <div class="scheda grigia riga spazio"><span class="forte">Costo di produzione</span><span class="forte num">${eur(costo)}</span></div>`;
  } else {
    const P = T.parseEuro(b.prezzoTxt);
    const sugg = [costo, T.arrotonda(costo * 2 / 50) * 50, T.arrotonda(costo * 3 / 50) * 50].filter((v, i, a) => v > 0 && a.indexOf(v) === i);
    let regola = '', quoteHtml = '';
    if (P != null && P >= 0) {
      const q = T.quote(P, costo, io());
      if (io() === 'N') regola = 'Prodotto di Natascia: tutto l’incasso va a Natascia.';
      else if (P > costo) regola = 'Sopra il costo: Daniele recupera il costo più metà margine, Natascia l’altra metà.';
      else if (P === costo) regola = 'Esattamente a costo: tutto l’incasso va a Daniele.';
      else regola = 'Sotto costo: l’incasso si divide a metà. Il costo non recuperato non diventa un credito.';
      quoteHtml = `<div class="scheda ${P < costo ? '' : 'grigia'}" ${P < costo ? 'style="background:var(--avviso)"' : ''}>
        <div class="riga spazio"><span>Margine di prodotto</span><span class="forte num ${P < costo ? 'basso' : ''}">${eur(P - costo)}</span></div>
        ${io() === 'D' ? `<div class="ripartizione"><span style="width:${P ? q.QD / P * 100 : 0}%"></span><span style="width:${P ? q.QN / P * 100 : 0}%"></span></div>
        <div class="riga spazio piccolo"><span>Daniele ${eur(q.QD)}</span><span>Natascia ${eur(q.QN)}</span></div>` : ''}
        <div class="piccolo">${esc(regola)}</div></div>`;
    }
    corpo = `<div class="scheda grigia riga spazio"><span>Costo di produzione</span><span class="forte num">${eur(costo)}</span></div>
      ${campo('f-wiz.prezzoTxt', 'Prezzo di vendita (€)', b.prezzoTxt, { modo: 'decimal', ridisegna: true, segnaposto: 'Es. 12' })}
      ${sugg.length ? `<div class="chip-gruppo">${sugg.map(v => chip(eur(v), P === v, 'prezzoSugg', { v })).join('')}</div><div class="tenue piccolo">Suggerimenti facoltativi: a costo, ×2, ×3. Il prezzo non cambia da solo se cambiano i costi.</div>` : ''}
      ${quoteHtml}
      ${campo('f-wiz.sogliaTxt', 'Avvisami quando restano (pezzi)', b.sogliaTxt, { modo: 'numeric' })}`;
  }
  return {
    titolo: b.nuovo ? 'Nuovo prodotto' : 'Modifica prodotto',
    corpo: `<div class="passi">${passi}</div>${corpo}
      <div class="due">${b.passo > 1 ? '<button class="btn" data-az="passo" data-d="-1">Indietro</button>' : '<span></span>'}
      <button class="btn primario" data-az="${b.passo < 3 ? 'passo' : 'salvaProdotto'}" data-d="1" ${S.occupato ? 'disabled' : ''}>${b.passo < 3 ? 'Avanti' : 'Salva prodotto'}</button></div>
      ${b.eraBozza ? `<button class="btn pieno" data-az="salvaProdotto" data-bozza="1" ${S.occupato ? 'disabled' : ''}>Salva come bozza</button>` : ''}`,
  };
}

async function salvaProdotto(bozza) {
  const b = S.form.wiz;
  if (!b.nome.trim()) { b.passo = 1; return avvisa('Scrivi il nome del prodotto.', 'errore'); }
  const prezzo = T.parseEuro(b.prezzoTxt);
  if (!bozza && (prezzo == null || prezzo < 0)) { b.passo = 3; return avvisa('Indica il prezzo di vendita.', 'errore'); }
  const distinta = b.distinta.filter(r => r.materiale).map(r => ({ materiale: r.materiale, quantita: T.parseNumero(r.qTxt) }));
  if (distinta.some(r => !(r.quantita > 0))) { b.passo = 2; return avvisa('Ogni materiale deve avere una quantità maggiore di zero.', 'errore'); }
  const dati = { id: b.id, nome: b.nome.trim(), variante: b.variante.trim(), categoria: b.categoria, prezzo: prezzo ?? null, bozza: !!bozza,
    distinta, ore: io() === 'D' ? T.parseNumero(b.oreTxt) || 0 : 0, sogliaScorta: parseInt(b.sogliaTxt, 10) || 0, note: b.note };
  if (b.versioneBase != null) dati.versioneBase = b.versioneBase;
  const esito = await online('prodotto.salva', dati);
  if (!esito) return;
  if (b.foto || b.rimuoviFoto) {
    const f = await online('prodotto.foto', b.foto ? { prodotto: b.id, dati: b.foto.dati } : { prodotto: b.id, rimuovi: true });
    if (f?.foto && b.foto) S.foto[f.foto] = b.foto.anteprima;
  }
  S.storia = [{ vista: { nome: 'prodotti' }, form: {} }];
  S.vista = { nome: 'prodotto', id: b.id }; S.form = {};
  avvisa(bozza ? 'Bozza salvata: non compare in vendita.' : `${dati.nome} salvato.${b.nuovo ? ' Registra una produzione per averlo in magazzino.' : ''}`);
}

// ------------------------------------------------------------------ MATERIALI

const TIPI = [['filamento', 'Bobina di filamento'], ['filato', 'Filato'], ['componente', 'Componente'], ['confezione', 'Confezione'], ['altro', 'Altro']];

function vMateriali() {
  const mod = F('mod') ? materiale(F('mod')) : null;
  const gruppo = (chi, modificabile) => D().materiali.filter(m => m.proprietario === chi && !m.archiviato).map(m => {
    const resta = L.giacenzaMateriale(D(), m.id);
    const basso = resta <= (m.sogliaMinima || 0);
    const det = `${eur(m.prezzoRif)} ${unitaPrezzo(m)}${m.confezione ? ' · ' + esc(m.confezione) : ''}`;
    const sotto = `<span class="testi"><span class="titolo">${esc(m.nome)}${m.colore ? ' · ' + esc(m.colore) : ''}</span><span class="tenue piccolo">${det}</span><span class="piccolo ${basso ? 'basso' : 'tenue'}">Restano ${numIt(resta)} ${m.unita}${basso ? ' · bassa' : ''}</span></span>`;
    return modificabile ? `<button class="voce" data-az="modMateriale" data-id="${esc(m.id)}">${sotto}<span class="tenue piccolo">Modifica</span></button>` : `<div class="voce">${sotto}</div>`;
  }).join('') || '<div class="vuoto">Nessun materiale.</div>';
  let form = '';
  if (mod) {
    form = `<div class="scheda"><h2>Modifica materiale</h2>
      ${campo('f-m-nome', 'Nome', F('m-nome'))}
      <div class="due">${campo('f-m-colore', 'Colore', F('m-colore'))}${campo('f-m-confezione', 'Confezione', F('m-confezione'), { segnaposto: 'Es. bobina 1 kg' })}</div>
      <div class="due">${campo('f-m-prezzo', `Prezzo di riferimento (${unitaPrezzo(mod)})`, F('m-prezzo'), { modo: 'decimal' })}${campo('f-m-resta', `Rimasti (${mod.unita})`, F('m-resta'), { modo: 'decimal', ridisegna: true })}</div>
      ${T.parseNumero(F('m-resta')) !== L.giacenzaMateriale(D(), mod.id) ? campo('f-m-causale', 'Motivo della rettifica', F('m-causale'), { segnaposto: 'Es. pesata la bobina' }) : ''}
      ${campo('f-m-soglia', `Avvisami sotto (${mod.unita})`, F('m-soglia'), { modo: 'decimal' })}
      <div class="tenue piccolo">Il prezzo di riferimento serve per le stime dei nuovi prodotti. Le produzioni usano il costo dei lotti acquistati, dal più vecchio; quelle già registrate e le vendite fatte non cambiano. Se cambi i rimasti, viene registrata una rettifica.</div>
      <div class="due"><button class="btn" data-az="setForm" data-k="mod" data-v="">Annulla</button><button class="btn primario" data-az="salvaMateriale" ${S.occupato ? 'disabled' : ''}>Salva modifiche</button></div>
      <button class="btn pericolo" data-az="archiviaMateriale">Archivia materiale</button></div>`;
  } else if (F('nuovoMat')) {
    const unita = F('n-unita', 'g');
    form = `<div class="scheda"><h2>Nuovo materiale</h2>
      ${select('f-n-tipo', 'Tipo', F('n-tipo', io() === 'D' ? 'filamento' : 'filato'), TIPI)}
      ${campo('f-n-nome', 'Nome', F('n-nome'), { segnaposto: io() === 'D' ? 'Es. PLA nero' : 'Es. Lana merino' })}
      <div class="due">${campo('f-n-colore', 'Colore', F('n-colore'))}${select('f-n-unita', 'Si misura in', unita, [['g', 'grammi'], ['pz', 'pezzi']], { ridisegna: true })}</div>
      ${campo('f-n-confezione', 'Confezione', F('n-confezione'), { segnaposto: unita === 'g' ? 'Es. bobina 1 kg' : 'Es. busta da 100' })}
      <div class="due">${campo('f-n-prezzo', `Prezzo (${unita === 'g' ? '€/kg' : '€/pz'})`, F('n-prezzo'), { modo: 'decimal' })}${campo('f-n-soglia', `Avvisami sotto (${unita})`, F('n-soglia'), { modo: 'decimal' })}</div>
      <div class="tenue piccolo">Le quantità si caricano con "Registra acquisto".</div>
      <div class="due"><button class="btn" data-az="setForm" data-k="nuovoMat" data-v="">Annulla</button><button class="btn primario" data-az="creaMateriale" ${S.occupato ? 'disabled' : ''}>Crea</button></div></div>`;
  } else if (F('acquisto')) {
    const miei = D().materiali.filter(m => m.proprietario === io() && !m.archiviato);
    const m = materiale(F('a-mat')) || miei[0];
    const unitaOpz = m?.unita === 'pz' ? [['pz', 'pezzi']] : [['kg', 'kg'], ['g', 'grammi']];
    const u = unitaOpz.some(([k]) => k === F('a-unita')) ? F('a-unita') : unitaOpz[0][0];
    const q = T.parseNumero(F('a-q')), c = T.parseEuro(F('a-costo'));
    let cu = '—';
    if (m && q > 0 && c != null) { const base = T.inUnitaBase(q, u); const x = c / base; cu = m.unita === 'g' ? eur(x * 1000) + '/kg' : (x / 100).toFixed(4).replace('.', ',') + ' €/pz'; }
    form = miei.length ? `<div class="scheda"><h2>Nuovo acquisto</h2>
      ${select('f-a-mat', 'Materiale', m?.id, miei.map(x => [x.id, x.nome + (x.colore ? ' · ' + x.colore : '')]), { ridisegna: true })}
      <div class="due">${campo('f-a-q', 'Quantità', F('a-q'), { modo: 'decimal', ridisegna: true })}${select('f-a-unita', 'Unità', u, unitaOpz, { ridisegna: true })}</div>
      <div class="due">${campo('f-a-costo', 'Costo totale (€)', F('a-costo'), { modo: 'decimal', ridisegna: true })}${campo('f-a-data', 'Data', F('a-data', L.oggi()), { tipo: 'date' })}</div>
      ${campo('f-a-lotto', 'Lotto (facoltativo)', F('a-lotto'))}
      <label class="riga"><input type="checkbox" data-campo="a-iniziale" ${F('a-iniziale') ? 'checked' : ''}> Giacenza iniziale (materiale che avevo già)</label>
      <div class="tenue">Costo unitario: <strong>${cu}</strong></div>
      <div class="tenue piccolo">L'acquisto non cambia il saldo con ${isN() ? 'Daniele' : 'Natascia'}.</div>
      <div class="due"><button class="btn" data-az="setForm" data-k="acquisto" data-v="">Annulla</button><button class="btn primario" data-az="salvaAcquisto" ${S.occupato ? 'disabled' : ''}>Salva acquisto</button></div></div>`
      : '<div class="messaggio avviso">Prima crea un materiale.</div>';
  }
  return {
    titolo: 'Materiali',
    corpo: `${form || `<div class="due"><button class="btn primario" data-az="setForm" data-k="acquisto" data-v="1">+ Registra acquisto</button><button class="btn" data-az="setForm" data-k="nuovoMat" data-v="1">+ Nuovo materiale</button></div>`}
      <div class="sezione">${isN() ? 'I tuoi filati e componenti' : 'Bobine e componenti'} · tocca per modificare</div><div class="elenco">${gruppo(io(), true)}</div>
      ${isN() ? `<div class="sezione">Di Daniele · sola consultazione</div><div class="elenco">${gruppo('D', false)}</div>` : ''}`,
  };
}

// ------------------------------------------------------------------ PRODUZIONE

function anteprimaProduzione(p, n) {
  const lottiPer = {};
  (p.distinta || []).forEach(f => {
    lottiPer[f.materiale] = D().lottiAcquisto.filter(l => l.materiale === f.materiale && l.rimanente > 1e-9)
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.creato < b.creato ? -1 : 1));
  });
  const tariffa = p.autore === 'D' ? D().impostazioni?.tariffaCorrente ?? 10 : 0;
  return T.calcolaProduzione({ pezzi: n, ore: p.autore === 'D' ? p.ore || 0 : 0, tariffa, fabbisogno: p.distinta || [], lottiPerMateriale: lottiPer });
}

function vProduzione() {
  const miei = D().prodotti.filter(p => p.autore === io() && !p.bozza && !p.archiviato);
  const scelto = prodotto(F('prodotto', S.vista.prodotto)) || miei[0];
  const n = F('pezzi', 1);
  let anteprima = '';
  if (scelto) {
    const c = anteprimaProduzione(scelto, n);
    const consumi = {};
    c.prelievi.forEach(x => { consumi[x.materiale] = (consumi[x.materiale] || 0) + x.quantita; });
    anteprima = `<div class="tenue">Scarica: ${Object.keys(consumi).map(k => `${numIt(consumi[k])} ${esc(materiale(k)?.unita || '')} di ${esc(materiale(k)?.nome || '')}`).join(', ') || 'nessun materiale'}${scelto.autore === 'D' && scelto.ore ? `; corrente ${numIt(scelto.ore * n, 2)} h` : ''}</div>
      ${c.mancanze?.length ? `<div class="messaggio errore">Materiale insufficiente: ${c.mancanze.map(x => `${esc(materiale(x.materiale)?.nome)} (mancano ${numIt(x.mancano)} ${esc(materiale(x.materiale)?.unita)})`).join(', ')}. Registra un acquisto.</div>`
        : `<div>Costo per pezzo bloccato: <strong>${eur(c.costoBase)}</strong>${c.resto ? ` <span class="tenue piccolo">(${c.resto} pezzi a ${eur(c.costoBase + 1)} per far tornare il totale di ${eur(c.costoTotale)})</span>` : ''}</div>`}`;
  }
  const lotti = [...D().produzioni].sort((a, b) => (b.numero || 0) - (a.numero || 0)).slice(0, F('limite', 30));
  return {
    titolo: 'Produzione',
    corpo: (miei.length ? `<div class="scheda"><h2>Nuova produzione</h2>
      <div class="chip-gruppo">${miei.map(p => chip(L.nomeProdotto(p), scelto?.id === p.id, 'setForm', { k: 'prodotto', v: p.id })).join('')}</div>
      <div class="riga spazio"><span class="forte">Pezzi prodotti</span><div class="stepper"><button data-az="pezziProd" data-d="-1" aria-label="Meno">−</button><span class="valore">${n}</span><button data-az="pezziProd" data-d="1" aria-label="Più">+</button></div></div>
      ${anteprima}
      <button class="btn primario pieno" data-az="registraProduzione" ${S.occupato ? 'disabled' : ''}>Registra produzione</button></div>`
      : '<div class="messaggio info">Crea prima un prodotto (non bozza) con la sua distinta.</div>') +
      `<div class="sezione">Lotti registrati</div><div class="elenco">${lotti.map(l => { const p = prodotto(l.prodotto); return `<div class="voce"><span class="puntino ${l.autore}"></span><span class="testi"><span class="titolo">${esc(L.nomeProdotto(p))}</span><span class="tenue piccolo">Lotto ${l.numero} · ${esc(dataIt(l.data))} · ${l.autore === io() ? 'tuo' : 'sola consultazione'}${l.iniziale ? ' · iniziale' : ''}</span></span><span class="destra"><span class="num">${l.pezzi} pz</span><span class="tenue piccolo num">${eur(l.costoBase)}/pz</span></span></div>`; }).join('') || '<div class="vuoto">Nessun lotto.</div>'}</div>`,
  };
}

// ------------------------------------------------------------------ CONTI

const TIPI_MOV = { quota: 'Quota vendita', versamento: 'Versamento', abbuono: 'Abbuono', reso: 'Reso', iniziale: 'Saldo iniziale',
  storno_versamento: 'Storno versamento', storno_abbuono: 'Storno abbuono', storno_iniziale: 'Storno saldo iniziale' };

function vConti() {
  return isN() ? vGuadagni() : vSaldo();
}

const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

/** Periodi per i guadagni: questo mese, il mese scorso, da sempre. */
function periodiGuadagni() {
  const [a, m] = L.oggi().split('-').map(Number);
  const mese = (anno, mm) => {
    const fine = new Date(Date.UTC(anno, mm, 0)).getUTCDate();
    const p = `${anno}-${String(mm).padStart(2, '0')}`;
    return { dal: p + '-01', al: p + '-' + String(fine).padStart(2, '0'), nome: MESI[mm - 1] };
  };
  const prec = m === 1 ? mese(a - 1, 12) : mese(a, m - 1);
  return { mese: mese(a, m), prec, sempre: { nome: 'Da sempre' } };
}

/** Conti di Natascia: prima i suoi guadagni, il debito verso Daniele su richiesta. */
function vGuadagni() {
  const periodi = periodiGuadagni();
  const per = F('periodo', 'mese');
  const P = periodi[per] || periodi.mese;
  const g = L.guadagniNatascia(D(), P);
  const pct = v => (g.totale > 0 ? (v / g.totale * 100).toFixed(2) : 0) + '%';
  const limite = Number(F('limiteG', 10)) || 10;
  const inCoda = S.sess.coda.length;
  const daVerif = D().vendite.filter(v => v.stato === 'da_verificare').length;
  return {
    titolo: 'Conti',
    corpo: `<div class="chip-gruppo">${Object.entries(periodi).map(([k, p]) => chip(p.nome, per === k, 'periodo', { v: k })).join('')}</div>
      <div class="saldo guadagni"><span class="forte">I tuoi guadagni · ${esc(P.nome.toLowerCase())}</span><span class="cifra grande num">${eur(g.totale)}</span>
        <span class="piccolo">La tua parte degli incassi, prima delle spese di stand e viaggi.</span>
        ${inCoda ? `<span class="piccolo">Le vendite ancora sul telefono non sono incluse.</span>` : ''}
        ${daVerif ? `<span class="piccolo">${daVerif} vendite da verificare non sono incluse.</span>` : ''}</div>
      <div class="scheda"><h2>Da dove arrivano</h2>
        <div class="barra-quote" aria-hidden="true"><span class="propri" style="width:${pct(g.propri)}"></span><span class="meta" style="width:${pct(g.meta)}"></span></div>
        <div class="riga spazio"><span class="riga"><span class="quadretto propri"></span>I tuoi prodotti</span><span class="num forte">${eur(g.propri)}</span></div>
        <div class="riga spazio"><span class="riga"><span class="quadretto meta"></span>Metà margine prodotti di Daniele</span><span class="num forte">${eur(g.meta)}</span></div>
        <details class="tenue piccolo"><summary>Dettagli sui tuoi prodotti</summary><div class="totali">
          <div><span>Incassato</span><span class="num">${eur(g.propri)}</span></div>
          <div><span>Costo dei materiali usati</span><span class="num">− ${eur(g.costoPropri)}</span></div>
          <div><span class="forte">Margine di prodotto</span><span class="num forte">${eur(g.propri - g.costoPropri)}</span></div></div></details></div>
      <div class="sezione">Ultime vendite · la tua parte</div>
      <div class="elenco">${g.vendite.slice(0, limite).map(v => `<button class="voce" data-az="vendita" data-id="${esc(v.id)}"><span class="testi"><span class="titolo">${esc(v.nomi.join(', '))}</span>
          <span class="tenue piccolo">${esc(dataIt(v.data))}${v.numero ? ' · vendita n. ' + v.numero : ''}${v.mercatino && mercatino(v.mercatino) ? ' · ' + esc(mercatino(v.mercatino).nome) : ''}</span></span>
          <span class="destra"><span class="num forte">${eur(v.quota)}</span></span></button>`).join('') || '<div class="vuoto">Nessuna vendita in questo periodo.</div>'}</div>
      ${g.vendite.length > limite ? `<button class="btn" data-az="setForm" data-k="limiteG" data-v="${limite + 20}">Mostra altre</button>` : ''}
      <button class="btn pieno apri" data-az="vai" data-a="debito"><span>Quanto devo a Daniele</span>${ICONE.avanti}</button>
      <div class="due"><button class="btn" data-az="vai" data-a="spese">Spese e mercatini</button><button class="btn" data-az="vai" data-a="spese" data-tab="resoconti">Resoconti</button></div>`,
  };
}

/** Saldo verso Daniele, versamenti/abbuoni e movimenti. Per Natascia è la schermata "Quanto devo a Daniele". */
function vSaldo() {
  const { ufficiale: sal, inAttesa } = L.saldi(D(), S.sess.coda);
  const etichetta = sal > 0 ? (isN() ? 'Devi a Daniele' : 'Natascia ti deve') : sal < 0 ? 'Credito di Natascia' : 'Siete pari';
  const classe = sal > 0 ? io() : 'pari';
  const importi = [500, 1000, 2000];
  const imp = F('importoTxt', '');
  const movs = [...D().conto].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : a.creato < b.creato ? 1 : -1));
  const puoStornare = m => !m.stornato && ((m.tipo === 'abbuono' && io() === 'D') || ((m.tipo === 'versamento' || m.tipo === 'iniziale') && io() === 'N'));
  const haIniziale = D().conto.some(m => m.tipo === 'iniziale' && !m.stornato);
  const daVerif = D().vendite.filter(v => v.stato === 'da_verificare').length;
  return {
    titolo: isN() ? 'Saldo con Daniele' : 'Conti',
    corpo: `<div class="saldo ${classe}"><span class="forte">${etichetta}</span><span class="cifra num">${eur(Math.abs(sal))}</span>
      ${isN() ? '<span class="piccolo">Somma delle quote di Daniele, meno versamenti e abbuoni.</span>' : ''}
      ${inAttesa ? `<span class="piccolo">${eur(inAttesa)} di quote in vendite ancora sul telefono: non sono nel saldo.</span>` : ''}
      ${daVerif ? `<span class="piccolo">${daVerif} vendite da verificare: non sono nel saldo.</span>` : ''}</div>
      ${isN() ? `<div class="scheda"><h2>Versamento a Daniele</h2>
        <div class="chip-gruppo">${importi.map(v => chip(eur(v), T.parseEuro(imp) === v, 'importo', { v })).join('')}</div>
        ${campo('f-importoTxt', 'Importo (€)', imp, { modo: 'decimal', ridisegna: true })}
        <div class="due">${select('f-metodoV', 'Come', F('metodoV', 'contanti'), [['contanti', 'Contanti'], ['elettronico', 'Bonifico / elettronico'], ['altro', 'Altro']])}${campo('f-notaV', 'Nota', F('notaV'))}</div>
        <div class="due"><button class="btn primario" data-az="versamento" ${S.occupato ? 'disabled' : ''}>Registra ${T.parseEuro(imp) > 0 ? eur(T.parseEuro(imp)) : ''}</button>
        <button class="btn" data-az="saldaTutto" ${sal > 0 && !S.occupato ? '' : 'disabled'}>Salda tutto</button></div></div>`
      : `<div class="scheda"><h2>Abbuono</h2><span class="tenue">Rinunci a una parte di quanto ti spetta. Non è un pagamento e non cambia costi o margini.</span>
        <div class="chip-gruppo">${importi.map(v => chip(eur(v), T.parseEuro(imp) === v, 'importo', { v })).join('')}</div>
        ${campo('f-importoTxt', 'Importo (€)', imp, { modo: 'decimal', ridisegna: true })}
        ${campo('f-motivo', 'Motivazione', F('motivo'), { segnaposto: 'Es. regalo per la fiera' })}
        <button class="btn primario" data-az="abbuono" ${S.occupato ? 'disabled' : ''}>Abbuona ${T.parseEuro(imp) > 0 ? eur(T.parseEuro(imp)) : ''}</button></div>`}
      ${isN() ? '' : '<div class="due"><button class="btn" data-az="vai" data-a="spese">Spese e mercatini</button><button class="btn" data-az="vai" data-a="spese" data-tab="resoconti">Resoconti</button></div>'}
      ${isN() && !haIniziale ? `<details><summary>Saldo iniziale (avvio)</summary><div class="totali" style="gap:10px">
        <div class="tenue piccolo">Quanto dovevi a Daniele prima di usare l'app (negativo se era lui a doverti qualcosa). Si registra una volta sola.</div>
        ${campo('f-iniziale', 'Importo (€)', F('iniziale'), { modo: 'decimal' })}<button class="btn" data-az="saldoIniziale">Registra saldo iniziale</button></div></details>` : ''}
      <div class="sezione">Movimenti</div>
      <div class="elenco">${movs.slice(0, F('limite', 60)).map(m => `<div class="voce"><span class="testi"><span class="titolo"${m.stornato ? ' style="text-decoration:line-through"' : ''}>${esc(TIPI_MOV[m.tipo] || m.tipo)}${m.causale && m.tipo !== 'quota' ? ' · ' + esc(m.causale) : ''}</span>
          <span class="tenue piccolo">${esc(dataIt(m.data))}${m.tipo === 'quota' ? ' · ' + esc(m.causale) : ''}</span>
          ${F('storno') === m.id ? `<div class="riga"><input class="cresce" id="f-causaleStorno" data-campo="causaleStorno" placeholder="Motivo dello storno" aria-label="Motivo dello storno" value="${esc(F('causaleStorno'))}"><button class="btn piccolo" data-az="storno" data-id="${esc(m.id)}">Storna</button></div>` : ''}</span>
          <span class="destra"><span class="num forte">${m.importo > 0 ? '+ ' : ''}${eur(m.importo)}</span>${puoStornare(m) && F('storno') !== m.id ? `<button class="btn piccolo" data-az="setForm" data-k="storno" data-v="${esc(m.id)}">Storna</button>` : ''}</span></div>`).join('') || '<div class="vuoto">Nessun movimento.</div>'}</div>
      <div class="tenue piccolo">+ aumenta quanto Natascia deve a Daniele, − lo riduce. Le registrazioni non si cancellano: si correggono con uno storno.</div>`,
  };
}

// ------------------------------------------------------------------ SPESE, MERCATINI, RESOCONTI

function vSpese() {
  const tab = F('tab', S.vista.tab || 'spese');
  const tabs = `<div class="schede-interne">${[['spese', 'Spese'], ['mercatini', 'Mercatini'], ['resoconti', 'Resoconti']].map(([k, t]) => `<button aria-pressed="${tab === k}" data-az="setForm" data-k="tab" data-v="${k}">${t}</button>`).join('')}</div>`;
  const CAT = { stand: 'Stand', viaggio: 'Viaggio', commissioni: 'Commissioni', altro: 'Altro' };
  let corpo = '';
  if (tab === 'spese') {
    const spese = [...D().spese].sort((a, b) => (a.data < b.data ? 1 : -1));
    corpo = `<div class="tenue">Stand, viaggi e commissioni non toccano quote, margini e saldo.${isN() ? '' : ' Qui vedi solo le spese pagate da te.'}</div>
      ${F('nuovaSpesa') ? `<div class="scheda"><h2>Nuova spesa</h2>
        <div class="due">${campo('f-sp-importo', 'Importo (€)', F('sp-importo'), { modo: 'decimal' })}${campo('f-sp-data', 'Data', F('sp-data', L.oggi()), { tipo: 'date' })}</div>
        ${select('f-sp-cat', 'Categoria', F('sp-cat', 'stand'), Object.entries(CAT))}
        ${D().mercatini.length ? select('f-sp-merc', 'Mercatino', F('sp-merc', mercatinoDiOggi()), [['', 'Nessuno'], ...D().mercatini.map(m => [m.id, m.nome])]) : ''}
        ${campo('f-sp-nota', 'Descrizione', F('sp-nota'), { segnaposto: 'Es. benzina andata e ritorno' })}
        <div class="tenue piccolo">Pagata da: ${esc(NOMI[io()])}</div>
        <div class="due"><button class="btn" data-az="setForm" data-k="nuovaSpesa" data-v="">Annulla</button><button class="btn primario" data-az="salvaSpesa" ${S.occupato ? 'disabled' : ''}>Salva</button></div></div>`
        : '<button class="btn primario pieno" data-az="setForm" data-k="nuovaSpesa" data-v="1">+ Aggiungi spesa</button>'}
      <div class="elenco">${spese.map(s => `<div class="voce"><span class="testi"><span class="titolo"${s.stornata ? ' style="text-decoration:line-through"' : ''}>${esc(s.nota)}</span><span class="tenue piccolo">${esc(CAT[s.categoria] || s.categoria)} · ${esc(dataIt(s.data))} · pagata da ${esc(NOMI[s.pagante])}${s.mercatino && mercatino(s.mercatino) ? ' · ' + esc(mercatino(s.mercatino).nome) : ''}</span>
        ${F('stornoSpesa') === s.id ? `<div class="riga"><input class="cresce" id="f-causaleSp" data-campo="causaleSp" placeholder="Motivo" aria-label="Motivo dello storno" value="${esc(F('causaleSp'))}"><button class="btn piccolo" data-az="stornaSpesa" data-id="${esc(s.id)}">Storna</button></div>` : ''}</span>
        <span class="destra"><span class="num forte">${eur(s.importo)}</span>${s.pagante === io() && !s.stornata && !s.stornoDi && F('stornoSpesa') !== s.id ? `<button class="btn piccolo" data-az="setForm" data-k="stornoSpesa" data-v="${esc(s.id)}">Storna</button>` : ''}</span></div>`).join('') || '<div class="vuoto">Nessuna spesa.</div>'}</div>`;
  } else if (tab === 'mercatini') {
    const mod = F('mercMod');
    corpo = `${mod ? `<div class="scheda"><h2>${mod === 'nuovo' ? 'Nuovo mercatino' : 'Modifica mercatino'}</h2>
        ${campo('f-mk-nome', 'Nome', F('mk-nome'), { segnaposto: 'Es. Mercatino di Natale' })}
        ${campo('f-mk-luogo', 'Luogo', F('mk-luogo'))}
        <div class="due">${campo('f-mk-dal', 'Dal', F('mk-dal'), { tipo: 'date' })}${campo('f-mk-al', 'Al', F('mk-al'), { tipo: 'date' })}</div>
        ${campo('f-mk-note', 'Note', F('mk-note'))}
        ${mod !== 'nuovo' ? `<label class="riga"><input type="checkbox" data-campo="mk-arch" ${F('mk-arch') ? 'checked' : ''}> Archiviato (non si propone più nelle vendite)</label>` : ''}
        <div class="due"><button class="btn" data-az="setForm" data-k="mercMod" data-v="">Annulla</button><button class="btn primario" data-az="salvaMercatino" ${S.occupato ? 'disabled' : ''}>Salva</button></div></div>`
        : '<button class="btn primario pieno" data-az="modMercatino" data-id="nuovo">+ Nuovo mercatino</button>'}
      ${[...D().mercatini].sort((a, b) => (a.dal < b.dal ? 1 : -1)).map(m => {
        const r = L.resoconto(D(), { mercatino: m.id });
        return `<div class="scheda"><div class="riga spazio"><span class="forte">${esc(m.nome)}</span><button class="btn piccolo" data-az="modMercatino" data-id="${esc(m.id)}">Modifica</button></div>
          <span class="tenue piccolo">${m.dal ? esc(dataIt(m.dal)) : ''}${m.al && m.al !== m.dal ? '–' + esc(dataIt(m.al)) : ''}${m.luogo ? ' · ' + esc(m.luogo) : ''}${m.archiviato ? ' · archiviato' : ''}</span>
          ${righeResoconto(r)}</div>`;
      }).join('') || '<div class="vuoto">Nessun mercatino.</div>'}
      <div class="tenue piccolo">${isN() ? 'Il risultato del mercatino non è il saldo tra voi due.' : 'Vedi solo la parte dei tuoi prodotti e le tue spese.'}</div>`;
  } else {
    const per = F('periodo', 'mese');
    const oggi = L.oggi();
    const filtro = per === 'mese' ? { dal: oggi.slice(0, 8) + '01', al: oggi } : per === 'anno' ? { dal: oggi.slice(0, 5) + '01-01', al: oggi } : {};
    const r = L.resoconto(D(), filtro);
    const mag = L.valoreMagazzino(D());
    corpo = `<div class="chip-gruppo">${[['mese', 'Questo mese'], ['anno', 'Quest\'anno'], ['tutto', 'Sempre']].map(([k, t]) => chip(t, per === k, 'setForm', { k: 'periodo', v: k })).join('')}</div>
      <div class="scheda">${righeResoconto(r)}<div class="riga spazio"><span>Pezzi venduti</span><span class="num">${r.pezzi}</span></div>
        <details><summary>Ripartizione delle quote</summary><div class="totali"><div><span>Quote Daniele</span><span class="num">${eur(r.quoteD)}</span></div>${isN() ? `<div><span>Quote Natascia</span><span class="num">${eur(r.quoteN)}</span></div>` : ''}</div></details></div>
      <div class="scheda"><div class="riga spazio"><span>In magazzino</span><span class="num">${mag.pezzi} pezzi</span></div><div class="riga spazio"><span>Valore al costo di produzione</span><span class="num">${eur(mag.valore)}</span></div></div>
      <div class="tenue piccolo">${isN() ? 'Dati complessivi di entrambi.' : 'Solo la tua parte.'} Il margine di prodotto non è un utile fiscale.</div>
      <div class="sezione">Esporta (Excel / CSV)</div>
      <div class="chip-gruppo">${chip('Vendite', false, 'esporta', { v: 'vendite' })}${chip('Movimenti conto', false, 'esporta', { v: 'conto' })}${chip('Spese', false, 'esporta', { v: 'spese' })}</div>`;
  }
  return { titolo: 'Spese e mercatini', corpo: tabs + corpo };
}

function righeResoconto(r) {
  return `<div class="totali"><div><span>Incassi</span><span class="num forte">${eur(r.incassi)}</span></div>
    <div><span>Costo dei prodotti venduti</span><span class="num">${eur(r.costo)}</span></div>
    <div><span>Margine di prodotto</span><span class="num">${eur(r.margine)}</span></div>
    <div><span>Spese separate</span><span class="num">${eur(r.spese)}</span></div></div>`;
}

function esporta(tipo) {
  const testo = tipo === 'vendite' ? L.csvVendite(D()) : tipo === 'conto' ? L.csvConto(D()) : L.csvSpese(D());
  const blob = new Blob([testo], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tata-${tipo}-${L.oggi()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ------------------------------------------------------------------ PROFILO

function vProfilo() {
  const s = S.sess;
  const pend = s.inSospeso();
  return {
    titolo: 'Profilo',
    corpo: `<div class="scheda"><h2>Sincronizzazione</h2>
      <span class="tenue">${s.online ? 'Collegata al server.' : 'Sei offline: le vendite restano salvate sul telefono.'}${s.ultimoInvio ? ' Ultimo aggiornamento alle ' + s.ultimoInvio.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '.' : ''}</span>
      ${pend.length ? `<div class="elenco">${pend.map(op => `<div class="voce"><span class="testi"><span class="titolo">Vendita di ${eur(op.dati.anteprima?.totale)}</span><span class="tenue piccolo">${esc(dataIt(op.dati.data))} · tentativi ${op.tentativi || 0}${op.errore ? ' · ' + esc(op.errore) : ''}</span></span>${badge(op.stato)}</div>`).join('')}</div>
        <div class="messaggio avviso piccolo">Le vendite non ancora inviate esistono solo su questo telefono: se lo perdi o cancelli i dati del browser, vanno perse.</div>` : '<span class="tenue">Tutto inviato.</span>'}
      <button class="btn primario" data-az="sincronizza" ${s.inCorso ? 'disabled' : ''}>${s.inCorso ? 'Sincronizzazione…' : 'Sincronizza'}</button></div>
      ${io() === 'D' ? `<div class="scheda"><h2>Tariffa della corrente</h2><span class="tenue piccolo">Vale per le nuove produzioni; quelle registrate tengono la loro.</span>
        ${campo('f-tariffa', 'Centesimi di euro per ora di stampa', F('tariffa', numIt(D().impostazioni?.tariffaCorrente ?? 10, 3)), { modo: 'decimal' })}
        <button class="btn" data-az="salvaTariffa">Aggiorna tariffa</button></div>` : ''}
      <div class="scheda"><h2>Cambia password</h2>
        ${campo('f-pw0', 'Password attuale', '', { tipo: 'password', extra: 'autocomplete="current-password"' })}
        ${campo('f-pw1', 'Nuova password (almeno 8 caratteri)', '', { tipo: 'password', extra: 'autocomplete="new-password"' })}
        ${campo('f-pw2', 'Conferma', '', { tipo: 'password', extra: 'autocomplete="new-password"' })}
        <button class="btn" data-az="cambiaPassword">Aggiorna password</button></div>
      <button class="btn pieno" data-az="esci">Esci</button>
      <details><summary>Collegamento</summary><div class="tenue piccolo" style="word-break:break-all">${esc(Impostazioni.api)}</div><button class="link" data-az="cambiaCollegamento">Cambia collegamento</button></details>
      <div class="tenue piccolo">Versione ${VERSIONE} · regole ${esc(T.REGOLE_VERSIONE)}</div>`,
  };
}

// ------------------------------------------------------------------ accesso

function schermoCollegamento() {
  return `<div class="accesso"><img class="logo" src="icons/logo.jpg" alt="Tata handmade creations">
    <h1>Collegamento</h1>
    <p class="tenue">Apri il link ricevuto da Natascia, oppure incolla qui l'indirizzo del collegamento (inizia con https://script.google.com/).</p>
    ${campo('f-api', 'Indirizzo del collegamento', F('api'), { tipo: 'url', segnaposto: 'https://script.google.com/macros/s/…/exec' })}
    ${S.msg ? `<div class="messaggio ${S.msg.tipo}">${esc(S.msg.testo)}</div>` : ''}
    <button class="btn primario" data-az="salvaApi">Continua</button></div>`;
}

function schermoAccesso() {
  const a = S.accesso;
  const pend = a.pendenti ? `<div class="messaggio avviso">Ci sono vendite sul telefono non ancora inviate: accedi di nuovo come ${esc(NOMI[a.utente])} per inviarle.</div>` : '';
  return `<div class="accesso"><img class="logo" src="icons/logo.jpg" alt="Tata handmade creations">
    <h1>Chi sei?</h1>
    <div class="chi"><button class="N" aria-pressed="${a.utente === 'N'}" data-az="chi" data-v="N"><strong>Natascia</strong><span>Filati e crochet</span></button>
      <button class="D" aria-pressed="${a.utente === 'D'}" data-az="chi" data-v="D"><strong>Daniele</strong><span>Stampa 3D</span></button></div>
    ${pend}
    ${a.codice ? `${campo('f-codice', 'Codice ricevuto (dal menu del Foglio)', F('codice'), { extra: 'autocomplete="one-time-code" autocapitalize="characters"' })}
      ${campo('f-nuova', 'Nuova password (almeno 8 caratteri)', '', { tipo: 'password', extra: 'autocomplete="new-password"' })}
      ${campo('f-conferma', 'Conferma password', '', { tipo: 'password', extra: 'autocomplete="new-password"' })}`
      : campo('f-password', 'Password', '', { tipo: 'password', extra: 'autocomplete="current-password"' })}
    ${S.msg ? `<div class="messaggio ${S.msg.tipo}" role="alert">${esc(S.msg.testo)}</div>` : ''}
    <button class="btn primario" data-az="${a.codice ? 'usaCodice' : 'entra'}" ${S.occupato ? 'disabled' : ''}>${S.occupato ? 'Attendi…' : a.codice ? 'Imposta password ed entra' : 'Entra'}</button>
    <button class="link" data-az="modoCodice">${a.codice ? 'Ho già la password' : 'Primo accesso o password dimenticata?'}</button>
    ${S.msg?.tipo === 'errore' && !a.pendenti ? '<button class="link" data-az="cambiaCollegamento">Cambia collegamento</button>' : ''}
    <div class="tenue piccolo" style="margin-top:auto;text-align:center">Solo due account. Nessuna registrazione.</div></div>`;
}

async function entra(azione, dati) {
  S.occupato = true; S.msg = null; render();
  try {
    const r = await chiamaServer(azione, dati);
    await avviaSessione(r.utente.id, { gettone: r.gettone, scade: r.scade });
  } catch (e) {
    S.occupato = false;
    avvisa(e instanceof ErroreRete ? spiegaErroreRete(e) : e.message, 'errore');
  }
}

/** Messaggio comprensibile per chi deve controllare il collegamento (Natascia, dal Foglio). */
function spiegaErroreRete(e) {
  if (e.tipo === 'offline') return 'Il telefono non è connesso a internet: il primo accesso richiede la rete.';
  if (e.tipo === 'tempo') return 'Il server non ha risposto in tempo. Riprova tra poco.';
  const consiglio = 'Controlla nel Foglio: Apps Script › Esegui il deployment › Gestisci deployment. ' +
    'L\'accesso deve essere "Chiunque" e l\'indirizzo deve finire con /exec. Poi tocca "Cambia collegamento" qui sotto e incollalo.';
  if (e.tipo === 'risposta') return e.message + ' (deployment non aggiornato o script non autorizzato). ' + consiglio;
  return e.message + '. ' + consiglio;
}

async function avviaSessione(utente, sessione) {
  if (sessione) Impostazioni.salvaSessione(utente, sessione);
  Impostazioni.ultimoUtente = utente;
  const sess = new Sessione(utente, () => render());
  await sess.carica();
  S.sess = sess; S.occupato = false; S.msg = null; S.foto = {}; S.fotoInCarico = new Set();
  S.vista = { nome: 'vendi' }; S.storia = []; S.form = {}; S.carrello = nuovoCarrello();
  chiediSpazioPersistente();
  render();
  if (!sess.dati) {
    try { await sess.scaricaDati(); } catch (e) { S.msg = { testo: 'Non riesco a scaricare i dati: ' + e.message, tipo: 'errore' }; }
    render();
  }
  sess.sincronizza();
}

/** OFF-07: sessione scaduta: la coda resta protetta, serve un nuovo accesso della STESSA persona. */
function sessioneScaduta() {
  const u = S.sess.utente;
  Impostazioni.salvaSessione(u, null);
  S.accesso = { utente: u, codice: false, pendenti: S.sess.inSospeso().length > 0, bloccato: true };
  S.sess = null;
  avvisa('La sessione è scaduta: accedi di nuovo.', 'avviso');
}

// ------------------------------------------------------------------ azioni

const AZ = {
  vai: d => vai(d.a, { id: d.id, prodotto: d.prodotto, tab: d.tab }),
  indietro: () => indietro(),
  scheda: d => scheda(d.v),
  profilo: () => vai('profilo'),
  filtro: d => { S.form.filtro = d.v; render(); },
  interruttore: d => { S.form[d.k] = !S.form[d.k]; render(); },
  setForm: d => { S.form[d.k] = d.v === '' ? null : d.v; S.msg = null; render(); },
  altre: () => { S.form.limite = (S.form.limite || 50) + 50; render(); },
  aggiungi: d => aggiungiAlCarrello(d.id),
  qta: d => {
    const r = S.carrello.righe.find(x => x.id === d.id);
    if (!r) return;
    const n = r.quantita + Number(d.d);
    if (n <= 0) S.carrello.righe = S.carrello.righe.filter(x => x !== r);
    else if (n > L.giacenza(D(), S.sess.coda, r.prodotto)) return avvisa('Scorte finite per ' + L.nomeProdotto(prodotto(r.prodotto)) + '.', 'errore');
    else r.quantita = n;
    S.msg = null; render();
  },
  prezzoRiga: d => { const r = S.carrello.righe.find(x => x.id === d.id); S.form.prezzoRiga = d.id; S.form.prezzoNuovo = (r.prezzoUnitario / 100).toFixed(2).replace('.', ','); render(); },
  prezzoRigaOk: d => {
    const v = T.parseEuro(S.form.prezzoNuovo);
    if (v == null || v < 0) return avvisa('Prezzo non valido.', 'errore');
    S.carrello.righe.find(x => x.id === d.id).prezzoUnitario = v;
    S.form.prezzoRiga = null; S.msg = null; render();
  },
  sconto: d => {
    const c = S.carrello;
    if (d.v === 'nessuno') { c.scontoModo = 'nessuno'; c.sconto = 0; } else if (d.v === 'altro' || d.v === 'finale') c.scontoModo = d.v;
    else { c.scontoModo = 'fisso'; c.sconto = Number(d.v); }
    render();
  },
  metodo: d => { S.carrello.metodo = d.v; render(); },
  confermaVendita: () => confermaVendita(),
  vendita: d => vai('vendita', { id: d.id }),
  sincronizza: async () => { await S.sess.sincronizza({ forza: true }); if (!S.sess.online) avvisa('Server non raggiungibile: riprovo da solo appena torna la rete.', 'avviso'); },
  pezzoReso: (d, el) => { const p = { ...F('pezzi', {}) }; p[d.k] = el.checked; S.form.pezzi = p; },
  faiReso: async d => {
    const v = D().vendite.find(x => x.id === S.vista.id);
    const causale = (F('causale') || '').trim();
    if (!causale) return avvisa('Scrivi il motivo.', 'errore');
    const dati = { vendita: v.id, causale, rivendibile: F('rivendibile', true) !== false, metodoRimborso: F('metodoRimborso', 'contanti') };
    if (d.tutto) dati.tutto = true;
    else {
      const per = {};
      Object.entries(F('pezzi', {})).filter(([, on]) => on).forEach(([k]) => { const [riga, i] = k.split(':'); (per[riga] = per[riga] || []).push(Number(i)); });
      dati.resi = Object.entries(per).map(([riga, posizioni]) => ({ riga, posizioni }));
      if (!dati.resi.length) return avvisa('Scegli almeno un pezzo.', 'errore');
    }
    await online('vendita.reso', dati, e => { indietro(); avvisa(`Reso registrato: rimborso ${eur(e.rimborso)}, quota Daniele stornata ${eur(e.QD)}.`); });
  },
  risolvi: async d => {
    const causale = (F('causale') || '').trim();
    if (!causale) return avvisa('Scrivi il motivo: la scelta resta tracciata.', 'errore');
    const v = D().vendite.find(x => x.id === S.vista.id);
    if (d.azione === 'annulla') return online('vendita.risolvi', { vendita: v.id, azione: 'annulla', causale }, () => { indietro(); avvisa('Vendita annullata e tracciata.'); });
    const prep = vRisolvi()._prep;
    await online('vendita.risolvi', { vendita: v.id, azione: 'rialloca', causale, anteprima: { totale: prep.calcolo.totale, QD: prep.calcolo.QD },
      righe: prep.righe.map(r => ({ id: r.id, pezzi: r.pezzi.map(({ produzione, idx }) => ({ produzione, idx })) })) },
    () => { indietro(); avvisa('Vendita contabilizzata con i pezzi disponibili.'); });
  },
  // prodotti
  nuovoProdotto: () => vai('nuovo', {}, { form: { wiz: nuovaBozza() } }),
  modificaProdotto: d => { const p = prodotto(d.id); if (p.foto) caricaFoto(p.foto); vai('nuovo', {}, { form: { wiz: nuovaBozza(p) } }); },
  passo: d => {
    const b = S.form.wiz;
    if (b.passo === 1 && Number(d.d) > 0 && !b.nome.trim()) return avvisa('Scrivi il nome del prodotto.', 'errore');
    b.passo = Math.min(3, Math.max(1, b.passo + Number(d.d))); S.msg = null; render();
    document.querySelector('main')?.scrollTo(0, 0);
  },
  categoria: d => { S.form.wiz.categoria = S.form.wiz.categoria === d.id ? '' : d.id; render(); },
  creaCategoria: async () => {
    const nome = (F('catNome') || '').trim();
    if (!nome) return;
    const id = nuovoId();
    await online('categoria.salva', { id, nome }, () => { S.form.wiz.categoria = id; S.form.nuovaCat = null; S.form.catNome = ''; render(); });
  },
  togliFoto: () => { S.form.wiz.foto = null; S.form.wiz.rimuoviFoto = !!S.form.wiz.fotoAttuale; render(); },
  aggiungiRiga: () => { S.form.wiz.distinta.push({ materiale: '', qTxt: '' }); render(); },
  togliRiga: d => { S.form.wiz.distinta.splice(Number(d.i), 1); render(); },
  prezzoSugg: d => { S.form.wiz.prezzoTxt = (Number(d.v) / 100).toFixed(2).replace('.', ','); render(); },
  salvaProdotto: d => salvaProdotto(!!d.bozza),
  archiviaProdotto: d => { const p = prodotto(d.id); online('prodotto.archivia', { id: p.id, archiviato: !p.archiviato }, () => avvisa(p.archiviato ? 'Prodotto riattivato.' : 'Prodotto archiviato: le rimanenze restano in magazzino.')); },
  eliminaBozza: d => online('prodotto.elimina', { id: d.id }, () => { scheda('prodotti'); avvisa('Bozza eliminata.'); }),
  rettificaProdotto: () => {
    const n = parseInt(F('r-pezzi', '1'), 10);
    online('prodotto.rettifica', { prodotto: S.vista.id, pezzi: n, tipo: F('r-tipo', 'omaggio'), causale: F('r-causale', '') },
      () => { S.form = {}; avvisa(`${n} pezzi tolti dal magazzino.`); });
  },
  giacenzaIniziale: async () => {
    const n = parseInt(F('i-pezzi'), 10), c = T.parseEuro(F('i-costo'));
    if (!(n > 0) || c == null) return avvisa('Indica pezzi e costo per pezzo.', 'errore');
    try {
      S.occupato = true; render();
      await S.sess.inviaSubito('produzione.iniziale', { prodotto: S.vista.id, pezzi: n, costoPezzo: c, conferma: !!F('i-conferma') });
      S.occupato = false; S.form = {}; avvisa(`${n} pezzi caricati come giacenza iniziale.`);
    } catch (e) {
      if (e.codice === 'DUPLICATO_INIZIALE') { S.form.iniDoppia = true; S.occupato = false; return avvisa(e.message, 'avviso'); }
      errore(e);
    }
  },
  // materiali
  modMateriale: d => {
    const m = materiale(d.id);
    Object.assign(S.form, { mod: m.id, acquisto: null, nuovoMat: null, 'm-nome': m.nome, 'm-colore': m.colore || '', 'm-confezione': m.confezione || '',
      'm-prezzo': numIt(m.prezzoRif / 100, 4), 'm-resta': numIt(L.giacenzaMateriale(D(), m.id)), 'm-soglia': numIt(m.sogliaMinima || 0), 'm-causale': '' });
    render(); document.querySelector('main')?.scrollTo(0, 0);
  },
  salvaMateriale: async () => {
    const m = materiale(F('mod'));
    const prezzo = T.parseNumero(F('m-prezzo')), resta = T.parseNumero(F('m-resta')), soglia = T.parseNumero(F('m-soglia'));
    if (!F('m-nome').trim()) return avvisa('Il nome non può essere vuoto.', 'errore');
    if (!(prezzo >= 0)) return avvisa('Il prezzo deve essere un numero.', 'errore');
    if (!(resta >= 0) || !(soglia >= 0)) return avvisa('Le quantità non possono essere negative.', 'errore');
    const cambiaResta = resta !== L.giacenzaMateriale(D(), m.id);
    if (cambiaResta && !F('m-causale').trim()) return avvisa('Scrivi il motivo della rettifica.', 'errore');
    const ok = await online('materiale.salva', { id: m.id, versioneBase: m.versione, tipo: m.tipo, unita: m.unita, nome: F('m-nome').trim(), colore: F('m-colore'),
      confezione: F('m-confezione'), prezzoRif: Math.round(prezzo * 100 * 1000) / 1000, sogliaMinima: soglia });
    if (!ok) return;
    if (cambiaResta && !(await online('materiale.rettifica', { materiale: m.id, nuovaQuantita: resta, causale: F('m-causale').trim() }))) return;
    S.form = {}; avvisa(`${m.nome} aggiornato. Produzioni e vendite già registrate non cambiano.`);
  },
  archiviaMateriale: () => { const m = materiale(F('mod')); online('materiale.archivia', { id: m.id, archiviato: true }, () => { S.form = {}; avvisa(`${m.nome} archiviato. Resta nello storico delle produzioni.`); }); },
  creaMateriale: () => {
    const prezzo = F('n-prezzo') ? T.parseNumero(F('n-prezzo')) : 0;
    if (!(prezzo >= 0)) return avvisa('Prezzo non valido.', 'errore');
    online('materiale.salva', { id: nuovoId(), tipo: F('n-tipo', io() === 'D' ? 'filamento' : 'filato'), nome: F('n-nome'), colore: F('n-colore'), unita: F('n-unita', 'g'),
      confezione: F('n-confezione'), prezzoRif: Math.round(prezzo * 100 * 1000) / 1000, sogliaMinima: T.parseNumero(F('n-soglia')) || 0 },
    () => { S.form = { acquisto: '1' }; avvisa('Materiale creato. Ora registra l\'acquisto con quantità e costo.'); });
  },
  salvaAcquisto: () => {
    const miei = D().materiali.filter(m => m.proprietario === io() && !m.archiviato);
    const m = materiale(F('a-mat')) || miei[0];
    const q = T.parseNumero(F('a-q')), c = T.parseEuro(F('a-costo'));
    if (!(q > 0)) return avvisa('La quantità deve essere maggiore di zero.', 'errore');
    if (c == null || c < 0) return avvisa('Indica il costo totale.', 'errore');
    const unita = m.unita === 'pz' ? 'pz' : (F('a-unita') === 'g' ? 'g' : 'kg');
    online('materiale.acquisto', { id: nuovoId(), materiale: m.id, quantita: q, unita, costoTotale: c, data: F('a-data', L.oggi()), lotto: F('a-lotto'), iniziale: !!F('a-iniziale') },
      () => { S.form = {}; avvisa(`Acquisto salvato. Il saldo con ${isN() ? 'Daniele' : 'Natascia'} non cambia.`); });
  },
  pezziProd: d => { S.form.pezzi = Math.max(1, (F('pezzi', 1)) + Number(d.d)); render(); },
  registraProduzione: () => {
    const miei = D().prodotti.filter(p => p.autore === io() && !p.bozza && !p.archiviato);
    const p = prodotto(F('prodotto', S.vista.prodotto)) || miei[0];
    const n = F('pezzi', 1);
    online('produzione.registra', { id: nuovoId(), prodotto: p.id, pezzi: n, data: L.oggi() },
      e => { S.form = { prodotto: p.id }; avvisa(`${n} × ${L.nomeProdotto(p)} in magazzino a ${eur(e.costoBase)} l'uno. Materiali scaricati una volta.`); });
  },
  // conti
  periodo: d => { S.form.periodo = d.v; S.form.limiteG = 10; render(); },
  importo: d => { S.form.importoTxt = (Number(d.v) / 100).toFixed(2).replace('.', ','); render(); },
  versamento: () => {
    const v = T.parseEuro(F('importoTxt'));
    if (!(v > 0)) return avvisa('Indica un importo.', 'errore');
    online('conto.versamento', { importo: v, metodo: F('metodoV', 'contanti'), nota: F('notaV', ''), data: L.oggi() },
      e => { S.form = {}; avvisa(`Versamento di ${eur(e.importo)} registrato.`); });
  },
  saldaTutto: () => online('conto.versamento', { saldaTutto: true, metodo: F('metodoV', 'contanti'), nota: F('notaV', ''), data: L.oggi() },
    e => { S.form = {}; avvisa(`Versamento di ${eur(e.importo)} registrato. Siete pari.`); }),
  abbuono: () => {
    const v = T.parseEuro(F('importoTxt'));
    if (!(v > 0)) return avvisa('Indica un importo.', 'errore');
    if (!F('motivo').trim()) return avvisa('Scrivi una motivazione.', 'errore');
    online('conto.abbuono', { importo: v, motivazione: F('motivo').trim(), data: L.oggi() }, () => { S.form = {}; avvisa(`Abbuono di ${eur(v)} registrato.`); });
  },
  storno: d => {
    if (!F('causaleStorno').trim()) return avvisa('Scrivi il motivo dello storno.', 'errore');
    online('conto.storno', { movimento: d.id, causale: F('causaleStorno').trim(), data: L.oggi() }, () => { S.form = {}; avvisa('Movimento stornato.'); });
  },
  saldoIniziale: () => {
    const v = T.parseEuro(F('iniziale'));
    if (!v) return avvisa('Importo non valido.', 'errore');
    online('conto.iniziale', { importo: v, data: L.oggi() }, () => { S.form = {}; avvisa('Saldo iniziale registrato.'); });
  },
  salvaSpesa: () => {
    const v = T.parseEuro(F('sp-importo'));
    if (!(v > 0)) return avvisa('Indica un importo.', 'errore');
    if (!F('sp-nota').trim()) return avvisa('Scrivi una descrizione.', 'errore');
    online('spesa.registra', { id: nuovoId(), importo: v, data: F('sp-data', L.oggi()), categoria: F('sp-cat', 'stand'), mercatino: F('sp-merc', mercatinoDiOggi()) || '', nota: F('sp-nota').trim() },
      () => { S.form = { tab: 'spese' }; avvisa('Spesa registrata. Non cambia quote né saldo.'); });
  },
  stornaSpesa: d => {
    if (!F('causaleSp').trim()) return avvisa('Scrivi il motivo.', 'errore');
    online('spesa.storna', { spesa: d.id, causale: F('causaleSp').trim(), data: L.oggi() }, () => { S.form = { tab: 'spese' }; avvisa('Spesa stornata.'); });
  },
  modMercatino: d => {
    const m = mercatino(d.id);
    Object.assign(S.form, { mercMod: d.id, 'mk-nome': m?.nome || '', 'mk-luogo': m?.luogo || '', 'mk-dal': m?.dal || L.oggi(), 'mk-al': m?.al || L.oggi(), 'mk-note': m?.note || '', 'mk-arch': !!m?.archiviato });
    render(); document.querySelector('main')?.scrollTo(0, 0);
  },
  salvaMercatino: () => {
    const id = F('mercMod') === 'nuovo' ? nuovoId() : F('mercMod');
    online('mercatino.salva', { id, nome: F('mk-nome'), luogo: F('mk-luogo'), dal: F('mk-dal'), al: F('mk-al'), note: F('mk-note'), archiviato: !!F('mk-arch') },
      () => { S.form = { tab: 'mercatini' }; avvisa('Mercatino salvato.'); });
  },
  esporta: d => esporta(d.v),
  // profilo
  salvaTariffa: () => {
    const v = T.parseNumero(F('tariffa'));
    if (!(v >= 0)) return avvisa('Tariffa non valida.', 'errore');
    online('impostazioni.tariffa', { valore: v }, () => avvisa('Tariffa aggiornata per le prossime produzioni.'));
  },
  cambiaPassword: async () => {
    const [a, n, c] = ['f-pw0', 'f-pw1', 'f-pw2'].map(id => document.getElementById(id).value);
    if (n.length < 8) return avvisa('La nuova password deve avere almeno 8 caratteri.', 'errore');
    if (n !== c) return avvisa('La conferma non coincide con la nuova password.', 'errore');
    S.occupato = true;
    try {
      const r = await chiamaServer('password', { attuale: a, nuova: n, conferma: c }, S.sess.gettone);
      Impostazioni.salvaSessione(io(), { gettone: r.gettone, scade: r.scade });
      S.occupato = false;
      avvisa('Password aggiornata. Gli altri dispositivi dovranno accedere di nuovo.');
    } catch (e) { errore(e instanceof ErroreRete ? new Error('Serve la connessione per cambiare password.') : e); }
  },
  esci: async () => {
    if (S.sess.inSospeso().length) {
      await S.sess.sincronizza({ forza: true });
      if (S.sess.inSospeso().length) return avvisa('Ci sono vendite non ancora inviate: sincronizza prima di uscire, altrimenti andrebbero perse.', 'errore');
    }
    const u = io();
    await S.sess.archivio.elimina();
    Impostazioni.salvaSessione(u, null);
    S.sess = null; S.accesso = { utente: u, codice: false }; S.msg = null;
    render();
  },
  cambiaCollegamento: () => { if (S.sess?.inSospeso().length) return avvisa('Prima invia le vendite in attesa.', 'errore'); Impostazioni.api = ''; S.sess = null; S.msg = null; render(); },
  // accesso
  chi: d => { if (S.accesso.bloccato && S.accesso.pendenti && d.v !== S.accesso.utente) return avvisa(`Prima invia le vendite di ${NOMI[S.accesso.utente]}.`, 'errore'); S.accesso.utente = d.v; S.msg = null; render(); },
  modoCodice: () => { S.accesso.codice = !S.accesso.codice; S.msg = null; render(); },
  entra: () => entra('accedi', { utente: S.accesso.utente, password: document.getElementById('f-password').value }),
  usaCodice: () => {
    const nuova = document.getElementById('f-nuova').value, conferma = document.getElementById('f-conferma').value;
    if (nuova.length < 8) return avvisa('La password deve avere almeno 8 caratteri.', 'errore');
    if (nuova !== conferma) return avvisa('Le due password non coincidono.', 'errore');
    entra('codice', { utente: S.accesso.utente, codice: F('codice'), nuova, conferma });
  },
  salvaApi: () => {
    const v = (F('api') || '').trim();
    if (eIndirizzoDiProva(v)) return avvisa('Questo è l\'indirizzo di prova (finisce con /dev) e dai telefoni non funziona. Usa quello che finisce con /exec: Apps Script › Esegui il deployment › Gestisci deployment › URL app web.', 'errore');
    if (!validaApi(v)) return avvisa('Indirizzo non valido: deve iniziare con https://script.google.com/', 'errore');
    Impostazioni.api = v; S.form = {}; S.msg = null; render();
  },
};

// ------------------------------------------------------------------ disegno

function vistaCorrente() {
  switch (S.vista.nome) {
    case 'vendi': return vVendi();
    case 'carrello': return vCarrello();
    case 'storico': return isN() ? vStorico() : vVenditeDaniele();
    case 'vendita': return vVendita();
    case 'reso': return vReso();
    case 'risolvi': return vRisolvi();
    case 'prodotti': return vProdotti();
    case 'prodotto': return vProdotto();
    case 'nuovo': return vNuovo();
    case 'materiali': return vMateriali();
    case 'produzione': return vProduzione();
    case 'conti': return vConti();
    case 'debito': return isN() ? vSaldo() : vConti();
    case 'spese': return vSpese();
    case 'profilo': return vProfilo();
    default: return vVendi();
  }
}

function pillola() {
  const s = S.sess;
  const pend = s.inSospeso().length, err = s.coda.some(o => o.stato === 'errore');
  if (s.inCorso) return ['attesa', 'Invio…'];
  if (err) return ['errore', 'Da controllare'];
  if (!s.online) return ['attesa', pend ? `Offline · ${pend}` : 'Offline'];
  if (pend) return ['attesa', `${pend} in attesa`];
  return ['ok', 'Online'];
}

let ultimaChiave = '';
function render() {
  const app = document.getElementById('app');
  const attivo = document.activeElement;
  const idAttivo = attivo && attivo.id && (attivo.tagName === 'INPUT' || attivo.tagName === 'TEXTAREA') ? attivo.id : null;
  let sel = null;
  try { sel = idAttivo ? [attivo.selectionStart, attivo.selectionEnd] : null; } catch { sel = null; }
  const mainPrima = app.querySelector('main');
  const scroll = mainPrima ? mainPrima.scrollTop : 0;

  if (S.sess?.sessioneScaduta) return sessioneScaduta();
  if (!S.sess) {
    app.innerHTML = Impostazioni.api ? schermoAccesso() : schermoCollegamento();
  } else {
    if (!S.sess.dati) {
      app.innerHTML = `<div class="accesso"><img class="logo" src="icons/logo.jpg" alt="Tata handmade creations">
        <p class="tenue">${S.msg ? esc(S.msg.testo) : 'Scarico i dati…'}</p><button class="btn" data-az="sincronizza">Riprova</button><button class="link" data-az="esci">Esci</button></div>`;
      return;
    }
    const v = vistaCorrente();
    const g = GRUPPO[S.vista.nome];
    const [pc, pt] = pillola();
    const ha = S.storia.length > 0 || !!GENITORE[S.vista.nome];
    app.innerHTML = `<header class="barra">${ha && !['vendi', 'prodotti', 'conti'].includes(S.vista.nome) ? `<button class="indietro" data-az="indietro" aria-label="Indietro">${ICONE.indietro}</button>` : ''}
      <h1>${esc(v.titolo)}</h1><button class="pillola ${pc}" data-az="profilo">${esc(pt)}</button>
      <button class="avatar ${io()}" data-az="profilo" aria-label="Profilo">${io()}</button></header>
      <main>${S.msg ? `<div class="messaggio ${S.msg.tipo}" role="${S.msg.tipo === 'errore' ? 'alert' : 'status'}">${esc(S.msg.testo)}</div>` : ''}${v.corpo}</main>
      ${v.barra || ''}
      <nav class="schede">${[['V', 'Vendi', 'vendi'], ['P', 'Prodotti', 'prodotti'], ['C', 'Conti', 'conti']].map(([k, t, n]) =>
        `<button data-az="scheda" data-v="${n}" aria-current="${g === k ? 'page' : 'false'}">${ICONE[n]}${t}</button>`).join('')}</nav>`;
  }
  const chiave = S.sess ? S.vista.nome + (S.vista.id || '') : 'accesso';
  const main = app.querySelector('main');
  if (main && chiave === ultimaChiave) main.scrollTop = scroll;
  ultimaChiave = chiave;
  if (idAttivo) {
    const el = document.getElementById(idAttivo);
    if (el) { el.focus({ preventScroll: true }); try { if (sel) el.setSelectionRange(sel[0], sel[1]); } catch { /* tipo senza selezione */ } }
  }
}

// ------------------------------------------------------------------ eventi

function impostaCampo(percorso, valore) {
  // campi del carrello: c-xxx ; percorsi annidati: wiz.distinta.0.qTxt
  const mappaCarrello = { 'c-sconto': 'scontoTxt', 'c-finale': 'finaleTxt', 'c-mercatino': 'mercatino', 'c-data': 'data', 'c-note': 'note',
    'c-commissioni': 'commissioniTxt', 'c-ricevuto': 'ricevutoTxt', 'c-gratuita': 'gratuita' };
  if (mappaCarrello[percorso]) { S.carrello[mappaCarrello[percorso]] = valore; return; }
  const parti = percorso.split('.');
  let o = S.form;
  for (let i = 0; i < parti.length - 1; i++) o = o[parti[i]];
  o[parti[parti.length - 1]] = valore;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-az]');
  if (!el || el.disabled) return;
  if (el.tagName === 'INPUT' && el.type === 'checkbox') { AZ[el.dataset.az]?.(el.dataset, el); return; }
  e.preventDefault();
  const fn = AZ[el.dataset.az];
  if (fn) Promise.resolve(fn(el.dataset, el)).catch(errore);
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-campo]');
  if (!el) return;
  impostaCampo(el.dataset.campo, el.type === 'checkbox' ? el.checked : el.value);
  if (el.dataset.ridisegna !== undefined && el.tagName !== 'SELECT') render();
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.matches('[data-campo]')) {
    impostaCampo(el.dataset.campo, el.type === 'checkbox' ? el.checked : el.value);
    if (el.dataset.ridisegna !== undefined || el.type === 'checkbox') render();
  }
  if (el.matches('input[data-foto]') && el.files?.[0]) {
    try {
      const f = await preparaFoto(el.files[0]);
      S.form.wiz.foto = f; S.form.wiz.rimuoviFoto = false; render();
    } catch (err) { avvisa(err.message, 'errore'); }
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  if (e.target.id === 'f-password') AZ.entra();
});

// OFF-05: invio al ritorno della rete, alla riapertura e a intervalli
window.addEventListener('online', () => S.sess?.sincronizza());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') S.sess?.sincronizza(); });
setInterval(() => {
  if (!S.sess || document.visibilityState !== 'visible') return;
  if (S.sess.inSospeso().length || Date.now() - (S.sess.ultimoInvio?.getTime() || 0) > 5 * 60000) S.sess.sincronizza();
}, 30000);

// ------------------------------------------------------------------ avvio

async function avvio() {
  leggiApiDaLink();
  if (eIndirizzoDiProva(Impostazioni.api)) Impostazioni.api = ''; // salvato da una versione precedente: non può funzionare
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const u = Impostazioni.ultimoUtente;
  const sess = u && Impostazioni.sessione(u);
  if (sess && Impostazioni.api) {
    if (new Date(sess.scade) > new Date()) { await avviaSessione(u); return; }
    // sessione scaduta: mantengo la coda e chiedo l'accesso della stessa persona
    const prova = new Sessione(u); await prova.carica();
    S.accesso = { utente: u, codice: false, pendenti: prova.inSospeso().length > 0, bloccato: true };
    Impostazioni.salvaSessione(u, null);
  }
  render();
}
avvio();
