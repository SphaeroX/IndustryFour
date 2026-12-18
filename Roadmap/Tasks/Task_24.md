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

Task-Testbefehl: wird vom ausführenden Agenten nach `docs/testing.md` ergänzt (nur die Tests dieses Tasks, nie die komplette Suite).

- Ein Vorhaben durchläuft Kalkulation und Marktauftritt; am Ende ist das Produkt verkaufsfähig angelegt und der Markt erzeugt Anfragen dazu.
- Die berechneten Stückkosten stimmen exakt mit der Handrechnung überein, auch wenn das Testmodell andere Zahlen nennt.
- Ohne Freigabe des Geschäftsführers gibt es keinen gültigen Preis.
- Das freigegebene Werbebudget ist im Hauptbuch gebucht und hebt die Bekanntheit gemäß Marktmodell; ohne Freigabe geschieht beides nicht.
- Liegt der Zielpreis unter den Stückkosten, geht das Vorhaben mit Begründung zurück.
- Vom Produkt aus sind Stückliste, Fertigungsablauf, Kalkulation und Preis über Verknüpfungen erreichbar.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [ ] Im laufenden Szenario lässt sich ein Vorhaben im Browser vom Projektauftrag bis zum verkaufsfähigen Produkt verfolgen; jede Freigabe liegt bei einem Menschen.
- [ ] Die Ansicht des Kampagnenplans nennt die Vereinfachung, dass nur Budget und Zeitraum wirken.
- [ ] Die Oberfläche entspricht dem abgenommenen Entwurf.

## Offene Fragen / Annahmen

- Annahme: Die Rolle „Kalkulation“ ist im ersten Szenario ein Agent; sie liegt bei der Buchhaltung, falls das Szenario keine eigene Stelle vorsieht.
- Annahme: Gemeinkosten gehen als ein fester Zuschlagssatz aus dem Szenario ein.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Entschieden am 18.12.2026 (Nutzer, noch in Task_23):** (1) Der Unit-Test „ten stages, three active“ aus Task_22 darf auf sieben aktive Stufen geändert werden (Idee bis Marktauftritt; Task_23 setzt ihn auf fünf). (2) Das neue Produkt ist eine dritte Produktart im Szenario, die der Markt kennt, die aber noch nicht eingeführt ist: Die Marktforschung sieht sie, Kunden fragen erst nach dem Marktauftritt an. (3) Das Werbebudget gilt mit der Freigabe des Geschäftsführers für genau diese Fassung des Kampagnenplans als freigegeben; danach überweist das System an eine simulierte Werbeagentur und bucht auf ein neues Konto „Werbeaufwand“, ohne zweite Zahlungsfreigabe.
- **Aus Task_16 (10.12.2026):** Die Typen `costing` (Kalkulation, `confidential`, Geld in Kleinsteinheiten) und `bill-of-materials` (Zeilen mit Menge und Einheit, Stückpreis) liegen in `apps/server/document-types/`; rechnen mit den Feldern, nie mit dem Text. Die Datenklasse eines Dokuments wirkt in jedem Modellaufruf, der es liest (`document.read`, Suche). Kosten von Modellaufrufen zu Projektaufgaben stehen je Projekt in `GET /api/costs` (`projects`).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
