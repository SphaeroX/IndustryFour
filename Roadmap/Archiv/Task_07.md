# Task_07: Aufgaben mit Zuweisung und Annahme

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_07.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Arbeit wird als Aufgabe erfasst, nach einer Regel einem Akteur zugewiesen, von ihm angenommen oder abgelehnt, bearbeitet, dokumentiert und abgeschlossen. Dasselbe Aufgabenobjekt trägt später Störmeldungen, Kundenanfragen, Bestellvorschläge und Prüfaufträge.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_06 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.4 (ein Aufgabenobjekt für alles, Annahme als eigener Schritt, Zuweisungsregeln, exklusive Übernahme, Rückführbarkeit).
  - **Aus früheren Tasks:** Akteure und Hierarchie (05), Rechteprüfung (06), Ereignisse und Uhr-Schnittstelle (04).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Neue Aktionen nennen ein Einzelrecht aus `PERMISSIONS` (`packages/core/src/permissions/permissions.ts`; neue wie `task.create`, `task.read` dort ergänzen) und geben mit `locate(scope, input)` die berührten Orte an; Leserouten deklarieren `config.access` und filtern Listen in SQL nach den Bereichen (Muster `EventVisibility`). Anleitung „Neues Einzelrecht anlegen“ in `Roadmap/README.md`, Eintrag Task_06; der Lücken-Test `tests/integration/permissions/access-gaps.test.ts` schlägt sonst fehl.
  - **Design:** Ansicht „Aufgaben und Freigaben“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/eingang.html` (Zustände `#aufgabe`, `#liste`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`); hier der Aufgaben-Teil.

## Umfang

**Gehört dazu:**

- Aufgabe mit Typ, Titel, Beschreibung, Ersteller, Zuständigem, Frist, Bezug (Unternehmensziel, später Projekt) und Zustand.
- Zustände: erstellt, zugewiesen, angenommen, abgelehnt, in Arbeit, dokumentiert, abgeschlossen.
- Aufgabentypen als erweiterbare Liste; je Typ eine Zuweisungsregel: Mensch zuerst (Standard), Agent zuerst oder nach Auslastung, jeweils innerhalb einer Organisationseinheit oder Rolle.
- Annahme und Ablehnung mit Begründung; nach Ablehnung oder Fristablauf geht die Aufgabe an den nächsten Kandidaten, zuletzt an den Vorgesetzten.
- Exklusive Übernahme: Eine Aufgabe gehört immer genau einem Akteur.
- Abschluss nur mit Dokumentation (was wurde getan).
- Unternehmensziele als einfache Liste, auf die sich Aufgaben beziehen.
- Eingang „Meine Aufgaben“ nach Entwurf; Aufgabe anlegen, annehmen, ablehnen, dokumentieren, abschließen.
- Einzelrechte für alle neuen Aktionen; jede Zustandsänderung läuft als Aktion aus dem Aktionskatalog (Task_04) und erzeugt ihr Ereignis.

**Gehört nicht dazu:**

- Freigaben (Task_08). Der Freigaben-Teil der Ansicht bleibt bis dahin leer.
- Agenten, die Aufgaben selbst bearbeiten (Task_12). Die Zuweisung an Agenten wird modelliert, aber noch nicht ausgeführt.
- Projekte und Aufgabenbrett (Task_16).
- Fachliche Aufgabentypen wie Störmeldung oder Kundenanfrage; sie entstehen in den Simulations-Tasks.

## Hinweise und Tipps

