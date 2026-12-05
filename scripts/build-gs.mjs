// Unisce le regole economiche condivise e il codice del server in un unico file
// da incollare nell'editor di Apps Script: apps-script/Codice.gs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');

export function componiCodice() {
  const parti = [
    ['docs/js/core.js', readFileSync(join(radice, 'docs/js/core.js'), 'utf8')],
    ...readdirSync(join(radice, 'server')).filter(f => f.endsWith('.js')).sort()
      .map(f => [`server/${f}`, readFileSync(join(radice, 'server', f), 'utf8')]),
  ];
  return '/*\n * tata handmade creations — codice del server (Google Apps Script).\n' +
    ' * FILE GENERATO da scripts/build-gs.mjs: non modificarlo a mano, modifica i sorgenti e rigenera.\n' +
    ' * Incollalo per intero nel file Codice.gs dell\'editor di Apps Script.\n */\n\n' +
    parti.map(([nome, testo]) => `// ===== ${nome} =====\n${testo.trim()}\n`).join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(radice, 'apps-script/Codice.gs'), componiCodice());
  console.log('Scritto apps-script/Codice.gs');
}
