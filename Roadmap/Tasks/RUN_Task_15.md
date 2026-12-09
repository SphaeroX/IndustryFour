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

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im Browser lässt sich aus dem Katalog eine Belegschaft aus mindestens fünf Agenten einstellen; jede Einstellung läuft über eine Freigabe.
- [x] Der Katalog liest seine Vorlagen aus Dateien; eine zusätzliche Datei erscheint ohne Code-Änderung im Katalog.
- [x] Das Organigramm zeigt befristete Helfer nach den Regeln des Design-Systems.
- [x] `Roadmap/README.md` beschreibt das Vorlagenformat und wie spätere Tasks einer Vorlage Werkzeuge zuordnen.

## Offene Fragen / Annahmen

- Annahme: Die Aufträge der Vorlagen werden auf Deutsch geschrieben, weil Konzept und erstes Szenario deutsch sind. Ob englische Aufträge bei den Modellen besser funktionieren, ist offen und lässt sich in Task_25 vergleichen.
- Annahme: Höchstzahl gleichzeitiger Helfer ist je Agent einstellbar, Standard drei.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Aus Task_11 (09.12.2026):** Ein neuer Agent hat kein Betriebsbudget und ruft deshalb kein Modell auf (`no_budget`). Beim Einstellen das Budget über `operating_budget.set` mitgeben (freigabepflichtig, Klasse `money`; kein Weg daran vorbei). Kosten eines befristeten Helfers sollen beim Erzeuger zählen: `budgetOwnerOf` in `apps/server/src/costs/cost-repository.ts` gibt heute den Agenten selbst zurück; dort den Erzeuger einsetzen, Buchungen tragen weiter den Helfer als `actor_id`.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein befristeter Helfer entsteht ohne Freigabe. Grund: Konzept 5.6 nennt nur den dauerhaften Agenten eine Einstellung; das Wachstum begrenzen hart die Höchstzahl je Agent (Standard 3, höchstens 10), das Verbot von Helfern zweiter Stufe, die Lebensdauer (höchstens 8 Stunden auf der Uhr der Firma), die Schnittmenge der Rechte und das Budget des Erzeugers. Freigabepflichtige Aktionen bleiben für den Helfer freigabepflichtig.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die Rechte eines Helfers werden nicht nur beim Anlegen kopiert, sondern bei jeder Aktion als Schnittmenge mit den aktuellen Rechten des Erzeugers geprüft (`rightsAuthorizer`). Grund: Ein Entzug beim Erzeuger muss sofort beim Helfer wirken (Leitprinzip 5); eine Kopie allein liefe hinterher.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Einstellen aus dem Katalog reiht die vorhandenen Aktionen (`actor.create`, `permission.grant`, `agent.configure`, `operating_budget.set`) mit den Rechten des Einreichenden aneinander; nach der Personalfreigabe setzt der Server mit dessen Rechten fort, das Budget ist ein zweiter Antrag (Klasse `money`). Grund: keine neue Abkürzung an Freigaben vorbei; Personal und Geld entscheidet je ein Mensch.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Der Unternehmensberater hat kein einziges Schreibrecht, auch kein `message.send`; seine Einschätzung ist der Abschlusstext seines Laufs (Takt wöchentlich). Grund: „keine ausführenden Rechte“ wörtlich genommen; der Test prüft jede ändernde Aktion des Katalogs.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Aufträge, Namen und Kurzbeschreibungen der Vorlagen stehen auf Deutsch und Englisch in der Datei; die Oberfläche belegt den Auftrag in der Sprache des Nutzers vor. Grund: Oberfläche ist zweisprachig; der Vergleich deutscher und englischer Aufträge (Task_25) braucht beide Fassungen.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Der Modellvorschlag einer Vorlage (`work`/`decision`) wird gespeichert und angezeigt, steuert in Version 1 aber nichts. Grund: Die Datenklassen der Modell-Schicht haben Vorrang (Task_09); eine Modellwahl je Agent gibt es noch nicht.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Rollenvorlagen der Menschen bleiben unverändert bis auf `helper.create` in der Vorlage `ceo` (die alle Rechte enthalten muss); zusätzliche Agentenrechte (`message.send`, `message.read`, `agent_memory.write`, `helper.create`) gibt die Vorlagendatei über `permission.grant`. Grund: Agenten bekommen `message.send` aus Rollenvorlagen nicht (`humansOnly`, Entscheidung vom 09.12.2026).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Einstieg in den Katalog über „Stelle besetzen“ → Art „KI-Agent aus dem Katalog“ statt einer eigenen Schaltfläche im Seitenkopf oder Leerzustand. Grund: Die abgenommenen Szenen `organigramm#aufbau`, `#aufbau-leer` und `#anlegen` bleiben im Bildvergleich unverändert; die Schaltfläche aus `#leer` ist als Frage an die Abnahme in `docs/design.md` vermerkt.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein beendeter Helfer wird sofort beim Halt seines Erzeugers oder der Firma beendet (nicht erst angehalten) und deaktiviert. Grund: „sie laufen danach nicht von selbst wieder an“; ein Fortsetzen des Erzeugers weckt keinen Helfer.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Neun Vorlagendateien in `apps/server/agent-templates/` mit Prüfung im Fachkern (`parseAgentTemplate`), Katalog-Ansicht und Einstellen über die vorhandenen Aktionen (`createHiringService`, Tabelle `agent_hirings`), Werkzeug `helper.create` mit Schnittmenge, Budget beim Erzeuger, Höchstzahl, Lebensdauer und Ende (`agent_helpers`, `helper.end`, `helpersToEnd`), Anzeige im Organigramm und in den Freigaben. Migration `0014_agent_catalog_helpers.sql`. Abweichungen: Einstieg über die Art-Auswahl statt einer eigenen Schaltfläche (Bildvergleiche); keine Vorlage „Vorschriften“ (in Task_23 vermerkt); der Modellvorschlag steuert noch nichts. Die Reihenfolge Test vor Code wurde beim Server-Teil nicht eingehalten: Fachkern und Aktionen entstanden vor ihren Tests, die Tests kamen im selben Arbeitsschritt dazu und liefen dann grün.
- **Learnings & Stolpersteine:** Die Rechteprüfung für Helfer sitzt im `rightsAuthorizer`, nicht in den Aktionen; jede neue Aktion gilt dadurch automatisch auch für Helfer. `budgetOwnerOf` ist jetzt `async` (liest `agent_helpers`). Ein inaktiver Agent darf `agent_run.start` erreichen, damit seine Weckrufe als `agent_inactive` verbraucht werden. Ein beendeter Helfer zählt in `agentStates` als `stopped`; er steht nicht mehr im Baum, nur im Detail des Erzeugers. Playwright: `getByLabel('Art')` trifft auch die Navigation („Hauptnavigation“), daher `exact: true`.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Notizen zu diesem Task“ (neun Entscheidungen in Vertretung des Nutzers) und `Roadmap/README.md`, Eintrag Task_15.
- **Auswirkungen auf Folge-Tasks:** Werkzeuge der Simulations-Tasks kommen über die Vorlagendatei zu (Rezept in `Roadmap/README.md`); Andockpunkte in Task_17, 19, 20, 22, 23 eingetragen. Szenarien stellen die Startbelegschaft über `hire` als Spitze ein. Deaktiviert man einen Erzeuger, gehen seine aktiven Helfer bis zum nächsten Takt (wenige Sekunden) wie jede Stelle an dessen Vorgesetzten über, arbeiten aber nicht mehr (Rechte der Schnittmenge sind leer, `isAgentStopped`); der Takt beendet sie dann.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/agents/agent-catalog.test.ts tests/unit/agents/helpers.test.ts`, `npx vitest run tests/integration/agents/agent-catalog.test.ts tests/integration/agents/agent-helpers.test.ts`, `npx playwright test tests/e2e/agent-catalog.spec.ts`. Eigener Vorlagenordner im Test: `createTestApp({ agentTemplatesDir })`. Helfer im Test direkt über `buildActionCatalog(...).run(db, tenantId, { actor: { kind: 'agent', id } }, 'helper.create', …)` oder per Drehbuch des Testmodells; den Takt selbst aufrufen (`app.agents.tick(tenantId)`). Weckrufe, die ein Test nicht braucht, über die Eigentümer-Verbindung löschen.
