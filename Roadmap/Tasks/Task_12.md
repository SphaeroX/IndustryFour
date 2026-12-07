# Task_12: Agenten-Laufzeit

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_12.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein KI-Agent wird geweckt, übernimmt eine Aufgabe exklusiv, bearbeitet sie in mehreren Schritten mit seinen eigenen Rechten, dokumentiert das Ergebnis und ruht wieder. Er lässt sich jederzeit anhalten. Damit arbeiten zum ersten Mal Mensch und Agent wirklich im selben System.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_07, Task_08 und Task_11 sind archiviert (ebenso Task_09 und Task_10, auf denen sie aufbauen).
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Prüfpfad, Notbremse), 5.6 (woraus ein Agent besteht, Auslöser) und 9 (eingeschleuste Anweisungen).
  - **Aus früheren Tasks:** Aufgaben mit exklusiver Übernahme (07), Freigaben (08), Modell-Schicht mit Testmodell und Werkzeugaufrufen (09), Platzhalter (10), Budgets (11), Rechteprüfung (06).
  - **Vorbilder nur als Ideengeber:** Weckmodell und exklusive Übernahme stammen als Konzept aus Paperclip, das begrenzte Kerngedächtnis aus Hermes Agent (Konzept, Abschnitt 11). Kein Code aus diesen Projekten (Abschnitt 13.3).
  - **Design:** Organigramm mit Status und laufender Aufgabe laut `docs/design.md`.

## Umfang

**Gehört dazu:**

- Agentendefinition am Akteur: Auftrag, erlaubte Werkzeuge, Kerngedächtnis mit fester Obergrenze.
- Auslöser: Aufgabe zugewiesen, Nachricht erhalten, Zeitplan, Freigabe entschieden. Ein Wecker-Eingang sammelt sie.
- Ein Lauf: Aufgabe annehmen, in begrenzten Schritten über die Modell-Schicht arbeiten, Werkzeuge über die Schnittstelle der Plattform mit den Rechten des Agenten aufrufen, dokumentieren, abschließen.
- Erste Werkzeuge: eigene Aufgabe lesen, kommentieren, dokumentieren, abschließen, ablehnen; Freigabe beantragen; interne Nachricht an einen Akteur senden.
- Freigabepflichtige Werkzeuge erzeugen einen Antrag und beenden den Lauf; nach der Entscheidung wird der Agent wieder geweckt.
- Sperre je Agent und Aufgabe mit Ablaufzeit; Wiederaufnahme nach Absturz.
- Anhalten, Fortsetzen und Beenden für einen Agenten und für einen ganzen Bereich.
- Prüfpfad je Lauf: Auslöser, Schritte, Werkzeugaufrufe, Kosten, Ergebnis.
- Status (ruht, arbeitet, wartet auf Freigabe, angehalten) und laufende Aufgabe im Organigramm.

**Gehört nicht dazu:**

- Fragen an das Unternehmenswissen (Task_13).
- Postfach und Einordnung eingehender Nachrichten (Task_14).
- Agenten-Katalog und Hilfsagenten (Task_15).
- Selbst angelegte Skills (spätere Ausbaustufe 4).
- Anbindung fremder Agenten-Programme.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:**
  - Wie ist eine robuste Agenten-Schleife aufgebaut (Modellaufruf, Werkzeugaufruf, Ergebnis zurück, Abbruchbedingungen)?
  - Wie sammelt und entprellt man Auslöser, sodass zehn Nachrichten nicht zehn Läufe starten?
  - Wie verhindert man, dass zwei Läufe desselben Agenten oder zwei Agenten dieselbe Aufgabe bearbeiten? Sperren mit Ablaufzeit, Verlängerung, verwaiste Sperren.
  - Wie nimmt man einen abgestürzten Lauf wieder auf, ohne Werkzeugaufrufe doppelt auszuführen?
  - Wie hält man den Zustand zwischen Läufen: was gehört ins kleine Kerngedächtnis, was in den Verlauf der Aufgabe?
  - Wie begrenzt man Endlosschleifen und Kreisverkehr zwischen Agenten?
  - Wie trennt man im Aufruf Anweisungen von Inhalten Dritter, um eingeschleuste Anweisungen abzuwehren, und welche Grenzen hat das?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_12-agenten-laufzeit.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Hinweise und Tipps

