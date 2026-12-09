# Task_15: Agenten einstellen: Katalog und Co-Worker

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_15.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der CEO stellt fertige Standard-Agenten aus einem Katalog per Freigabe ein, und arbeitende Agenten können sich für eine Aufgabe befristete Hilfsagenten (Co-Worker) erzeugen, die höchstens ihre Rechte erben und ihr Budget verbrauchen. Damit lässt sich eine Firma in Minuten mit einer arbeitsfähigen Belegschaft aus Agenten besetzen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_12 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.1 (Unternehmensberater), 5.6 (Standard-Agenten, Co-Worker) und 3 (Leitprinzip 5).
  - **Aus früheren Tasks:** Akteure (05), Rollenvorlagen und Delegationsregel (06), Einstellen als freigabepflichtige Aktion (08), Budgets mit Zurechnung zum Erzeuger (11), Agentendefinition und Werkzeuge (12).
  - **Andockpunkte aus Task_08 (Stand 09.12.2026):** `actor.create` ist freigabepflichtig (`approval: 'possible'`, Klasse `personnel`): Unterhalb der Spitze entsteht ein Antrag (HTTP 202 `{ approval }`), die Oberfläche zeigt „Antrag gestellt“ mit Link zur Freigabe (`organization-page.tsx`); erst die Genehmigung legt die Stelle an. Das Passwort steht nie im Antrag (`seal()` macht daraus den Hash). Agenten bekommen aus Vorlagen nie die Menschen vorbehaltenen Rechte (`HUMAN_ONLY_PERMISSIONS`). Ein Katalog-Agent einstellen heißt also: Antrag stellen, ein Mensch genehmigt.
  - **Andockpunkte aus Task_12 (Stand 09.12.2026):** Agentendefinition in `agent_profiles` (Auftrag, Werkzeuge, Schrittgrenze, Takt, Kerngedächtnis), geschrieben nur von `agent.configure` (nur Menschen); Vorlagen des Katalogs setzen sie über diese Aktion. Werkzeuge nur aus `SELECTABLE_AGENT_TOOLS`, nie aus `AGENT_FORBIDDEN_TOOLS`. Not-Aus über `agent_stops` (Agent, Bereich, Firma) und `isAgentStopped`; Helfer sind Agenten und fallen darunter, wenn sie im Bereich oder in der Firma des Erzeugers stehen, ein Halt des Erzeugers erfasst sie aber nicht von selbst. Ein Agent ohne Betriebsbudget ruft kein Modell auf und zeigt im Organigramm keine Steuerung.
  - **Design:** Organigramm laut `docs/design.md`. Screen: `docs/design/screens/organigramm.html` („Stelle besetzen“, Zustände `#leer` und `#ohne-recht`).

## Umfang

**Gehört dazu:**

- Katalog von Agenten-Vorlagen als Daten: Auftrag, Rollenvorlage (Rechte), erlaubte Werkzeuge, Vorschlag für Betriebsbudget und Modell.
- Vorlagen für: Marktforschung, Projektleiter, Konstruktion, Verfahrensentwickler, Marketing, Vertrieb, Buchhaltung, Instandhalter, Unternehmensberater.
- Einstellen aus dem Katalog: Stelle im Organigramm wählen, Vorlage wählen, anpassen, Freigabe, Agent ist arbeitsfähig.
- Unternehmensberater: Leserecht auf alle Berichte und Kennzahlen, keine ausführenden Rechte.
- Co-Worker: Werkzeug „Helfer erzeugen“ für Agenten mit diesem Recht; Helfer mit eigenem Teilauftrag, höchstens den Rechten des Erzeugers, belastet dessen Budget, endet mit der Aufgabe.
- Grenzen: Höchstzahl gleichzeitiger Helfer je Agent, keine Helfer von Helfern.
- Anzeige befristeter Helfer im Organigramm unter ihrem Erzeuger.

**Gehört nicht dazu:**

- Die Vorlage „Programmierer“ und der App-Pool (spätere Ausbaustufe 5).
- Fachwerkzeuge der Agenten (Marktdaten, Lager, Bank). Sie entstehen in den Simulations-Tasks und werden dort den Vorlagen zugeordnet.
- Automatische Berichte an den Unternehmensberater (spätere Ausbaustufe 4).
- Selbst angelegte Skills (spätere Ausbaustufe 4).

## Hinweise und Tipps