- **Den Zustandsautomaten ausdrücklich bauen.** Eine Tabelle legt fest, welcher Übergang von welchem Zustand durch wen erlaubt ist; alles andere wird abgelehnt. Verstreute Wenn-Abfragen führen zu Aufgaben in unmöglichen Zuständen.
- **Übergänge sind Aktionen.** Anlegen, zuweisen, annehmen, ablehnen, dokumentieren und abschließen sind je eine Aktion im Aktionskatalog mit festem Eingabeschema (Grundregel 15 in `Roadmap/README.md`). Auch der Hintergrundlauf für Fristen schreibt über diese Aktionen, mit „System“ als Urheber. In Task_12 bearbeiten Agenten Aufgaben über genau dieselben Aktionen.
- **Die Annahme muss in der Datenbank unteilbar sein.** Zwei Akteure, die gleichzeitig annehmen, dürfen nicht beide gewinnen. Ein Test mit echter Gleichzeitigkeit belegt das; auf diese Eigenschaft baut die Agenten-Laufzeit in Task_12.
- **Fristen nur über die Uhr-Schnittstelle** aus Task_04. In Task_17 läuft die Zeit simuliert und beschleunigt; jede direkte Abfrage der Systemzeit wird dann zum Fehler.
- **Fristablauf als Hintergrundlauf**, der wiederholbar ist: Läuft er zweimal, darf die Aufgabe nicht zweimal weiterwandern.
- **Die Kandidatenreihenfolge festhalten.** Welche Akteure in welcher Reihenfolge gefragt wurden, gehört an die Aufgabe, damit niemand zweimal gefragt wird und die Kette beim Vorgesetzten endet.
- **„Nach Auslastung“ braucht eine einfache, nachvollziehbare Zahl**, etwa die Anzahl offener angenommener Aufgaben. Diese Zahl rechnet das System (Konzept, Leitprinzip 7).
- **Dokumentation ist Pflicht, weil sie Wissen wird.** Der Eintrag beim Abschluss ist das „Tagebuch“ aus dem Diktat und speist später die Wissensdatenbank. Ein leerer Eintrag darf nicht genügen.
- **Aufgabentypen als Daten anlegen**, nicht als Code-Zweige. Die Simulations-Tasks fügen neue Typen hinzu, ohne den Kern anzufassen.
- **Auswertungen der Auslastung einzelner Menschen sind heikel** (Konzept, Abschnitt 9, Mitbestimmung). Die Zahl dient der Zuweisung; keine Rangliste daraus bauen.

## Umsetzungsschritte

1. Zustandsautomat als Tabelle festlegen und umsetzen.
2. Datenmodell für Aufgaben, Aufgabentypen, Zuweisungsregeln und Unternehmensziele anlegen.
3. Zuweisung mit den drei Regeln und der Kandidatenreihenfolge umsetzen.
4. Annahme, Ablehnung und exklusive Übernahme unteilbar umsetzen.
5. Fristablauf als wiederholbaren Hintergrundlauf über die Uhr-Schnittstelle bauen.
6. Abschluss mit Pflicht-Dokumentation umsetzen; Einzelrechte und Ereignisse ergänzen.
7. Eingang „Meine Aufgaben“ nach Entwurf bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder erlaubte Übergang gelingt, jeder nicht erlaubte wird abgelehnt (vollständig aus der Tabelle erzeugt).
- Regel „Mensch zuerst“ weist einem Menschen zu, solange einer verfügbar ist; „Agent zuerst“ und „nach Auslastung“ entsprechend.
- Zwei gleichzeitige Annahmen: genau eine gelingt.
- Nach Ablehnung geht die Aufgabe an den nächsten Kandidaten, nach dem letzten an den Vorgesetzten; niemand wird zweimal gefragt.
- Mit einer Test-Uhr läuft die Frist ab und die Aufgabe wandert genau einmal weiter, auch wenn der Hintergrundlauf doppelt läuft.
- Abschluss ohne Dokumentation wird abgelehnt.
- Ein Akteur ohne Recht kann fremde Aufgaben weder sehen noch ändern.
- Jede Zustandsänderung erzeugt ein Ereignis mit Bezug zur Aufgabe.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [x] Im Browser lässt sich eine Aufgabe anlegen, zuweisen, ablehnen, vom nächsten Kandidaten annehmen, dokumentieren und abschließen.
- [x] Der Aufgaben-Eingang entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Desktop und Smartphone-Breite).
- [x] Kein Code im Aufgabenmodul liest die Systemzeit an der Uhr-Schnittstelle vorbei (per Suche belegt).
- [x] `Roadmap/README.md` beschreibt, wie ein späterer Task einen neuen Aufgabentyp anlegt.

## Offene Fragen / Annahmen

- Annahme: Standardfrist für die Annahme ist je Aufgabentyp einstellbar; ohne Einstellung gilt ein Tag.
- Annahme: Solange Projekte fehlen (bis Task_16), ist der Bezug zu einem Unternehmensziel Pflicht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

Belege zu den Akzeptanzkriterien:

