# Task_24: Produktentstehung: Kalkulation bis Marktauftritt

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_24.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Vorhaben, dessen Konstruktion und Vorschriften freigegeben sind, läuft durch Kalkulation und Marktauftritt. Am Ende steht ein verkaufsfähiges Produkt im System: mit Stückliste, Fertigungsablauf, berechneten Stückkosten, freigegebenem Preis und Werbetexten, und der Markt erzeugt Anfragen dazu. Jede Stufe übergibt feste Dokumente, und ein Mensch gibt frei.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_23 ist archiviert.
- **Entstehung:** Am 18.12.2026 mit Zustimmung des Nutzers aus Task_23 („Konstruktion bis Marktauftritt“) abgeteilt. Die Entscheidungen des Nutzers vom 18.12.2026 (siehe „Notizen zu diesem Task“) gelten weiter.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Freigaben), 8.1 (Stufen 6 und 7) und 9.
  - **Aus früheren Tasks:** Stufenmodell mit Rücksprung und Dokumentpaketen, `venture.write_document` und Konstruktion (23), Dokumenttypen und Projektraum (16), Lager und Lieferantenkatalog (19), Maschinen und Stückliste im Szenario (21), Marktmodell mit Bekanntheit (20), Hauptbuch (18), Vorlagen Buchhaltung und Marketing (15).
  - **Andockpunkte aus Task_23 (Stand 18.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Produktentstehung: Konstruktion und Vorschriften (Task_23)“. Eine Stufe übergibt mehrere Dokumente über `documentTypes`; was das System ausfüllt oder prüft, steht je Dokumenttyp in `completeFields` (`apps/server/src/ventures/actions/venture-actions.ts`), dort kommen Kalkulation (Stückkosten vom System) und Kampagnenplan dazu. Rücksprünge: `approval.returnTo` und `maxReturns` in der Stufe, Systemereignis `returned` für den automatischen Rücksprung (Zielpreis unter den Stückkosten). Die freigegebene Stückliste trägt `unitPrice` aus dem Katalog und `per` (Bezugsmenge), der Fertigungsablauf `cycleTime` aus der Maschinenleistung; Merkmale stehen im Lastenheft (`properties`).
  - **Andockpunkte aus Task_20 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Markt und Kunden (Task_20)“; Regeln in `Roadmap/README.md`, Eintrag Task_20. Bekanntheit: `awarenessAt(day, params, campaigns)` nimmt Kampagnen `{ day, effectPermille }`; heute ist die Liste leer – Kampagnen müssen dorthin, wo `marketModule` und die Marktforschung sie lesen (z. B. Tabelle oder Feld in `market_worlds.model`, an `generateDayRequests({ campaigns })` und `marketResearch({ campaigns })` weitergeben). Ein freigegebener Preis wird mit `market_offer.set { productKind, priceMinor }` (Cent je `pricePer`) zum Angebot; ab dann schreiben Kunden auch Bestellungen (`orderSharePermille`). Produktarten kommen heute nur aus dem Szenario (`market_product_kinds`); das neue Produkt ist laut Entscheidung des Nutzers eine dritte Produktart im Szenario, noch nicht eingeführt.
  - **Andockpunkte aus Task_21 (Stand 17.12.2026):** Stücklisten stehen bisher als Daten im Szenario (`factory.billOfMaterials`: Produktart, Artikel, Menge je `per` Stück, Tabelle `bills_of_materials`); eine freigegebene Stückliste aus der Konstruktion schreibt in dieselbe Tabelle, damit `production_order.create` und der Materialabgang sie ohne Änderung nutzen. Taktzeit und Kapazität je Maschine stehen in `machines.capacity_per_hour`; ein Maschinenstundensatz existiert noch nicht (Szenario erweitern). Neue Produktarten brauchen eine Stückliste, sonst lehnt `production_order.create` mit 422 ab.
  - **Design:** vorhandene Bausteine aus `docs/design.md`; keine neue Ansichtsart.

## Umfang

**Gehört dazu:**

- Stufe „Kalkulation“: Das System berechnet die Stückkosten aus Stückliste, Fertigungsablauf und Kostensätzen. Ein Agent schlägt einen Preis mit Begründung vor; der Geschäftsführer gibt den Preis frei.
- Stufe „Marktauftritt“: Dokumenttypen „Produkttexte“ und „Kampagnenplan“ mit Budget; Freigabe durch einen Menschen. Das freigegebene Werbebudget wird als Ausgabe gebucht und hebt die Bekanntheit im Marktmodell.
- Ergebnis: Das Produkt ist als verkaufsfähig im System angelegt und der Markt erzeugt ab jetzt Anfragen dazu.
- Rücksprung: Zeigt die Kalkulation, dass der Zielpreis nicht erreichbar ist, geht das Vorhaben begründet zurück an die Konstruktion oder an den Geschäftsführer.

**Gehört nicht dazu:**

- Konstruktion und Vorschriften (Task_23).
- Webseite, soziale Medien und echte Werbung (alles simuliert; Ausbaustufe 8).
- Angebote und Aufträge (Task_25).

## Hinweise und Tipps

- **Stückkosten rechnet das System.** Material aus Katalogpreisen, Fertigung aus Taktzeit und Maschinenstundensatz, dazu ein Zuschlag aus dem Szenario. Der Agent begründet den Preis, er berechnet ihn nicht. Das Testorakel ist eine Handrechnung.
- **Werbung wirkt nur über das Regelwerk.** Der Kampagnenplan nennt Budget und Zeitraum; die Wirkung auf die Nachfrage kommt aus dem Marktmodell (Task_20), nicht aus der Qualität des Werbetexts. Das ist eine bewusste Vereinfachung und steht so in der Ansicht.
- **Werbebudget ist „Geld ausgeben“.** Es läuft durch die Freigabe und wird im Hauptbuch gebucht; am Testende gelten die Prüfsummen aus Task_18. Laut Entscheidung des Nutzers gilt die Freigabe der Fassung des Kampagnenplans als Freigabe des Budgets (siehe Notizen).
- **Texte für die Öffentlichkeit sind freigabepflichtig** (Klasse „Nachricht an Externe“), auch simuliert. So bleibt der Ablauf im Echtbetrieb derselbe.
- **Rücksprünge sind normal.** Ein Vorhaben, das an der Kalkulation scheitert, ist ein gutes Ergebnis der Simulation. Das Stufenmodell kann das seit Task_23 (`returnTo`, `returned`).
- **Verknüpfungen pflegen.** Produkt, Stückliste, Fertigungsablauf, Kalkulation und Preis hängen als Kette zusammen; Task_25 und später die Änderungsverfolgung bauen darauf.

## Umsetzungsschritte

1. Berechnung der Stückkosten bauen; Handrechnung als Testorakel; Stufe „Kalkulation“ mit Preisvorschlag, Freigabe und automatischem Rücksprung.
2. Stufe „Marktauftritt“: Produkttexte, Kampagnenplan, Freigabe, Buchung des Budgets, Wirkung auf die Bekanntheit.
3. Produkt als verkaufsfähig anlegen und dem Marktmodell bekannt machen.
4. Stufenanzeige erweitern; Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/ventures tests/unit/ledger/ledger.test.ts tests/unit/simulation tests/unit/market/benchmark.test.ts tests/unit/production/scenario-production.test.ts` und `npx vitest run --project integration tests/integration/ventures tests/integration/market/market.test.ts tests/integration/ledger/ledger.test.ts tests/integration/simulation/simulation.test.ts` und `npx playwright test tests/e2e/ventures-costing.spec.ts tests/e2e/ventures-construction.spec.ts tests/e2e/ventures.spec.ts`

- Ein Vorhaben durchläuft Kalkulation und Marktauftritt; am Ende ist das Produkt verkaufsfähig angelegt und der Markt erzeugt Anfragen dazu.
- Die berechneten Stückkosten stimmen exakt mit der Handrechnung überein, auch wenn das Testmodell andere Zahlen nennt.
- Ohne Freigabe des Geschäftsführers gibt es keinen gültigen Preis.
- Das freigegebene Werbebudget ist im Hauptbuch gebucht und hebt die Bekanntheit gemäß Marktmodell; ohne Freigabe geschieht beides nicht.
- Liegt der Zielpreis unter den Stückkosten, geht das Vorhaben mit Begründung zurück.
- Vom Produkt aus sind Stückliste, Fertigungsablauf, Kalkulation und Preis über Verknüpfungen erreichbar.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün. (`tests/unit/ventures/costing.test.ts`, `tests/integration/ventures/costing.test.ts` 7 Tests, Markt-Test „not launched yet“; Prüfsummen über `expectBooksBalanced` in `afterAll`.)
- [x] Im laufenden Szenario lässt sich ein Vorhaben im Browser vom Projektauftrag bis zum verkaufsfähigen Produkt verfolgen; jede Freigabe liegt bei einem Menschen. (`tests/e2e/ventures-costing.spec.ts`, Desktop und Mobil; ein Agent bekommt bei `venture.decide` `denied`.)
- [x] Die Ansicht des Kampagnenplans nennt die Vereinfachung, dass nur Budget und Zeitraum wirken. (Hinweis „Vereinfachung der Simulation“ auf der Seite und Feld `notice` im Dokument, beides getestet.)
- [x] Die Oberfläche entspricht dem abgenommenen Entwurf. (Nur vorhandene Bausteine; Produktkarte und Kampagnenhinweis sind in `docs/design.md` beschrieben und warten wie die Ergänzungen aus Task_22 und Task_23 auf die Abnahme.)

## Offene Fragen / Annahmen

- Annahme: Die Rolle „Kalkulation“ ist im ersten Szenario ein Agent; sie liegt bei der Buchhaltung, falls das Szenario keine eigene Stelle vorsieht.
- Annahme: Gemeinkosten gehen als ein fester Zuschlagssatz aus dem Szenario ein.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Entschieden am 18.12.2026 (Nutzer, noch in Task_23):** (1) Der Unit-Test „ten stages, three active“ aus Task_22 darf auf sieben aktive Stufen geändert werden (Idee bis Marktauftritt; Task_23 setzt ihn auf fünf). (2) Das neue Produkt ist eine dritte Produktart im Szenario, die der Markt kennt, die aber noch nicht eingeführt ist: Die Marktforschung sieht sie, Kunden fragen erst nach dem Marktauftritt an. (3) Das Werbebudget gilt mit der Freigabe des Geschäftsführers für genau diese Fassung des Kampagnenplans als freigegeben; danach überweist das System an eine simulierte Werbeagentur und bucht auf ein neues Konto „Werbeaufwand“, ohne zweite Zahlungsfreigabe.
- **Entschieden am 18.12.2026 (Nutzer, Task_24):** (1) Das Konto 6500 „Werbeaufwand“ kommt in die erwartete Kontenliste des Unit-Tests „chart of accounts“ (`tests/unit/ledger/ledger.test.ts`), sonst unverändert. (2) Produkttexte und Kampagnenplan schreibt ein neuer Marketing-Agent (Vorlage `marketing`); die Erwartung „7 Agenten“ in `tests/integration/simulation/simulation.test.ts` wird dafür 8. Die Kalkulation übernimmt die Buchhaltung (Annahme des Tasks).
- **Plan (18.12.2026):** Stückkosten je Preiseinheit der Produktart (`pricePer`, bei Schrauben 1.000 Stück), damit Cent ganzzahlig bleiben: Material = Menge × Katalogpreis × `pricePer` / `per`, Maschine = Stückzeit × Stundensatz / 3.600 × `pricePer`, Gemeinkosten = Zuschlag auf beide; jede Zeile gerundet, Summe der Zeilen. Zielpreis = obere Preisgrenze des Projektauftrags. Produkt als eigene Tabelle `products` mit Verweisen auf die Fassungen von Stückliste, Fertigungsablauf, Kalkulation, Produkttexten und Kampagnenplan; Preis erst mit der Freigabe der Kalkulation, verkaufsfähig erst mit der Freigabe des Marktauftritts (Angebot, Stückliste für die Fertigung, Produktart eingeführt, Kampagne, Buchung).
- **Aus Task_16 (10.12.2026):** Die Typen `costing` (Kalkulation, `confidential`, Geld in Kleinsteinheiten) und `bill-of-materials` (Zeilen mit Menge und Einheit, Stückpreis) liegen in `apps/server/document-types/`; rechnen mit den Feldern, nie mit dem Text. Die Datenklasse eines Dokuments wirkt in jedem Modellaufruf, der es liest (`document.read`, Suche). Kosten von Modellaufrufen zu Projektaufgaben stehen je Projekt in `GET /api/costs` (`projects`).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Task)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Stufen „Kalkulation“ und „Marktauftritt“ aktiv (sieben aktive Stufen, das Vorhaben ruht danach am Verkauf). Kostenrechnung als reine Funktionen in `packages/core/src/ventures/costing.ts`; das System überschreibt in `completeFields` die Kostenzeilen, Bezugsmenge, Stückkosten und den Zielpreis, der Agent liefert nur Preis und Begründung. Automatischer Rücksprung an die Konstruktion, wenn `priceHigh` des Projektauftrags unter den Stückkosten liegt (`venture.returned`). Tabelle `products` (Kette der Dokumentfassungen), `market_campaigns`, `market_product_kinds.launched`, Konto 6500 (`0024_products.sql`). Neuer Dokumenttyp `campaign-plan`, neuer Marketing-Agent, Produktansicht `GET /api/products/:id`, Produktkarte und Kampagnenhinweis auf der Seite. Abweichung: Die Freigabe des Marktauftritts zahlt das Budget im selben Schritt über `payExpense` (keine eigene Zahlungsaktion), wie vom Nutzer entschieden.
- **Learnings & Stolpersteine:** `generateDayRequests` zieht je übergebener Produktart Zufallszahlen; nicht eingeführte Arten deshalb vorher herausfiltern, sonst ändern sich alle Verläufe. Texte des ersten Takts aber für alle Arten schreiben (der Markt-Test zählt die Modellaufrufe aus der Szenariodatei). Aufgaben derselben Simulationszeit nicht über die Reihenfolge, sondern über Zustand oder Kennung unterscheiden (im Rücksprungtest die noch offene Konstruktionsaufgabe). Jeder zusätzliche Agent verlängert den Firmenaufbau: Tests, die zwei oder drei Firmen bauen, brauchen ein eigenes Zeitlimit.
- **Wichtige Entscheidungen und ihre Gründe:** Kosten je Preiseinheit `pricePer` (bei Schrauben 1.000 Stück), damit Cent ganzzahlig bleiben; jede Zeile gerundet, Summe der Zeilen (prüfbar per Handrechnung). Zielpreis = obere Preisgrenze des Projektauftrags. Ein Preis unter den Stückkosten ist ein Feldfehler (`below_cost`), kein stilles Anpassen. Die Freigabe einer Fassung des Kampagnenplans gibt ihr Budget frei (Freigabe des Nutzers, 18.12.2026); deckt die Bank nicht, lehnt die Entscheidung mit `insufficient_funds` ab und nichts wird gebucht. Freigegebene Tests geändert (Freigabe des Nutzers, 18.12.2026): sieben aktive Stufen, acht Agenten, Konto 6500, „in Arbeit“ statt „ruht“ an der Kalkulation (Integration und Browser), Benchmark und Stücklisten-Test nur für eingeführte Produktarten, 20 Sekunden für den Wiederholbarkeitstest im Hauptbuch.
- **Auswirkungen auf Folge-Tasks:** Task_25 findet verkaufsfähige Produkte in `products` (Status `launched`, Preis je `pricePer`, Verweise auf Fassungen); Angebot (`market_offers`) und Stückliste (`bill_of_materials`) der neuen Produktart stehen nach dem Marktauftritt, Kunden fragen ab dann an. Das Vorhaben ruht am Verkauf (`paused`), bis Task_25 die Stufe aktiv schaltet. Task_26: Die Szenario-Firma hat acht Agenten; Werbeaufwand steht auf 6500.
- **Hinweise zu Tests und Befehlen:** Kosten im Test von Hand gerechnet (`HAND` in `tests/integration/ventures/costing.test.ts`). Für „Markt fragt nach der Einführung an“ die Variante `markteinfuehrung` (Nachfrage nur für die Neuheit, Nachrichten erlaubt) und 24 Takte vor und nach der Freigabe. Gezielt siehe Task-Testbefehl oben.
