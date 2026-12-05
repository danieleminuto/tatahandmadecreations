# tata handmade creations

App per la bancarella di Daniele (stampa 3D) e Natascia (filati e crochet): prodotti, materiali, produzioni, vendite anche senza rete, ripartizione degli incassi e conti tra i due.

- **Come metterla in funzione**: [ISTRUZIONI.md](ISTRUZIONI.md)
- **Scelte sulle questioni aperte dei requisiti**: [SCELTE.md](SCELTE.md)

## Come è fatta

```
docs/                 app installabile (PWA), pubblicata con GitHub Pages
  js/core.js          regole economiche condivise con il server (quote, sconti, costi)
  js/locale.js        logica locale: stock con le vendite in coda, carrello, resoconti, CSV
  js/dati.js          archivio sul telefono (IndexedDB), coda delle vendite, chiamate al server
  js/app.js           schermate: Vendi, Prodotti, Conti
  sw.js               funzionamento senza rete
server/               codice del server Google Apps Script (sorgenti)
apps-script/Codice.gs file unico da incollare in Apps Script (generato)
tests/                test automatici
scripts/              generazione di Codice.gs e prova completa nel browser
```

- **Nessun server proprio**: i dati stanno in un Foglio Google di Natascia; uno script Apps Script è l'unico punto di accesso e controlla identità e permessi su ogni richiesta. Daniele non riceve mai dati della parte di Natascia.
- **Offline**: le vendite si salvano sul telefono con una chiave univoca e partono da sole quando il server è raggiungibile; il server non le registra mai due volte.
- **Importi in centesimi interi**, regole economiche versionate e congelate su ogni produzione e vendita.
- **Nessun segreto nel repository**: il segreto delle sessioni nasce nelle proprietà dello script, le password si scelgono al primo accesso con un codice monouso.

## Sviluppo

Serve Node.js 20 o successivo.

```
npm test                          # 44 test: regole economiche, server, logica locale
node scripts/build-gs.mjs         # rigenera apps-script/Codice.gs dopo aver toccato core.js o server/
node scripts/prova-browser.mjs    # prova completa in Chromium con un server finto (richiede Playwright)
```

Un test fallisce se `apps-script/Codice.gs` non è aggiornato rispetto ai sorgenti.
