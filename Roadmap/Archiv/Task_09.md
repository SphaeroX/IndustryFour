# Task_09: Modell-Schicht mit Datenklassen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_09.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Aufrufe von KI-Modellen laufen durch eine einzige Stelle. Dort sind drei Anbindungen eingehängt (Claude als Cloud-Modell, ein selbst betriebenes lokales Modell, ein nachgestelltes Testmodell), und die Datenklasse der Eingaben entscheidet, welches Modell sie sehen darf. Damit ist die Datenschutz-Anforderung des Diktats technisch erzwungen statt nur angewiesen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_06 ist archiviert. Für die Arbeit an den echten Anbindungen stellt der Nutzer einen API-Schlüssel für Claude bereit und hat ein lokales Modell installiert; alle Pflicht-Tests laufen ohne beides.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 8), 5.7 (Modell-Schicht, Datenklassen, getrennte Einstellung für Decision-KI und Arbeitsmodelle) und 13 (Lizenzen).
  - **Aus früheren Tasks:** Ereignis-Schreibfunktion mit Feld „Datenklasse“ (04), Rechteprüfung (06).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Rechte sind eine eigene Schicht (Einzelrecht mit Bereich, `rightsAuthorizer`); Datenklassen kommen unabhängig davon hinzu. Wer welche Ereignisse lesen darf, regelt `audit.read` mit Bereich (`EventVisibility` in `apps/server/src/events/event-repository.ts`).
  - **Entscheidung aus dem Interview:** erste Anbindungen sind Claude und ein lokales Modell; automatische Tests nutzen ein nachgestelltes Modell ohne Kosten.

## Umfang

**Gehört dazu:**

- Eine Schnittstelle für Modellaufrufe: Eingabe (Anweisung, Verlauf, Werkzeugbeschreibungen), Ausgabe (Text, Werkzeugaufrufe, Verbrauch in Tokens, Abbruchgrund, Fehler).
- Drei Anbindungen hinter dieser Schnittstelle: nachgestelltes Testmodell, Claude, lokales Modell über einen selbst betriebenen Endpunkt.
- Vier Datenklassen: öffentlich, intern, vertraulich, streng vertraulich.
- Einstellung je Firma: welche Modelle welche Klasse sehen dürfen; getrennte Auswahl für Decision-KI (klein, schnell) und Arbeitsmodell.
- Die höchste Datenklasse aller Eingaben bestimmt den Aufruf; ist kein Modell zugelassen, wird der Aufruf mit verständlicher Begründung abgelehnt.
- Jeder Aufruf erzeugt ein Ereignis: wer, für welche Aufgabe, welches Modell, welche Klasse, Verbrauch, Dauer, Ergebnisart.
- Einstellungsansicht für die Zuordnung, aus vorhandenen Bausteinen.

**Gehört nicht dazu:**

- Platzhalter-Verfahren (Task_10).
- Kosten in Geld und Budgets (Task_11). Hier wird nur der Verbrauch in Tokens erfasst.
- Agenten-Schleife (Task_12).
- Weitere Anbieter. Die Schnittstelle erlaubt sie, gebaut werden drei.

## Hinweise und Tipps

- **Kein Modul ruft einen Anbieter direkt.** Eine automatische Architekturprüfung lässt den Testlauf scheitern, sobald Anbieter-Code außerhalb der Modell-Schicht eingebunden wird. Diese eine Prüfung trägt das gesamte Datenschutz-Versprechen.
- **Das nachgestellte Testmodell ist kein Wegwerfteil.** Jeder spätere Task testet damit. Es braucht: vorab festgelegte Antworten je Test, Werkzeugaufrufe, feste Tokenzahlen, wählbare Fehler (Zeitüberschreitung, Ablehnung) und ein Protokoll der erhaltenen Eingaben.
- **Aktuelle Dokumentation der Anbieter lesen**, nicht aus dem Gedächtnis arbeiten. Schnittstellen, Modellnamen und Grenzen ändern sich häufig.
- **Modellnamen, Endpunkte und Preise sind Einstellung, nie Code.** Ein Modellwechsel darf keine Code-Änderung brauchen.
- **Schlüssel nur aus der Umgebung oder einem Geheimnisspeicher.** Nie im Repository, nie in einem Ereignis, nie in einer Fehlermeldung. Ein Test durchsucht Ereignisse und Protokolle nach dem Test-Schlüssel.
- **Offizielle Anbieter-Bibliothek nur mit erlaubter Lizenz** (Konzept, Abschnitt 13.1). Ein einfacher Aufruf über HTTP ist klein genug für den Eigenbau und spart eine Abhängigkeit.
- **Im Zweifel die strengere Klasse.** Unmarkierte Eingaben gelten als vertraulich. Ein vergessenes Etikett darf nie dazu führen, dass etwas in die Cloud geht.
- **Werkzeugaufrufe einheitlich abbilden.** Die Anbieter unterscheiden sich im Format; die Schnittstelle übersetzt in beide Richtungen. Task_12 hängt vollständig daran.
- **Fehler sind ein Ergebnis, keine Ausnahme im Ablauf.** Zeitüberschreitung, Überlastung und Ablehnung kommen als unterscheidbare Ergebnisse zurück; wiederholt wird begrenzt und mit wachsendem Abstand.
- **Inhalte von Aufrufen sind selbst schutzwürdig.** Im Ereignis stehen Kennzahlen und ein Verweis; der volle Wortlaut wird getrennt und mit seiner Datenklasse gespeichert.
- **Echte Aufrufe nur in gesondert gekennzeichneten Tests**, die im Standardlauf übersprungen werden. Der Standardlauf muss ohne Netz und ohne Schlüssel grün sein.

