# Task_17: Simulationsmandant, Szenario und Uhr

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_17.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine Firma in der Betriebsart „Simulation“ startet aus einem Szenario, die Zeit läuft beschleunigt, lässt sich anhalten und schrittweise weiterschalten, und ein Lauf ist mit gleichem Startwert wiederholbar. Technisch ist ausgeschlossen, dass eine simulierte Firma etwas in der wirklichen Welt auslöst. Der Leitstand zeigt als Erstes die Uhr.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_15 und Task_16 sind archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzipien 6 und 7), 4 (Anbindungen mit simulierter und echter Variante), 5.8 (Zugangsverwaltung) und 6 (Simulationsmodus).
  - **Aus früheren Tasks:** unveränderliche Betriebsart (03), Uhr-Schnittstelle (04), Fristen (07), Dauerfreigaben (08), Budgets mit vorgesehener Gesamtobergrenze (11), Wecken über die Uhr (12), Eingangsschnittstelle für Nachrichten (14), Agenten-Katalog (15).
  - **Andockpunkte aus Task_04 (Stand 08.12.2026):** `Clock` aus `packages/core` (`now()`, dazu `manualClock` mit `advance`/`set`) wird an `buildApp({ clock })` übergeben und landet im Aktionskatalog. Die Spalte `events.simulated_at` existiert und ist gehasht (Regel `i4-event-v1`), wird aber noch nie gesetzt (`RecordEvent.simulatedAt`). Sitzungen laufen bewusst auf der echten Uhr, nie auf der Simulationszeit.
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Agenten-Vorlagen sind Dateien in `apps/server/agent-templates/<code>.json` (Format in `Roadmap/README.md`, Eintrag Task_15). Die Startbelegschaft eines Szenarios nennt Vorlagen per `code` und wird über `createHiringService(...).hire(tenantId, spitzeId, { templateCode, displayName, orgUnitId, supervisorId, mission, tools, budgetMinor })` eingestellt: als Spitze direkt (201 `ready`), sonst als Antrag. Befristete Helfer enden auch über die Ablaufzeit `agent_helpers.expires_at` auf der Uhr der Firma (Prüfung am Anfang jedes Takts, `helpersToEnd`); bei Zeitsprüngen der Simulation enden sie entsprechend früh.
  - **Arbeitsannahme aus dem Konzept:** erstes Szenario ist ein Schraubenhersteller mit drei Maschinen.
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** Annahmefristen (`tasks.accept_deadline`) kommen aus der Uhr der Aktion; `sweepTaskDeadlines(db, catalog, clock)` (`apps/server/src/tasks/deadline-sweep.ts`) prüft mit `clock.now()` und ist wiederholbar. `main.ts` startet ihn alle 60 Sekunden mit der Systemuhr (`deadlineSweep: true`); für Simulationsfirmen muss er im Zeitschritt mit der Simulationsuhr laufen und der Lauf der Systemuhr diese Firmen auslassen (`tasks_expired_tenants(now)` bekommt die Zeit als Parameter). `tasks.due_on` (Fälligkeit, Datum) hat noch keine Logik.
  - **Andockpunkte aus Task_08 (Stand 09.12.2026):** Entscheidungsfristen (`approvals.deadline`, 48 Stunden) und Zeiträume der Dauerfreigaben (`day`, `week`, `month`, Grenzen in `packages/core/src/approvals/standing-approvals.ts`) rechnen mit der Uhr der Aktion; `sweepApprovalDeadlines(db, catalog, clock)` (`apps/server/src/approvals/approval-sweep.ts`, Funktion `approvals_overdue_tenants(now)`) läuft im selben Takt wie der Fristlauf der Aufgaben und muss für Simulationsfirmen im Zeitschritt mit der Simulationsuhr laufen. Ein Szenario baut Stellen als Spitze auf (direkt) oder über Anträge, die ein Mensch genehmigt; eine Abkürzung ohne Freigabe gibt es nicht.
  - **Andockpunkte aus Task_12 (Stand 09.12.2026):** Der Takt der Agenten (`createAgentRuntime`, `tick(tenantId)`, im Server alle 5 s Echtzeit) und die Ablaufzeit der Sperre (`lease_until`, 10 min) laufen über die Uhr der Firma. In simulierter Zeit kann eine Sperre in einem großen Zeitsprung ablaufen, während der Lauf noch arbeitet: Lease-Dauer und Takt für Simulationsfirmen festlegen und testen. Zeitpläne der Agenten (`schedule_minutes`) haben noch keinen eigenen Test.
  - **Andockpunkt aus der Nacharbeit Demo-Firma (Stand 15.12.2026):** Jede Installation baut beim Start die Demo-Firma `demo.sim` (Schraubenhersteller, Simulation) über die regulären Aktionen auf (`apps/server/src/demo/demo-tenant.ts`, Inhalt als Daten in `apps/server/src/demo/demo-content.ts`, Abschnitt „Demo-Firma“ in `docs/architecture.md`). Mit diesem Task soll ihr Inhalt aus dem Szenario „Schraubenhersteller“ kommen: das Szenario liefert Bereiche, Stellen, Agenten-Vorlagen und Startbestand, der Aufbau der Demo-Firma liest es statt `DEMO_CONTENT`. Dabei bleibt es beim regulären Schreibweg und bei der Wiederaufnahme Schritt für Schritt; eine schon fertig aufgebaute Demo-Firma bleibt unberührt (Zeichen „fertig“: Ereignis `document.submitted`).
  - **Design:** Ansicht „Simulations-Leitstand“ laut `Roadmap/README.md` und `docs/design.md`; hier Gerüst und Kachel „Uhr“. Screen: `docs/design/screens/leitstand.html` (Zustände `#normal`, `#notaus`, `#leer`, `#laedt`, `#fehler`); Kachel `data-tile="uhr"`, Gerüst und Ereignisstrom.

