# Task_23: Produktentstehung: Konstruktion bis Marktauftritt

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_23.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein gestartetes Produktvorhaben läuft durch Konstruktion, Hinweise zu Vorschriften, Kalkulation und Marktauftritt. Am Ende steht ein verkaufsfähiges Produkt im System: mit Stückliste, Fertigungsablauf, berechneten Stückkosten, freigegebenem Preis und Werbetexten. Jede Stufe übergibt ein festes Dokument, und ein Mensch gibt frei.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_22 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Freigaben; Vorschriften nur als Hinweis), 8.1 (Stufen 4 bis 7) und 9 (Risiko „falsche Aussagen zu Vorschriften“).
  - **Aus früheren Tasks:** Stufenmodell und Projektauftrag (22), Dokumenttypen und Projektraum (16), Lager und Lieferantenkatalog (19), Maschinen und Stückliste im Szenario (21), Marktmodell mit Bekanntheit (20), Hauptbuch (18), Vorlagen Konstruktion, Vorschriften, Marketing (15).
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Im Katalog gibt es keine Vorlage „Vorschriften“; die neun Vorlagen sind Marktforschung, Projektleitung, Konstruktion (`design-engineering`), Verfahrensentwicklung, Marketing, Vertrieb, Buchhaltung, Instandhaltung, Unternehmensberatung. Die Stufe „Vorschriften“ übernimmt entweder die Konstruktion (Werkzeug in `design-engineering.json`) oder eine neue Vorlagendatei; beides ohne Code-Änderung am Katalog.
  - **Design:** vorhandene Bausteine aus `docs/design.md`; keine neue Ansichtsart.

## Umfang

**Gehört dazu:**

- Stufe „Konstruktion“: Dokumenttypen „Lastenheft“, „Stückliste“ und „Fertigungsablauf“. Die Stückliste verweist auf Artikel des Lieferantenkatalogs, der Fertigungsablauf auf Maschinen des Szenarios mit Taktzeit. Freigabe durch den Projektleiter.
- Stufe „Vorschriften“: Dokumenttyp „Hinweise zu Vorschriften“ aus einem simulierten Anforderungskatalog im Szenario; Bestätigung durch einen Menschen; deutlicher Hinweis, dass es keine Rechtsberatung ist.
- Stufe „Kalkulation“: Das System berechnet die Stückkosten aus Stückliste, Fertigungsablauf und Kostensätzen. Ein Agent schlägt einen Preis mit Begründung vor; der Geschäftsführer gibt den Preis frei.
- Stufe „Marktauftritt“: Dokumenttypen „Produkttexte“ und „Kampagnenplan“ mit Budget; Freigabe durch einen Menschen. Das freigegebene Werbebudget wird als Ausgabe gebucht und hebt die Bekanntheit im Marktmodell.
- Ergebnis: Das Produkt ist als verkaufsfähig im System angelegt und der Markt erzeugt ab jetzt Anfragen dazu.
- Rücksprung: Zeigt die Kalkulation, dass der Zielpreis nicht erreichbar ist, geht das Vorhaben begründet zurück an die Konstruktion oder an den Geschäftsführer.

**Gehört nicht dazu:**

- Technische Zeichnungen, Modelle, Simulationen der Konstruktion. Die „Konstruktion“ ist hier Auswahl und Beschreibung, keine Geometrie.
- Echte Normen- und Rechtsdatenbanken.
- Webseite, soziale Medien und echte Werbung (alles simuliert; Ausbaustufe 8).
- Angebote und Aufträge (Task_24).

## Hinweise und Tipps

