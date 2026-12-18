# Task_23: Produktentstehung: Konstruktion und Vorschriften

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_23.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein gestartetes Produktvorhaben läuft durch Konstruktion und Hinweise zu Vorschriften. Am Ende liegen freigegebenes Lastenheft, Stückliste und Fertigungsablauf sowie bestätigte Hinweise zu Vorschriften im Projektraum, und das Vorhaben steht an der Kalkulation. Jede Stufe übergibt feste Dokumente, und ein Mensch gibt frei.

Geteilt am 18.12.2026 mit Zustimmung des Nutzers: Kalkulation, Marktauftritt und das verkaufsfähige Produkt sind jetzt Task_24.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_22 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Freigaben; Vorschriften nur als Hinweis), 8.1 (Stufen 4 bis 7) und 9 (Risiko „falsche Aussagen zu Vorschriften“).
  - **Aus früheren Tasks:** Stufenmodell und Projektauftrag (22), Dokumenttypen und Projektraum (16), Lager und Lieferantenkatalog (19), Maschinen und Stückliste im Szenario (21), Marktmodell mit Bekanntheit (20), Hauptbuch (18), Vorlagen Konstruktion, Vorschriften, Marketing (15).
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Im Katalog gibt es keine Vorlage „Vorschriften“; die neun Vorlagen sind Marktforschung, Projektleitung, Konstruktion (`design-engineering`), Verfahrensentwicklung, Marketing, Vertrieb, Buchhaltung, Instandhaltung, Unternehmensberatung. Die Stufe „Vorschriften“ übernimmt entweder die Konstruktion (Werkzeug in `design-engineering.json`) oder eine neue Vorlagendatei; beides ohne Code-Änderung am Katalog.
  - **Andockpunkte aus Task_20 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Markt und Kunden (Task_20)“; Regeln in `Roadmap/README.md`, Eintrag Task_20. Bekanntheit: `awarenessAt(day, params, campaigns)` nimmt Kampagnen `{ day, effectPermille }`; heute ist die Liste leer – Kampagnen müssen dorthin, wo `marketModule` und die Marktforschung sie lesen (z. B. Tabelle oder Feld in `market_worlds.model`, an `generateDayRequests({ campaigns })` und `marketResearch({ campaigns })` weitergeben). Ein freigegebener Preis wird mit `market_offer.set { productKind, priceMinor }` (Cent je `pricePer`) zum Angebot; ab dann schreiben Kunden auch Bestellungen (`orderSharePermille`). Produktarten kommen heute nur aus dem Szenario (`market_product_kinds`); ein neues Produkt aus der Konstruktion braucht eine Zuordnung zu einer Produktart oder eine eigene Aktion, die sie samt Marktparametern anlegt (Parameter ins Szenario, nicht in den Code).
  - **Andockpunkte aus Task_21 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Produktion, Störungen und Kennzahlen (Task_21)“; Regeln in `Roadmap/README.md`, Eintrag Task_21. Stücklisten stehen bisher als Daten im Szenario (`factory.billOfMaterials`: Produktart, Artikel, Menge je `per` Stück, Tabelle `bills_of_materials`); eine freigegebene Stückliste aus der Konstruktion schreibt in dieselbe Tabelle (eigene Aktion, die vorhandene Zeile der Produktart ersetzt oder versioniert), damit `production_order.create` und der Materialabgang sie ohne Änderung nutzen. Taktzeit und Kapazität je Maschine stehen in `machines.capacity_per_hour`; ein Maschinenstundensatz existiert noch nicht (Szenario erweitern). Neue Produktarten brauchen eine Stückliste, sonst lehnt `production_order.create` mit 422 ab.
  - **Andockpunkte aus Task_22 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Produktentstehung: Idee bis Projektstart (Task_22)“; Regeln in `Roadmap/README.md`, Eintrag Task_22. Die Stufen 4 bis 7 stehen schon in `apps/server/stage-models/product-development.json` (`active: false`); aktiv schalten, `taskType`/`documentType` setzen und die Aufgabentypen im Szenario (`ventures.taskTypes`) ergänzen. Ein Vorhaben ruht nach dem Projektstart an Stufe 4 (`paused`); beim Aktivschalten braucht `ventureStep` einen Übergang aus `paused` (Ereignis mit Unit-Test). Der Projektauftrag (Entwurf, Verfasser der Entscheider) trägt `product`, `targetMarket`, `priceLow`/`priceHigh` (Preisniveau ± Unsicherheit), `scope`, `dueOn`. `venture.write_report` kennt nur den Marktbericht; für weitere Stufendokumente verallgemeinern statt kopieren.
  - **Design:** vorhandene Bausteine aus `docs/design.md`; keine neue Ansichtsart.