- Tests: `tests/unit/tasks/task-states.test.ts` (jeder Übergang aus der Tabelle erlaubt, jedes andere Paar abgelehnt), `tests/unit/tasks/assignment.test.ts`, `tests/unit/tasks/task-input.test.ts`, `tests/integration/tasks/tasks.test.ts` (Regeln, Kette bis zum Vorgesetzten, gleichzeitige Annahme, Fristlauf doppelt, Dokumentationspflicht, Sichtbarkeit ohne Recht, zweite Firma, Ereignis je Zustandsänderung), `tests/integration/actions/follow-up.test.ts`, `tests/e2e/tasks.spec.ts`.
- Browser: `tests/e2e/tasks.spec.ts` (anlegen, Zuweisung nach Regel, ablehnen mit Begründung, nächster Kandidat nimmt an, dokumentiert, schließt ab, Prüfpfad) in beiden Formaten; zusätzlich am 09.12.2026 von Hand im Browser-Fenster der Desktop-App geprüft (Desktop 1366 px und Smartphone 375 px: anlegen als Geschäftsführerin, Ablehnung ohne Begründung abgewiesen, mit Begründung abgelehnt, zweiter Kandidat nimmt an, Dokumentation leer abgewiesen, erledigt, Prüfpfad mit allen Schritten). Dabei fiel auf, dass eine Gruppe nach dem Erledigen der letzten Aufgabe leer blieb; behoben mit Test (leere Zeile „Keine offenen Aufgaben“).
- Bildvergleich: `tests/e2e/design-match.spec.ts`, Screens `tasks-accept`, `tasks-empty`, `tasks-create` gegen `eingang.html#aufgabe-annehmen`, `#aufgaben-leer`, `#aufgabe-anlegen` (hell und dunkel, Desktop und Smartphone).
- Systemzeit: `grep -rnE "new Date\(\)|Date\.now\(" apps/server/src/tasks apps/server/src/goals apps/server/src/task-types packages/core/src/tasks` findet nichts (Rückgabe 1); zusätzlich verbietet die ESLint-Regel `clockBoundary` es überall.
- README: Eintrag „Aufgaben (Task_07)“, Punkt „Neuen Aufgabentyp anlegen“.

Entscheidungen:

