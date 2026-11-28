# Flusso di lavoro GitHub e checklist

**Bar 5Joint · Gruppo 6**

## Ruoli e attività

La tabella riporta le prime pull request dell’esercitazione. Il catalogo attuale è il listino del bar conservato nei tre file di `src/menu/`.

| Branch | Modifica | Revisione prevista |
| --- | --- | --- |
| `menu/panini` | Mozzarella e pomodoro, Salame e provola | Violi |
| `menu/merende` | Muffin alla vaniglia, Focaccina | Violi |
| `menu/bevande` | Succo alla pesca, Tè al limone | Un compagno diverso dall’autore |

Calareso segue i panini, Valerini le merende e Violi le bevande e il coordinamento. È una ripartizione proposta in base ai tre componenti indicati dal PDF del gruppo.

## Procedura per i contributi del gruppo

1. Scaricare il progetto con GitHub Desktop o Git. Aggiornare `main` prima di creare un nuovo branch.
2. Modificare il file JSON della propria categoria. Verificare ID, nome, descrizione e prezzo in centesimi. Avviare `npm test` e controllare il menù con `npm start`.
3. Fare commit, pubblicare il branch e aprire una pull request verso `main`. Scrivere prodotti aggiunti e controlli effettuati.
4. Il referente legge **Files changed** e controlla i test. Quando il referente ha proposto la modifica, un altro componente la rivede.
5. Se due modifiche toccano la stessa parte di un file, aggiornare il branch da `main`, risolvere il conflitto mantenendo le modifiche concordate, rieseguire i test e pubblicare il commit di risoluzione.
6. Completare la revisione su GitHub e fare il merge. Gli altri aggiornano il proprio `main`.

## Materiale di consegna

- Repository [PippoLordo/Bar-5Joint](https://github.com/PippoLordo/Bar-5Joint), con codice, menù e istruzioni di avvio.
- Branch e pull request per le tre categorie, con test automatici.
- [Presentazione Insights](GitHub-Insights-Bar-5Joint.pptx) da condividere con i membri del gruppo.
- [Analisi di Access e Security](SETTINGS.md) per un progetto riservato.
- [Guida all’uso](GUIDA.md) per ordinare e gestire il banco.

Le modifiche preparate con assistenza riportano la loro provenienza nelle pull request. La verifica tecnica del software e la revisione indipendente fra componenti sono attività distinte.