## Umfang

**Gehört dazu:**

- Stufe „Konstruktion“: Dokumenttypen „Lastenheft“, „Stückliste“ und „Fertigungsablauf“. Die Stückliste verweist auf Artikel des Lieferantenkatalogs, der Fertigungsablauf auf Maschinen des Szenarios mit Taktzeit. Freigabe durch den Projektleiter.
- Stufe „Vorschriften“: Dokumenttyp „Hinweise zu Vorschriften“ aus einem simulierten Anforderungskatalog im Szenario; Bestätigung durch einen Menschen; deutlicher Hinweis, dass es keine Rechtsberatung ist.
- Rücksprung im Stufenmodell: „zurück an Stufe X mit Begründung“ (durch den Entscheider oder das System), damit Task_24 die Kalkulation daran anschließen kann.

**Gehört nicht dazu:**

- Technische Zeichnungen, Modelle, Simulationen der Konstruktion. Die „Konstruktion“ ist hier Auswahl und Beschreibung, keine Geometrie.
- Echte Normen- und Rechtsdatenbanken.
- Webseite, soziale Medien und echte Werbung (alles simuliert; Ausbaustufe 8).
- Kalkulation, Marktauftritt und verkaufsfähiges Produkt (Task_24).
- Angebote und Aufträge (Task_25).

## Hinweise und Tipps

- **Dieser Task war groß.** Am 18.12.2026 nach der Stufe „Konstruktion“ geteilt (Konstruktion und Vorschriften / Kalkulation und Marktauftritt als Task_24).
- **Die Stückliste ist Daten, kein Text.** Jede Zeile verweist auf einen vorhandenen Artikel mit Menge. Ein Artikel, den es im Katalog nicht gibt, ist ein Fehler, den das System meldet, kein Detail, das der Agent „passend erfindet“. Dasselbe gilt für Maschinen im Fertigungsablauf.
- **Vorschriften: Hinweis, nie Aussage.** Die Stufe liefert eine Liste möglicherweise einschlägiger Anforderungen mit Quelle im simulierten Katalog. Wörter wie „erfüllt“, „zulässig“ oder „konform“ gehören nicht in die Ausgabe; ein Test prüft das. Im Echtbetrieb haftet der Betreiber, und genau deshalb bestätigt hier immer ein Mensch (Konzept, Abschnitt 9).
- **Der simulierte Anforderungskatalog braucht Fallen.** Mindestens eine Anforderung, die nur bei bestimmten Produkteigenschaften gilt, und eine, die nicht passt. Sonst lässt sich nicht prüfen, ob der Agent sauber auswählt.
- **Rücksprünge sind normal.** Ein Vorhaben, das an der Kalkulation scheitert, ist ein gutes Ergebnis der Simulation. Das Stufenmodell aus Task_22 um „zurück an Stufe X mit Begründung“ erweitern, statt Sonderwege zu bauen.
- **Verknüpfungen pflegen.** Produkt, Stückliste, Fertigungsablauf, Kalkulation und Preis hängen als Kette zusammen; Task_25 und später die Änderungsverfolgung bauen darauf.

## Umsetzungsschritte

