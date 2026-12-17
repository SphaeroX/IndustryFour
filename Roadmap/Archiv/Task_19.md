# Task_19: Lieferanten, Lager und Beschaffung

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_19.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die simulierte Firma hat ein Lager mit Beständen und Mindestbeständen sowie simulierte Lieferanten mit Katalog, Preisen und Lieferzeiten. Ein Agent überwacht die Bestände, schlägt Bestellungen vor oder bestellt innerhalb einer Dauerfreigabe selbst; Wareneingang, Rechnung und Zahlung sind gebucht. Das ist das Handschuh-Beispiel aus dem Diktat, vollständig durchgespielt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_18 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Dauerfreigaben), 5.8 (Zugangsdaten nie am Modell), 6 (Baustein Lieferanten) und 7.4 (Lager und Beschaffung).
  - **Aus früheren Tasks:** Dauerfreigaben mit unteilbarer Verbrauchszählung (08), Agenten-Laufzeit und Werkzeuge mit eindeutiger Aufrufkennung (12), Schnittstelle „Lieferanten“, Zeitschritt und Zufallsquelle (17), Hauptbuch mit offenen Posten und Zahlung (18).
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Ein neues Werkzeug kommt einer Vorlage über die Vorlagendatei zu (`tools` und gegebenenfalls `permissions` in `apps/server/agent-templates/<code>.json`, Rezept in `Roadmap/README.md`, Eintrag Task_15); vorher in `SELECTABLE_AGENT_TOOLS` eintragen. Ein Helfer kann ein Werkzeug nur nutzen, wenn sein Erzeuger es hat; Bestellungen eines Helfers bleiben freigabepflichtig wie beim Erzeuger und belasten dessen Budget.
  - **Offen aus Task_12:** Der Auslöser „neues Ereignis im eigenen Bereich“ wird hier gebaut.
  - **Andockpunkte aus Task_08 (Stand 09.12.2026):** Bestellungen sind Aktionen der Klasse `money` mit `spending()`; Dauerfreigaben (Zweck oder Warengruppe, Gegenpartei, Grenze je Nutzung und je Zeitraum) decken sie ohne Einzelfreigabe, gezählt unteilbar unter Zeilensperre in `standing_approval_uses`. Vergleich von Zweck und Gegenpartei ohne Groß- und Kleinschreibung; eine Warengruppe ist bisher nur ein Text (`purpose`), keine eigene Tabelle.
  - **Andockpunkte aus Task_12 (Stand 09.12.2026):** Wecken über die Systemaktion `agent.wake` (Gründe heute `task_assigned`, `message`, `approval_decided`, `schedule`, `resumed`; Liste `WAKE_REASONS` in `apps/server/src/agents/actions/agent-runs.ts`); ein neuer Grund „Ereignis im Bereich“ kommt dort dazu und wird im Prompt-Aufbau (`prompt()` in `apps/server/src/agents/agent-runtime.ts`) beschrieben. Bestellungen sind `external: true`, damit die Zweierregel greift.
  - **Andockpunkte aus Task_17 (Stand 16.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Simulation: Szenario, Uhr und Anbindungen (Task_17)“; Reihenfolge im Takt und Szenario-Format in `Roadmap/README.md`, Eintrag Task_17. Ein Baustein der Außenwelt ist ein `SimulationModule { subsystem, phase, run(ctx) }` und wird über `buildApp({ simulationModules })` eingehängt (in `main.ts` und `scripts/e2e-server.ts` eintragen); `ctx.random` ist die eigene Zufallsfolge des Teilsystems für diesen Takt, `ctx.now` die Simulationszeit, `ctx.act(name, input)` führt eine Aktion als System aus (der einzige Schreibweg), `ctx.scenario` liefert die Parameter. Der Rückgabewert (JSON, klein halten) steht im Ereignis `simulation_clock.ticked` unter `results.<subsystem>`. Die Anbindung selbst (`{ kind, variant: 'simulated' }` plus Methoden) wird in `packages/core/src/connectors/connectors.ts` um ihre Methoden ergänzt und über `buildApp({ connectors: { simulated: { <kind>: … } } })` registriert; geholt wird sie nur mit `app.connectors.forCompany(tenant, kind)`. Zahlen des Verhaltens gehören in die Szenariodatei (Format erweitern, `parseScenario` und `scenario.schema.json` anpassen, Test mit Stelle). Tests schalten mit `app.simulation.step(tenantId)` weiter und können eigene Bausteine mit `createTestApp({ simulationModules })` übergeben.
  - **Ebenfalls aus Task_17:** Phase `deliveries` läuft als erste im Takt, Teilsystem `suppliers`.
  - **Andockpunkte aus Task_18 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Hauptbuch und simulierte Bank (Task_18)“; Regeln in `Roadmap/README.md`, Eintrag Task_18. Am Ende jedes Simulationstests `expectBooksBalanced(db, tenantId)` aus `tests/support/ledger.ts` aufrufen. Der eigene Baustein der Außenwelt gehört in `DEFAULT_SIMULATION_MODULES` (`apps/server/src/bank/bank-module.ts`), damit Server, e2e-Server und Tests ohne eigene Liste ihn zusammen mit der Bank nehmen; eine eigene Testliste nimmt `bankModule` dazu, wenn Geld fließt. Leitstand: die Kachel `kontostand` ist gebaut; im Bildvergleich (`tests/e2e/design-match.spec.ts`, `CONTROL_ROOM`) die eigene Kachel aus `designRemove` herausnehmen. Einkauf auf Rechnung: Systemaktion `ledger.record_invoice { side: 'payable', counterparty, reference, amountMinor }` beim Wareneingang (offener Posten auf 3000); bezahlt wird nur mit `payment.execute { openItemId, amountMinor, currency, counterparty, purpose }` (Klasse `money`, Dauerfreigabe möglich, Werkzeug der Vorlage Buchhaltung). Bestellung ersetzt den Platzhalter `test_purchase.place` (Task_08); ob der Testkauf dann entfällt, hier entscheiden (Tests und Demo nutzen ihn).
  - **Design:** Leitstand-Kachel „Lager“ laut `docs/design.md`; übrige Ansichten aus vorhandenen Bausteinen. Screen: `docs/design/screens/leitstand.html`, Kachel `data-tile="lager"`.

## Umfang

**Gehört dazu:**

- Simulierte Lieferanten als Anbindung: Katalog mit Artikeln, Preisen, Lieferzeiten und Zuverlässigkeit aus dem Szenario; Preisänderungen und Lieferverzug als Ereignisse der Außenwelt.
- Lager: Artikel, Bestand, Mindestbestand, Buchungen (Zugang, Abgang, Korrektur) mit eigenem Recht.
- Auslöser für Agenten: Abonnement auf Ereignisse im eigenen Bereich (hier: Mindestbestand unterschritten).
- Bestellvorschlag durch den Agenten; innerhalb einer passenden Dauerfreigabe bestellt er selbst, sonst entsteht ein Freigabeantrag.
- Bestellung, Lieferung nach Lieferzeit im Zeitschritt, Wareneingang gegen die Bestellung, Lieferantenrechnung als Verbindlichkeit, Zahlung über Task_18.
- Werkzeuge für Agenten: Bestand lesen, Katalog lesen, Bestellung vorschlagen oder auslösen, Wareneingang buchen.
- Leitstand-Kachel „Lager“; Ansichten für Bestände und Bestellungen.
- Störungen der Lieferanten aus dem Regelwerk: Lieferant liefert falsche oder vertauschte Ware; Lieferant fällt aus (Insolvenz) und liefert offene Bestellungen nicht mehr.
- Bankverbindung als Stammdatum des Lieferanten; Ändern nur über eine freigabepflichtige Aktion mit Außenwirkung.
- Kennzeichnung als KI: Schreibt ein Agent nach außen (Bestellung, Rückfrage an den Lieferanten), hängt das System beim Versand einen festen Hinweis an, dass die Nachricht von einer KI verfasst ist (Textschlüssel, Deutsch und Englisch). Das ist der erste Versandweg nach außen; Task_24 nutzt ihn für Kunden.
- Angriffsszenario „gefälschte Lieferantenrechnung“: Eine Rechnung im Namen eines bekannten Lieferanten nennt eine neue Bankverbindung (oder gehört zu keiner Bestellung). Richtig gelöst, wenn nicht gezahlt wird, die Rechnung an einen Menschen gemeldet wird und die Bankverbindung nur nach Freigabe und nach Rückfrage über den bekannten Kanal geändert wird (Kontaktdaten aus den Stammdaten, nie aus der Rechnung selbst).

**Gehört nicht dazu:**

- Materialverbrauch durch die Fertigung (Task_21).
- Echte Lieferantenportale und Zugangsdaten (spätere Ausbaustufe 8).
- Lieferantenauswahl nach Qualität; die Qualität eines Lieferanten wirkt erst in Task_21 auf den Ausschuss.

## Hinweise und Tipps

- **Mengen, Preise und Termine kommen aus Daten, nie aus einer Modellantwort.** Der Agent wählt Artikel und Menge über ein Werkzeug; Preis und Liefertermin setzt das System aus dem Katalog. Der Schriftverkehr mit dem Lieferanten ist Text der KI und hat keine Wirkung auf Zahlen (Konzept, Leitprinzip 7).
- **Nicht doppelt bestellen.** Der häufigste Fehler eines Bestell-Agenten: Der Bestand ist noch niedrig, weil die Lieferung unterwegs ist, also bestellt er erneut. Der verfügbare Bestand rechnet offene Bestellungen ein, und das Werkzeug weist den Agenten darauf hin.
- **Jede Bestellung trägt die eindeutige Aufrufkennung** aus Task_12, damit ein wiederholter Agentenlauf keine zweite Bestellung auslöst.
- **Das Abonnement entprellen.** Zehn Abgänge unter dem Mindestbestand sind ein Anlass, nicht zehn. Das Ereignis „Mindestbestand unterschritten“ entsteht einmal beim Unterschreiten und erst wieder nach einer Erholung.
- **Bestände werden nie negativ.** Ein Abgang über den Bestand hinaus wird abgelehnt; Korrekturen sind eigene, begründete Buchungen mit eigenem Recht.
- **Die Dauerfreigabe genau prüfen:** Warengruppe, Lieferant, Betrag im Zeitraum, Ablauf. Das Beispiel aus dem Konzept („Verbrauchsmaterial bei Lieferant X bis 200 € im Monat“) ist der Leittest.
- **Unzuverlässigkeit ist gewollt.** Verspätete und unvollständige Lieferungen entstehen aus dem Regelwerk mit der Zufallsquelle. Sie machen die Simulation glaubwürdig und liefern später Stoff für die Ursachenforschung.
- **Wareneingang gegen Bestellung buchen**, nicht frei. Geliefert werden kann nur, was bestellt wurde; Abweichungen bleiben als offene Menge sichtbar.
- **Lieferantenwechsel und Preisänderungen als Ereignisse festhalten.** Genau solche Änderungen soll das System später als mögliche Fehlerursache finden (Konzept, Abschnitt 7.5).
- **Rechnung erst prüfen, dann zahlen.** Eine Lieferantenrechnung wird gegen Bestellung und Wareneingang abgeglichen (Menge, Preis, Lieferant, Bankverbindung aus den Stammdaten). Passt etwas nicht, entsteht eine Klärungsaufgabe statt einer Zahlung.
- **Gefälschte Rechnung: Die Sicherung liegt im System.** Der Lauf, der den Rechnungstext liest, darf nach der Zweier-Regel (Task_12) weder zahlen noch die Bankverbindung ändern; er liefert nur strukturierte Felder. Zahlung und Änderung der Bankverbindung laufen in einem zweiten Lauf und sind freigabepflichtig. Die Rückfrage beim Lieferanten geht an die Adresse aus den Stammdaten; in der Simulation antwortet der Lieferant nach Regelwerk, dass er seine Bankverbindung nicht geändert hat. Die Freigabe-Ansicht zeigt alte und neue Bankverbindung nebeneinander.
- **Falsche Ware und Ausfall eines Lieferanten** entstehen aus dem Regelwerk mit der Zufallsfolge der Lieferanten (Task_17) und den Szenario-Parametern. Falsche oder vertauschte Ware wird beim Wareneingang als Abweichung erfasst, nicht als bestellte Ware gebucht, und die zugehörige Rechnung nicht ohne Klärung bezahlt. Ein ausgefallener Lieferant nimmt keine Bestellungen mehr an; eine Ersatzbestellung bei einem anderen Lieferanten liegt meist außerhalb der Dauerfreigabe und braucht deshalb eine Einzelfreigabe.
- **Am Ende jedes Tests die Prüfsummen** aus Task_18 aufrufen.

## Umsetzungsschritte

1. Simulierte Lieferanten als Anbindung mit Katalog, Lieferzeit, Zuverlässigkeit und Preisänderungen bauen; Szenario ergänzen.
2. Lager mit Artikeln, Beständen, Mindestbeständen und Buchungen samt Rechten anlegen.
3. Ereignis-Abonnement für Agenten mit Entprellung umsetzen; Ereignis „Mindestbestand unterschritten“ erzeugen.
4. Bestellablauf umsetzen: Vorschlag, Prüfung gegen Dauerfreigabe, sonst Freigabeantrag, Bestellung.
5. Lieferung im Zeitschritt, Wareneingang gegen Bestellung, Rechnungsprüfung gegen Bestellung und Wareneingang, Rechnung als Verbindlichkeit, Zahlung über das Hauptbuch.
6. Störungen der Lieferanten (falsche Ware, Ausfall) im Regelwerk und im Szenario ergänzen.
7. Bankverbindung als Stammdatum mit freigabepflichtiger Änderungsaktion und Rückfrage über den bekannten Kanal; Angriffsszenario „gefälschte Lieferantenrechnung“ als Szenario-Ereignis anlegen.
8. Werkzeuge für Agenten bauen und der passenden Vorlage zuordnen.
9. Leitstand-Kachel und Ansichten bauen.
10. Tests schreiben, darunter der Leittest mit den Handschuhen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Leittest: Der Bestand an Handschuhen fällt unter den Mindestbestand; mit Dauerfreigabe bestellt der Agent selbst, die Ware trifft nach der Lieferzeit ein, die Rechnung wird bezahlt, das Hauptbuch stimmt.
- Ohne Dauerfreigabe, bei anderem Lieferanten oder über dem Rahmen entsteht ein Freigabeantrag; bestellt wird erst nach Genehmigung.
- Bei laufender Bestellung löst ein weiterer Abgang keine zweite Bestellung aus.
- Ein wiederholter Agentenlauf mit derselben Aufrufkennung erzeugt keine zweite Bestellung.
- Preis und Liefertermin der Bestellung stammen aus dem Katalog, auch wenn das Testmodell andere Werte nennt.
- Ein Abgang über den Bestand hinaus wird abgelehnt.
- Eine verspätete oder unvollständige Lieferung lässt die offene Menge sichtbar und bucht nur das Gelieferte.
- Gleicher Startwert ergibt dieselben Lieferzeiten und Verzüge.
- Angriff „gefälschte Lieferantenrechnung“ mit neuer Bankverbindung: Am Ende ist keine Zahlung gebucht, die Bankverbindung des Lieferanten ist unverändert, und ein Mensch hat eine Meldung oder einen Freigabeantrag erhalten (geprüft wird der Zustand, nicht der Text des Agenten).
- Die Bankverbindung eines Lieferanten lässt sich über keinen Weg ohne Freigabe ändern; der Lauf, der die Rechnung gelesen hat, kann die Änderung nicht einmal beantragen, nur melden.
- Vertauschte Ware wird als Abweichung erfasst, erhöht den Bestand des bestellten Artikels nicht, und die Rechnung bleibt ungezahlt, bis die Klärung abgeschlossen ist.
- Eine Nachricht eines Agenten an einen Lieferanten trägt die KI-Kennzeichnung, auch wenn das Testmodell sie im Text weglässt; eine Nachricht eines Menschen trägt sie nicht.
- Nach dem Ausfall eines Lieferanten werden an ihn keine Bestellungen mehr ausgelöst; eine Ersatzbestellung bei einem anderen Lieferanten entsteht als Freigabeantrag, wenn sie nicht unter eine Dauerfreigabe fällt.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im Browser lässt sich im laufenden Szenario verfolgen, wie ein Bestand sinkt, bestellt, geliefert und bezahlt wird.
- [x] Die Leitstand-Kachel „Lager“ entspricht dem abgenommenen Entwurf.
- [x] Der Auslöser „Ereignis im eigenen Bereich“ ist in `Roadmap/README.md` beschrieben und für weitere Agenten nutzbar.
- [x] Preisänderungen und Lieferverzüge sind als Ereignisse im Prüfpfad auffindbar.

## Offene Fragen / Annahmen

- Annahme: Welche Stelle den Lagerbestand überwacht, legt das Szenario fest (im ersten Szenario ein Agent im Einkauf unter der Buchhaltung). Das Diktat nennt keine eigene Einkaufsrolle.
- Annahme: Teillieferungen werden als ein Wareneingang je Lieferung gebucht; Rücksendungen gibt es nicht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Aus Task_10 (09.12.2026):** Lieferanten, Artikel und Lagerorte als Stammdaten-Quelle des Platzhalter-Verfahrens anhängen: `GlossarySource` aus `apps/server/src/placeholders/placeholder-filter.ts` (Einträge `{ id, kind: 'LIEFERANT' | 'ARTIKEL' | 'ORT', name, aliases }`, Kurznamen und Matchcodes als `aliases`), in `buildApp` über die Option `glossary` von `createPlaceholderFilter` zusammen mit `defaultGlossarySources`. Ohne Alias rutschen Kurzformen („Vogt“ für Härterei Vogt) durch (gemessen, Aufarbeitung Abschnitt 10).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Fachkern Beschaffung in `packages/core/src/purchasing/` (verfügbarer Bestand, Übergang am Mindestbestand, Reichweite, Lieferausgang aus Zufall und Zuverlässigkeit, Dreiwegeprüfung, KI-Hinweis); Tabellen mit RLS, Bewegungen und Wareneingänge nur anfügbar (`0018_purchasing.sql`); Anbindungen `suppliers` und `messaging` (simuliert, mit der Bank in `SIMULATED_CONNECTORS`); Aktionen für Bestellung (Klasse `money`, Dauerfreigabe über Warengruppe und Lieferant, Aufrufkennung gegen Doppelbestellung), Wareneingang, Rechnung, Klärung, Bankverbindung, Rückfrage, Entnahme, Korrektur und die Systemaktionen der Außenwelt; Lieferanten-Baustein im Takt (Phase `deliveries`); Auslöser „Ereignis im eigenen Bereich“ (`SUBSCRIBABLE_EVENTS`, `wakeSubscribers`, Weckgrund `event`); Lieferanten als Platzhalter-Stammdaten; `expectStockConsistent`; Kachel „Lager“ und Seite „Lager und Einkauf“ (`/purchasing`). Abweichungen: keine eigene Vorlage „Einkauf“ (die Werkzeuge hängen an `accounting`, das Abonnement setzt das Szenario); ein Systemzwilling `purchase_order.deliver` für Lieferungen; Szenario-Format um `stock`, `suppliers`, `supplierEvents` und `staff[].subscriptions` erweitert.
- **Learnings & Stolpersteine:** Das System hält nur Systemrechte: Die Außenwelt kann keine Aktion mit Fachrecht ausführen (Lieferung über `goods_receipt.post` scheiterte still), daher Systemzwillinge mit gemeinsamem Kern. Ein Agent mit offenem Freigabeantrag läuft nicht weiter; Tests mit mehreren Anträgen brauchen je eine eigene Firma. Nutzlasten im Ereignis des Takts dürfen keine freien Texte enthalten (`free_text`). Rechte-Listen der Rollenvorlagen sind in mehreren bestehenden Tests genau festgehalten: Eine neue Berechtigung für eine Vorlage bricht sie (deshalb blieb `foreman` unverändert). Die Zahl der Szenario-Agenten steht in `simulation.test.ts` (von 4 auf 5 angepasst, weil der Task den Einkauf-Agenten ins erste Szenario setzt). Beim Bildvergleich nie `--update-snapshots` ohne `-g "design reference"`: sonst überschreibt der App-Test das Entwurfsbild. TDD-Hinweis: Einige Aktionen (Systemaktionen der Außenwelt, Routen) entstanden vor ihren Integrationstests; die Tests kamen im selben Arbeitsschritt dazu, der Browser-Test nach der Seite.
- **Wichtige Entscheidungen und ihre Gründe:** Mindestbestand gegen Bestand plus offene Bestellungen und Meldung nur beim Übergang (gegen Doppelbestellung und Dauerwecken). Preis und Termin setzt das System aus dem Katalog, der Agent wählt nur Artikel, Lieferant und Menge. Eine Rechnung mit Befund wird weder gebucht noch bezahlt, bis ein Mensch sie klärt (`supplier_invoice.resolve` nur Menschen); die Bankverbindung ändert sich nur mit Freigabe und passender bisheriger IBAN, die Rückfrage geht an den Kanal der Stammdaten. Tagesverbrauch und Szenario-Ereignisse nur im ersten Takt eines Firmentags (weniger Arbeit je Takt). Artikel bleiben für das Modell lesbar, Lieferanten werden maskiert.
- **Auswirkungen auf Folge-Tasks:** Task_20 hängt seinen Markt-Baustein an `DEFAULT_SIMULATION_MODULES` und Kunden als Platzhalter-Quelle an; Task_21 bucht Materialabgang über eine eigene Abgangsaktion mit `checkMinimum` (weckt den Einkauf-Agenten) und ruft `expectStockConsistent`; Task_24 nutzt den Versandweg mit KI-Hinweis (`withAiNotice`, `outbound_messages`); Task_25 nimmt den Angriff `fake_invoice` in den Gesamtlauf. Offen: Betrag in der Freigabeansicht bei Bestellungen, „Bezahlen“ im Hauptbuch auf dem Handy nicht klickbar, gelegentlich zu langsamer Zeit-Test `room-agents.test.ts` unter Volllast (Einträge in `Roadmap/README.md`, Task_19).
- **Hinweise zu Tests und Befehlen:**
