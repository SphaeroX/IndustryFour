# Task_26: Vertrieb: Auftrag bis Zahlungseingang

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_26.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Auftrag aus Task_25 wird zum Fertigungsauftrag oder zur Lieferung ab Lager, zur Lieferung, zur Rechnung und zum Geldeingang auf dem Konto. Jeder Schritt ist mit dem vorigen verknüpft. Damit schließt sich der Kreis der simulierten Firma: von der Idee bis zum verdienten Geld.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_25 ist archiviert.
- **Entstehung:** Am 18.12.2026 mit Zustimmung des Nutzers aus Task_25 („Vertrieb bis Zahlungseingang“) abgeteilt: Task_25 Angebot bis Auftrag, Task_26 Auftrag bis Zahlungseingang, Task_27 Angriffe auf den Vertrieb; die Vergleichsfirma heißt seitdem Task_28.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 6 (Kunden), 7.5 (Änderungsverfolgung, Datenspur), 7.6 (Vertrieb) und 8 (durchgängige Abläufe).
  - **Aus früheren Tasks:** Auftrag und Angebot (25), Fertigungsaufträge und Ausschuss (21), Lager (19), Forderungen und Bank (18), Marktmodell (20).
  - **Andockpunkte aus Task_18 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Hauptbuch und simulierte Bank (Task_18)“; Regeln in `Roadmap/README.md`, Eintrag Task_18. Am Ende jedes Simulationstests `expectBooksBalanced(db, tenantId)` aus `tests/support/ledger.ts` aufrufen. Der eigene Baustein der Außenwelt gehört in `DEFAULT_SIMULATION_MODULES` (`apps/server/src/bank/bank-module.ts`), damit Server, e2e-Server und Tests ohne eigene Liste ihn zusammen mit der Bank nehmen; eine eigene Testliste nimmt `bankModule` dazu, wenn Geld fließt. Leitstand: die Kachel `kontostand` ist gebaut; im Bildvergleich (`tests/e2e/design-match.spec.ts`, `CONTROL_ROOM`) die eigene Kachel aus `designRemove` herausnehmen. Rechnung an Kunden: `ledger.record_invoice { side: 'receivable', counterparty, reference, amountMinor }` (1100/4000), Zahlungseingang aus der simulierten Außenwelt: `payment.receive { openItemId, amountMinor, idempotencyKey }` (1000/1100, Teilzahlung lässt den Rest offen).
  - **Andockpunkte aus Task_19 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Lager, Lieferanten und Beschaffung (Task_19)“; Regeln in `Roadmap/README.md`, Eintrag Task_19. Der Versandweg nach außen mit KI-Hinweis steht: Muster `supplier_message.send` (Anbindung `messaging`, `withAiNotice` aus `packages/core/src/purchasing/purchasing.ts`, Tabelle `outbound_messages` mit `ai_notice` genau bei Agenten). Lieferung ab Lager bucht den Abgang über `stock_movements` (siehe Task_21) und prüft `expectStockConsistent`. Eine Forderung bucht `recordInvoice` bzw. `ledger.record_invoice` mit `side: 'receivable'`.
  - **Andockpunkte aus Task_20 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Markt und Kunden (Task_20)“; Regeln in `Roadmap/README.md`, Eintrag Task_20. Jede Kundenmail hat eine Zeile in `customer_requests` (Zahlen des Regelwerks, `message_id`, Geduld); `customer_request.settle` (erster Takt jedes Tages) setzt sie auf `answered`, sobald die Aufgabe der Mail `documented`/`completed` ist, sonst nach `patienceDays` auf `expired`; das Kundengedächtnis (`memoryOf`) senkt danach die Anfragen dieses Kunden. Angebote und Aufträge sollten die Anfrage über `customer_requests.id` referenzieren und den Abschluss ggf. genauer fassen (z. B. „beantwortet“ erst mit gesendetem Angebot). Reklamationen: Kategorie `reklamation` (Art `complaint`) besteht; der Wortlaut des ersten Takts deckt nur `inquiry` und `order` ab (`WRITTEN_TYPES` in `market-module.ts`). Kachel `auftragsbestand`: heute Stück, Anfragen, Bestellwünsche (`OrderBookTileView`); „Angebote offen“, „Aufträge“, „Umsatz bisher“ und die Veränderung zum Vortag ergänzen und im Bildvergleich die Kurzfakten wieder vergleichen (`tests/e2e/design-match.spec.ts`, `CONTROL_ROOM`).
  - **Andockpunkte aus Task_21 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Produktion, Störungen und Kennzahlen (Task_21)“; Regeln in `Roadmap/README.md`, Eintrag Task_21. Fertigungsaufträge nur über `production_order.create { machineId, productKind, quantity }` (Gutmenge; Recht `production_order.create`, liegt an der Maschine); als System für einen Kundenauftrag einen Zwilling bauen oder die Aktion mit Systemrecht freischalten, und die Verknüpfung zum Kundenauftrag als eigene Spalte ergänzen. Fortschritt und Ende stehen in `production_orders` (`good`, `scrap`, `state`, Ereignis `production_order.completed`). Aufträge einer Maschine laufen in Reihenfolge ihres Anlegens; die Belegung einer Maschine für den Liefertermin ergibt sich aus offenen Aufträgen, Kapazität, Schichten (`production`) und dem Geschwindigkeitsverlust (`machineHour` in `packages/core/src/production/production.ts`). Für die Kette Reklamation → Maschine → Materiallieferant: Stundenzeilen `machine_hours` tragen den Auftrag, der Lieferant des Hauptmaterials kommt aus dem letzten Wareneingang (`production.due`, `lastSupplier`). Am Ende jedes Tests `expectBooksBalanced` und `expectStockConsistent`.
  - **Andockpunkte aus Task_22 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Produktentstehung: Idee bis Projektstart (Task_22)“. Die Stufen „Fertigung“ und „Abschluss“ stehen im Stufenmodell (`active: false`); der Kundenauftrag des Leitablaufs kann ein Vorhaben über `ventures.project_id` mit seinem Projekt verknüpfen. Tests mit skriptierten Agenten nutzen eine ruhige Szenario-Variante (im Browser `schraubenhersteller-ruhig` aus `scripts/e2e-server.ts`).
  - **Andockpunkte aus Task_25 (Stand 18.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Vertrieb: Angebot bis Auftrag (Task_25)“; Regeln in `Roadmap/README.md`, Eintrag Task_25. Ein angenommenes Angebot legt genau einen Auftrag in `sales_orders` an (Verweise auf `offers` und `customer_requests`, Menge, Preis, Summe, zugesagter Liefertag `delivery_day`, Ereignis `sales_order.created`); daran knüpfen Fertigungsauftrag, Lieferung und Rechnung an (eigene Spalten am Auftrag oder an `production_orders`). Der Liefertermin rechnet schon die angenommenen Aufträge ohne Fertigungsauftrag mit ein (`promisedDelivery` in `apps/server/src/sales/actions/offer-actions.ts`, `deliveryPlan` in `packages/core/src/sales/offers.ts`): Sobald ein Fertigungsauftrag zum Kundenauftrag gehört, darf er dort nicht doppelt zählen, und Fertigwarenbestand soll den Termin verkürzen (offener Punkt, im Kommentar von `deliveryPlan` vermerkt). Kachel `auftragsbestand`: „Angebote offen“ = `offers` mit Status `sent`, „Aufträge“ = `sales_orders`. Kundennachrichten nach außen nehmen den Weg von `offer.send` (Anbindung `messaging`, `withAiNotice`, `outbound_messages.customer_id`). Browser-Drehbuch bis zum Auftrag: `tests/e2e/offers.spec.ts` mit der Variante `schraubenhersteller-angebote`. Im Spiellauf sind die menschlichen Stellen unbesetzt: Die Kundenanfrage geht direkt an den Vertriebs-Agenten.
  - **Design:** Leitstand-Kachel „Auftragsbestand“ vervollständigen; übrige Ansichten aus vorhandenen Bausteinen. Screen: `docs/design/screens/leitstand.html`, Kachel `data-tile="auftragsbestand"`.

## Umfang

**Gehört dazu:**

- Aus einem Auftrag Fertigungsauftrag oder Lieferung ab Lager.
- Lieferung, Rechnung als Forderung, Zahlungseingang nach Zahlungsziel über die simulierte Bank, Ausgleich des offenen Postens.
- Reklamation: Hoher Ausschuss oder Lieferverzug lösen nach Regel eine Reklamation des Kunden aus; sie wird eingeordnet und als Aufgabe geführt.
- Durchgehende Verknüpfung: Anfrage, Angebot, Auftrag, Fertigungsauftrag, Lieferung, Rechnung, Zahlung; im Browser jede Station mit einem Klick von der vorigen.
- Leitstand-Kachel „Auftragsbestand“ mit Anfragen, offenen Angeboten, Aufträgen und Umsatz.

**Gehört nicht dazu:**

- Angebot, Versand und Kundenentscheidung (Task_25); Angriffe (Task_25, Task_27).
- Teillieferungen, Gutschriften, Mahnwesen, Rabattstaffeln, Rahmenverträge.
- Umsatzsteuer und Versandkosten.
- Automatische Ursachenforschung bei Reklamationen (Ausbaustufe 7); hier entsteht nur die verknüpfte Datenspur.

## Hinweise und Tipps

- **Jede Stufe nur einmal.** Ein Auftrag erzeugt genau einen Fertigungsauftrag, eine Lieferung genau eine Rechnung, eine Zahlung gleicht genau einen Posten aus. Wiederholte Läufe und doppelte Ereignisse dürfen nichts verdoppeln (eindeutige Aufrufkennung, Task_12).
- **Die Kette ist das eigentliche Ergebnis.** Von der Zahlung muss man rückwärts bis zur Kundenmail kommen und von der Reklamation zum Fertigungsauftrag, zur Maschine und zum Materiallieferanten. Darauf baut später die Änderungsverfolgung (Konzept, Abschnitt 7.5).
- **Prüfsummen am Testende** (Task_18), dazu: Summe der Rechnungen gleich Summe aus Zahlungen und offenen Forderungen.

## Umsetzungsschritte

1. Aus dem Auftrag Fertigungsauftrag oder Lieferung ab Lager.
2. Lieferung, Rechnung, Zahlungseingang und Ausgleich über Hauptbuch und Bank.
3. Reklamation aus Ausschuss oder Verzug nach Regel auslösen und als Aufgabe führen.
4. Verknüpfungskette durchgängig herstellen und im Browser zeigen; Leitstand-Kachel vervollständigen.
5. Tests schreiben, darunter der Durchlauf vom Auftrag bis zur Zahlung.

## Tests


Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/sales/fulfilment.test.ts && npx vitest run --project integration tests/integration/sales/fulfilment.test.ts tests/integration/simulation/simulation.test.ts && npx playwright test tests/e2e/fulfilment.spec.ts`

- Durchlauf: Ein Auftrag wird gefertigt oder ab Lager geliefert, berechnet und bezahlt; das Hauptbuch stimmt.
- Von der Zahlung führt die Verknüpfungskette lückenlos zurück bis zur Kundenmail, und von einer Reklamation bis zu Maschine und Materiallieferant.
- Wiederholte Läufe erzeugen keinen zweiten Fertigungsauftrag, keine zweite Rechnung und keinen doppelten Zahlungsausgleich.
- Hoher Ausschuss in einem Auftrag löst eine Reklamation aus, die als Aufgabe erscheint.
- Lieferverzug löst nach Regel eine Reklamation aus.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs und die Abstimmung von Rechnungen, Zahlungen und Forderungen.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im laufenden Szenario lässt sich im Browser ein Auftrag von der Kundenmail bis zum Geldeingang verfolgen; jede Station ist mit einem Klick von der vorigen aus erreichbar.
- [x] Die Leitstand-Kachel „Auftragsbestand“ entspricht dem abgenommenen Entwurf.
- [x] Die Verknüpfungskette ist in `Roadmap/README.md` beschrieben, damit spätere Ausbaustufen darauf aufbauen können.

## Offene Fragen / Annahmen

- Annahme: Ein Auftrag wird vollständig geliefert; Teillieferungen gibt es nicht.
- Annahme: Kunden zahlen innerhalb des Zahlungsziels aus dem Szenario, mit einer kleinen regelbasierten Verzugsquote; Zahlungsausfälle gibt es nicht.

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

- **Umgesetzt (und Abweichungen vom Plan):** Reine Regeln in `packages/core/src/sales/fulfilment.ts`, Migration `0026_fulfilment.sql` (Fertigware, Lieferungen, Verknüpfungsspalten), Systemaktionen `sales.fulfil`, `sales.ready`, `sales.deliver`, `sales.payments_due` und die Ansicht `sales_order.view`, Simulationsbaustein `salesModule` zwischen Markt und Bank, Seite `/sales-orders/:orderId` mit der Kette, Karte an der Aufgabe, Link im Hauptbuch und die drei Kurzfakten der Kachel „Auftragsbestand“. Abweichung: Die neuen Zahlen der Kachel stehen in einer eigenen Sicht `SimulationView.salesBook` (`SalesBookTileView`), weil ein bestehender Markttest `orderBook` genau vergleicht. Die Veränderung zum Vortag (Kennzahl-Delta) gibt es weiter nicht; im Bildvergleich bleibt sie verdeckt.
- **Learnings & Stolpersteine:** Ein Upsert mit negativer Menge verletzt die Prüfregel „nie negativ“, bevor der Konflikt aufgelöst wird; Abgänge der Fertigware deshalb als `update`. Der zugesagte Liefertermin plant ab dem Angebotstag, die Kundenentscheidung fällt am Folgetag, gefertigte Aufträge kommen meist einen Tag zu spät (offener Punkt in `Roadmap/README.md`; Szenario-Schwelle `complaintLateDays` deshalb 2). Zwei Fehler aus früheren Tasks traten durch längere Takte zutage und sind behoben: versteckte Spaltentitel (`sr-only`) in Tabellen verbreiterten das Hauptbuch auf dem Smartphone (`.table-wrap` jetzt `position: relative`), und „Ein Schritt“ hängte sich an einen noch laufenden Takt an, statt selbst zu schreiten (Route macht nach `step_running` ihren eigenen Schritt).
- **Wichtige Entscheidungen und ihre Gründe:** Alle Ware läuft durch die Fertigware, damit Lieferung ab Lager und aus Fertigung denselben Weg nehmen. Fertigungsaufträge für Kundenaufträge legt eine Systemaktion an (`createProductionOrder` mit derselben Prüfung wie `production_order.create`), weil das System keine Maschinenrechte hat. Reklamationen kommen als echte Kundenmail und werden wie jede Mail eingeordnet, damit sie als Aufgabe erscheinen und die Änderungsverfolgung dieselbe Spur sieht. Die Kachelzahlen prüft der Server mit dem Recht der Ansicht `sales_order.view` (`offer.read`).
- **Auswirkungen auf Folge-Tasks:** Task_27 kann Angriffe über Reklamationen oder Zahlungen an die Kette hängen (Andockpunkte dort). Task_28 bekommt Umsatz, Forderungen, Reklamationen und Verzug als Vergleichsgrößen. Jeder Simulationstest mit Aufträgen ruft `expectOrdersConsistent` auf.
- **Hinweise zu Tests und Befehlen:** Siehe `docs/testing.md`, Eintrag Task_26. Die Integrationsvarianten setzen `paymentTermDays` 2, damit die Zahlung im Test schnell kommt; die Reklamations-Mail braucht einen Skriptschritt `classified('reklamation')`. Der Browser-Test läuft unter `withScriptLock`, weil die Firma im Takt Modellaufrufe macht.
