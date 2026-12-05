/*
 * Punto di ingresso unico delle richieste del telefono.
 * richiesta = { azione, gettone, dati } ; risposta = { ok, ... } oppure { ok: false, codice, errore }.
 */
function gestisciRichiesta(ctx, req) {
  try {
    req = req || {};
    switch (req.azione) {
      case 'ping':
        return { ok: true, ora: ctx.p.adesso().toISOString() };
      case 'accedi':
        return risposta(accedi(ctx, req.dati));
      case 'codice':
        return ctx.p.conBlocco(function () { return risposta(usaCodice(ctx, req.dati)); });
      case 'password':
        return ctx.p.conBlocco(function () {
          var u = verificaGettone(ctx, req.gettone);
          return risposta(cambiaPassword(ctx, u, req.dati || {}));
        });
      case 'dati':
        return risposta({ dati: datiVisibili(ctx, verificaGettone(ctx, req.gettone)) });
      case 'foto':
        return risposta(leggiFoto(ctx, verificaGettone(ctx, req.gettone), req.dati));
      case 'stato':
        return risposta(statoOperazione(ctx, verificaGettone(ctx, req.gettone), req.dati));
      case 'operazioni':
        return ctx.p.conBlocco(function () {
          var u = verificaGettone(ctx, req.gettone);
          var ops = (req.dati && req.dati.operazioni) || [];
          if (!Array.isArray(ops) || ops.length > 50) throw Errore('DATI', 'Elenco di operazioni non valido.');
          var esiti = ops.map(function (op) {
            try {
              var r = eseguiOperazione(ctx, u, op);
              return { id: op.id, ok: true, esito: r.esito, ripetuta: r.ripetuta };
            } catch (e) {
              ctx.db.annulla();
              return { id: op && op.id, ok: false, codice: e.codice || 'ERRORE', errore: e.codice ? e.message : 'Errore del server.' };
            }
          });
          return { ok: true, esiti: esiti };
        });
      default:
        throw Errore('DATI', 'Richiesta sconosciuta.');
    }
  } catch (e) {
    if (ctx.db && ctx.db.annulla) ctx.db.annulla();
    if (!e.codice && ctx.p.registraErrore) ctx.p.registraErrore(e);
    return { ok: false, codice: e.codice || 'ERRORE', errore: e.codice ? e.message : 'Errore del server. Riprova.' };
  }
}

function risposta(o) {
  o.ok = true;
  return o;
}