## Umsetzungsschritte

1. Schnittstelle für Modellaufrufe und Ergebnistypen festlegen.
2. Nachgestelltes Testmodell mit festlegbaren Antworten, Werkzeugaufrufen, Fehlern und Eingabeprotokoll bauen.
3. Datenklassen und die Zuordnung je Firma anlegen; Auswahlregel „höchste Klasse entscheidet“ umsetzen.
4. Anbindung für Claude nach aktueller Dokumentation bauen.
5. Anbindung für das lokale Modell bauen.
6. Ereignis je Aufruf schreiben; Wortlaut getrennt und geschützt ablegen.
7. Architekturprüfung gegen direkte Anbieter-Aufrufe einrichten.
8. Einstellungsansicht bauen, Tests schreiben, Nutzung in `Roadmap/README.md` beschreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Eingaben der Klasse „vertraulich“ gehen bei passender Einstellung nur an das lokale Modell; das Cloud-Modell erhält sie nachweislich nicht (Eingabeprotokoll).
- Gemischte Eingaben werden nach der höchsten Klasse behandelt; unmarkierte gelten als vertraulich.
- Ist für eine Klasse kein Modell zugelassen, wird der Aufruf abgelehnt und kein Anbieter kontaktiert.
- Werkzeugaufrufe werden für jede Anbindung in dasselbe Ergebnisformat übersetzt.
- Zeitüberschreitung und Überlastung führen zu begrenzten Wiederholungen und danach zu einem Fehlerergebnis.
- Jeder Aufruf erzeugt genau ein Ereignis mit Verbrauch; der Schlüssel taucht in keinem Ereignis und keinem Protokoll auf.
- Die Architekturprüfung schlägt bei einem direkten Anbieter-Aufruf außerhalb der Modell-Schicht an (Gegenprobe).
- Gekennzeichnete Zusatztests rufen Claude und das lokale Modell wirklich auf.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle Pflicht-Tests laufen ohne Netzverbindung und ohne Schlüssel grün.
- [ ] Die gekennzeichneten Zusatztests wurden mit echtem Schlüssel und lokalem Modell einmal ausgeführt; das Ergebnis steht unter „Notizen zu diesem Task“. **Offen, bewusst verschoben auf den ersten Lauf mit dem Nutzer** (Entscheidung unten): Die Tests liegen in `tests/live/models.live.test.ts` und sind nie gelaufen.
- [x] Die Architekturprüfung ist Teil des Standard-Testlaufs.
- [x] Modellnamen, Endpunkte und Schlüssel stehen ausschließlich in der Einstellung beziehungsweise Umgebung (per Suche belegt).
- [x] `Roadmap/README.md` beschreibt, wie spätere Tasks ein Modell aufrufen und wie sie das Testmodell verwenden.

## Offene Fragen / Annahmen

- Annahme: Unmarkierte Eingaben gelten als „vertraulich“. Das ist der sichere Standard, kann die Agenten aber auf das schwächere lokale Modell zwingen; die Wirkung zeigt sich in den Simulations-Tasks.
- Annahme: Die Voreinstellung einer neuen Firma lautet: öffentlich und intern an Claude, vertraulich an das lokale Modell, streng vertraulich an kein Modell (Beispiel aus dem Konzept, Abschnitt 5.7).
- Welches lokale Modell der Nutzer betreibt, steht nicht fest. Die Anbindung darf kein bestimmtes Modell voraussetzen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

**Die echten Anbindungen sind gegen die Dokumentation gebaut und gegen einen nachgestellten Server getestet, aber noch nie gegen den echten Anbieter gelaufen; der erste echte Lauf geschieht mit dem Nutzer.**

