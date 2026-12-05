# Come mettere in funzione l'app

Servono circa 30 minuti, una volta sola. Ci sono tre parti:

1. **Daniele** pubblica l'app su GitHub Pages (è il "sito" che si apre sui telefoni).
2. **Natascia** crea il Foglio Google e il "collegamento" (Apps Script) sul suo account Google. Lì stanno i dati.
3. **Tutti e due** installano l'app sul telefono.

Nessuna password e nessun segreto stanno nel codice: le password si scelgono al primo accesso e il Foglio resta solo di Natascia.

---

## 1. Pubblicare l'app (Daniele, dal computer)

GitHub Pages è gratuito solo per i repository **pubblici**. Il repository non contiene dati né segreti, quindi può essere reso pubblico senza rischi. In alternativa serve un abbonamento GitHub Pro.

1. Apri https://github.com/danieleminuto/tatahandmadecreations › **Settings**.
2. Se il repository è privato: in fondo a **General**, sezione *Danger Zone*, **Change visibility › Public**.
3. Vai su **Pages** (menu a sinistra). In *Build and deployment* scegli **Deploy from a branch**, ramo **main**, cartella **/docs**, poi **Save**.
4. Dopo un paio di minuti l'app è su: **https://danieleminuto.github.io/tatahandmadecreations/**

> Se l'indirizzo è diverso (per esempio cambi nome al repository), Natascia dovrà indicarlo nel passo 2.6.

---

## 2. Foglio e collegamento (Natascia, dal computer, con il suo account Google)

### 2.1 Creare il Foglio
1. Vai su https://sheets.new (crea un Foglio Google vuoto).
2. Dagli un nome, per esempio **tata handmade – dati**.
3. **Non condividerlo con nessuno**, nemmeno con Daniele: l'app gli mostra solo la sua parte; se avesse il Foglio vedrebbe tutto.

### 2.2 Incollare il codice
1. Nel Foglio: menu **Estensioni › Apps Script**.
2. Cancella il contenuto del file `Codice.gs` che si apre.
3. Apri https://github.com/danieleminuto/tatahandmadecreations/blob/main/apps-script/Codice.gs, premi il pulsante **Copy raw file** (icona con i due fogli) e incolla tutto nell'editor.
4. Premi **Salva** (icona del dischetto).
5. Rotella **Impostazioni progetto** (a sinistra): *Fuso orario* = **(GMT+01:00) Roma**.

### 2.3 Preparare il Foglio
1. Torna alla scheda del Foglio e **ricarica la pagina**: compare il menu **Tata Handmade**.
2. **Tata Handmade › 1. Prepara il foglio**.
3. Google chiede l'autorizzazione: *Continua*, scegli il tuo account, poi *Avanzate › Vai a … (non sicuro)* e *Consenti*. È normale: lo script è tuo e non è "verificato" da Google. Chiede accesso a Fogli e Drive per salvare dati, foto e backup.
4. Compaiono le schede (Prodotti, Vendite, Conto…) e in Drive due cartelle: *tata handmade - foto* e *tata handmade - backup*. Non toccarle a mano.

### 2.4 Pubblicare il collegamento
1. Nell'editor Apps Script: **Esegui il deployment › Nuovo deployment**.
2. Rotella accanto a *Seleziona tipo* › **App web**.
3. *Esegui come*: **Me** (il tuo account). *Chi ha accesso*: **Chiunque**.
   (Chiunque può *raggiungere* il collegamento, ma senza password non legge e non scrive nulla.)
4. **Esegui il deployment** e autorizza se richiesto.

> Quando arriva una nuova versione del codice: incolla il nuovo `Codice.gs`, poi **Esegui il deployment › Gestisci deployment › matita › Versione: Nuova versione › Esegui il deployment**. Così il collegamento resta lo stesso e i telefoni non vanno riconfigurati.

### 2.5 Backup
1. **Tata Handmade › Attiva il backup giornaliero** (una copia ogni notte, tenute 30 giorni).
2. Subito dopo, **Fai un backup adesso** e poi **Confronta con un backup (prova di ripristino)** incollando il link della copia appena creata: deve dire *tutto quadra*. Ripeti la prova ogni 3 mesi.

