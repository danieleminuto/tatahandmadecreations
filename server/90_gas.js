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
