# Guida all’uso di Bar 5Joint

## Avvio sul proprio computer

Installa Node.js 24 o successivo, apri la cartella di Bar 5Joint nel terminale e lancia `npm start`. Lascia il terminale aperto durante l’uso. Nel browser apri `http://localhost:3000` per il menù e `http://localhost:3000/banco` per la gestione. Se non hai configurato una password, nel terminale compare una password valida fino al riavvio.

## Per chi ordina

1. Scegli dal menù tra Panini, Merende, Bevande e Speciali e premi **Aggiungi**. Puoi variare le quantità nel carrello.
2. Premi **Prenota l’ordine**. Aspetta che compaia il numero, per esempio **#0001**.
3. Controlla lo stato in **Il tuo ordine**. Da quel browser puoi riaprire la pagina e selezionare gli eventuali ordini precedenti.
4. Quando lo stato diventa **Pronto**, mostra il numero al banco per ritirare l’ordine. Il pagamento si fa a Vitty o al Presidente.

Se la connessione cade durante l’invio, usa **Riprova lo stesso ordine**. Il server riconosce la prenotazione precedente se l’aveva già salvata.

## Per chi lavora al banco

1. Apri **Banco** e accedi con la password.
2. Leggi quantità, prodotti e totale di ogni ordine nella coda. Usa **Inizia preparazione**, **Segna come pronto** e infine **Conferma ritiro**.
3. In **Disponibilità** segna un prodotto come esaurito oppure rimettilo in vendita.
4. Usa **Sospendi prenotazioni** per fermare gli ordini nuovi mentre continui a gestire quelli in coda.
5. Premi **Esci** se il dispositivo è condiviso.

## Due dispositivi sulla stessa rete

Esegui il programma su un computer del banco. Se la rete locale è affidabile, puoi far ascoltare il programma su tutte le interfacce invece della sola interfaccia locale.

| Sistema | Comando nel terminale |
| --- | --- |
| Windows PowerShell | `$env:BAR_HOST="0.0.0.0"` e poi `npm start` |
| macOS o Linux | `BAR_HOST=0.0.0.0 npm start` |

Dal telefono collegato allo stesso Wi-Fi apri `http://IP-DEL-COMPUTER:3000`, sostituendo **IP-DEL-COMPUTER** con l’indirizzo IPv4 del computer del banco. Il personale apre lo stesso indirizzo con `/banco` alla fine. Il computer deve rimanere acceso. Su una rete con isolamento tra dispositivi serve una rete che consenta il collegamento.

## Configurazione e dati

| Impostazione | Valore predefinito e uso |
| --- | --- |
| `BAR_PASSWORD` | Senza impostazione il server genera una password temporanea. Per una password fissa imposta da 12 a 128 caratteri. |
| `BAR_HOST` | `127.0.0.1` per l’accesso sul computer che esegue il programma. |
| `PORT` | `3000`. |
| `BAR_DB` | `data/bar.sqlite`. Usa un percorso su disco persistente. |
| `BAR_SECURE_COOKIE` | Imposta `1` quando l’accesso pubblico passa per HTTPS. |
| `BAR_TRUST_PROXY` | Imposta `1` solo con un reverse proxy fidato che controlla l’ultimo indirizzo in `X-Forwarded-For` e blocca l’accesso diretto al processo Node. |

Per l’accesso dall’esterno serve un host che esegua Node, con disco persistente e HTTPS. Usa una sola istanza del processo. Il repository GitHub ospita i sorgenti del progetto. I dati degli ordini e la password restano nell’ambiente che esegue il programma.

Il menù del banco contiene 6 panini, 8 merende, 3 bevande e 3 speciali. Per aggiornare i prezzi e le descrizioni, modifica i file in `src/menu/`. Ogni prezzo usa centesimi interi, per esempio `150` indica €1,50. Ogni prodotto ha un ID univoco. Riavvia dopo aver modificato i file. Gli ordini registrati conservano prezzi e nomi validi al momento della prenotazione.

Per eseguire una copia coerente del database, arresta il programma prima di copiare la cartella `data/`. Gli ordini non richiedono nome, classe o account personale.

I prezzi di riferimento degli Speciali sono quelli della versione standard di [GTA VI per PS5](https://store.playstation.com/it-it/product/EP1004-PPSA01547_00-GTAVISTANDARD001) e della [PS5 con lettore disco](https://blog.it.playstation.com/?p=130139). Le immagini dei due prodotti provengono dalle rispettive pagine PlayStation.