## Umfang

**Gehört dazu:**

- Schnittstellen für Anbindungen nach außen: Bank, Nachrichten, Lieferanten, Maschinen, Markt. Je Schnittstelle ist eine simulierte Variante vorgesehen; gebaut werden die Varianten in den Tasks 18 bis 21.
- Technische Sperre: In einer Simulationsfirma lassen sich nur simulierte Varianten laden und keine Zugangsdaten speichern.
- Szenario als Datei: Startkapital, Maschinenpark, Branche, Startbelegschaft (Stellen und Agenten-Vorlagen), Parameter für Markt, Lieferanten und Produktion, Startwert für den Zufall.
- Erstes Szenario „Schraubenhersteller“ mit drei Maschinen.
- Simulationsuhr: starten, anhalten, einen Schritt weiter, Tempo wählen. Fristen, Dauerfreigaben, Budgetzeiträume und Agenten-Wecken laufen in Simulationszeit.
- Ablauf eines Zeitschritts mit fester Reihenfolge, in die sich die Bausteine der Tasks 18 bis 21 einhängen.
- Ein Startwert für die ganze Außenwelt; daraus abgeleitet je Teilsystem (Bank, Markt und Kunden, Lieferanten, Produktion und Maschinen) eine eigene Zufallsfolge.
- Lauf speichern, zurücksetzen und mit gleichem Startwert wiederholen.
- Die Uhr hält an, wenn das Gesamtbudget der Firma erschöpft ist.
- Leitstand-Gerüst nach Entwurf mit der Kachel „Uhr“.

**Gehört nicht dazu:**

- Die Bausteine der Außenwelt selbst (Tasks 18 bis 21).
- Echte Varianten der Anbindungen (spätere Ausbaustufe 8).
- Mehrere Szenarien. Das Format erlaubt sie, geliefert wird eines.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

