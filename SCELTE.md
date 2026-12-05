# Scelte fatte sulle questioni aperte

Dove il documento dei requisiti lasciava una decisione aperta (capitolo 18) ho seguito la sua proposta. Ogni punto si può cambiare: dimmi quale.

| # | Questione | Scelta implementata |
|---|---|---|
| 1 | Poteri di Daniele sulle vendite | Sola consultazione delle righe dei suoi prodotti. Le vendite le registra solo Natascia (controllato sul server). |
| 2 | Permessi operativi | Versamenti, resi, annullamenti e risoluzione dei conflitti: solo Natascia. Abbuoni e loro storni: solo Daniele. Natascia **vede** materiali e produzioni di Daniele ma non li modifica. Ognuno registra le proprie spese; Daniele vede solo le sue. I mercatini li possono creare entrambi. |
| 3 | Accesso | Recupero con **codice monouso** generato dalla proprietaria del Foglio (Natascia), valido 48 ore. Generare un codice o cambiare password scollega gli altri dispositivi. Sessione di 30 giorni; scaduta, la coda resta sul telefono e serve un nuovo accesso della stessa persona. Blocco di 15 minuti dopo 5 tentativi sbagliati. |
| 4 | Coda locale | Uscita bloccata se ci sono vendite non inviate. Dati locali separati per persona (Daniele e Natascia non condividono nulla sullo stesso telefono). La coda è protetta dal sandbox del browser, non cifrata. |
| 5 | Magazzino | **FIFO** sia per i lotti di materiale sia per i lotti di produzione. Produzione bloccata se il materiale non basta. Pezzi finiti mai negativi online. Un prodotto **archiviato** sparisce da Vendi ma tiene le rimanenze, che tornano vendibili riattivandolo. Soglia scorta bassa per prodotto (predefinita 2) e per materiale. |
| 6 | Precisione | Politica ECO-05 come proposta: costi con decimali, totale del lotto al centesimo, pezzi con residuo di 1 centesimo sui primi; QN arrotondata per eccesso, QD = P − QN; sconto con maggiori resti, parità per ordine di riga. |
| 7 | Conflitti offline | La vendita arriva sempre al server ("ricevuta"). Se i pezzi non ci sono più resta **da verificare**, fuori dal saldo. Natascia la risolve riassegnandola ai pezzi disponibili (vede prima costi e quote) o annullandola con motivo. Data contabile = data scelta sul telefono; numero progressivo = ordine di arrivo al server. |
| 8 | Perimetro offline | Offline solo le vendite. Tutto il resto (prodotti, materiali, produzioni, resi, conti, spese, password) richiede la rete. |
| 9 | Resi | Parziali per pezzo, al prezzo netto originale, senza ridistribuire lo sconto. Rientro in magazzino solo se rivendibile, altrimenti scarto. Il reso dopo il pagamento può creare un credito di Natascia. |
| 10 | Catalogo e foto | Bozze ammesse; foto facoltativa, ridotta sul telefono a 800 px JPEG, massimo 1,5 MB, tipo verificato sul server. L'autore di un prodotto non cambia mai. Le **varianti** sono schede prodotto separate con il campo "Variante" (es. colore). |
| 11 | Economia accessoria | Nessun onere accessorio incorporato nei materiali. Le commissioni di pagamento indicate in una vendita diventano una **spesa separata** di Natascia. |
| 12 | Output e infrastruttura | Export CSV per Excel italiano (separatore `;`, virgola decimale) di vendite, movimenti e spese, con gli stessi filtri del server. App web installabile (PWA) su GitHub Pages; dati su Google Fogli tramite Apps Script. Telefoni supportati: iPhone con Safari recente, Android con Chrome recente. |
| 13 | Qualità e conservazione | Backup giornaliero automatico del Foglio, 30 copie, prova di ripristino dal menu. Foto in Drive (cestino di Drive per 30 giorni). Obiettivi di prestazioni non misurati: Apps Script risponde di solito in 1–3 secondi. |

## Altre scelte

- **Saldo iniziale**: lo registra Natascia una sola volta (positivo = dovuto a Daniele); per cambiarlo si storna e si reinserisce.
- **Giacenze iniziali** di prodotti e materiali: marcate "iniziale", con conferma esplicita se se ne aggiunge una seconda allo stesso prodotto.
- **Prezzo di riferimento dei materiali**: serve solo per stimare il costo nei nuovi prodotti e si aggiorna da solo all'ultimo acquisto. Il costo vero di ogni produzione viene dai lotti acquistati (FIFO) e resta congelato.
- **Vendita gratuita** (incasso 0 €) va spuntata esplicitamente; l'**omaggio** invece si registra da Prodotti › Togli pezzi, senza incasso né quote.
- **Password**: PBKDF2‑SHA256 con sale casuale (Argon2 non esiste in Apps Script). Il Foglio è leggibile solo da Natascia.

## Limiti noti

- Apps Script non ha vere transazioni: ogni operazione scrive tutto alla fine sotto un blocco esclusivo, quindi un'interruzione a metà scrittura è molto improbabile ma non impossibile. "Verifica integrità dei dati" la rileverebbe.
- Il primo accesso richiede la rete; senza rete si vende solo con il catalogo già scaricato.
- Le vendite non ancora inviate esistono solo sul telefono: l'app lo segnala in Profilo.
