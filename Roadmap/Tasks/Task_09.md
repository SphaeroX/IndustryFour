# Task_09: Modell-Schicht mit Datenklassen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_09.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Aufrufe von KI-Modellen laufen durch eine einzige Stelle. Dort sind drei Anbindungen eingehängt (Claude als Cloud-Modell, ein selbst betriebenes lokales Modell, ein nachgestelltes Testmodell), und die Datenklasse der Eingaben entscheidet, welches Modell sie sehen darf. Damit ist die Datenschutz-Anforderung des Diktats technisch erzwungen statt nur angewiesen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_06 ist archiviert. Für die Arbeit an den echten Anbindungen stellt der Nutzer einen API-Schlüssel für Claude bereit und hat ein lokales Modell installiert; alle Pflicht-Tests laufen ohne beides.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 8), 5.7 (Modell-Schicht, Datenklassen, getrennte Einstellung für Decision-KI und Arbeitsmodelle) und 13 (Lizenzen).
  - **Aus früheren Tasks:** Ereignis-Schreibfunktion mit Feld „Datenklasse“ (04), Rechteprüfung (06).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Rechte sind eine eigene Schicht (Einzelrecht mit Bereich, `rightsAuthorizer`); Datenklassen kommen unabhängig davon hinzu. Wer welche Ereignisse lesen darf, regelt `audit.read` mit Bereich (`EventVisibility` in `apps/server/src/events/event-repository.ts`).
  - **Entscheidung aus dem Interview:** erste Anbindungen sind Claude und ein lokales Modell; automatische Tests nutzen ein nachgestelltes Modell ohne Kosten.

## Umfang

**Gehört dazu:**

- Eine Schnittstelle für Modellaufrufe: Eingabe (Anweisung, Verlauf, Werkzeugbeschreibungen), Ausgabe (Text, Werkzeugaufrufe, Verbrauch in Tokens, Abbruchgrund, Fehler).
- Drei Anbindungen hinter dieser Schnittstelle: nachgestelltes Testmodell, Claude, lokales Modell über einen selbst betriebenen Endpunkt.
- Vier Datenklassen: öffentlich, intern, vertraulich, streng vertraulich.
- Einstellung je Firma: welche Modelle welche Klasse sehen dürfen; getrennte Auswahl für Decision-KI (klein, schnell) und Arbeitsmodell.
- Die höchste Datenklasse aller Eingaben bestimmt den Aufruf; ist kein Modell zugelassen, wird der Aufruf mit verständlicher Begründung abgelehnt.
- Jeder Aufruf erzeugt ein Ereignis: wer, für welche Aufgabe, welches Modell, welche Klasse, Verbrauch, Dauer, Ergebnisart.
- Einstellungsansicht für die Zuordnung, aus vorhandenen Bausteinen.

**Gehört nicht dazu:**

- Platzhalter-Verfahren (Task_10).
- Kosten in Geld und Budgets (Task_11). Hier wird nur der Verbrauch in Tokens erfasst.
- Agenten-Schleife (Task_12).
- Weitere Anbieter. Die Schnittstelle erlaubt sie, gebaut werden drei.

## Hinweise und Tipps

- **Kein Modul ruft einen Anbieter direkt.** Eine automatische Architekturprüfung lässt den Testlauf scheitern, sobald Anbieter-Code außerhalb der Modell-Schicht eingebunden wird. Diese eine Prüfung trägt das gesamte Datenschutz-Versprechen.
- **Das nachgestellte Testmodell ist kein Wegwerfteil.** Jeder spätere Task testet damit. Es braucht: vorab festgelegte Antworten je Test, Werkzeugaufrufe, feste Tokenzahlen, wählbare Fehler (Zeitüberschreitung, Ablehnung) und ein Protokoll der erhaltenen Eingaben.
- **Aktuelle Dokumentation der Anbieter lesen**, nicht aus dem Gedächtnis arbeiten. Schnittstellen, Modellnamen und Grenzen ändern sich häufig.
- **Modellnamen, Endpunkte und Preise sind Einstellung, nie Code.** Ein Modellwechsel darf keine Code-Änderung brauchen.
- **Schlüssel nur aus der Umgebung oder einem Geheimnisspeicher.** Nie im Repository, nie in einem Ereignis, nie in einer Fehlermeldung. Ein Test durchsucht Ereignisse und Protokolle nach dem Test-Schlüssel.
- **Offizielle Anbieter-Bibliothek nur mit erlaubter Lizenz** (Konzept, Abschnitt 13.1). Ein einfacher Aufruf über HTTP ist klein genug für den Eigenbau und spart eine Abhängigkeit.
- **Im Zweifel die strengere Klasse.** Unmarkierte Eingaben gelten als vertraulich. Ein vergessenes Etikett darf nie dazu führen, dass etwas in die Cloud geht.
- **Werkzeugaufrufe einheitlich abbilden.** Die Anbieter unterscheiden sich im Format; die Schnittstelle übersetzt in beide Richtungen. Task_12 hängt vollständig daran.
- **Fehler sind ein Ergebnis, keine Ausnahme im Ablauf.** Zeitüberschreitung, Überlastung und Ablehnung kommen als unterscheidbare Ergebnisse zurück; wiederholt wird begrenzt und mit wachsendem Abstand.
- **Inhalte von Aufrufen sind selbst schutzwürdig.** Im Ereignis stehen Kennzahlen und ein Verweis; der volle Wortlaut wird getrennt und mit seiner Datenklasse gespeichert.
- **Echte Aufrufe nur in gesondert gekennzeichneten Tests**, die im Standardlauf übersprungen werden. Der Standardlauf muss ohne Netz und ohne Schlüssel grün sein.