- **Zu klärende Fragen:**
  - Zeitmodell: feste Zeitschritte, ereignisgesteuert oder eine Mischung? Was passt zu einer Firma mit Tagesgeschäft und zu Agenten, die unterschiedlich lange brauchen?
  - Wie verhält sich die Uhr zu laufenden Agenten: Wartet ein Zeitschritt, bis alle geweckten Agenten fertig sind, oder läuft die Zeit weiter? Folgen für Kosten, Fairness und Wiederholbarkeit.
  - Wie macht man den regelbasierten Teil exakt wiederholbar (ein Startwert, je Teilsystem eine daraus abgeleitete Zufallsfolge, feste Reihenfolge, keine versteckten Zeit- oder Zufallsabhängigkeiten)?
  - Wie geht man mit schwankenden KI-Antworten um? Aufzeichnen und Wiedergeben von Modellantworten für exakte Wiederholung: Aufwand, Grenzen, Speicherbedarf.
  - Wie speichert und setzt man einen Lauf zurück: vollständige Kopie des Zustands oder Neuaufbau aus dem Ereignisprotokoll?
  - Wie koppelt man Tempo und Budget so, dass ein unbeaufsichtigter Lauf keine unbegrenzten Kosten erzeugt?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_17-simulationsuhr-wiederholbarkeit.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_17-simulationsuhr-wiederholbarkeit.md`](../../docs/research/Task_17-simulationsuhr-wiederholbarkeit.md)

## Hinweise und Tipps

- **Die Sperre ist baulich, nicht per Einstellung.** In einer Simulationsfirma existiert kein Weg, eine echte Anbindung zu laden oder Zugangsdaten abzulegen: Die Registrierung liefert sie schlicht nicht aus. Ein Schalter „Sperre aus“ darf es nicht geben. Der Test versucht den Übertritt auf jedem denkbaren Weg.
- **Ein Startwert, je Teilsystem eine eigene Zufallsfolge, überall durchgereicht.** Aus dem einen Startwert des Szenarios wird für jedes Teilsystem der Außenwelt eine eigene Folge abgeleitet (zum Beispiel aus Startwert und Name des Teilsystems). So verschiebt eine Änderung am Markt nicht die Maschinenausfälle, und zwei Läufe bleiben vergleichbar, auch wenn ein Teilsystem mehr oder weniger Zufallszahlen zieht. Wer irgendwo die eingebaute Zufallsfunktion der Sprache oder die Systemzeit benutzt, zerstört die Wiederholbarkeit, und der Fehler fällt erst Wochen später auf. Eine automatische Prüfung findet solche Aufrufe im Simulationscode.
- **Uhr anhalten und Not-Aus sind zwei Dinge.** Die Uhr hält die Außenwelt an, der Not-Aus aus Task_12 hält die Agenten an. Festlegen und testen, ob ein Not-Aus in einer Simulationsfirma auch die Uhr anhält (Vorschlag: ja, damit die Außenwelt nicht ohne handelnde Belegschaft weiterläuft). Der Leitstand zeigt, ob ein Not-Aus aktiv ist.
- **Zahlen müssen wiederholbar sein, Texte nicht.** Gleicher Startwert und gleiche Entscheidungen ergeben exakt denselben Kontostand, Lagerbestand und Auftragsbestand. Der Wortlaut einer Kundenmail darf sich unterscheiden (Konzept, Leitprinzip 7).
- **Vollständige Wiederholbarkeit gibt es nur mit dem Testmodell oder aufgezeichneten Antworten.** Mit echten Modellen schwanken die Entscheidungen der Agenten. Das ist kein Fehler, muss aber in der Oberfläche ehrlich benannt sein.
- **Die Reihenfolge innerhalb eines Zeitschritts festschreiben** (zum Beispiel: Lieferungen, Produktion, Markt, Bank, dann Agenten wecken). Eine unbestimmte Reihenfolge ist eine versteckte Zufallsquelle.
- **Jede simulierte Stunde kostet echtes Geld**, sobald echte Modelle laufen. Deshalb: Tempo begrenzen, Uhr bei erschöpftem Budget anhalten, und im Leitstand die bisherigen echten Kosten des Laufs zeigen.
- **Das Szenario ist eine Datei.** Weitere Branchen entstehen später durch neue Dateien, ohne Code. Alle Zahlen, die das Verhalten der Welt bestimmen, stehen dort und nicht im Code.
- **Alle zeitabhängigen Teile aus früheren Tasks prüfen.** Fristen, Dauerfreigaben, Budgetmonate und Wecker müssen jetzt in Simulationszeit laufen. Was dabei auffällt, in den jeweiligen Modulen beheben und in den Erkenntnissen vermerken.
- **Ereignisse tragen ab jetzt beide Zeiten**, die echte und die simulierte (Feld aus Task_04).
- **Zurücksetzen löscht nichts Fremdes.** Ein Zurücksetzen betrifft nur die eine Simulationsfirma; der Test prüft, dass eine zweite Firma unberührt bleibt.

## Umsetzungsschritte

1. Research abschließen; Zeitmodell, Verhältnis von Uhr und Agenten, Wiederholbarkeit und Speichern festlegen; Testorakel beschreiben.
2. Schnittstellen der fünf Anbindungen und ihre Registrierung mit baulicher Sperre anlegen.
3. Szenario-Format festlegen, Prüfung beim Laden bauen, Szenario „Schraubenhersteller“ schreiben.
4. Simulationsuhr mit Starten, Anhalten, Schritt und Tempo bauen; als Uhr der Simulationsfirma einhängen.
5. Ablauf eines Zeitschritts mit fester Reihenfolge und Einhängepunkten umsetzen; Startwert und die daraus abgeleiteten Zufallsfolgen je Teilsystem einführen.
6. Speichern, Zurücksetzen und Wiederholen eines Laufs umsetzen; Budget-Kopplung der Uhr.
7. Leitstand-Gerüst und Kachel „Uhr“ nach Entwurf bauen.
8. Zeitabhängige Teile früherer Tasks in Simulationszeit prüfen; Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- In einer Simulationsfirma lässt sich keine echte Anbindung laden und kein Zugang speichern, weder über die Oberfläche noch über die Schnittstelle noch über ein Agenten-Werkzeug.
- Zwei Läufe mit gleichem Startwert und Testmodell liefern exakt dieselbe Ereignisfolge im regelbasierten Teil.
- Ein anderer Startwert liefert eine andere Folge.
- Zieht ein Teilsystem im Test zusätzliche Zufallszahlen, bleiben die Folgen der anderen Teilsysteme unverändert.
- Anhalten stoppt die Zeit; ein Schritt schaltet genau einen Zeitschritt weiter; das Tempo ändert nur die Geschwindigkeit, nicht das Ergebnis.
- Eine Aufgabenfrist, eine Dauerfreigabe und ein Budgetmonat laufen in Simulationszeit ab.
- Bei erschöpftem Gesamtbudget hält die Uhr an und meldet den Grund.
- Speichern und Zurücksetzen stellen den Ausgangszustand her; eine zweite Firma bleibt unberührt.
- Ein fehlerhaftes Szenario wird beim Laden mit Angabe der Stelle abgelehnt.
- Die automatische Prüfung findet einen Aufruf der eingebauten Zufalls- oder Zeitfunktion im Simulationscode (Gegenprobe).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt.
- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im Browser lässt sich eine Simulationsfirma aus dem Szenario starten, die Uhr bedienen und der Lauf zurücksetzen.
- [x] Der Leitstand entspricht im Gerüst und in der Kachel „Uhr“ dem abgenommenen Entwurf (Abgleich per Bildschirmfoto).
- [x] Die Prüfung gegen eingebaute Zufalls- und Zeitfunktionen ist Teil des Standard-Testlaufs.
- [x] `Roadmap/README.md` beschreibt die Reihenfolge im Zeitschritt, das Szenario-Format und wie ein Baustein der Außenwelt sich einhängt.

## Offene Fragen / Annahmen

- Ob ein Zeitschritt auf die Agenten wartet, entscheidet das Research. Die Entscheidung prägt Kosten und Spielgefühl; weicht sie von der Erwartung „die Zeit läuft sichtbar weiter“ ab, den Nutzer informieren.
- Annahme: Die kleinste Zeiteinheit ist eine Stunde eines Arbeitstags; das Research darf das begründet ändern.
- Annahme: Die Gesamtobergrenze für KI-Kosten je Firma aus Task_11 wird beim Start eines Laufs abgefragt.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Abweichungen vom Plan (16.12.2026):** Ein Zeitschritt ist eine Stunde rund um die Uhr (keine Arbeitszeiten, 24 Takte je Tag) und wartet auf die Agenten. Zurücksetzen legt eine neue Firma an (neue Anmeldeadresse `<kennung>-<n>.sim`), statt die alte zu leeren: Ereignisse sind unveränderlich, und die Kette einer Firma darf nicht zurückgedreht werden. Modellantworten werden in Version 1 nicht aufgezeichnet. Die Liste der Szenarien ist nicht öffentlich; eine Firma aus dem Szenario entsteht über `POST /api/tenants` mit `scenario` oder im Leitstand („Kein Szenario“), nicht auf der Anmeldeseite.
- **Nicht umgesetzt:** Die Demo-Firma liest ihren Inhalt noch aus `DEMO_CONTENT` statt aus dem Szenario (das Szenario kennt keine Namen und Anmeldenamen der Menschen; der Umbau berührt die Wiederaufnahme der Demo und ihre Tests). Eintrag unter „Offen“ in `Roadmap/README.md`.
- **Aus Task_11 (09.12.2026):** Die Firmenobergrenze (Annahme aus Task_11) ist ein Betriebsbudget ohne Agent (`operating_budgets.actor_id` leer, `operating_budget.set` ohne `actorId`) und wird bereits für alle Aufrufe der Firma durchgesetzt. Ist sie erschöpft, entsteht einmal je Monat `operating_budget.exhausted` mit dem Budget als `subject`; daran die Simulationsuhr anhalten. Zeiträume sind Kalendermonate in `tenants.time_zone` nach der Firmen-Uhr (`periodOf`); ein Uhrsprung über die Monatsgrenze beginnt einen frischen Verbrauchsstand, laufende Aufrufe zählen in den Monat ihrer Reservierung.
- **Aus Task_14 (09.12.2026):** Nachrichten von außen speist die Simulation im selben Prozess über `app.inbox.receive(tenantId, { from, to, body })` ein (kein offener Endpunkt). Der Hintergrundlauf `inboxSweep` (Einordnung liegengebliebener Nachrichten, Auffälligkeiten) läuft heute alle 60 s nach der Uhr der Firma; im Zeitschritt der Simulation stattdessen `app.inbox.classifyPending(tenantId)` und `app.inbox.sweepAnomalies(tenantId)` in fester Reihenfolge aufrufen. Die Auffälligkeit „Budget schnell verbraucht“ vergleicht volle Stunden der Firmenuhr; bei Zeitraffer prüfen, ob die Schwellen passen. Die Kosten der Decision-KI stehen in `GET /api/costs` unter `systems` (Kachel Agentenkosten).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Szenario als Datei mit Prüfung beim Laden (Stelle im Fehler), Szenario „Schraubenhersteller“ mit drei Maschinen; Aufbau einer Simulationsfirma über reguläre Aktionen und den Einstellungsdienst; Simulationsuhr mit Start, Anhalten, Schritt, Tempo und Halt bei Not-Aus oder erschöpfter Gesamtobergrenze; Takt mit fester Reihenfolge und Einhängepunkt `simulationModules`; SplitMix64-Folgen je Teilsystem und Takt mit ESLint-Sperre gegen Systemzufall und -zeit; Simulationszeit für Aktionen, Ereignisse (`simulated_at`), Fristen, Dauerfreigaben, Budgetmonat, Preise und Postfach; Zurücksetzen als neue Firma; Schnittstellen der fünf Anbindungen mit baulicher Sperre (`app.connectors`); Leitstand mit Gerüst, Kacheln Uhr, Agentenkosten, Ereignisstrom und „Lauf n“. Abweichungen siehe Notizen; die Demo-Firma liest das Szenario noch nicht.
- **Learnings & Stolpersteine:** Das Ereignis `simulation_run.created` selbst hat noch kein `simulated_at` (der Lauf existiert erst danach). Jede Stelle, die `clock.now()` außerhalb einer Aktion liest, ist in einer Simulationsfirma falsch: `companyNow` nehmen (gefunden in Budgetmonat, Preis, Dauerfreigaben, Preisliste, Postfach). Hintergrundläufe müssen Simulationsfirmen auslassen, sonst laufen Fristen doppelt und auf der falschen Uhr. Eine neue Simulationsfirma hat keine Modell-Einstellungen; Agenten antworten erst nach „KI-Modelle“ (`no_model_available`). `s.record` hat `maxLength`, nicht `maxEntries`. Docker Desktop startete einmal wegen einer verwaisten `docker-secrets-engine/engine.sock` in `%LOCALAPPDATA%` nicht.
- **Wichtige Entscheidungen und ihre Gründe:** Lockstep mit höchstens drei Agentenrunden je Takt (Kosten je Takt begrenzt, gleiche Bedingungen, wiederholbar); zählerbasierte Zufallsfolgen (kein Zustand zu speichern, Teilsysteme unabhängig); Not-Aus hält die Uhr (Außenwelt läuft nicht ohne Belegschaft); Abfragen alle 2 s statt Push (einfach, genügt dem Tempo); Uhr nur von Menschen steuerbar (`simulation.control` in `HUMAN_ONLY_PERMISSIONS`, Aktionen in `AGENT_FORBIDDEN_TOOLS`).
- **Auswirkungen auf Folge-Tasks:** Tasks 18 bis 21 haben Andockpunkte (Baustein, Phase, Teilsystem, Anbindung, Szenario-Parameter); das Startkapital ist noch nicht gebucht (Task_18). Task_25 legt Vergleichsfirmen mit `scenario` und `seed` an. Offen beim Nutzer: `GET /api/scenarios` öffentlich machen (Liste öffentlicher Routen im Test).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/simulation tests/unit/connectors`, `npx vitest run --project integration tests/integration/simulation`, `npx playwright test tests/e2e/control-room.spec.ts`, Bildvergleich `npx playwright test tests/e2e/design-match.spec.ts -g control-room`. Ein Test schaltet mit `app.simulation.step(tenantId)` weiter und übergibt eigene Bausteine mit `createTestApp({ simulationModules })`.
