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
  - **Offen aus Task_12:** Der Auslöser „neues Ereignis im eigenen Bereich“ wird hier gebaut.
  - **Design:** Leitstand-Kachel „Lager“ laut `docs/design.md`; übrige Ansichten aus vorhandenen Bausteinen.

## Umfang

**Gehört dazu:**

- Simulierte Lieferanten als Anbindung: Katalog mit Artikeln, Preisen, Lieferzeiten und Zuverlässigkeit aus dem Szenario; Preisänderungen und Lieferverzug als Ereignisse der Außenwelt.
- Lager: Artikel, Bestand, Mindestbestand, Buchungen (Zugang, Abgang, Korrektur) mit eigenem Recht.
- Auslöser für Agenten: Abonnement auf Ereignisse im eigenen Bereich (hier: Mindestbestand unterschritten).
- Bestellvorschlag durch den Agenten; innerhalb einer passenden Dauerfreigabe bestellt er selbst, sonst entsteht ein Freigabeantrag.
- Bestellung, Lieferung nach Lieferzeit im Zeitschritt, Wareneingang gegen die Bestellung, Lieferantenrechnung als Verbindlichkeit, Zahlung über Task_18.
- Werkzeuge für Agenten: Bestand lesen, Katalog lesen, Bestellung vorschlagen oder auslösen, Wareneingang buchen.
- Leitstand-Kachel „Lager“; Ansichten für Bestände und Bestellungen.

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
- **Am Ende jedes Tests die Prüfsummen** aus Task_18 aufrufen.

## Umsetzungsschritte

1. Simulierte Lieferanten als Anbindung mit Katalog, Lieferzeit, Zuverlässigkeit und Preisänderungen bauen; Szenario ergänzen.
2. Lager mit Artikeln, Beständen, Mindestbeständen und Buchungen samt Rechten anlegen.
3. Ereignis-Abonnement für Agenten mit Entprellung umsetzen; Ereignis „Mindestbestand unterschritten“ erzeugen.
4. Bestellablauf umsetzen: Vorschlag, Prüfung gegen Dauerfreigabe, sonst Freigabeantrag, Bestellung.
5. Lieferung im Zeitschritt, Wareneingang gegen Bestellung, Rechnung als Verbindlichkeit, Zahlung über das Hauptbuch.
6. Werkzeuge für Agenten bauen und der passenden Vorlage zuordnen.
7. Leitstand-Kachel und Ansichten bauen.
8. Tests schreiben, darunter der Leittest mit den Handschuhen.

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
- Nach jedem Test gelten die Prüfsummen des Hauptbuchs.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [ ] Im Browser lässt sich im laufenden Szenario verfolgen, wie ein Bestand sinkt, bestellt, geliefert und bezahlt wird.
- [ ] Die Leitstand-Kachel „Lager“ entspricht dem abgenommenen Entwurf.
- [ ] Der Auslöser „Ereignis im eigenen Bereich“ ist in `Roadmap/README.md` beschrieben und für weitere Agenten nutzbar.
- [ ] Preisänderungen und Lieferverzüge sind als Ereignisse im Prüfpfad auffindbar.

## Offene Fragen / Annahmen

- Annahme: Welche Stelle den Lagerbestand überwacht, legt das Szenario fest (im ersten Szenario ein Agent im Einkauf unter der Buchhaltung). Das Diktat nennt keine eigene Einkaufsrolle.
- Annahme: Teillieferungen werden als ein Wareneingang je Lieferung gebucht; Rücksendungen gibt es nicht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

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