- **Vorlagen sind Dateien, kein Code.** Ein neuer Standard-Agent entsteht durch eine neue Vorlagendatei. Das hält den Katalog für die spätere Community erweiterbar.
- **Ein guter Auftrag ist kurz und konkret:** wofür der Agent zuständig ist, welches Dokument er abliefert, wann er an wen übergibt, was er nie tut. Lange Aufträge kosten bei jedem Aufruf Geld und werden schlechter befolgt.
- **Der Auftrag sichert nichts.** Was ein Agent nicht darf, verhindern Rechte und Freigaben (Task_06, Task_08), nicht ein Satz in der Vorlage.
- **Helfer-Rechte sind die Schnittmenge**, nie die Vereinigung: Der Helfer bekommt nur, was der Erzeuger hat und für den Teilauftrag weitergibt. Der Test dazu prüft ausdrücklich, dass ein Helfer nichts kann, was sein Erzeuger nicht kann (Leitprinzip 5).
- **Wachstum hart begrenzen.** Ohne Höchstzahl und ohne Verbot von Helfern zweiter Stufe kann ein einziger verwirrter Agent in Minuten hunderte Helfer erzeugen und das Budget leeren.
- **Der Stopp des Erzeugers stoppt seine Helfer:** bei leerem Budget, beim Anhalten und beim Beenden. Der Not-Aus für die ganze Firma (Task_12) erfasst Helfer ebenso; sie laufen danach nicht von selbst wieder an.
- **Keine Selbständerung, auch nicht über Helfer.** Ein Agent kann sich über „Helfer erzeugen“ keine Rechte, Werkzeuge oder Budgets verschaffen, die er selbst nicht hat, und ein Helfer kann die Konfiguration seines Erzeugers nicht ändern (Task_12).
- **Ein dauerhafter Agent ist eine Einstellung.** Will ein Agent einen Helfer behalten, läuft das als normaler Einstellungsantrag an einen Menschen (Konzept, Abschnitt 5.6).
- **Helfer sind echte Akteure mit Ablauf**, damit Prüfpfad, Kosten und Organigramm sie zeigen. Nach dem Ende werden sie deaktiviert, nicht gelöscht.
- **Die Modellwahl je Vorlage ist ein Vorschlag**, die Datenklassen aus Task_09 haben Vorrang.
- **Der Instandhalter steht im Katalog**, obwohl das Diktat ihn nur als Rolle nennt: Task_21 braucht ihn für Störmeldungen. Das ist eine Ergänzung und in der README vermerkt.

## Umsetzungsschritte

1. Format der Vorlagendateien festlegen und die neun Vorlagen schreiben.
2. Katalog-Ansicht und Ablauf „aus Katalog einstellen“ mit Freigabe umsetzen.
3. Rollenvorlage und Rechte des Unternehmensberaters als reines Leserecht anlegen.
4. Werkzeug „Helfer erzeugen“ mit Schnittmengen-Regel, Budget-Zurechnung und Ablauf umsetzen.
5. Grenzen (Höchstzahl, keine zweite Stufe) und Stopp-Vererbung umsetzen.
6. Helfer im Organigramm anzeigen und nach Ende deaktivieren.
7. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Einstellen aus dem Katalog erzeugt nach Genehmigung einen Agenten mit Auftrag, Rechten, Werkzeugen und Budget der Vorlage; vor der Genehmigung existiert er nicht.
- Der Unternehmensberater kann alle Berichte und Kennzahlen lesen und keine ändernde Aktion ausführen.
- Ein Helfer hat kein Recht, das sein Erzeuger nicht hat; ein Versuch, mehr weiterzugeben, wird abgelehnt.
- Kosten eines Helfers belasten das Budget des Erzeugers; ist es leer, arbeitet der Helfer nicht weiter.
- Über der Höchstzahl wird kein weiterer Helfer erzeugt; ein Helfer kann keinen Helfer erzeugen.
- Anhalten oder Beenden des Erzeugers hält seine Helfer an; der Not-Aus für die ganze Firma hält auch alle Helfer an.
- Nach Abschluss der Aufgabe ist der Helfer deaktiviert und bleibt im Prüfpfad sichtbar.
- Eine fehlerhafte Vorlagendatei wird mit verständlicher Meldung abgelehnt.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [ ] Im Browser lässt sich aus dem Katalog eine Belegschaft aus mindestens fünf Agenten einstellen; jede Einstellung läuft über eine Freigabe.
- [ ] Der Katalog liest seine Vorlagen aus Dateien; eine zusätzliche Datei erscheint ohne Code-Änderung im Katalog.
- [ ] Das Organigramm zeigt befristete Helfer nach den Regeln des Design-Systems.
- [ ] `Roadmap/README.md` beschreibt das Vorlagenformat und wie spätere Tasks einer Vorlage Werkzeuge zuordnen.

## Offene Fragen / Annahmen

- Annahme: Die Aufträge der Vorlagen werden auf Deutsch geschrieben, weil Konzept und erstes Szenario deutsch sind. Ob englische Aufträge bei den Modellen besser funktionieren, ist offen und lässt sich in Task_25 vergleichen.
- Annahme: Höchstzahl gleichzeitiger Helfer ist je Agent einstellbar, Standard drei.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Aus Task_11 (09.12.2026):** Ein neuer Agent hat kein Betriebsbudget und ruft deshalb kein Modell auf (`no_budget`). Beim Einstellen das Budget über `operating_budget.set` mitgeben (freigabepflichtig, Klasse `money`; kein Weg daran vorbei). Kosten eines befristeten Helfers sollen beim Erzeuger zählen: `budgetOwnerOf` in `apps/server/src/costs/cost-repository.ts` gibt heute den Agenten selbst zurück; dort den Erzeuger einsetzen, Buchungen tragen weiter den Helfer als `actor_id`.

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
