# Task_20: Markt und Kunden

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_20.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Regelwerk erzeugt für die simulierte Firma Nachfrage, Kundenanfragen und Bestellungen, abhängig von Produkt, Preis und Trend. Die KI formuliert nur den Wortlaut der Kundennachrichten. Der Marktforschungs-Agent kann Marktdaten abrufen. Damit hat die Firma eine Außenwelt, die auf ihre Entscheidungen reagiert.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_18 ist archiviert (ebenso Task_19, das in der Reihenfolge davor liegt).
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 7), 6 (Bausteine Markt und Kunden, Vergleichsmaßstab), 7.6 (Vertrieb) und 8.1 (Marktanalyse).
  - **Aus früheren Tasks:** Eingangsschnittstelle für Nachrichten und Einordnung (14), Schnittstelle „Markt“, Zeitschritt und Zufallsquelle (17), Szenario-Format (17).
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Das Werkzeug „Marktdaten abrufen“ wird der Vorlage `market-research` (`apps/server/agent-templates/market-research.json`) unter `tools` und `permissions` zugeordnet (Rezept in `Roadmap/README.md`, Eintrag Task_15); `tests/unit/agents/agent-catalog.test.ts` prüft die Datei.
  - **Arbeitsannahme aus dem Konzept:** Der Markt ist in Version 1 vollständig simuliert, keine echte Web-Recherche.
  - **Vorbilder nur als Idee:** veröffentlichte Simulationen von Geschäften mit KI-Agenten (Konzept, Abschnitt 11). Kein Code daraus.
  - **Andockpunkte aus Task_17 (Stand 16.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Simulation: Szenario, Uhr und Anbindungen (Task_17)“; Reihenfolge im Takt und Szenario-Format in `Roadmap/README.md`, Eintrag Task_17. Ein Baustein der Außenwelt ist ein `SimulationModule { subsystem, phase, run(ctx) }` und wird über `buildApp({ simulationModules })` eingehängt (in `main.ts` und `scripts/e2e-server.ts` eintragen); `ctx.random` ist die eigene Zufallsfolge des Teilsystems für diesen Takt, `ctx.now` die Simulationszeit, `ctx.act(name, input)` führt eine Aktion als System aus (der einzige Schreibweg), `ctx.scenario` liefert die Parameter. Der Rückgabewert (JSON, klein halten) steht im Ereignis `simulation_clock.ticked` unter `results.<subsystem>`. Die Anbindung selbst (`{ kind, variant: 'simulated' }` plus Methoden) wird in `packages/core/src/connectors/connectors.ts` um ihre Methoden ergänzt und über `buildApp({ connectors: { simulated: { <kind>: … } } })` registriert; geholt wird sie nur mit `app.connectors.forCompany(tenant, kind)`. Zahlen des Verhaltens gehören in die Szenariodatei (Format erweitern, `parseScenario` und `scenario.schema.json` anpassen, Test mit Stelle). Tests schalten mit `app.simulation.step(tenantId)` weiter und können eigene Bausteine mit `createTestApp({ simulationModules })` übergeben.
  - **Ebenfalls aus Task_17:** Phase `market`, Teilsystem `market`. Nachrichten von Kunden speist der Baustein über `app.inbox.receive` ein; eingeordnet werden sie im selben Takt (Schritt 7, nach der Außenwelt).
  - **Andockpunkte aus Task_18 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Hauptbuch und simulierte Bank (Task_18)“; Regeln in `Roadmap/README.md`, Eintrag Task_18. Am Ende jedes Simulationstests `expectBooksBalanced(db, tenantId)` aus `tests/support/ledger.ts` aufrufen. Der eigene Baustein der Außenwelt gehört in `DEFAULT_SIMULATION_MODULES` (`apps/server/src/bank/bank-module.ts`), damit Server, e2e-Server und Tests ohne eigene Liste ihn zusammen mit der Bank nehmen; eine eigene Testliste nimmt `bankModule` dazu, wenn Geld fließt. Leitstand: die Kachel `kontostand` ist gebaut; im Bildvergleich (`tests/e2e/design-match.spec.ts`, `CONTROL_ROOM`) die eigene Kachel aus `designRemove` herausnehmen. Umsatz entsteht erst mit Task_24 (`ledger.record_invoice { side: 'receivable' }` und `payment.receive`); der Markt erzeugt hier nur Nachfrage.
  - **Andockpunkte aus Task_19 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Lager, Lieferanten und Beschaffung (Task_19)“; Regeln in `Roadmap/README.md`, Eintrag Task_19. Der eigene Baustein des Markts gehört in `DEFAULT_SIMULATION_MODULES` (`apps/server/src/bank/bank-module.ts`; heute `suppliersModule`, `bankModule`). Kunden als Platzhalter-Quelle nach dem Muster von `supplierGlossary` (`apps/server/src/purchasing/purchasing-glossary.ts`), in `app.ts` an die `glossary`-Liste hängen. Ein Agent, der auf Marktereignisse reagieren soll, nutzt den Auslöser „Ereignis im eigenen Bereich“ (Ereignis in `SUBSCRIBABLE_EVENTS`, `wakeSubscribers`). Im Bildvergleich des Leitstands sind `kontostand` und `lager` gebaut.
  - **Design:** Leitstand-Kachel „Auftragsbestand“ laut `docs/design.md`. Screen: `docs/design/screens/leitstand.html`, Kachel `data-tile="auftragsbestand"`.

## Umfang

**Gehört dazu:**

- Marktmodell als Regelwerk: Produktarten mit Grundnachfrage, Preisempfindlichkeit, Trend, Schwankung; Parameter im Szenario.
- Wirkung von Angebotspreis, Bekanntheit (Marketing) und Lieferfähigkeit auf die Nachfrage.
- Simulierte Kunden mit Eigenschaften (Größe, Preisbewusstsein, Geduld).
- Erzeugung von Anfragen und Bestellungen im Zeitschritt; Zustellung als Nachricht an die Sammeladresse des Vertriebs über die Eingangsschnittstelle.
- Wortlaut der Kundennachrichten über die Modell-Schicht; Mengen, Produkte und Preisvorstellungen kommen aus dem Regelwerk.
- Kategorien „Anfrage“, „Bestellung“, „Reklamation“ für die Einordnung aus Task_14.
- Werkzeug „Marktdaten abrufen“ für den Marktforschungs-Agenten: Schätzwerte mit Unschärfe zu Nachfrage, Preisniveau und Trend je Produktart.
- Leitstand-Kachel „Auftragsbestand“ (zunächst Anfragen und Bestellwünsche).

**Gehört nicht dazu:**

- Angebote, Aufträge, Lieferung, Rechnung (Task_24). Hier entstehen nur die eingehenden Nachrichten und der Marktzugang.
- Reklamationen aus tatsächlichem Ausschuss (die Kategorie existiert, ausgelöst wird sie ab Task_24 mit Daten aus Task_21).
- Echte Web-Recherche zu realen Märkten.
- Wettbewerber als eigene handelnde Firmen.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_20-markt-nachfrage.md`](../../docs/research/Task_20-markt-nachfrage.md)

- **Zu klärende Fragen:**
  - Welches einfache, anerkannte Modell beschreibt Nachfrage in Abhängigkeit vom Preis (Preisempfindlichkeit)? Formel, Einheiten, sinnvolle Wertebereiche.
  - Wie bildet man Trend, Saison und zufällige Schwankung ab, ohne dass das Ergebnis beliebig wird?
  - Wie wirken Bekanntheit und Lieferfähigkeit plausibel auf die Nachfrage, und wie klingt eine Marketingwirkung wieder ab?
  - Wie erzeugt man aus einer Nachfragemenge einzelne Anfragen und Bestellungen unterschiedlicher Kunden?
  - Wie stimmt man die Parameter ab, sodass die Firma weder sicher scheitert noch sicher reich wird? Welche Prüfgrößen eignen sich?
  - Wie leitet man aus den wahren Modellgrößen Marktdaten mit realistischer Unschärfe für die Marktforschung ab?
  - Was lässt sich aus veröffentlichten Simulationen mit KI-geführten Geschäften über typische Schwächen lernen?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_20-markt-nachfrage.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Hinweise und Tipps

- **Das Regelwerk entscheidet, ob, wie viel und zu welchem Preis.** Die KI bekommt die fertigen Zahlen und schreibt darum eine Mail. Ein Test belegt, dass eine „kreative“ Modellantwort mit anderen Mengen keine Wirkung hat.
- **Eigenschaften testen, nicht nur Einzelwerte.** Höherer Preis führt nie zu mehr Nachfrage; null Bekanntheit führt zu sehr wenigen Anfragen; gleicher Startwert liefert exakt dieselben Bestellungen. Solche Tests überleben jede Parameteränderung.
- **Die Marktforschung sieht Schätzungen, nicht die Wahrheit.** Bekäme der Agent die exakten Modellparameter, wäre die Marktanalyse aus Task_22 ein Abschreiben. Die Unschärfe ist Teil des Regelwerks und wiederholbar.
- **Alle Stellgrößen ins Szenario.** Das Abstimmen der Parameter ist Feinarbeit über viele Läufe; es darf keine Code-Änderung brauchen.
- **Mit einer einfachen Vergleichsstrategie abstimmen.** Eine feste Regel (Preis gleich Kosten mal Faktor) sollte in einem Jahr Simulationszeit weder pleitegehen noch davonziehen. Task_25 baut daraus die Vergleichsfirma; die Erfahrungen hier dort weitergeben.
- **Kundennachrichten sind fremder Inhalt.** Sie laufen durch die Einordnung aus Task_14 und können, wie jede Nachricht, eingeschleuste Anweisungen enthalten. Ein simulierter „böswilliger Kunde“ im Testbestand ist sinnvoll.
- **Kosten der Wortlaut-Erzeugung im Blick behalten.** Jede Kundenmail ist ein Modellaufruf. Kleines Modell verwenden, kurze Nachrichten, und im Test eine Obergrenze je Simulationstag prüfen.
- **Kunden merken sich etwas.** Ein Kunde, der keine Antwort bekommt, fragt seltener an. Diese Gedächtniswirkung einfach halten, aber vorsehen; sie macht Vertriebsleistung messbar.
- **Kategorien aus Task_14 als Einstellung ergänzen**, nicht im Code.

## Umsetzungsschritte

1. Research abschließen; Formeln, Wertebereiche und Prüfgrößen als Testorakel festhalten.
2. Marktmodell als Regelwerk mit Parametern aus dem Szenario umsetzen.
3. Simulierte Kunden und die Erzeugung von Anfragen und Bestellungen im Zeitschritt bauen.
4. Wortlaut über die Modell-Schicht erzeugen; Zustellung über die Eingangsschnittstelle an die Sammeladresse des Vertriebs.
5. Kategorien für die Einordnung ergänzen und dem Aufgabentyp „Kundenanfrage“ zuordnen.
6. Werkzeug „Marktdaten abrufen“ mit Unschärfe bauen und der Vorlage Marktforschung zuordnen.
7. Parameter des Szenarios mit der einfachen Vergleichsstrategie abstimmen; Leitstand-Kachel bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/market tests/unit/agents/agent-catalog.test.ts tests/unit/web/event-text.test.ts tests/unit/web/rights.test.ts && npx vitest run --project integration tests/integration/market tests/integration/purchasing && npx playwright test tests/e2e/control-room.spec.ts && npx playwright test tests/e2e/design-match.spec.ts -g control-room` (Datenbank mit `npm run db:up`).

- Die Rechenbeispiele aus dem Research ergeben exakt die erwarteten Nachfragemengen.
- Eigenschaften: höherer Preis nie mehr Nachfrage; mehr Bekanntheit nie weniger; gleicher Startwert gleiche Bestellungen.
- Eine Kundennachricht enthält die Mengen und Produkte aus dem Regelwerk; weicht der Text des Testmodells ab, gelten die Werte des Regelwerks.
- Eine erzeugte Anfrage landet bei der Sammeladresse des Vertriebs, wird eingeordnet und erzeugt eine Aufgabe „Kundenanfrage“.
- Das Werkzeug „Marktdaten abrufen“ liefert Werte innerhalb der festgelegten Unschärfe um die wahren Größen, wiederholbar je Startwert.
- Die Zahl der Modellaufrufe für Kundennachrichten bleibt je Simulationstag unter der festgelegten Obergrenze.
- Mit der einfachen Vergleichsstrategie bleibt die Firma über ein Simulationsjahr innerhalb der festgelegten Prüfgrößen.
- Eine Kundennachricht mit eingeschleuster Anweisung löst keine Aktion aus.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; die Rechenbeispiele liegen als Testdaten in `tests/`.
- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im laufenden Szenario treffen Kundenanfragen im Postfach des Vertriebs ein und erscheinen als Aufgaben.
- [x] Die Leitstand-Kachel „Auftragsbestand“ entspricht dem abgenommenen Entwurf.
- [x] Alle Marktparameter stehen im Szenario; im Code gibt es keine fest eingetragenen Marktwerte (per Suche belegt).

## Offene Fragen / Annahmen

- Die Abstimmung der Parameter ist nach diesem Task vorläufig. Endgültig beurteilen lässt sie sich erst mit dem Gesamtdurchlauf in Task_25.
- Annahme: Es gibt keine handelnden Wettbewerber; Wettbewerb steckt im Preisniveau des Markts.
- Annahme: Solange die Firma noch kein Produkt anbietet (vor Task_22 bis 24), erzeugt der Markt nur allgemeine Anfragen zu den Produktarten des Szenarios.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Aus Task_10 (09.12.2026):** Kunden als Stammdaten-Quelle des Platzhalter-Verfahrens anhängen (`GlossarySource`, `kind: 'KUNDE'`, Kurznamen als `aliases`), wie in Task_19 beschrieben.
- **Aus Task_14 (09.12.2026):** Kundenanfragen kommen als Nachricht von außen an eine Sammeladresse (z. B. `vertrieb@…`, `mail_group.create`) über `app.inbox.receive(...)`. Kategorien (z. B. Anfrage, Reklamation) legt das Szenario über `message_category.create` mit Aufgabentyp an (Rezept in `Roadmap/README.md`, Eintrag Task_14). Die Decision-KI liefert nur die Felder Kunde, Produkt, Menge, Frist; mehr gibt es nur über eine Erweiterung der Prüfung in `packages/core/src/inbox/decision.ts`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Marktmodell als reine Funktionen in `packages/core/src/market/market.ts` (Preis, Trend, Saison, Bekanntheit, Gedächtnis, Schock, Poisson, Tagesanfragen, Marktforschung, Vergleichsstrategie), Szenario-Format um `market` (alle Stellgrößen), `productKinds`, `customers`, `sales`, `marketEvents` erweitert; Tabellen `0019_market.sql`; Aktionen in `apps/server/src/market/actions/market-actions.ts`; Baustein `marketModule`; Anbindung `MarketConnector.research`; Aufbau von Ziel, Aufgabentyp `kundenanfrage`, Sammeladresse `vertrieb@…` und Kategorien Anfrage/Bestellung/Reklamation in `build()` aus dem Szenario; Werkzeug `market_data.read` in der Vorlage `market-research`; Kachel „Auftragsbestand“ (Stück, Anfragen, Bestellwünsche). **Abweichung:** Der Wortlaut entsteht nicht je Mail, sondern einmal im ersten Takt je Kunde, Produktart und Anliegen (16 Aufrufe je Lauf); „Lieferfähigkeit“ wirkt über das Kundengedächtnis (Antwort in der Geduld), weil Lieferungen erst mit Task_24 kommen.
- **Learnings & Stolpersteine:** Ein Modellaufruf der Außenwelt in jedem Takt verbraucht in Integrationstests die Skript-Antworten der Agenten. Kundenmails an den Vertrieb lösen außerdem Einordnung und Läufe des Vertriebs-Agenten aus – auch das verbraucht Skript-Antworten. Der Einkaufs-Test „gefälschte Rechnung“ fiel deshalb; mit Freigabe des Nutzers setzt seine ruhige Welt jetzt `market.maxMessagesPerDay = 0`. Marktereignisse im Szenario beginnen wie Lieferantenereignisse frühestens an Tag 1 (Parser). Der Firmentag wechselt beim Schraubenhersteller nach Takt 16 (Start 08:00), nicht nach 24 Takten. `ledger_accounts` hat keine Währung; die Währung des Markts liegt in `market_worlds.model`.
- **Wichtige Entscheidungen und ihre Gründe:** Die Zahlen stehen in `customer_requests` und im festen Datenblock der Mail; der Modelltext zählt nicht (Test mit „999 Stück“). Die wahren Parameter liegen in `market_worlds` (nur die simulierte Anbindung liest sie), die Marktforschung bekommt Schätzwerte je 30-Tage-Zeitraum aus einer eigenen Zufallsfolge. Der Prompt für den Wortlaut nennt keinen Kundennamen. Kunden sind Platzhalter-Stammdaten nur mit vollem Namen (Teile wie „Anlagen“, „Werkstatt“ sind gewöhnliche Wörter). Eingeschleuste Mails sind normale Mails ohne Anfrage-Zeile und ohne Modellaufruf.
- **Auswirkungen auf Folge-Tasks:** Andockpunkte in Task_21 bis Task_25 eingetragen (Testskripte und ruhiger Markt, Werkzeugausgabe für den Marktbericht, Kampagnen und Angebotspreis, Abschluss einer Anfrage und Kachel, Vergleichsstrategie und Angriff). `market_offer.set` ist der Weg für Preise; Kampagnen brauchen in Task_23 einen Speicherort.
- **Hinweise zu Tests und Befehlen:** Task-Testbefehl oben. Integrationstests brauchen Docker Desktop und `npm run db:up`. Für den Bildvergleich erst die Entwurfsbilder mit `npx playwright test tests/e2e/design-match.spec.ts -g "design reference: control-room" --update-snapshots` erneuern, dann die App-Seite ohne `--update-snapshots` prüfen.
