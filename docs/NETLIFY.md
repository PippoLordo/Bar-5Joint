# Pubblicare Bar 5Joint su Netlify

## Configurazione del progetto

1. Importa il repository GitHub **PippoLordo/Bar-5Joint** e seleziona `main` come branch di produzione.
2. Lascia vuota la directory base. Il file `netlify.toml` imposta **public** per le pagine e **netlify/functions** per le API. Lascia vuoto il comando di build.
3. Apri **Project configuration → Environment variables**. Crea `BAR_PASSWORD` con una password che conosce solo chi gestisce il banco, da 12 a 128 caratteri. Se puoi scegliere l’ambito, seleziona **Functions**. Imposta il valore per **Production**. Per provare una Deploy Preview puoi assegnarle una password diversa.
4. Crea anche `CLASS_PASSWORD` per **Production**. Scegli da 12 a 128 caratteri e usa una password diversa da quella della gestione. Gli studenti la inseriscono nel carrello per vedere i destinatari.
5. Crea `CLASS_ROSTER` per **Production**, incollando il contenuto dell’elenco JSON su una riga. Il formato dei nominativi è **Cognome Nome**. Il server ordina l’elenco e lo mostra soltanto dopo aver verificato la password della classe. Chi gestisce gli ordini vede il destinatario accanto all’ordine.
6. Torna in **Deploys** e avvia un nuovo deploy. Controlla che risulti pubblicato.

La pagina principale è il menù. La pagina riservata a chi gestisce gli ordini si apre da **Gestione ordini** nella barra in alto, accanto a **Il tuo ordine**. Il suo indirizzo è `/banco`. Le prenotazioni richiedono entrambe le password e l’elenco della classe. Il menù rimane consultabile durante la configurazione.

## Ordini e verifiche

- Il sito usa **Netlify Blobs**. Le Functions accedono allo spazio del progetto senza credenziali aggiuntive. Gli ordini di produzione restano nello stesso spazio dopo un nuovo deploy. Le anteprime hanno dati separati per deploy.
- Il database SQLite locale appartiene all’installazione sul computer. Il sito online parte con un archivio proprio.
- Dopo il deploy, entra nel banco con la password, prenota da un secondo browser e verifica il passaggio da **Ricevuto** a **Ritirato**. Usa una Deploy Preview con una password dedicata se vuoi tenere la prova fuori dalla coda di produzione.
- Se il menù si apre ma non si carica, apri **Logs & metrics → Functions**, controlla il deploy attivo e verifica la configurazione della variabile. Un nuovo deploy applica le modifiche all’ambiente delle Functions.
- Per il bar scolastico tutte le modifiche a coda e disponibilità usano un aggiornamento condizionale. Il codice riprova se due dispositivi aggiornano lo stesso stato contemporaneamente. Lo storico cresce nell’archivio del progetto. Se il servizio viene esteso ad altri banchi o a volumi più alti, pianifica l’archiviazione o il passaggio a un database relazionale.

Riferimenti Netlify: [Functions](https://docs.netlify.com/build/functions/configuration/), [variabili d’ambiente](https://docs.netlify.com/build/functions/environment-variables/), [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).
