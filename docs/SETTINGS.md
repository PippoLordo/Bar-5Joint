# GitHub Settings · Access e Security

**Bar 5Joint · Gruppo 6**

## Access

Per un futuro progetto riservato crea il repository con visibilità **Private** prima di caricare i file. Nel repository apri **Settings → Access** e trova la gestione dei collaboratori. Invita gli account GitHub della squadra usando gli username esatti. Controlla l’accesso ereditato prima di invitare altre persone.

| Persona o attività | Repository di account personale | Repository di organizzazione |
| --- | --- | --- |
| Responsabile del repository | Proprietario, con accesso alle impostazioni | **Admin** per chi deve amministrare accessi e regole |
| Sviluppatori che pubblicano branch | Collaboratori, con accesso in scrittura | **Write** |
| Docente che consulta il progetto | L’accesso di un collaboratore privato include la scrittura | **Read** |
| Moderazione di segnalazioni e pull request | Il ruolo di collaboratore include capacità più ampie | **Triage** |
| Gestione ordinaria del repository | La gestione di accessi e impostazioni spetta al proprietario per le azioni riservate | **Maintain**, se il ruolo basta per le attività richieste |

Se serve un accesso in sola lettura per il docente, la configurazione proposta è un repository privato di organizzazione. Verifica i permessi effettivi con un account di prova dei ruoli e rimuovi gli accessi al termine del lavoro.

Fonti GitHub Docs: [Account personale](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository) · [Ruoli di organizzazione](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization).

## Regole per `main`

1. Apri **Settings → Branches** o **Rules → Rulesets**, secondo l’interfaccia disponibile.
2. Crea una regola per `main`. Imposta una pull request e un’approvazione indipendente prima del merge.
3. Aggiungi il controllo di integrazione dopo aver eseguito almeno una volta il workflow. Impedisci force push e cancellazione del branch. Consenti eccezioni solo a chi ne ha bisogno.
4. Prova il flusso con un branch di test. Se il piano non supporta le regole sul repository privato, concorda la revisione nelle pull request e verifica manualmente ogni merge.

La protezione dei branch su repository privati dipende dal piano. Su un account personale la regola di processo «un referente fa il merge» va distinta dai permessi tecnici concessi dal repository.

Fonte GitHub Docs: [Branch protetti](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Security

| Controllo | Azione |
| --- | --- |
| Credenziali del banco | Imposta `BAR_PASSWORD` nell’ambiente del server. Per una futura CI o distribuzione usa i segreti del servizio soltanto dove servono. |
| File locali | Conserva database e file `.env` fuori da Git. Il progetto li esclude con `.gitignore`. |
| Dependabot | Attiva gli avvisi se disponibili. Il progetto usa i moduli standard di Node, con un workflow Actions. Controlla anche le versioni delle azioni e del runtime. |
| Secret scanning e push protection | Controlla in Settings la disponibilità per visibilità e piano. In caso di esposizione, ruota la credenziale e verifica lo storico. |
| Accessi al termine del progetto | Rivedi collaboratori e token. Le copie locali già scaricate restano sui dispositivi di chi le possiede. |

Fonte GitHub Docs: [Impostazioni di sicurezza e analisi](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-security-and-analysis-settings-for-your-repository).