## Umsetzungsschritte

1. Schnittstelle für Modellaufrufe und Ergebnistypen festlegen.
2. Nachgestelltes Testmodell mit festlegbaren Antworten, Werkzeugaufrufen, Fehlern und Eingabeprotokoll bauen.
3. Datenklassen und die Zuordnung je Firma anlegen; Auswahlregel „höchste Klasse entscheidet“ umsetzen.
4. Anbindung für Claude nach aktueller Dokumentation bauen.
5. Anbindung für das lokale Modell bauen.
6. Ereignis je Aufruf schreiben; Wortlaut getrennt und geschützt ablegen.
7. Architekturprüfung gegen direkte Anbieter-Aufrufe einrichten.
8. Einstellungsansicht bauen, Tests schreiben, Nutzung in `Roadmap/README.md` beschreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Eingaben der Klasse „vertraulich“ gehen bei passender Einstellung nur an das lokale Modell; das Cloud-Modell erhält sie nachweislich nicht (Eingabeprotokoll).
- Gemischte Eingaben werden nach der höchsten Klasse behandelt; unmarkierte gelten als vertraulich.
- Ist für eine Klasse kein Modell zugelassen, wird der Aufruf abgelehnt und kein Anbieter kontaktiert.
- Werkzeugaufrufe werden für jede Anbindung in dasselbe Ergebnisformat übersetzt.
- Zeitüberschreitung und Überlastung führen zu begrenzten Wiederholungen und danach zu einem Fehlerergebnis.
- Jeder Aufruf erzeugt genau ein Ereignis mit Verbrauch; der Schlüssel taucht in keinem Ereignis und keinem Protokoll auf.
- Die Architekturprüfung schlägt bei einem direkten Anbieter-Aufruf außerhalb der Modell-Schicht an (Gegenprobe).
- Gekennzeichnete Zusatztests rufen Claude und das lokale Modell wirklich auf.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle Pflicht-Tests laufen ohne Netzverbindung und ohne Schlüssel grün.
- [ ] Die gekennzeichneten Zusatztests wurden mit echtem Schlüssel und lokalem Modell einmal ausgeführt; das Ergebnis steht unter „Notizen zu diesem Task“.
- [ ] Die Architekturprüfung ist Teil des Standard-Testlaufs.
- [ ] Modellnamen, Endpunkte und Schlüssel stehen ausschließlich in der Einstellung beziehungsweise Umgebung (per Suche belegt).
- [ ] `Roadmap/README.md` beschreibt, wie spätere Tasks ein Modell aufrufen und wie sie das Testmodell verwenden.

## Offene Fragen / Annahmen

- Annahme: Unmarkierte Eingaben gelten als „vertraulich“. Das ist der sichere Standard, kann die Agenten aber auf das schwächere lokale Modell zwingen; die Wirkung zeigt sich in den Simulations-Tasks.
- Annahme: Die Voreinstellung einer neuen Firma lautet: öffentlich und intern an Claude, vertraulich an das lokale Modell, streng vertraulich an kein Modell (Beispiel aus dem Konzept, Abschnitt 5.7).
- Welches lokale Modell der Nutzer betreibt, steht nicht fest. Die Anbindung darf kein bestimmtes Modell voraussetzen.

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
