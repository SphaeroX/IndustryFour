# Task_18: Hauptbuch und Paper-Bank

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_18.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die simulierte Firma hat ein fiktives Bankkonto und ein Hauptbuch, in dem jede Geldbewegung unveränderlich gebucht und jederzeit prüfbar ist. Gehälter und Agentenkosten erscheinen im Kontostand. Damit hat die Simulation ihren wichtigsten Maßstab: Geld, das stimmt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_17 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 7), 5.8 (Bank), 6 (Baustein Bank, nachvollziehbare Bücher), 7.7 (vereinfachter Gehaltslauf) und 7.8 (einfaches Hauptbuch).
  - **Aus früheren Tasks:** Geldbeträge als ganze Zahl (08), Freigaben und Dauerfreigaben (08), Kostenereignisse der Modellaufrufe (11), Schnittstelle „Bank“ und Zeitschritt (17), Vorlage Buchhaltung (15).
  - **Vorbild nur als Idee:** Kontostand als Maßstab eines simulierten Geschäfts (Konzept, Abschnitt 11).
  - **Andockpunkte aus Task_08 (Stand 09.12.2026):** Zahlungen sind Aktionen der Klasse `money` (`approval: 'possible'`, `approvalClass: 'money'`, `spending(input)` mit `amountMinor`, `currency`, `counterparty`, `purpose`); dann gilt eine passende Dauerfreigabe automatisch (Ereignis `standing_approval.used`), sonst entscheidet ein Mensch. Vorbild ist die Testaktion `test_purchase.place` (`apps/server/src/approvals/actions/place-test-purchase.ts`, Tabelle `test_purchases`), die durch echte Zahlungen ersetzt oder entfernt werden kann; Geld immer als `bigint`-Cent mit Währung (`packages/core/src/money/money.ts`).
  - **Andockpunkte aus Task_12 (Stand 09.12.2026):** Jeder Werkzeugaufruf eines Agenten hat eine Kennung (`agent_run_steps.tool_call_id`, eindeutig je Lauf); nach einem Absturz wird ein gespeicherter Aufruf nicht wiederholt. Ein Absturz zwischen Ausführung beim Gegenüber und Speichern bleibt möglich: Zahlungen nach außen brauchen eine Idempotenz-Kennung beim Gegenüber (aus Lauf und Aufrufkennung).
  - **Andockpunkte aus Task_17 (Stand 16.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Simulation: Szenario, Uhr und Anbindungen (Task_17)“; Reihenfolge im Takt und Szenario-Format in `Roadmap/README.md`, Eintrag Task_17. Ein Baustein der Außenwelt ist ein `SimulationModule { subsystem, phase, run(ctx) }` und wird über `buildApp({ simulationModules })` eingehängt (in `main.ts` und `scripts/e2e-server.ts` eintragen); `ctx.random` ist die eigene Zufallsfolge des Teilsystems für diesen Takt, `ctx.now` die Simulationszeit, `ctx.act(name, input)` führt eine Aktion als System aus (der einzige Schreibweg), `ctx.scenario` liefert die Parameter. Der Rückgabewert (JSON, klein halten) steht im Ereignis `simulation_clock.ticked` unter `results.<subsystem>`. Die Anbindung selbst (`{ kind, variant: 'simulated' }` plus Methoden) wird in `packages/core/src/connectors/connectors.ts` um ihre Methoden ergänzt und über `buildApp({ connectors: { simulated: { <kind>: … } } })` registriert; geholt wird sie nur mit `app.connectors.forCompany(tenant, kind)`. Zahlen des Verhaltens gehören in die Szenariodatei (Format erweitern, `parseScenario` und `scenario.schema.json` anpassen, Test mit Stelle). Tests schalten mit `app.simulation.step(tenantId)` weiter und können eigene Bausteine mit `createTestApp({ simulationModules })` übergeben.
  - **Ebenfalls aus Task_17:** Das Startkapital steht im Szenario (`capital`: `{ amountMinor, currency }`) und in `SimulationView.scenario.capital`; es ist noch nirgends gebucht. Die erste Buchung beim Aufbau (`startFromScenario` in `apps/server/src/simulation/simulation-service.ts`) oder im ersten Takt der Bank anlegen. Phase der Bank ist die letzte der Außenwelt (`bank`). Die Kachel „Agentenkosten“ zeigt die echten Kosten des Laufs bereits (Mikro-US-Dollar); im Spielgeld sind sie nicht enthalten.
  - **Design:** Leitstand-Kachel „Kontostand“ laut `docs/design.md`. Screen: `docs/design/screens/leitstand.html`, Kachel `data-tile="kontostand"` (Zustände wie im Leitstand).

## Umfang

**Gehört dazu:**

- Hauptbuch mit Kontenplan und unveränderlichen Buchungssätzen (Soll und Haben).
- Offene Posten: Forderungen an Kunden, Verbindlichkeiten gegenüber Lieferanten.
- Simulierte Bank als Anbindung: Konto mit Startkapital aus dem Szenario, Überweisung, Geldeingang, Gebühren, Kontoauszug.
- Zahlung auslösen als freigabepflichtige Aktion der Klasse „Geld ausgeben“, auch innerhalb einer Dauerfreigabe möglich.
- Monatlicher Gehaltslauf für die Stellen der Firma laut Szenario.
- Agentenkosten aus Task_11 als eigene Kostenart gebucht.
- Werkzeuge für den Buchhaltungs-Agenten: Kontostand und offene Posten lesen, Zahlung vorschlagen.
- Leitstand-Kachel „Kontostand“ mit Verlauf; einfache Ansicht für Buchungen und Kontoauszug.

**Gehört nicht dazu:**

- Steuern, Sozialabgaben, Umsatzsteuer, Abschreibungen, Jahresabschluss.
- Rechnungen an Kunden und von Lieferanten (Tasks 19 und 24 erzeugen sie und buchen über dieses Hauptbuch).
- Anbindung echter Banken oder Buchhaltungssoftware (spätere Ausbaustufe 8).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

- **Zu klärende Fragen:**
  - Wie sieht eine minimale, aber richtige doppelte Buchführung aus? Welche Konten braucht ein kleiner Fertigungsbetrieb mindestens?
  - Wie lauten die Buchungssätze für die Geschäftsvorfälle der Simulation: Einkauf auf Rechnung, Zahlung an Lieferant, Verkauf auf Rechnung, Zahlungseingang, Gehalt, Bankgebühr, Agentenkosten?
  - Wie bildet man offene Posten ab und gleicht sie mit Zahlungen aus, auch bei Teilzahlung?
  - Welche Prüfsummen müssen jederzeit gelten (Summe Soll gleich Summe Haben, Bankkonto im Buch gleich Kontostand der Bank)?
  - Wie korrigiert man Fehler ohne Änderung alter Buchungen (Gegenbuchung)?
  - Welche Vereinfachungen sind für eine Simulation vertretbar und wie benennt man sie, damit niemand das Ergebnis für eine echte Buchhaltung hält?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_18-hauptbuch-bank.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_18-hauptbuch-bank.md`](../../docs/research/Task_18-hauptbuch-bank.md)

## Hinweise und Tipps

- **Das Regelwerk bucht, kein Modell.** Kein Kontostand, kein Saldo und kein Buchungssatz entsteht aus einer Modellantwort. Ein Agent kann eine Zahlung vorschlagen; gebucht wird sie vom System.
- **Buchungen werden nie geändert.** Fehler korrigiert eine Gegenbuchung. Das Hauptbuch folgt damit derselben Regel wie das Ereignisprotokoll.
- **Prüfsummen als Tests, die nach jedem Lauf gelten.** Soll gleich Haben, Bank im Buch gleich Bank. Diese Prüfungen laufen ab jetzt am Ende jedes Simulationstests aller Folge-Tasks; eine Hilfsfunktion dafür bereitstellen.
- **Bank und Buch sind zwei Dinge.** Die Bank gehört zur simulierten Außenwelt und führt aus; das Hauptbuch gehört zur Firma und bucht. Erst der Abgleich beider zeigt Fehler.
- **Ganze Zahlen in kleinster Einheit**, auch bei Gehältern und Gebühren. Teilen durch drei ist der klassische Fall: festlegen, wohin der Rest geht.
- **Keine Zahlung ohne Deckung.** Reicht das Konto nicht, lehnt die Bank ab und es entsteht ein Ereignis. Eine Firma, die unbemerkt ins Minus läuft, macht die Simulation wertlos.
- **Die Zahlung ist eingefroren genehmigt** (Task_08) und wird genau einmal ausgeführt, auch wenn ein Agentenlauf wiederholt wird.
- **Spielgeld und echtes Geld trennen.** Agentenkosten sind echte Ausgaben des Betreibers. Im Hauptbuch der simulierten Firma erscheinen sie als Kostenart, im Leitstand zusätzlich getrennt als „echte Kosten dieses Laufs“.
- **Die Vereinfachungen sichtbar machen.** Ein Hinweis in der Ansicht nennt, was fehlt (Steuern, Abgaben). Lohnabrechnung im Echtbetrieb läuft später über Fremdsoftware (Konzept, Abschnitt 9).
- **Der Gehaltslauf hängt im Zeitschritt** an einer festen Stelle und ist wiederholbar: Ein doppelt ausgelöster Lauf zahlt nicht doppelt.

## Umsetzungsschritte

1. Research abschließen; Kontenplan, Buchungssätze je Geschäftsvorfall und Prüfsummen als Testorakel festhalten.
2. Hauptbuch mit unveränderlichen Buchungssätzen, Gegenbuchung und offenen Posten anlegen.
3. Simulierte Bank als Anbindung bauen: Konto, Überweisung, Eingang, Gebühr, Auszug, Ablehnung ohne Deckung.
4. Zahlung als freigabepflichtige, genau einmal ausgeführte Aktion mit Buchung umsetzen.
5. Gehaltslauf in den Zeitschritt einhängen; Agentenkosten als Kostenart buchen.
6. Hilfsfunktion für die Prüfsummen bereitstellen und in die Simulationstests einhängen.
7. Werkzeuge für den Buchhaltungs-Agenten, Leitstand-Kachel und Buchungsansicht bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder Geschäftsvorfall aus dem Research erzeugt exakt die dort festgelegten Buchungssätze.
- Nach jeder Folge von Vorgängen gilt Soll gleich Haben und Bank im Buch gleich Kontostand der Bank.
- Eine Buchung lässt sich nicht ändern oder löschen; eine Gegenbuchung hebt sie auf.
- Eine Überweisung ohne Deckung wird abgelehnt und erzeugt ein Ereignis; nichts wird gebucht.
- Eine Zahlung ohne Freigabe oder passende Dauerfreigabe wird nicht ausgeführt; eine genehmigte Zahlung wird bei wiederholtem Auslösen nur einmal ausgeführt.
- Der Gehaltslauf bucht einmal je Simulationsmonat die Summe laut Szenario, auch bei doppeltem Auslösen.
- Agentenkosten eines Laufs erscheinen als Kostenart im Hauptbuch und stimmen mit der Kostenzählung überein.
- Eine Teilzahlung lässt den Rest als offenen Posten stehen.
- Gleicher Startwert ergibt exakt denselben Kontostandsverlauf.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; die Buchungssätze liegen als Testdaten in `tests/`.
- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Die Prüfsummen-Hilfsfunktion ist dokumentiert und wird am Ende der Simulationstests aufgerufen.
- [x] Die Leitstand-Kachel „Kontostand“ entspricht dem abgenommenen Entwurf.
- [x] Die Buchungsansicht nennt die Vereinfachungen der Simulation.

## Offene Fragen / Annahmen

- Annahme: Agentenkosten gehen eins zu eins in der Währung des Szenarios ins Hauptbuch ein. Ob das die Simulation verzerrt (echte KI-Kosten gegen fiktive Gehälter), zeigt sich in Task_25.
- Annahme: Gehälter werden ohne Abzüge gebucht.
- Offen (aus Task_02): Für den Verlauf des Kontostands gibt es noch keinen Diagramm-Baustein. Vor dem Bau zuerst im Design-System ergänzen (`docs/design/design-system.html`, Artefakt, `docs/design.md`) und abnehmen lassen; Task_21 (Verlauf je Maschine) und Task_25 (Gegenüberstellung im Verlauf) nutzen ihn danach mit.
- Annahme: Es gibt genau ein Bankkonto je Firma und keinen Kredit.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Aus Task_11 (09.12.2026):** KI-Kosten kommen als Ereignis `model_cost.booked` (Betrag `amountMicros` in Mikro-US-Dollar, `currency: 'USD'`, Kennzeichen `measured`/`estimated`/`unknown`, Agent, Aufgabe, Anschluss, Modell, Preisherkunft). Beim Buchen ins Hauptbuch in Cent und Firmenwährung umrechnen (Kurs und Rundung festlegen); `unknown` hat keinen Betrag. Betriebsbudgets bleiben in US-Dollar.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Fachkern Hauptbuch in `packages/core/src/ledger/` (Kontenplan, Buchungssätze je Geschäftsvorfall, Gegenbuchung, Rest offener Posten, Agentenkosten ohne Drift), Testorakel als Daten in `tests/fixtures/ledger/bookings.ts`; Tabellen nur anfügbar mit RLS und aufgeschobener Soll-gleich-Haben-Prüfung (`0017_ledger_bank.sql`); simulierte Bank als Anbindung `bank` mit Kontosperre, Deckungsprüfung, Gebühren und Idempotenz; Aktionen für Eröffnung, Rechnung, Zahlungseingang, Zahlung (Klasse `money`), Gehaltslauf, Kontoführung, Agentenkosten, Gegenbuchung und das Lesewerkzeug `ledger.view`; Bank-Baustein im Takt (Phase `bank`, Standard in `buildApp`); `expectBooksBalanced`; Leitstand-Kachel „Kontostand“ und Seite „Hauptbuch“ (`/ledger`, Kontomenü). Abweichung: Gehälter, Bankgebühren und Kurs stehen neu im Szenario-Format; ein Verlaufsdiagramm des Kontostands fehlt (kein Baustein, die Kachel des Entwurfs zeigt ohnehin nur die Kennzahl).
- **Learnings & Stolpersteine:** Eine Schreibaktion ohne Ereignis rollt zurück (`ActionWithoutEventError`); „nichts zu tun“ muss eine Ablehnung sein (`nothing_due`, `already_booked`). Eine abgelehnte Bankzahlung ist dagegen ein erfolgreicher Lauf mit Ereignis und Auszugszeile; ihr Schlüssel bleibt frei (`<key>#rejected:<id>`), sonst wäre kein späterer Versuch möglich. Agenten arbeiten im Takt nach der Bank, darum gilt für Agentenkosten nur „Buch ≤ Kostenzählung“, Gleichheit erst nach dem nächsten Einzug. Ein Test der Agentenkosten braucht ein Modell mit Preis und echte Nutzung (Testmodell mit Skript), sonst prüft er null gegen null. Typen für `Record<string, unknown>` müssen `type`, nicht `interface` sein. Ein Schritt per API vor dem Start der Uhr geht (`POST /api/simulation/step`), die Schaltfläche „Ein Schritt“ ist vor dem Start nicht da.
- **Wichtige Entscheidungen und ihre Gründe:** Siehe `Roadmap/README.md`, Eintrag Task_18 („Entschieden am 17.12.2026“). Zusätzlich: Rest eines offenen Postens wird nie gespeichert, sondern aus Zeilen berechnet (unveränderlich bleibt unveränderlich); Saldo der Bank ist `balance_after` der letzten Auszugszeile (eine Quelle, keine zweite Summe); der Kontostand im Simulationsblick braucht `ledger.read` (Geld ist nicht für alle sichtbar); Gegenbuchung nur ohne Bankbewegung (Geld lässt sich nicht zurückbuchen, nur zurücküberweisen).
- **Auswirkungen auf Folge-Tasks:** Tasks 19, 20, 21, 24 und 25 haben „Andockpunkte aus Task_18“ (Rechnungen, Zahlungen, `DEFAULT_SIMULATION_MODULES`, `expectBooksBalanced`, Bildvergleich). Der Testkauf `test_purchase.place` bleibt bis Task_19.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/ledger tests/unit/simulation`, `npx vitest run --project integration tests/integration/ledger tests/integration/simulation`, `npx playwright test tests/e2e/ledger.spec.ts tests/e2e/control-room.spec.ts`, Bildvergleich `npx playwright test tests/e2e/design-match.spec.ts -g control-room`. Systemaktionen ruft ein Test über einen eigenen Katalog mit `connectors: createConnectorRegistry({ simulated: { bank: simulatedBank } })` auf. TDD-Hinweis: Der Fachkern entstand Test zuerst; einen Teil der Serveraktionen habe ich vor ihren Integrationstests geschrieben, die Tests danach gegen das Orakel aus dem Research geprüft.