1. Stufenmodell um die Stufen 4 und 5, Dokumentpakete und begründete Rücksprünge erweitern.
2. Dokumenttypen „Lastenheft“, „Stückliste“ und „Fertigungsablauf“ mit Verweisen auf Katalog und Maschinen anlegen; Stufe „Konstruktion“ umsetzen.
3. Simulierten Anforderungskatalog ins Szenario aufnehmen; Stufe „Vorschriften“ mit Bestätigung und Hinweistext umsetzen.
4. Stufenanzeige erweitern; Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/ventures tests/unit/projects/project-rules.test.ts` und `npx vitest run --project integration tests/integration/ventures tests/integration/simulation/simulation.test.ts` und `npx playwright test tests/e2e/ventures-construction.spec.ts tests/e2e/ventures.spec.ts`

- Ein Vorhaben durchläuft Konstruktion und Vorschriften; danach steht es an der Kalkulation, die freigegebenen Dokumente liegen im Projektraum.
- Eine Stückliste mit einem Artikel, der nicht im Katalog steht, wird abgelehnt; ebenso ein Fertigungsablauf mit unbekannter Maschine.
- Die Ausgabe der Stufe „Vorschriften“ enthält den Hinweistext, nennt nur Anforderungen aus dem Katalog und enthält keine der gesperrten Wörter; die nicht passende Anforderung fehlt.
- Ohne Bestätigung durch einen Menschen geht es nach „Vorschriften“ nicht weiter.
- Ein Rücksprung mit Begründung führt zurück an die genannte frühere Stufe; die Zahl der Rücksprünge ist begrenzt.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im laufenden Szenario lässt sich ein Vorhaben im Browser vom Projektauftrag bis zur Kalkulation verfolgen; jede Freigabe liegt bei einem Menschen.
- [x] Die Ansicht der Stufe „Vorschriften“ zeigt deutlich, dass es Hinweise und keine Rechtsberatung sind.
- [x] Die Oberfläche entspricht dem abgenommenen Entwurf. (Nur vorhandene Bausteine; die Karte „Unterlagen der Stufe“ ist in `docs/design.md` beschrieben und wartet wie die Ergänzungen aus Task_22 auf die Abnahme.)

## Offene Fragen / Annahmen

- Annahme: Die Rolle „Vorschriften“ ist im ersten Szenario ein Agent (der Konstruktions-Agent übernimmt sie).
- Annahme: Das Produkt des ersten Szenarios ist eine Schraubenvariante; Konstruktion bedeutet Auswahl von Werkstoff, Abmessung und Beschichtung aus vorgegebenen Möglichkeiten.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Entschieden am 18.12.2026 (Nutzer):** (1) Der Unit-Test „ten stages, three active“ aus Task_22 darf auf sieben aktive Stufen geändert werden. (2) Das neue Produkt ist eine dritte Produktart im Szenario, die der Markt kennt, die aber noch nicht eingeführt ist: Die Marktforschung sieht sie, Kunden fragen erst nach dem Marktauftritt an. (3) Das Werbebudget gilt mit der Freigabe des Geschäftsführers für genau diese Fassung des Kampagnenplans als freigegeben; danach überweist das System an eine simulierte Werbeagentur und bucht auf ein neues Konto „Werbeaufwand“, ohne zweite Zahlungsfreigabe. (4) Erst Stufenmodell und Konstruktion bauen, danach über eine Teilung entscheiden. Entscheidungen (2) und (3) gelten für Task_24.
- **Entschieden am 18.12.2026 (Nutzer, nach der Konstruktion):** Task_23 wird geteilt (neu Task_24 Kalkulation bis Marktauftritt; bisherige 24/25 jetzt 25/26). Der Test in `simulation.test.ts` darf sieben Agenten erwarten (Konstruktions-Agent). Die Erwartung „Maschine nicht wählbar“ in `project-rules.test.ts` wird an Task_21 angepasst. Folge für den Test „three active“: Mit der Teilung zählt er am Ende von Task_23 fünf aktive Stufen (Idee bis Vorschriften), Task_24 setzt ihn auf die freigegebenen sieben.
- **Stand 18.12.2026, Konstruktion fertig:** Schritte 1 und 2 umgesetzt (Stufenmodell mit Rücksprung und Paketen, `venture.write_document`, Prüfung gegen Katalog, Maschinen und Merkmale, Freigabe durch den menschlichen Projektleiter, Ablage im Projektraum, Block „Unterlagen der Stufe“). Grün: `tests/unit/ventures/` und `tests/integration/ventures/construction.test.ts` (6), `ventures.test.ts`, `tests/e2e/ventures.spec.ts`. Rot und zur Freigabe beim Nutzer: `simulation.test.ts` erwartet sechs Agenten (jetzt sieben mit dem Konstruktions-Agenten); `stage-model.test.ts` „three active“ (freigegeben auf sieben, zählt bis zum Ende des Tasks noch vier); `project-rules.test.ts` erwartet die Maschine als nicht wählbar (Task_21 hat sie wählbar gemacht, der Test sagt selbst „until Task_21“). Die Stufe Vorschriften ist noch inaktiv: Ein Vorhaben ruht nach der Freigabe der Konstruktion dort.
- **Abschluss 18.12.2026:** Nach den Vorschriften wartete noch der Wiederholbarkeitstest in `simulation.test.ts` (drei Firmen, jetzt mit sieben Agenten über 5 Sekunden); der Nutzer hat ein eigenes Zeitlimit von 20 Sekunden freigegeben, Prüfungen unverändert. Task-Tests grün: Unit `tests/unit/ventures` und `project-rules.test.ts`; Integration `tests/integration/ventures` und `simulation.test.ts` (49); Browser `ventures-construction.spec.ts` und `ventures.spec.ts` (4); Lint, Format und Typprüfung sauber.
- **Aus Task_16 (10.12.2026):** Die Typen `costing` (Kalkulation, `confidential`, Geld in Kleinsteinheiten) und `bill-of-materials` (Zeilen mit Menge und Einheit, Stückpreis) liegen in `apps/server/document-types/`; rechnen mit den Feldern, nie mit dem Text. Die Datenklasse eines Dokuments wirkt in jedem Modellaufruf, der es liest (`document.read`, Suche). Kosten von Modellaufrufen zu Projektaufgaben stehen je Projekt in `GET /api/costs` (`projects`).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten


Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Stufenmodell mit Dokumentpaketen (`documentTypes`), Rücksprung (`returnTo`, `maxReturns`, Entscheidung `return`, Systemereignis `returned`) und Fortsetzen ruhender Vorhaben (`resumed`). Stufe „Konstruktion“ mit Lastenheft (neue Zeilen `properties`), Stückliste (neues Feld `per`) und Fertigungsablauf über die neue Aktion `venture.write_document`; Freigabe durch den menschlichen Projektleiter; freigegebene Dokumente landen im Projektraum. Stufe „Vorschriften“ mit Dokumenttyp `regulatory-notes`, simuliertem Katalog im Szenario (`ventures.regulations`, mit einer bedingten Anforderung je Beschichtung und Werkstoff und einer, die nur für Elektroteile gilt), gesperrten Wörtern und festem Hinweistext; Bestätigung durch die Geschäftsführung, Rücksprung an die Konstruktion möglich. Neuer Agent „Konstruktions-Agent“ (Vorlage `design-engineering`) übernimmt beide Stufen. Abweichung: Task am 18.12.2026 geteilt; Kalkulation, Marktauftritt und verkaufsfähiges Produkt sind Task_24.
- **Learnings & Stolpersteine:** Eine Aktion darf nur die Ereignisse aufzeichnen, die in ihrer Liste `events` stehen; wer Hilfen anderer Bereiche aufruft (`ensureParticipant`, `fileStageDocument`), muss deren Ereignisse (`project.participant_added`, `document.created`) dort eintragen, sonst 500. Was das System ausfüllt (Stückzeit), muss vor der Typprüfung passieren, weil der Typ das Feld als Pflicht führt; deshalb läuft `completeFields` auf den rohen Feldern, Fehler beider Prüfungen werden zusammengeführt. Migrationen laufen nach Dateinamen und nur einmal; eine schon angewandte Datei nachträglich zu ändern wirkt nicht, deshalb kam der Katalog als `0023_regulations.sql`. Python schreibt unter Windows im Textmodus CRLF; beim Bearbeiten `newline=''` setzen. Der Kern hat keine Kryptofunktion: `packageOf` bekommt den Hash vom Server.
- **Wichtige Entscheidungen und ihre Gründe:** Vom Nutzer am 18.12.2026: Teilung des Tasks; sieben Agenten im Szenario; Erwartung „Maschine wählbar“ in `project-rules.test.ts` an Task_21 angepasst; Test „three active“ zählt mit der Teilung fünf aktive Stufen (Task_24 setzt ihn auf die freigegebenen sieben). Eigene Entscheidungen: Hinweise zu Vorschriften müssen alle einschlägigen Anforderungen nennen (sonst `fields.notes: required`), damit Weglassen auffällt; die Merkmale des Produkts liest das System aus dem neuesten Lastenheft; die Stufe Vorschriften entscheidet die Geschäftsführung (`decider`), die Konstruktion der Projektleiter.
- **Auswirkungen auf Folge-Tasks:** Task_24 schaltet Kalkulation und Marktauftritt aktiv (ruhende Vorhaben gehen mit `resumed` weiter), ergänzt `completeFields` um Kalkulation und Kampagnenplan und nutzt `returned` für den automatischen Rücksprung bei zu niedrigem Zielpreis. Die freigegebene Stückliste trägt Katalogpreise und `per`, der Fertigungsablauf die Stückzeit je Maschine: die Grundlage der Stückkosten. Neue Fehlercodes `not_applicable`, `banned_word` und Verweigerungen `documents_missing`, `not_project_lead`, `returns_exhausted` haben Texte in beiden Sprachen.
- **Hinweise zu Tests und Befehlen:** `tests/integration/ventures/construction.test.ts` (10 Tests, eigene ruhige Variante `konstruktion`, Hilfen `atConstruction` und `atRegulations`; die Aktionen des Agenten laufen direkt über den Katalog, kein Modell). `tests/e2e/ventures-construction.spec.ts` treibt denselben Weg mit skriptiertem Testmodell im Browser. Einheitentests in `tests/unit/ventures/construction.test.ts` und `regulations.test.ts`.