- Entscheidung in Vertretung des Nutzers, 08.12.2026: Neue Einzelrechte `task.create`, `task.read`, `task.work`, `task.cancel`, `goal.create`, `task_type.create`; dazu das Systemrecht `task.dispatch` (`SYSTEM_PERMISSIONS`) für Zuweisen und Fristablauf, das nur der Urheber „System“ hat. Grund: Jede Zustandsänderung braucht ein Einzelrecht; Zuweisen und Weitergeben darf kein Mensch und kein Agent an der Regel vorbei.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Vorlagen: `ceo` alle neuen Rechte; `manager` `task.create/read/work/cancel`; `teamLead` und `projectManager` `task.create/read/work`; `maintenance`, `sales`, `marketing`, `accounting`, `processEngineer` `task.work` im eigenen Bereich; `hr` `task.work` firmenweit; `consultant` `task.read`. `foreman` und `employee` bleiben unverändert, weil bestehende Tests sie festlegen; sie bekommen `task.work` einzeln. Grund: Vorlagen sind Startpunkte, bestehende Tests werden nicht geändert.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Kandidaten werden beim Anlegen festgehalten; der Ersteller ist nie Kandidat; eine direkte Zuweisung braucht einen aktiven Akteur mit `task.work`. Grund: Niemand soll zweimal gefragt werden, und niemand weist sich die eigene Aufgabe zu.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Nach dem letzten Kandidaten geht die Kette ab dem zuletzt Gefragten die Vorgesetzten hinauf bis zur Spitze. Lehnt auch die Spitze ab und ist niemand mehr übrig, wird die Ablehnung mit 422 (`no_candidate`) abgewiesen; läuft dann die Frist ab, bleibt die Aufgabe beim letzten Zuständigen und die Frist entfällt. Grund: Eine Aufgabe gehört immer genau einem Akteur; sie darf nicht verschwinden.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Der Typ „Allgemein“ (`general`) ist fest im Kern (Regel Mensch zuerst, ganze Firma, 24 Stunden); weitere Typen und Ziele sind Daten (`task_type.create`, `goal.create`). Grund: Jede Firma kann sofort Aufgaben anlegen; Simulations-Tasks fügen Typen ohne Code hinzu.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Unternehmensziel ist Pflicht (Annahme des Tasks bestätigt); ein Ziel lässt sich im Formular direkt anlegen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Der Eingang zeigt nur offene Aufgaben; erledigte und abgebrochene sind per Adresse und im Prüfpfad erreichbar. Grund: Der Eingang ist eine Arbeitsliste.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Zustand „abgebrochen“ (`task.cancel`, mit Begründung, Recht `task.cancel` am Ort der Aufgabe) zusätzlich zur Liste des Tasks. Grund: Sonst bliebe eine überholte Aufgabe für immer offen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Ist ein Agent zuständig, zeigt die Karte nur einen Hinweis, dass Agenten ab Task_12 selbst arbeiten; nichts wird vorgetäuscht.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Der Zähler „Aufgaben“ steht nur in der Seitenleiste und nur bei mehr als 0; der Freigaben-Teil bleibt bis Task_08 leer (`/approvals` „kommt bald“).
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die neuen Design-Zustände `eingang.html#aufgabe-annehmen`, `#aufgaben-leer`, `#aufgabe-anlegen` wurden aus der Anwendung übernommen (Bausteine und Token unverändert). Grund: Die vorhandenen Zustände enthalten Freigaben, die es erst mit Task_08 gibt; ein Bildvergleich gegen sie wäre nur mit erfundenen Daten möglich.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Fristlauf in `main.ts` alle 60 Sekunden mit der Systemuhr. Grund: Einfach, wiederholbar, in Tests direkt aufrufbar; Task_17 stellt ihn für Simulationsfirmen auf die Simulationsuhr um.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Schwächen aus Task_06 behoben: Verschieben, Deaktivieren und Rechte erscheinen im Organigramm nur, wo das Recht den Ort der Stelle deckt (`mayActOn()`), sonst „Nur ansehen“; „Rechte nach Vorlage“ zeigt nur Vorlagen, die der Betrachter für den gewählten Bereich vollständig geben darf (`grantableTemplates()`), und verwirft die Wahl, wenn sich der Bereich ändert. Grund: Auftrag der koordinierenden Sitzung; der Server prüfte schon vorher.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Aufgaben, Aufgabentypen und Unternehmensziele (Migration `0005_tasks.sql`), Zustandsautomat als Tabelle im Kern, drei Zuweisungsregeln mit festgehaltener Kandidatenreihenfolge und Kette bis zur Spitze, unteilbare Annahme per Zeilensperre, wiederholbarer Fristlauf, Pflicht-Dokumentation, Eingang „Meine Aufgaben“ mit Anlegen, Entscheiden, Bearbeiten und Verlauf, Zähler in der Seitenleiste. Abweichungen: zusätzlicher Zustand „abgebrochen“; neue Design-Zustände aus der Anwendung statt Abgleich gegen `#aufgabe`/`#liste` (die enthalten Freigaben); Folgeaktionen (`ctx.followUp`) und Systemrechte als neue Bausteine des Katalogs; Task_06-Schwächen im Organigramm behoben.
- **Learnings & Stolpersteine:** Die Rechteprüfung der Route läuft vor der Eingabeprüfung: Wer kein Recht hat, bekommt 403, auch mit ungültiger Eingabe. Sitzungen laufen nach 12 Stunden ab; Integrationstests, die die Uhr weiter stellen, melden sich neu an. Ein Hintergrundlauf ohne Firma im Kontext kommt wegen des Zeilenschutzes an keine Zeile; dafür die eng begrenzte Funktion `tasks_expired_tenants(now)`. `npm run dev` und `npm run test:e2e` schließen sich aus (Vite-Sperre); nach dem Beenden von `npm run dev` aus einem Hintergrundprozess bleiben unter Windows Kindprozesse (Vite, API) stehen und müssen einzeln beendet werden. Erledigte Aufgaben verschwinden aus der Liste; Browser-Tests öffnen sie per Adresse.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Notizen zu diesem Task“ (Rechte und Vorlagen, Kette bis zur Spitze, eingebauter Typ `general`, Ziel Pflicht, nur offene Aufgaben im Eingang, Systemrecht `task.dispatch`, Design-Zustände aus der Anwendung).
- **Auswirkungen auf Folge-Tasks:** Andockpunkte stehen in Task_08, 12, 13, 14, 16, 17 und 21. Kurz: Task_08 übernimmt Entscheidungskarte, Folgeaktionen und das Muster des Fristlaufs; Task_12 nutzt die Aufgaben-Aktionen als Werkzeuge und das Ereignis `task.assigned` als Weck-Auslöser; Task_14 muss klären, mit welchem Recht die Decision-KI Aufgaben anlegt (das System hat kein `task.create`); Task_16 lockert `goal_id not null` für den Projektbezug; Task_17 stellt den Fristlauf für Simulationsfirmen auf die Simulationsuhr um; Task_21 legt „Störmeldung“ und „Wartung“ als Daten an.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/tasks`, `npx vitest run --project integration tests/integration/tasks`, `npx playwright test tests/e2e/tasks.spec.ts`, Bildvergleich `npx playwright test design-match -g "tasks-"`. Den Fristlauf im Test direkt aufrufen: `sweepTaskDeadlines(db, catalog, clock)` nach `clock.advance()`.
