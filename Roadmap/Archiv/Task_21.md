# Task_21: Produktion, Störungen und Kennzahlen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_21.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die Maschinen des Szenarios fertigen Aufträge, verbrauchen Material, liefern Maschinendaten, fallen gelegentlich aus und erzeugen Ausschuss. Eine Störung wird zur Störmeldung, die ein Instandhalter annimmt, behebt und im Logbuch dokumentiert. Das System berechnet daraus die Gesamtanlageneffektivität. Damit ist der Industriekern des Konzepts in der Simulation abgebildet.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_19 ist archiviert (ebenso Task_20, das in der Reihenfolge davor liegt).
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 6 (Baustein Produktion), 7.1 (Maschinendaten), 7.2 (Qualität und Gesamtanlageneffektivität) und 7.3 (Instandhaltung, Logbuch).
  - **Aus früheren Tasks:** Aufgaben mit Annahme und Pflicht-Dokumentation (07), Geltungsbereich „Maschine“ im Rechtemodell vorgesehen (06), Schnittstelle „Maschinen“, Zeitschritt und Zufallsquelle (17), Lager (19), Vorlage Instandhalter (15), Suche (13).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Geltungsbereich `machine` ist im Modell vorhanden (`Scope` in `packages/core/src/permissions/scope.ts`, deckt nur sich selbst), aber in `permissionChangeInputSchema` (`selectable` von `scopeType`) noch nicht wählbar; zum Aktivieren `selectable` dort erweitern und die Aktionen mit `locate()` auf `{ type: 'machine', id }` zeigen lassen.
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** „Störmeldung“ und „Wartung“ als Daten über `task_type.create` anlegen (Regel z. B. `by_workload`, Bereich der Instandhaltung, Rollentitel, `acceptHours`), kein Code-Zweig. Kandidat ist nur, wer aktiv ist und `task.work` für seinen eigenen Ort hat (Vorlage `maintenance`: `task.work` im eigenen Bereich). Ablehnung oder Fristablauf geben weiter an den nächsten Kandidaten, zuletzt den Vorgesetzten (`task.reject`, `task.expire`). Die Pflicht-Dokumentation (`task.document`, mindestens 10 Zeichen) ist das Logbuch; die Behebungsdauer kommt als eigenes Feld oder Ereignis dazu.
  - **Andockpunkte aus Task_17 (Stand 16.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Simulation: Szenario, Uhr und Anbindungen (Task_17)“; Reihenfolge im Takt und Szenario-Format in `Roadmap/README.md`, Eintrag Task_17. Ein Baustein der Außenwelt ist ein `SimulationModule { subsystem, phase, run(ctx) }` und wird über `buildApp({ simulationModules })` eingehängt (in `main.ts` und `scripts/e2e-server.ts` eintragen); `ctx.random` ist die eigene Zufallsfolge des Teilsystems für diesen Takt, `ctx.now` die Simulationszeit, `ctx.act(name, input)` führt eine Aktion als System aus (der einzige Schreibweg), `ctx.scenario` liefert die Parameter. Der Rückgabewert (JSON, klein halten) steht im Ereignis `simulation_clock.ticked` unter `results.<subsystem>`. Die Anbindung selbst (`{ kind, variant: 'simulated' }` plus Methoden) wird in `packages/core/src/connectors/connectors.ts` um ihre Methoden ergänzt und über `buildApp({ connectors: { simulated: { <kind>: … } } })` registriert; geholt wird sie nur mit `app.connectors.forCompany(tenant, kind)`. Zahlen des Verhaltens gehören in die Szenariodatei (Format erweitern, `parseScenario` und `scenario.schema.json` anpassen, Test mit Stelle). Tests schalten mit `app.simulation.step(tenantId)` weiter und können eigene Bausteine mit `createTestApp({ simulationModules })` übergeben.
  - **Ebenfalls aus Task_17:** Phase `production`, Teilsystem `production`; der Maschinenpark steht im Szenario (`machines` mit `capacityPerHour`). Ein Takt ist eine Stunde ohne Arbeitszeiten (rund um die Uhr); Schichten müsste das Szenario einführen.
  - **Andockpunkte aus Task_18 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Hauptbuch und simulierte Bank (Task_18)“; Regeln in `Roadmap/README.md`, Eintrag Task_18. Am Ende jedes Simulationstests `expectBooksBalanced(db, tenantId)` aus `tests/support/ledger.ts` aufrufen. Der eigene Baustein der Außenwelt gehört in `DEFAULT_SIMULATION_MODULES` (`apps/server/src/bank/bank-module.ts`), damit Server, e2e-Server und Tests ohne eigene Liste ihn zusammen mit der Bank nehmen; eine eigene Testliste nimmt `bankModule` dazu, wenn Geld fließt. Leitstand: die Kachel `kontostand` ist gebaut; im Bildvergleich (`tests/e2e/design-match.spec.ts`, `CONTROL_ROOM`) die eigene Kachel aus `designRemove` herausnehmen. Kosten der Produktion (Material) bucht Task_19 beim Einkauf; Störungen kosten in Version 1 kein eigenes Geld, außer das Szenario legt es fest (dann neuer Geschäftsvorfall laut README).
  - **Andockpunkte aus Task_19 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Lager, Lieferanten und Beschaffung (Task_19)“; Regeln in `Roadmap/README.md`, Eintrag Task_19. Materialabgang nur über `stock_movements`: eigene Abgangsaktion nach dem Muster von `stock.issue` (als System ein Zwilling wie `purchase_order.deliver`), danach `checkMinimum` aufrufen, damit `stock.below_minimum` den Einkauf-Agenten weckt. Draht und Verpackung haben im Szenario keinen Tagesverbrauch; ihren Verbrauch bringt die Fertigung. Am Ende jedes Tests mit Lager `expectStockConsistent(db, tenantId)` (`tests/support/purchasing.ts`). Die Kachel `lager` ist gebaut.
  - **Andockpunkte aus Task_20 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Markt und Kunden (Task_20)“; Regeln in `Roadmap/README.md`, Eintrag Task_20. Der Markt läuft in jedem Szenario-Lauf mit (`marketModule` in `DEFAULT_SIMULATION_MODULES`): ab Tag 0 kommen Kundenmails an `vertrieb@…`, ihre Einordnung und die Läufe des Vertriebs-Agenten verbrauchen Antworten aus `model.script(...)`. Tests, die Agenten über mehrere Takte skripten, setzen in ihrer Szenario-Variante `market.maxMessagesPerDay = 0` und skripten erst nach dem ersten Schritt (der erste Takt schreibt den Wortlaut der Kundenmails, 16 Modellaufrufe beim Schraubenhersteller).
  - **Design:** Leitstand-Kacheln „Maschinen“ und „Gesamtanlageneffektivität“ laut `docs/design.md`. Screen: `docs/design/screens/leitstand.html`, Kacheln `data-tile="maschinen"` und `data-tile="oee"`.

## Umfang

**Gehört dazu:**

- Maschinen aus dem Szenario: Art, Taktzeit, Kapazität, Ausfallverhalten, Grundausschuss.
- Fertigungsaufträge: Produkt, Menge, Maschine, Materialbedarf laut Stückliste; Materialabgang aus dem Lager.
- Simulierte Maschinen als Anbindung: Im Zeitschritt entstehen Maschinendaten (gefertigte Menge, Gutteile, Ausschuss, Laufzeit, Stillstand) als Ereignisse.
- Störungen aus dem Regelwerk; daraus eine Aufgabe vom Typ „Störmeldung“, zugewiesen nach Regel an den Instandhalter (Mensch oder Agent), mit Annahme oder Ablehnung.
- Behebung dauert Simulationszeit; Abschluss nur mit Logbucheintrag, der als Wissen zur Maschine durchsuchbar ist.
- Beim Anlegen einer Störmeldung zeigt das System frühere Störungen derselben Maschine mit ihrer Lösung.
- Manuelle Störmeldung durch einen Mitarbeiter über ein Formular.
- Einflüsse auf den Ausschuss: Materiallieferant und Maschinenzustand, als Regeln im Szenario.
- Verschleiß je Maschine, der mit der Laufzeit steigt und Ausfallwahrscheinlichkeit und Ausschuss erhöht; eine Wartung (Aufgabe vom Typ „Wartung“, kostet geplante Stillstandszeit) senkt ihn wieder. Eine gewartete Maschine fällt seltener aus als eine vernachlässigte.
- Gesamtanlageneffektivität je Maschine und Zeitraum, berechnet aus Verfügbarkeit, Leistung und Qualität.
- Geltungsbereich „Maschine“ im Rechtemodell aktivieren.
- Leitstand-Kacheln; Ansicht je Maschine mit Verlauf und Logbuch.

**Gehört nicht dazu:**

- Fotos an Störmeldungen und die Handy-Ansicht für die Werkhalle (spätere Ausbaustufe 6).
- Anbindung echter Maschinen und Zugriff auf Steuerungen (spätere Ausbaustufen 6 und 8).
- Fertigungsaufträge aus Kundenaufträgen (Task_24). Hier werden sie für die Tests direkt angelegt.
- Automatische Ursachenforschung (spätere Ausbaustufe 7); hier entstehen nur die Daten dafür.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_21-produktion-kennzahlen.md`](../../docs/research/Task_21-produktion-kennzahlen.md)

- **Zu klärende Fragen:**
  - Wie ist die Gesamtanlageneffektivität genau definiert: Formeln für Verfügbarkeit, Leistung und Qualität, die zugrunde liegenden Zeiten (geplante Belegungszeit, Stillstände, Rüstzeiten) und Mengen? Welche Norm oder anerkannte Quelle gilt, und wo weichen gängige Definitionen voneinander ab?
  - Welche Rechenbeispiele mit bekannten Ergebnissen eignen sich als Testorakel?
  - Wie modelliert man Ausfälle glaubwürdig: Abstände zwischen Ausfällen, Reparaturdauern, übliche Verteilungen und Größenordnungen?
  - Wie bildet man Verschleiß so ab, dass er auf Wartung reagiert (Ausfallrate steigt mit der Laufzeit seit der letzten Wartung, Wartung setzt sie zurück), und wie geht geplante Wartungszeit in die Kennzahl ein?
  - Wie modelliert man Ausschuss in Abhängigkeit von Material, Maschinenzustand und Parametern einfach, aber nachvollziehbar?
  - Welche Struktur haben Maschinendaten in üblichen Industrieschnittstellen, damit die simulierten Daten später durch echte ersetzt werden können?
  - Wie verdichtet man Maschinendaten, damit die Datenmenge beherrschbar bleibt, ohne die Kennzahl zu verfälschen?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_21-produktion-kennzahlen.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Hinweise und Tipps

- **Die Kennzahl wird aus Rohdaten berechnet, nie gespeichert und nie von einem Modell geschätzt.** Das Testorakel sind Handrechnungen aus dem Research. Ein Berichtsagent darf die Zahl kommentieren, nicht ändern.
- **Definition schriftlich festlegen.** Bei der Gesamtanlageneffektivität gibt es Auslegungsspielraum (zählt Rüsten als Stillstand, was ist geplante Zeit). Die gewählte Definition steht in der Aufarbeitung und in einem Hilfetext an der Kachel.
- **Verschleiß muss auf Entscheidungen reagieren.** Nur aufgezeichnete oder rein zufällige Ausfälle wären für die Messung wertlos, weil sie nicht davon abhängen, ob jemand wartet. Erst wenn Wartung Ausfälle verhindert und dafür Zeit kostet, gibt es eine echte Abwägung, an der sich Agenten-Firma, Regel-Firma und eine Firma ohne Handeln unterscheiden (Task_25).
- **Ursachen ins Regelwerk legen, nicht in den Zufall allein.** Wenn ein Lieferantenwechsel den Ausschuss hebt, entsteht genau die Art Zusammenhang, die das System später finden soll (Konzept, Abschnitt 7.5). Diese Regeln stehen im Szenario und sind in den Ereignissen nachvollziehbar, aber nicht offen als „Ursache“ etikettiert.
- **Das Logbuch ist der Wissensgewinn.** Der Abschluss einer Störmeldung verlangt einen Eintrag mit Ursache und Maßnahme. Ein Agent als Instandhalter schreibt ihn aus dem, was er über Werkzeuge erfahren hat; erfundene Ursachen sind ein Risiko, deshalb trägt der Eintrag die Herkunft „Agent“ (Konzept, Abschnitt 5.2).
- **„Ähnliche frühere Störungen“ einfach halten:** gleiche Maschine und gleiche Störungsart, neueste zuerst. Die Suche nach Bedeutung kommt in Ausbaustufe 4.
- **Datenmenge begrenzen.** Ein Ereignis je Maschine und Zeitschritt mit verdichteten Werten genügt. Einzelne Takte als Ereignisse sprengen das Protokoll.
- **Material wirklich verbrauchen.** Fertigung ohne Material steht; das erzeugt Stillstand, der in die Kennzahl eingeht, und zieht den Lager-Agenten aus Task_19 in den Kreislauf.
- **Der Instandhalter kann ablehnen.** Bei hoher Auslastung geht die Störmeldung weiter (Task_07); die Maschine steht so lange. Diese Wartezeit ist gewollt und macht Personalentscheidungen sichtbar.
- **Kein Schreibzugriff auf Steuerungen**, auch nicht simuliert als Agenten-Werkzeug. Der Grundsatz „Schreiben nur durch Menschen“ (Konzept, Abschnitt 9) soll gar nicht erst als Werkzeug existieren.
- **Am Ende jedes Tests die Prüfsummen** aus Task_18 aufrufen, weil Materialverbrauch und Löhne das Hauptbuch berühren.

## Umsetzungsschritte

1. Research abschließen; Definition der Kennzahl, Ausfall- und Ausschussmodell festlegen; Handrechnungen als Testorakel notieren.
2. Maschinen und Fertigungsaufträge anlegen; Materialabgang aus dem Lager.
3. Simulierte Maschinen als Anbindung bauen: verdichtete Maschinendaten je Zeitschritt, Verschleiß, Ausfälle und Ausschuss aus dem Regelwerk; Aufgabentyp „Wartung“, der den Verschleiß senkt.
4. Aufgabentyp „Störmeldung“ mit Zuweisungsregel, Behebungsdauer und Pflicht-Logbuch umsetzen; manuelles Formular.
5. Frühere Störungen derselben Maschine beim Anlegen anzeigen; Logbuch durchsuchbar machen.
6. Kennzahl aus den Rohdaten berechnen; Geltungsbereich „Maschine“ aktivieren.
7. Werkzeuge für den Instandhalter-Agenten, Leitstand-Kacheln und Maschinenansicht bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/production` und `npx vitest run --project integration tests/integration/production` (Datenbank: `npm run db:up`), im Browser `npx playwright test tests/e2e/machines.spec.ts` und `npx playwright test tests/e2e/design-match.spec.ts -g control-room`.

- Die Handrechnungen aus dem Research ergeben exakt die berechnete Kennzahl samt ihrer drei Faktoren.
- Ein Fertigungsauftrag verbraucht Material laut Stückliste; ohne Material steht die Maschine und der Stillstand geht in die Verfügbarkeit ein.
- Gleicher Startwert ergibt dieselben Ausfälle und denselben Ausschuss.
- Ein Ausfall erzeugt genau eine Störmeldung, die nach Regel zugewiesen wird; nach Ablehnung geht sie an den nächsten Kandidaten.
- Abschluss ohne Logbucheintrag wird abgelehnt; der Eintrag ist danach über die Suche zur Maschine auffindbar und trägt seine Herkunft.
- Eine neue Störmeldung zeigt frühere Störungen derselben Maschine und Art.
- Ein Wechsel des Materiallieferanten ändert den Ausschuss gemäß Szenario-Regel.
- Mit festem Startwert fällt dieselbe Maschine über einen langen Zeitraum mit regelmäßiger Wartung seltener aus als ohne; nach einer Wartung ist die Ausfallrate laut Regelwerk niedriger als davor (Werte aus dem Testorakel).
- Ein Akteur mit Recht nur für Maschine A sieht keine Daten von Maschine B.
- Je Maschine und Zeitschritt entsteht höchstens ein Maschinendaten-Ereignis.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; sie nennt die gewählte Definition der Kennzahl und ihre Quelle.
- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im laufenden Szenario lässt sich eine Störung von der Meldung über die Annahme bis zum Logbucheintrag verfolgen.
- [x] Die Leitstand-Kacheln entsprechen dem abgenommenen Entwurf; die Kachel der Kennzahl erklärt die Definition.
- [x] Unter den Werkzeugen der Agenten gibt es keines, das Maschinen oder Steuerungen verändert.

## Offene Fragen / Annahmen

- Annahme: Der Instandhalter ist im ersten Szenario ein Agent. Ob ein Agent glaubwürdige Logbucheinträge schreibt, zeigt sich im Lauf; Beobachtungen unter „Erkenntnisse“ festhalten.
- Annahme: Qualitätsdaten sind in Version 1 Gutteile und Ausschuss je Auftrag. Einzelne Messwerte und Prüfpläne kommen später.
- Die Stückliste eines Produkts entsteht fachlich erst in Task_23. Für diesen Task genügt eine Stückliste im Szenario für ein Beispielprodukt.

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

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Fachkern `packages/core/src/production/` (Kennzahl nach ISO 22400-2, Weibull-Verschleiß, Ausfälle, Ausschuss, Schichten), Szenario-Abschnitte `production` und `factory`, Migration `0020_production.sql`, Aktionen in `apps/server/src/production/actions/production-actions.ts`, Baustein `productionModule` in `DEFAULT_SIMULATION_MODULES`, Seiten `/machines` und `/machines/:id`, Leitstand-Kacheln `maschinen` und `oee`, Logbuch als Quelle `machine_log` der Suche, Lesewerkzeuge `machine.view` und `machine_fault.history` für die Vorlage Instandhalter. Abweichungen: Schichten statt rund um die Uhr (Szenario `production`, zwei Schichten ab 6 Uhr), weil die Kennzahl sonst keine geplante Zeit kennt; Störung und Wartung hängen an einem Ziel der Fabrik (`factory.goal`), weil jede Aufgabe ein Ziel oder Projekt braucht. Der Schraubenhersteller hat noch keine Lieferanten-Regel (`materialEffects` leer), weil der Einkaufs-Test die Lieferanten zählt; die Regel ist mit einer Test-Variante belegt. Kein Diagramm für Verläufe (Task_25).
- **Learnings & Stolpersteine:** Die Störmeldung hat `acceptHours` 2; schaltet ein Test mehrere Takte, bevor der Agent ablehnt, ist die Aufgabe schon eskaliert und die Ablehnung wird mit `out_of_scope` abgewiesen. `task.document` geht nur im Zustand `in_progress` (annehmen, starten, dokumentieren, erledigen). Ereignisdaten lehnen Freitext ab: Namen von Störungsarten und Beschreibungen stehen in `details`. Maschinen brauchen eine Spalte `position`, weil alle im selben Moment angelegt werden. Die Rollenvorlage `maintenance` darf keine Maschinenrechte bekommen: ein Meister (`foreman`) könnte sie sonst nicht mehr vollständig vergeben (Test `rights-scope`), und die Agentenvorlage mit demselben Recht gab beim Einstellen `taken`. Produktarten legt erst der erste Takt an (Markt), Aufträge also erst danach. Schlüssel von Übersetzungen dürfen keinen Bindestrich haben (`thread-roller` → `thread_roller`).
- **Wichtige Entscheidungen und ihre Gründe:** Die Kennzahl wird nie gespeichert, sondern aus Stundenzeilen gerechnet (Hinweis des Tasks, Orakel prüfbar). Je Maschine und Takt höchstens eine verdichtete Zeile, nur wenn etwas geplant, gefertigt, geändert oder gestört wurde (Datenmenge). Reparatur und Wartung beginnen mit der Annahme und enden erst nach Ablauf der Dauer **und** mit Dokumentation (Logbuchpflicht, Wartezeit sichtbar). Recht an einem Bereich deckt die Maschinen darunter (`placeTree`); `machine` als Bereich deckt nur die eine Maschine. Agenten der Instandhaltung bekommen `machine.read` beim Aufbau der Simulation am Bereich der Maschinen. Keine Aktion schreibt auf eine Maschine; Agenten haben nur Lesewerkzeuge (Test).
- **Auswirkungen auf Folge-Tasks:** Task_23 schreibt freigegebene Stücklisten in `bills_of_materials`; Task_24 legt Fertigungsaufträge über `production_order.create` an und braucht dafür eine Verknüpfung zum Kundenauftrag; Task_25 rechnet Verläufe mit `oeeOf` je Tag und gibt der Regel-Firma eine Wartungsregel. Störungen kosten noch kein Geld. Ob ein Agent glaubwürdige Logbucheinträge schreibt, ist mit dem Testmodell nicht prüfbar und bleibt für den ersten Lauf mit echtem Modell offen. Details stehen in den Andockpunkten der Tasks 23 bis 25.
- **Hinweise zu Tests und Befehlen:** Siehe Task-Testbefehl und `docs/testing.md`, Eintrag „Produktion und Kennzahlen“. Szenario-Varianten im Integrationstest setzen die MTBF sehr hoch und den Markt ruhig (`market.maxMessagesPerDay = 0`), außer der Test prüft gerade Störungen. Der Bildvergleich des Leitstands legt vor dem Bild Aufträge an (`produceOneHour` in `design-match.spec.ts`); die Referenzbilder des Entwurfs für den Leitstand wurden dafür neu erzeugt. Am Ende jedes Tests `expectBooksBalanced` und `expectStockConsistent`.