### 2.6 Codici di primo accesso e link per i telefoni
1. **Tata Handmade › 2. Codice di accesso per Natascia** e **3. Codice di accesso per Daniele**: annota i due codici (valgono 48 ore, una volta sola). Daniele il suo lo riceve da te a voce o per messaggio.
2. **Tata Handmade › 4. Link per i telefoni**: copia il link lungo e mandalo a Daniele (e a te stessa).
   Se l'app non è su `https://danieleminuto.github.io/tatahandmadecreations/`, prima vai in Apps Script › *Impostazioni progetto › Proprietà script* e aggiungi `INDIRIZZO_APP` con l'indirizzo giusto.

---

## 3. Installare l'app sul telefono

Apri il **link per i telefoni** sul telefono. L'app ricorda il collegamento. Se lo chiede, incolla l'indirizzo che inizia con `https://script.google.com/`.

**Daniele – iPhone (Safari)**
1. Apri il link con **Safari** (non con altre app).
2. Tocca **Condividi** (quadrato con la freccia) › **Aggiungi alla schermata Home** › **Aggiungi**.
3. Apri l'app **dall'icona** nella Home. Se chiede il collegamento, incollalo (su iPhone l'icona ha una memoria separata da Safari).

**Natascia – Android (Chrome)**
1. Apri il link con **Chrome**.
2. Menu **⋮ › Installa app** (o *Aggiungi a schermata Home*).
3. Apri l'app dall'icona.

**Primo accesso**: scegli il tuo nome › **Primo accesso o password dimenticata?** › scrivi il codice › scegli una password di almeno 8 caratteri.

La prima volta serve la rete. Poi le vendite funzionano anche senza.

---

## Uso quotidiano, in breve

- **Vendi** (Natascia): tocca i prodotti, apri il carrello, scegli sconto e pagamento, **Conferma vendita**. Senza rete la vendita resta sul telefono (in alto si vede *Offline · 1*) e parte da sola quando la rete torna.
- **Prodotti**: *Materiali* (acquisti e rimanenze), *Produzione* (pezzi fatti), *+ Nuovo prodotto* (Oggetto → Costi → Prezzo).
- **Conti**: Natascia vede prima i suoi guadagni (mese, mese scorso, da sempre) e con **Quanto devo a Daniele** il saldo e i versamenti; Daniele vede il saldo e gli abbuoni. Da lì anche spese, mercatini, resoconti ed esportazione per Excel.
- **Prima di uscire o cambiare telefono** controlla che non ci siano vendite in attesa: quelle esistono solo sul telefono finché non vengono inviate.

## Se qualcosa non va

| Problema | Cosa fare |
|---|---|
| Al primo accesso "Il server di Google non ha accettato la richiesta" (o "non con i dati dell'app"), con internet funzionante | Quasi sempre è il collegamento. Apps Script › **Esegui il deployment › Gestisci deployment**: *Chi ha accesso* deve essere **Chiunque** (non "Chiunque con un account Google") e l'**URL app web** deve finire con `/exec` (quello con `/dev` è solo di prova). Prova: apri quell'URL in una finestra in incognito; deve comparire *il collegamento funziona*. Se chiede di accedere a Google, l'accesso è sbagliato. Se hai modificato il codice, crea una **Nuova versione** del deployment. Poi nell'app tocca **Cambia collegamento** e incolla l'URL giusto, oppure rigenera il link con il menu **4. Link per i telefoni**. |
| Password dimenticata | Natascia genera un nuovo codice dal menu del Foglio; il vecchio accesso smette subito di funzionare su tutti i telefoni. |
| Una vendita è "Da verificare" | Due telefoni hanno venduto lo stesso pezzo, o mancava in magazzino. Storico › la vendita › **Risolvi**: assegnala ai pezzi disponibili (vedi prima costi e quote) oppure annullala con un motivo. L'incasso non si perde. |
| "Serve la connessione" | Prodotti, materiali, resi e conti si registrano solo online. Riprova: la stessa operazione non viene mai registrata due volte. |
| Controllare i dati | Menu del Foglio › **Verifica integrità dei dati**. |
| Tornare a un backup | Menu del Foglio › **Ripristina da un backup…** (prima fa da solo una copia dello stato attuale). |
| Il telefono si è perso | Natascia genera un nuovo codice per quella persona: il telefono perso viene scollegato. |