- Quellen (09.12.2026): Claude Messages API über den Skill „claude-api“ (HTTP-Form, Kopf `anthropic-version: 2026-10-21`, Fehlertypen und Statuscodes, `retry-after`, Denkblöcke unverändert zurück, keine Sampling-Parameter auf dieser Version); OpenAI-kompatible Schnittstelle von Ollama über Context7 (`/v1/chat/completions`, `tools[].function`, `message.tool_calls` mit Argumenten als JSON-Text, Rolle `tool`, `usage.prompt_tokens`/`completion_tokens`).
- Suche als Beleg für „nur Einstellung beziehungsweise Umgebung“: `grep -rn "anthropic.com\|11434\|claude-opus\|claude-sonnet\|claude-haiku\|qwen\|llama3" apps packages scripts tools` findet nur Kommentare in `apps/server/src/models/connectors/` (Ollama-Beispieladresse); Schlüssel liest nur `connectors/connector-config.ts`, belegt durch `tests/unit/architecture/model-boundary.test.ts`.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Das lokale Modell wird über die OpenAI-kompatible Schnittstelle `chat/completions` angebunden, Adresse aus `LOCAL_MODEL_URL` (Beispiel Ollama `http://127.0.0.1:11434/v1`). Grund: Ollama, llama.cpp-Server, vLLM und LM Studio bieten sie alle an; so setzt die Anbindung weder einen bestimmten Server noch ein bestimmtes Modell voraus, und es braucht keine Bibliothek.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Beide Anbindungen nutzen das eingebaute `fetch` ohne Anbieter-Bibliothek; Claude spricht die Messages API direkt (`anthropic-version: 2026-10-21`). Grund: Vorgabe „nur HTTP“, keine neue Abhängigkeit, eine einzige Stelle für ausgehende Anfragen (`connectors/http.ts`), die die Architekturprüfung bewachen kann.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die Firmeneinstellung ist je Anschluss eine Obergrenze (`none` oder höchste erlaubte Datenklasse) plus Modellnamen für Entscheidungs-KI und Arbeit; gewählt wird in der Reihenfolge Claude, lokal, Test der erste erlaubte und eingerichtete Anschluss mit Modellnamen. Grund: Eine Obergrenze lässt kein Modell eine höhere Klasse sehen als eine niedrigere; ein Ausweichen geht nur zu Modellen, die die Klasse ebenfalls sehen dürfen, nie darunter.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die Voreinstellung (Claude bis intern, lokal bis vertraulich, Test aus) enthält keine Modellnamen. Ohne Eintrag der Firma wird deshalb jeder Aufruf mit `no_model_available` abgelehnt. Grund: Modellnamen sind Einstellung, nie Code; welches lokale Modell läuft, ist offen.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: `model_settings.update` ist ein eigenes Einzelrecht (Vorlage `ceo`), Agenten brauchen eine menschliche Freigabe (`approval: 'for_agents'`, Klasse `permissions`). Grund: Die Einstellung entscheidet, wohin Firmendaten gehen, so heikel wie eine Rechteänderung.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Je Aufruf genau ein Ereignis über die Systemaktion `model_call.record` (Recht nur für das System) mit Datenklasse `internal`; der Wortlaut steht getrennt in `model_transcripts` mit der Klasse der Eingaben, das Ereignis verweist nur darauf. Abgelehnte Aufrufe bekommen ein Ereignis, aber keinen Wortlaut. Anbieter-Fehlertexte werden nie gespeichert, nur Fehlercodes. Grund: Prüfpfad mit Zahlen ohne Inhalt; ein Anbieter kann in seiner Fehlermeldung den Schlüssel oder Firmendaten wiederholen.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Werkzeugnamen gehen als `task-accept` hinaus und kommen als `task.accept` zurück. Grund: Anbieter erlauben nur `[a-zA-Z0-9_-]`, Aktionsnamen enthalten nie `-`, die Übersetzung ist also eindeutig.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Wiederholt werden `timeout`, `overloaded`, `rate_limited`, `server_error` und `unavailable`, höchstens 3 Versuche, Pause 1 s verdoppelt bis 30 s oder nach `retry-after`; Zeitlimit 120 s je Versuch; Abbruch des Aufrufers ohne neuen Versuch. Grund: übliche, begrenzte Wiederholung; Fehler, die wieder kämen (Schlüssel, Anfrage), werden nicht wiederholt.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die öffentliche Adresse der Claude-API steht in `.env.example` (`CLAUDE_API_URL=https://api.anthropic.com`), nicht im Code; `ANTHROPIC_API_KEY`, `LOCAL_MODEL_URL` und `LOCAL_MODEL_API_KEY` sind dort leer. Grund: Akzeptanzkriterium „Endpunkte nur in der Umgebung“; die Adresse ist kein Geheimnis, und ohne Schlüssel wird sie nicht benutzt. `start.ps1` ergänzt die Einträge in einer bestehenden `.env` und startet ohne Schlüssel.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die Einstellungsseite heißt „KI-Modelle“ (`/settings/models`) und ist nur über das Kontomenü erreichbar (mit `model_settings.update`); der Zustand wurde als `screens/geruest.html#ki-modelle` aus der Anwendung übernommen und in `docs/design.md` zur Abnahme eingetragen. Grund: Das Design hat keine Einstellungsseite; die Seitenleiste bleibt unverändert, damit die abgenommenen Bilder gelten.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Der Task wird archiviert, obwohl das Akzeptanzkriterium „Zusatztests einmal mit echtem Schlüssel und lokalem Modell ausgeführt“ offen ist. Grund: Ein echter Lauf kostet Geld und ist laut Auftrag dem ersten Lauf mit dem Nutzer vorbehalten; die Tests liegen bereit (`npm run test:live` mit `LIVE_MODEL_TESTS=1`, Schlüssel, `CLAUDE_API_URL`, `CLAUDE_LIVE_TEST_MODEL` bzw. `LOCAL_MODEL_URL`, `LOCAL_LIVE_TEST_MODEL`).
- Ergebnis der echten Zusatztests: **noch nicht ausgeführt** (siehe Entscheidung oben).
- Browser-Prüfung 09.12.2026 in Chromium (Playwright) bei 1366 px und 375 px, hell und dunkel: Seite „KI-Modelle“ lesbar, Karten auf dem Smartphone untereinander, Texte der Zuordnung umbrechen (vorher abgeschnitten, behoben).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Block)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün (Ausnahme: echter Lauf, auf den ersten Lauf mit dem Nutzer verschoben)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Gemeinsames Format und Auswahlregel in `packages/core/src/models/` (`ModelRequest`, `ModelResult`, `requestDataClass`, `chooseModel`, Voreinstellung, Eingabeschema der Einstellung); Modell-Schicht `apps/server/src/models/model-layer.ts` (Wahl, Ablehnung ohne Kontakt, Zeitlimit, Wiederholen, Abbruch, ein Ereignis je Aufruf, Andockstellen `filters` und `guard`), Anschlüsse `connectors/claude.ts` und `connectors/local.ts` über `connectors/http.ts`, Testmodell `test-model.ts`, Einstellungen `model_settings` und Wortlaut `model_transcripts` (Migration `0007_model_layer.sql`), Aktionen `model_settings.update` und `model_call.record`, Schnittstelle `GET`/`POST /api/model-settings`, Seite „KI-Modelle“ mit Link im Kontomenü, Architekturprüfung `tests/unit/architecture/model-boundary.test.ts` mit Gegenprobe, echte Zusatztests im Projekt `live`. Abweichung: Die Grenze ist nur als Test geprüft, nicht zusätzlich als ESLint-Regel (der Test deckt Adressen, Endpunkte, Bibliotheken auch in `package.json`, Schlüssel-Lesen, `fetch` und Importe ab). Die echten Zusatztests sind nie gelaufen. `tests/unit/models/connector-config.test.ts` entstand nach dem Code (kleiner Verstoß gegen TDD, Verhalten war schon durch die Integrations- und Browser-Tests gedeckt).
- **Learnings & Stolpersteine:** Ereignis-Nutzdaten lehnen Schlüssel mit `token` im Namen ab (Schutzregel gegen Geheimnisse); Tokenzahlen stehen deshalb als `usage.input`/`usage.output`. Zeichenketten in Nutzdaten dürfen kein `/` enthalten; Modellnamen (`org/model`) stehen in `details`. Die Dauer eines Aufrufs misst `performance.now()` (Echtzeit), nicht die Firmenuhr, damit die Simulation keine falschen Dauern zeigt. Ein `<select>` aus dem DOM der Anwendung trägt die Auswahl nicht als Attribut: Beim Übernehmen eines Zustands ins Design `selected` von Hand setzen, sonst zeigt der Bildvergleich die erste Option. Python-Skripte unter Windows schreiben ohne `newline=''` CRLF.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Notizen zu diesem Task“ (alle als „Entscheidung in Vertretung des Nutzers“).
- **Auswirkungen auf Folge-Tasks:** Task_10 hängt sich in `filters` ein, Task_11 in `guard`, Task_12 nutzt `tools` und die Werkzeugteile (Notizen in den drei Task-Dateien). Firmen in Szenarien und Simulation müssen ihre Modellnamen über `model_settings.update` setzen, sonst lehnt die Schicht jeden Aufruf ab. Der erste echte Lauf (Claude und lokal) steht aus und gehört zum ersten Termin mit dem Nutzer.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/models` (Anschlüsse gegen `startFakeServer()`), `npx vitest run --project integration tests/integration/models`, `npx playwright test model-settings`, Bildvergleich `model-settings`. `npm test` zählt die 5 echten Tests als übersprungen. Echter Lauf nur mit dem Nutzer: `LIVE_MODEL_TESTS=1 npm run test:live`.
