// Esegue il codice del server Apps Script in Node, con un archivio in memoria al posto del Foglio.
import vm from 'node:vm';
import crypto from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const sorgenti = [join(radice, 'docs/js/core.js')].concat(
  readdirSync(join(radice, 'server')).filter(f => f.endsWith('.js') && !f.startsWith('90_')).sort()
    .map(f => join(radice, 'server', f)));
const codice = sorgenti.map(f => readFileSync(f, 'utf8')).join('\n;\n');

export function creaServer() {
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(codice, sandbox, { filename: 'server.js' });

  let orologio = Date.parse('2026-12-05T10:00:00Z');
  const props = { SEGRETO_SESSIONI: crypto.randomBytes(32).toString('hex') };
  const cache = new Map();
  const foto = new Map();
  const p = {
    hmac: (k, m) => [...crypto.createHmac('sha256', Buffer.from(k)).update(Buffer.from(m)).digest()],
    sha256: s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'),
    casuale: n => crypto.randomBytes(n).toString('hex'),
    uuid: () => crypto.randomUUID(),
    adesso: () => new Date(orologio),
    oggi: () => new Date(orologio).toISOString().slice(0, 10),
    proprieta: k => props[k],
    cacheLeggi: k => cache.get(k) ?? null,
    cacheScrivi: (k, v) => cache.set(k, v),
    conBlocco: fn => fn(),
    salvaFoto: (b64, mime) => { const id = 'file-' + crypto.randomUUID(); foto.set(id, { b64, mime }); return id; },
    leggiFoto: id => foto.get(id).b64,
    eliminaFoto: id => foto.delete(id),
    registraErrore: e => { throw e; },
  };
  const dati = {};
  const ctx = () => ({ db: new sandbox.ArchivioMemoria(dati), p });

  // Preparazione come farebbe il menu "Prepara il foglio"
  const c0 = ctx();
  c0.db.inserisci('Utenti', { id: 'N', nome: 'Natascia', versioneToken: 0 });
  c0.db.inserisci('Utenti', { id: 'D', nome: 'Daniele', versioneToken: 0 });
  c0.db.salva();

  const chiama = (azione, d, gettone) => {
    const req = JSON.parse(JSON.stringify({ azione, dati: d, gettone }));
    return JSON.parse(JSON.stringify(sandbox.gestisciRichiesta(ctx(), req)));
  };
  const codiceAccesso = id => sandbox.generaCodice(ctx(), id);

  /** Crea l'utente con password e restituisce un client che invia operazioni con UUID nuovi. */
  const accedi = (id, password = 'prova-' + crypto.randomBytes(8).toString('hex')) => {
    const cod = codiceAccesso(id);
    const r = chiama('codice', { utente: id, codice: cod, nuova: password, conferma: password });
    if (!r.ok) throw new Error(r.errore);
    return client(r.gettone);
  };
  const client = gettone => {
    const c = {
      gettone,
      op: (tipo, d, id = crypto.randomUUID()) => {
        const r = chiama('operazioni', { operazioni: [{ id, tipo, dati: d }] }, c.gettone);
        if (!r.ok) return r;
        return r.esiti[0];
      },
      ok: (tipo, d, id) => {
        const e = c.op(tipo, d, id);
        if (!e.ok) throw new Error(`${tipo}: ${e.codice} ${e.errore}`);
        return e.esito;
      },
      dati: () => {
        const r = chiama('dati', {}, c.gettone);
        if (!r.ok) throw new Error(r.errore);
        return r.dati;
      },
      chiama: (azione, d) => chiama(azione, d, c.gettone),
    };
    return c;
  };

  const gestisci = req => JSON.parse(JSON.stringify(sandbox.gestisciRichiesta(ctx(), JSON.parse(JSON.stringify(req)))));
  return {
    sandbox, chiama, gestisci, accedi, client, codiceAccesso, dati, foto,
    ctx, avanza: ms => { orologio += ms; },
    integrita: () => [...sandbox.verificaIntegrita(ctx().db)],
    pbkdf2: (pw, salt, it) => sandbox.pbkdf2(p, pw, salt, it),
  };
}
