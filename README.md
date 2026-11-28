# Bar 5Joint

Web app del **gruppo 6** per prenotare la merenda e ritirarla al banco. Chi ordina riceve un numero e vede quando l’ordine è pronto. Il banco può gestire la coda, i prodotti esauriti e l’apertura delle prenotazioni. Il pagamento avviene al ritiro.

## Avvio

1. Installa **Node.js 24** o successivo.
2. Scarica o clona il progetto e apri un terminale nella sua cartella.
3. Esegui `npm start`. Non ci sono pacchetti da scaricare.
4. Apri [il menù](http://localhost:3000) e [il banco](http://localhost:3000/banco) in due schede. La password temporanea del banco compare nel terminale.

Gli ordini vengono salvati in `data/bar.sqlite`. Puoi chiudere e riaprire il programma senza perdere gli ordini. La password temporanea cambia al riavvio. Consulta la [guida all’uso](docs/GUIDA.md) per usare il bar da più dispositivi, configurare una password e modificare il menù.

## Pubblicazione su Netlify

Il repository include la configurazione per pubblicare il menù e il banco con Netlify Functions e Netlify Blobs. Dopo aver collegato il repository, imposta `BAR_PASSWORD` e avvia un deploy. Consulta la [guida per Netlify](docs/NETLIFY.md) per i valori e la verifica.

## Lavoro di gruppo

Il PDF del gruppo riporta tre componenti. La ripartizione proposta accorpa il coordinamento e lo sviluppo delle bevande.

| Componente | Attività proposta | Branch |
| --- | --- | --- |
| Calareso | Menù dei panini | `menu/panini` |
| Valerini | Menù delle merende | `menu/merende` |
| Violi | Coordinamento, integrazione e menù delle bevande | `menu/bevande` |

Ogni area parte da un prodotto già presente. Nei tre branch si aggiungono due prodotti per categoria. Il flusso di revisione, le responsabilità e la consegna sono descritti in [LAVORO-GITHUB.md](docs/LAVORO-GITHUB.md).

## Consegna e verifiche

- [Guida all’uso](docs/GUIDA.md)
- [Flusso GitHub e checklist](docs/LAVORO-GITHUB.md)
- [Presentazione GitHub Insights](docs/GitHub-Insights-Bar-5Joint.pptx)
- [Analisi di Settings, Access e Security](docs/SETTINGS.md)
- `npm test` avvia i test automatici di integrazione.
