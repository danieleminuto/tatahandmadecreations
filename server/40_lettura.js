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