- **Dieser Task ist groß.** Vier Stufen mit sechs Dokumenttypen. Zeigt sich nach der Stufe „Konstruktion“, dass der Umfang einen Lauf sprengt, anhalten und dem Nutzer eine Teilung vorschlagen (Konstruktion und Vorschriften / Kalkulation und Marktauftritt), statt halb fertig weiterzumachen.
- **Die Stückliste ist Daten, kein Text.** Jede Zeile verweist auf einen vorhandenen Artikel mit Menge. Ein Artikel, den es im Katalog nicht gibt, ist ein Fehler, den das System meldet, kein Detail, das der Agent „passend erfindet“. Dasselbe gilt für Maschinen im Fertigungsablauf.
- **Stückkosten rechnet das System.** Material aus Katalogpreisen, Fertigung aus Taktzeit und Maschinenstundensatz, dazu ein Zuschlag aus dem Szenario. Der Agent begründet den Preis, er berechnet ihn nicht. Das Testorakel ist eine Handrechnung.
- **Vorschriften: Hinweis, nie Aussage.** Die Stufe liefert eine Liste möglicherweise einschlägiger Anforderungen mit Quelle im simulierten Katalog. Wörter wie „erfüllt“, „zulässig“ oder „konform“ gehören nicht in die Ausgabe; ein Test prüft das. Im Echtbetrieb haftet der Betreiber, und genau deshalb bestätigt hier immer ein Mensch (Konzept, Abschnitt 9).
- **Der simulierte Anforderungskatalog braucht Fallen.** Mindestens eine Anforderung, die nur bei bestimmten Produkteigenschaften gilt, und eine, die nicht passt. Sonst lässt sich nicht prüfen, ob der Agent sauber auswählt.
- **Werbung wirkt nur über das Regelwerk.** Der Kampagnenplan nennt Budget und Zeitraum; die Wirkung auf die Nachfrage kommt aus dem Marktmodell (Task_20), nicht aus der Qualität des Werbetexts. Das ist eine bewusste Vereinfachung und steht so in der Ansicht.
- **Werbebudget ist „Geld ausgeben“.** Es läuft durch die Freigabe und wird im Hauptbuch gebucht; am Testende gelten die Prüfsummen aus Task_18.
- **Texte für die Öffentlichkeit sind freigabepflichtig** (Klasse „Nachricht an Externe“), auch simuliert. So bleibt der Ablauf im Echtbetrieb derselbe.
- **Rücksprünge sind normal.** Ein Vorhaben, das an der Kalkulation scheitert, ist ein gutes Ergebnis der Simulation. Das Stufenmodell aus Task_22 um „zurück an Stufe X mit Begründung“ erweitern, statt Sonderwege zu bauen.
- **Verknüpfungen pflegen.** Produkt, Stückliste, Fertigungsablauf, Kalkulation und Preis hängen als Kette zusammen; Task_24 und später die Änderungsverfolgung bauen darauf.

## Umsetzungsschritte

1. Stufenmodell um die Stufen 4 bis 7 und um begründete Rücksprünge erweitern.
2. Dokumenttypen „Lastenheft“, „Stückliste“ und „Fertigungsablauf“ mit Verweisen auf Katalog und Maschinen anlegen; Stufe „Konstruktion“ umsetzen.
3. Simulierten Anforderungskatalog ins Szenario aufnehmen; Stufe „Vorschriften“ mit Bestätigung und Hinweistext umsetzen.
4. Berechnung der Stückkosten bauen; Handrechnung als Testorakel; Stufe „Kalkulation“ mit Preisvorschlag und Freigabe.
5. Stufe „Marktauftritt“: Produkttexte, Kampagnenplan, Freigabe, Buchung des Budgets, Wirkung auf die Bekanntheit.
6. Produkt als verkaufsfähig anlegen und dem Marktmodell bekannt machen.
7. Stufenanzeige erweitern; Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Ein Vorhaben durchläuft alle vier Stufen; am Ende ist das Produkt verkaufsfähig angelegt und der Markt erzeugt Anfragen dazu.
- Eine Stückliste mit einem Artikel, der nicht im Katalog steht, wird abgelehnt; ebenso ein Fertigungsablauf mit unbekannter Maschine.
- Die berechneten Stückkosten stimmen exakt mit der Handrechnung überein, auch wenn das Testmodell andere Zahlen nennt.
- Ohne Freigabe des Geschäftsführers gibt es keinen gültigen Preis.
- Die Ausgabe der Stufe „Vorschriften“ enthält den Hinweistext, nennt nur Anforderungen aus dem Katalog und enthält keine der gesperrten Wörter; die nicht passende Anforderung fehlt.
- Ohne Bestätigung durch einen Menschen geht es nach „Vorschriften“ nicht weiter.
- Das freigegebene Werbebudget ist im Hauptbuch gebucht und hebt die Bekanntheit gemäß Marktmodell; ohne Freigabe geschieht beides nicht.
- Liegt der Zielpreis unter den Stückkosten, geht das Vorhaben mit Begründung zurück.
- Vom Produkt aus sind Stückliste, Fertigungsablauf, Kalkulation und Preis über Verknüpfungen erreichbar.
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [ ] Im laufenden Szenario lässt sich ein Vorhaben im Browser vom Projektauftrag bis zum verkaufsfähigen Produkt verfolgen; jede Freigabe liegt bei einem Menschen.
- [ ] Die Ansicht der Stufe „Vorschriften“ zeigt deutlich, dass es Hinweise und keine Rechtsberatung sind.
- [ ] Die Ansicht des Kampagnenplans nennt die Vereinfachung, dass nur Budget und Zeitraum wirken.
- [ ] Die Oberfläche entspricht dem abgenommenen Entwurf.

## Offene Fragen / Annahmen

- Annahme: Die Rolle „Vorschriften“ und die Rolle „Kalkulation“ sind im ersten Szenario Agenten; die Kalkulation liegt bei der Buchhaltung, falls das Szenario keine eigene Stelle vorsieht.
- Annahme: Gemeinkosten gehen als ein fester Zuschlagssatz aus dem Szenario ein.
- Annahme: Das Produkt des ersten Szenarios ist eine Schraubenvariante; Konstruktion bedeutet Auswahl von Werkstoff, Abmessung und Beschichtung aus vorgegebenen Möglichkeiten.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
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