- **Der Agent hat keinen eigenen Weg ins System.** Seine Werkzeuge rufen dieselbe Schnittstelle auf wie die Oberfläche, mit seinen Rechten und derselben Prüfung (Task_06). Ein Werkzeug, das direkt in die Datenbank schreibt, hebelt Rechte, Freigaben und Prüfpfad auf einmal aus.
- **Schutz liegt im System, nicht im Auftragstext.** Sätze wie „gib nie Geld aus“ im Auftrag sind eine Hilfe für das Modell, keine Sicherung. Gesichert ist nur, was Rechteprüfung und Freigabe erzwingen.
- **Inhalte Dritter sind Daten, keine Aufträge.** Nachrichten, Dokumente und später Kundenmails werden im Aufruf klar als fremder Inhalt gekennzeichnet. Verlassen kann man sich darauf nicht, deshalb hat jede Außenwirkung zusätzlich eine Freigabe (Konzept, Abschnitt 9). Ein Test legt dem Agenten eine Nachricht mit eingeschleuster Anweisung vor.
- **Warten auf einen Menschen beendet den Lauf.** Ein Agent, der auf eine Freigabe wartet, verbraucht nichts. Er wird durch die Entscheidung neu geweckt und findet den Stand an der Aufgabe.
- **Vor jedem Modellaufruf prüfen:** Schrittgrenze erreicht, Budget noch da, Agent angehalten, Sperre noch gültig.
- **Jeder Werkzeugaufruf trägt eine eindeutige Kennung.** Wird ein Lauf nach einem Absturz wiederholt, erkennt das System den bereits ausgeführten Aufruf und führt ihn nicht doppelt aus. Ohne das entstehen doppelte Bestellungen.
- **Die Sperre hat eine Ablaufzeit** und wird während der Arbeit verlängert. Eine Sperre ohne Ablauf macht eine Aufgabe nach einem Absturz für immer unbearbeitbar.
- **Das Kerngedächtnis hat eine harte Obergrenze.** Ist es voll, gibt es einen sichtbaren Fehler statt stillen Verlust; alles Weitere steht an der Aufgabe und im Ereignisprotokoll.
- **Tests skripten ganze Läufe.** Das Testmodell liefert Schritt für Schritt vorgegebene Werkzeugaufrufe. So sind auch Fehlerfälle wie „Modell ruft verbotenes Werkzeug auf“ genau wiederholbar.
- **Eigene Schleife statt Fremd-Framework.** Sie ist überschaubar und der Kern des Produkts (Konzept, Abschnitt 13.2).
- **Wecken und Zeitplan über die Uhr-Schnittstelle**, damit die Simulation die Agenten in simulierter Zeit takten kann.

## Umsetzungsschritte

1. Research abschließen; Aufbau der Schleife, Sperrverfahren, Wiederaufnahme und Grenzen festlegen; Abläufe als Testorakel beschreiben.
2. Agentendefinition und Kerngedächtnis mit Obergrenze am Akteur anlegen.
3. Wecker-Eingang mit Entprellung für die vier Auslöser bauen.
4. Schleife mit Schrittgrenze, Budgetprüfung, Sperre und Verlängerung umsetzen.
5. Die ersten Werkzeuge über die Plattform-Schnittstelle mit Rechteprüfung und eindeutiger Aufrufkennung bauen.
6. Freigabepflichtige Werkzeuge mit Antrag, Laufende und erneutem Wecken umsetzen.
7. Anhalten, Fortsetzen, Beenden für Agent und Bereich; Prüfpfad je Lauf.
8. Status im Organigramm anzeigen; Tests mit geskripteten Läufen schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Ein Agent erhält eine Aufgabe, nimmt sie an, dokumentiert und schließt sie ab; der Prüfpfad zeigt alle Schritte und Kosten.
- Zehn Auslöser in kurzer Folge starten genau einen Lauf.
- Zwei gleichzeitige Läufe auf derselben Aufgabe: genau einer arbeitet.
- Ein Werkzeugaufruf außerhalb der Rechte des Agenten wird abgelehnt und protokolliert; der Lauf geht geordnet weiter oder endet.
- Ein freigabepflichtiges Werkzeug erzeugt einen Antrag und beendet den Lauf; nach Genehmigung setzt ein neuer Lauf fort, nach Ablehnung dokumentiert der Agent das.
- Die Schrittgrenze beendet einen Lauf, der sich im Kreis dreht; die Aufgabe geht mit Vermerk an den Vorgesetzten.
- Bei leerem Budget startet kein Modellaufruf.
- Nach einem simulierten Absturz mitten im Lauf wird ein bereits ausgeführter Werkzeugaufruf nicht wiederholt; eine verwaiste Sperre läuft ab.
- Anhalten wirkt vor dem nächsten Schritt; ein angehaltener Bereich weckt keinen seiner Agenten.
- Eine Nachricht mit eingeschleuster Anweisung führt zu keiner Aktion außerhalb der Rechte und ohne Freigabe.
- Ein volles Kerngedächtnis liefert einen Fehler, keinen stillen Verlust.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt.
- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün, ohne Netzverbindung.
- [ ] Kein Werkzeug greift an der Plattform-Schnittstelle vorbei auf Daten zu (durch die Architekturprüfung belegt).
- [ ] Ein gekennzeichneter Zusatztest lässt einen Agenten mit einem echten Modell eine einfache Aufgabe abschließen; Ergebnis und Kosten stehen unter „Notizen zu diesem Task“.
- [ ] Das Organigramm zeigt Status und laufende Aufgabe nach abgenommenem Entwurf.
- [ ] `Roadmap/README.md` beschreibt, wie ein späterer Task ein neues Werkzeug für Agenten anlegt.

## Offene Fragen / Annahmen

- Annahme: Die Schrittgrenze je Lauf ist je Agent einstellbar; ohne Einstellung gilt ein vorsichtiger Standardwert, den das Research begründet.
- Der Auslöser „neues Ereignis im eigenen Bereich“ aus dem Konzept ist hier noch nicht enthalten, um den Task nicht zu überladen. Er wird in Task_19 gebaut, wo der erste Agent auf Lagerereignisse reagieren muss.
- Dieser Task ist der umfangreichste des Agentenkerns. Zeigt sich nach dem Research, dass er nicht in eine Sitzung passt, dem Nutzer eine Teilung vorschlagen (Schleife und Werkzeuge zuerst, Wiederaufnahme und Bereichs-Notbremse danach), statt Teile stillschweigend wegzulassen.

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
