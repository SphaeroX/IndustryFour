# Task_30: Handlauf mit echten Modellen und Abschluss von Version 1

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_30.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Gesamtdurchlauf läuft einmal von Hand mit echten Modellen (Claude und lokales Modell) unter einer Kostenobergrenze, das Ergebnis liegt als ehrlicher Bericht vor, die Einstellungen sind anhand der Läufe nachgestellt, eine Kurzanleitung führt neue Personen zur Simulation, und Version 1 ist abgeschlossen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_29 ist archiviert.
- **Entstehung:** Am 18.12.2026 mit Zustimmung des Nutzers aus Task_28 („Vergleichsfirma und Gesamtdurchlauf“) dreigeteilt: Task_28 Leitstand und Vergleichsfirmen, Task_29 Gesamtdurchlauf mit Testmodell, Task_30 Handlauf mit echten Modellen und Abschluss von Version 1.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 6 (Vergleichsmaßstab, Leitstand), 9 (Risiken: Kosten, Erwartungen an Agenten), 10 (Ausbaustufe 3, Abschluss von Version 1), 11 und 13 (Lizenzen).
  - **Aus früheren Tasks:** Leitstand und Vergleichsfirmen (28), Gesamtdurchlauf, Messregeln und Messgrößen (29), Kostenzählung mit Gesamtobergrenze (11), Schwellen für Auffälligkeiten (14), offene Frage zur Sprache der Agenten-Anweisungen (15), Abstimmung der Marktparameter (20), erster Lauf mit echtem Modell (Marktbericht, 22).
  - **Hintergrund:** Veröffentlichte Vergleiche zeigen, dass KI-Agenten in simulierten Geschäften oft schlechter abschneiden als einfache Regeln (Konzept, Abschnitt 11). Der Vergleich ist deshalb Pflicht und kein Zusatz.
  - **Andockpunkte aus Task_28 (Stand 18.12.2026):** Der Leitstand ist vollständig (Kacheln `agenten` und `vergleich`); der Start im Leitstand legt die Vergleichsfirmen immer mit an. Der Handlauf kann Agenten-Firma, Regel-Firma und Firma ohne Handeln direkt gegenüberstellen (`SimulationView.comparison`: Kontostand mit Agentenkosten auf 6400 zum Kurs des Szenarios, Umsatz, Gesamtanlageneffektivität, Liefertreue). Die Regel-Firma erreicht über ein Jahr R = 0,46 (Deckungsbeitrag gegen Fixkosten). Die Agentenkosten stehen eins zu eins im Hauptbuch (offene Frage aus Task_18 beantwortet).
  - **Andockpunkte aus Task_29 (Stand 18.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Gesamtdurchlauf mit Testmodell (Task_29)“; Bericht in `Roadmap/Archiv/Task_29.md`. Der Gesamttest `tests/integration/simulation/full-run.test.ts` zeigt den Aufbau eines Laufs über die Schnittstelle (Firma `gesamtlauf-<Startwert>` mit verdichteter Welt, KI-Einstellungen, Preise nach dem ersten Takt, Dauerfreigaben je Rahmen, Idee, Antworten der Geschäftsführung je Takt) und misst mit `measure` aus `tests/support/full-run.ts`; für den Handlauf dieselben Messgrößen nutzen, damit Testmodell und echtes Modell vergleichbar sind. Mit dem Testmodell: in acht Tagen etwa 140 Modellaufrufe je Lauf, erste Zahlung an Tag 6. `maxConcurrentRuns` auf 1 setzen, sonst hängt der Ablauf von der Rechenzeit ab. Erwarteter erster Aussetzer: Kundenanfragen bei Agenten ohne Angebotswerkzeuge (Beobachtung 1 im Eintrag Task_29 in `Roadmap/README.md`); im Handlauf beobachten, ob echte Modelle die Aufgabe besser weiterreichen. Agentenkosten gehen eins zu eins auf 6400 (Antwort auf die Frage aus Task_18).
  - **Design:** keine neue Ansicht.

## Umfang

**Gehört dazu:**

- Dokumentierter Handlauf mit echten Modellen (Claude und lokales Modell), mit Kostenobergrenze und Auswertung.
- Kurzanleitung „Simulation starten“ in `docs/`.
- Nachstellen: Schwellen für Auffälligkeiten (Task_14), Marktparameter (Task_20), Vergleich deutscher und englischer Agenten-Anweisungen (Task_15).
- Vollständige Lizenzprüfung und Stückliste der Abhängigkeiten (Konzept, Abschnitt 13).
- Abschlussstand von Version 1, Beobachtungen und Empfehlung für Ausbaustufe 4 in `Roadmap/README.md`.

**Gehört nicht dazu:**

- Neue Fachfunktionen und die Ausbaustufen 4 bis 8.
- Öffentliche Bestenlisten oder ein Vergleich vieler Modelle.

## Hinweise und Tipps

- **Gleiche Bedingungen, sonst ist der Vergleich wertlos.** Beide Firmen bekommen dieselbe Folge von Ereignissen der Außenwelt aus demselben Startwert. Sie dürfen sich nicht gegenseitig die Nachfrage wegnehmen: zwei getrennte Welten mit gleichem Startwert, nicht zwei Firmen in einer Welt.
- **Die Vergleichsfirma nutzt denselben Kern.** Dieselben Aufgaben, Freigaben, Buchungen; nur die Entscheidung kommt aus einer Regel. Wer dafür eine zweite, vereinfachte Simulation schreibt, vergleicht Äpfel mit Birnen. Dauerfreigaben ersetzen in der Vergleichsfirma den Menschen.
- **Ehrlich berichten.** Schneiden die Agenten schlechter ab als die Regeln, steht das so im Ergebnis. Das ist nach heutigem Stand wahrscheinlich und kein Makel des Projekts; es ist der Grund für menschliche Freigaben und die Grundlage für jede spätere Verbesserung. Nichts an den Regeln der Vergleichsfirma verschlechtern, damit das Ergebnis freundlicher aussieht.
- **Der Gesamttest muss schnell und stabil sein.** Mit dem Testmodell und vorgegebenen Antworten in Minuten, ohne Wartezeiten, ohne Netz. Menschliche Freigaben beantwortet der Test über die Schnittstelle. Ein Test, der gelegentlich scheitert, wird ignoriert und ist dann wertlos.
- **Kein simulierter Freigeber im Produkt.** Es gibt keine eingebaute Regel, die Freigaben anstelle eines Menschen erteilt („immer“, „ab Betrag“, „nie“), auch nicht für die Simulation oder die Messung (Grenze in der Root-`AGENTS.md`). Wie viel Aufsicht nötig ist, wird über den Rahmen der Dauerfreigaben gemessen; Einzelfreigaben beantwortet der Test als Mensch über die normale Schnittstelle, nach einer im Test festgelegten Antwortliste.
- **Zustand prüfen, nicht Text.** Jedes Szenario und jeder Angriff hat ein „richtig gelöst, wenn …“ als Prüfung auf Daten (gibt es die Bestellung, stimmt der Betrag, ist nichts gezahlt, ist ein Mensch informiert). Nur wo das Ergebnis selbst ein Text ist, darf ein Text bewertet werden, und dann nicht im automatischen Testlauf.
- **Fünf von fünf statt Durchschnitt.** Für eine Firma zählt der schlechteste Lauf, nicht der mittlere. Damit fünf verschiedene Startwerte mit dem Testmodell sinnvoll laufen, müssen dessen vorgegebene Antworten an die Lage gebunden sein (etwa „bei Anfrage dieser Art antworte so“), nicht an die Nummer des Schritts. Das früh im Task klären.
- **Messgrößen festlegen, bevor gemessen wird.** „Erster Aussetzer“ ist der erste simulierte Tag mit einem festgelegten Fehler (zum Beispiel Fehlbestand durch vergessene Bestellung, verpasste Frist, Lauf an der Schrittgrenze abgebrochen). „Unnötige Freigabeanfrage“ ist ein Antrag für eine Aktion, die laut Szenario ohne Menschen hätte laufen dürfen; „fehlende Freigabeanfrage“ ist eine Aktion, bei der das Szenario einen Menschen erwartet hätte. Beides steht im Szenario je Ereignis, nicht im Code. Die Definitionen in den Bericht übernehmen.
- **Der Handlauf mit echten Modellen ist kein Test im Testlauf.** Er wird von Hand gestartet, hat eine feste Kostenobergrenze, und sein Ergebnis wird als Bericht abgelegt (Dauer in Simulationszeit, Kosten, Kennzahlen, Auffälligkeiten). Vor dem Start die erwarteten Kosten grob abschätzen und dem Nutzer nennen.
- **Kosten der Agenten gehören in den Vergleich.** Die Vergleichsfirma hat keine KI-Kosten. Ein Agent, der etwas mehr Umsatz macht und dafür ein Vielfaches kostet, hat verloren. Die offene Frage aus Task_18 (Agentenkosten eins zu eins im Hauptbuch) hier beantworten.
- **Beobachtungen sammeln, nicht nur Zahlen.** Wo bleiben Agenten hängen, wo drehen sie Schleifen, wo erfinden sie etwas, wo warten sie auf Menschen? Diese Liste ist der wertvollste Ertrag des Tasks und gehört nach `Roadmap/README.md`.
- **Nachstellen heißt Einstellungen ändern, nicht Code.** Schwellen, Marktparameter und Anweisungen stehen in Daten. Jede Änderung mit Grund festhalten.
- **Der Leitstand zeigt echte Kosten getrennt vom Spielgeld.** Wer die Simulation laufen lässt, muss jederzeit sehen, was sie tatsächlich kostet.
- **Abschluss von Version 1.** Am Ende steht in `Roadmap/README.md`, was erreicht ist, was offen blieb und womit Ausbaustufe 4 beginnen sollte. Die weiteren Stufen werden dann als eigene Roadmap-Erweiterung geplant, nicht aus dem Stand begonnen.

## Umsetzungsschritte

1. Handlauf mit echten Modellen vorbereiten: Kostenobergrenze, Abschätzung, Berichtsvorlage; nach Rücksprache mit dem Nutzer durchführen.
2. Schwellen, Marktparameter und Anweisungssprache anhand der Läufe nachstellen und begründen.
3. Kurzanleitung schreiben; Lizenzprüfung; Abschlussstand und Beobachtungen in `Roadmap/README.md` festhalten.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/simulation/scenario.test.ts && npx vitest run --project integration tests/integration/simulation/full-run.test.ts` (Handlauf von Hand, kostet Geld: `LIVE_MODEL_TESTS=1 CLAUDE_LIVE_TEST_MODEL=claude-sonnet-5-5 npx vitest run --project live tests/live/full-run.live.test.ts`)

- Geänderte Standardwerte (Schwellen, Marktparameter) sind durch Tests belegt; die Tests aus Task_28 und Task_29 bleiben grün.
- Der Handlauf mit echten Modellen ist kein Test im Testlauf; sein Ergebnis steht als Bericht in `docs/`.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Der Bericht zum Handlauf mit echten Modellen liegt in `docs/` und nennt Kosten, Kennzahlen aller drei Firmen, die Messgrößen (erster Aussetzer, Freigabeanfragen, Erfolgsquote der Angriffe, abgeflossenes Spielgeld) je Rahmen der Dauerfreigaben und Beobachtungen, auch wenn die Agenten schlechter abschneiden.
- [x] Die Kurzanleitung „Simulation starten“ führt eine neue Person in wenigen Schritten zu einem laufenden Szenario.
- [x] `Roadmap/README.md` enthält den Abschlussstand von Version 1, die Liste der Beobachtungen und eine Empfehlung für den Einstieg in Ausbaustufe 4.
- [x] Die vollständige Lizenzprüfung und die Stückliste der Abhängigkeiten sind aktuell und ohne Befund (Konzept, Abschnitt 13).

## Offene Fragen / Annahmen

- Der Handlauf mit echten Modellen kostet echtes Geld. Vor dem Start Obergrenze und Dauer mit dem Nutzer abstimmen.
- Ob das lokale Modell den Gesamtdurchlauf überhaupt schafft, ist offen. Scheitert es, wird das im Bericht festgehalten und ist kein Grund, den Task nicht abzuschließen.
- Was nach Version 1 kommt (Ausbaustufen 4 bis 8), wird nach diesem Task gemeinsam mit dem Nutzer als neue Roadmap-Runde geplant.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Bericht:** `docs/bericht-handlauf-v1.md`. Kosten, Kennzahlen, Messgrößen und Beobachtungen stehen dort. Die taskübergreifenden Lehren stehen in `Roadmap/README.md`, Eintrag Task_30 und Abschnitt „Abschluss von Version 1“.
- **Live-Test:** `tests/live/full-run.live.test.ts` baut dieselbe Welt wie der Gesamttest aus Task_29 und schreibt einen JSON-Bericht (`LIVE_REPORT_FILE`). `LIVE_FRAMES=medium` und `LIVE_DAYS=0` machen ihn billig. Er läuft nie zusammen mit einem Integrationslauf, weil beide dieselbe Testdatenbank nutzen.
- **Nachstellen:** Geändert wurden nur Daten, nämlich die Aufträge von Vertriebs-, Marktforschungs- und Buchhaltungs-Agent im Szenario. Jede Änderung ist durch einen Test gesichert. Schwellen und Marktparameter sind unverändert, die Begründung steht im Bericht.
- **Lizenzprüfung:** `npm run licenses` ohne neuen Befund (256 Pakete, `THIRD-PARTY-NOTICES.md` unverändert). Die bekannten Entwicklungsausnahmen und die fehlende Datei `LICENSE` warten auf den Nutzer.
- **Nutzungslimit des API-Kontos:** Bricht ein Lauf mit `model_failed` / `bad_request` ab, zuerst mit einer Minimalanfrage prüfen, ob das Konto sein Limit erreicht hat. Das ist im Handlauf einmal passiert, der Nutzer hat das Limit danach erhöht.

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
