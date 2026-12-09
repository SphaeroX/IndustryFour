# Task_16: Projekträume und Übergabedokumente

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_16.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Projekt hat ein Ziel, Teilnehmer aus Menschen und Agenten, einen eigenen Chat-Raum, ein Aufgabenbrett und versionierte Übergabedokumente mit festem Aufbau. Abteilungen übergeben damit festgelegte Dokumente statt loser Chatnachrichten, was die Zusammenarbeit von Agenten deutlich zuverlässiger macht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_13 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.3 (Projekträume), 5.4 (Rückführbarkeit, strukturierte Übergaben) und 8.1 (Übergabedokumente der Produktentstehung).
  - **Aus früheren Tasks:** Rechtemodell mit vorgesehenem Geltungsbereich „Projekt“ (06), Aufgaben mit Bezug (07), Freigaben (08), Chat (13), Agenten-Wecken bei Ansprache (12).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Geltungsbereich `project` ist im Modell vorhanden (`Scope` in `packages/core/src/permissions/scope.ts`, deckt nur sich selbst), aber in `permissionChangeInputSchema` (`selectable` von `scopeType`) noch nicht wählbar und ohne Tabelle; zum Aktivieren `selectable` dort erweitern, `covers()` prüfen und die Oberfläche (`scopeText` in `apps/web/src/lib/rights.ts`) ergänzen.
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** `tasks.goal_id` ist `not null` (Migration `0005_tasks.sql`, Schema in `createTaskInputSchema`); für den Projektbezug eine neue Migration mit `project_id` und einer Prüfung „Ziel oder Projekt“. Zustände für das Brett aus `TASK_STATES` (`packages/core/src/tasks/task-states.ts`); die Sichtbarkeit in `taskVisibility()` um den Bereich `project` erweitern. Der Eingang zeigt nur offene Aufgaben; erledigte sind per Adresse `/tasks/:id` und im Prüfpfad erreichbar.
  - **Design:** Ansicht „Chat und Projektraum“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/projektraum.html` (Zustände `#normal`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`).

## Umfang

**Gehört dazu:**

- Projekt mit Name, Ziel, Bezug zu einem Unternehmensziel, Projektleitung, Teilnehmern, Zustand.
- Geltungsbereich „Projekt“ im Rechtemodell: Teilnehmer sehen Raum, Aufgaben und Dokumente des Projekts.
- Projektraum: gemeinsamer Chat der Teilnehmer.
- Aufgabenbrett: Aufgaben mit Bezug zum Projekt, nach Zustand gruppiert.
- Übergabedokumente: Dokumenttyp mit festem Aufbau (Pflichtfelder), Versionen, Zustand (Entwurf, vorgelegt, freigegeben), Datenklasse, Verfasser.
- Dokumenttypen als Daten. Angelegt werden die Typen der Produktentstehung: Marktbericht, Projektauftrag, Lastenheft, Stückliste, Fertigungsablauf, Anforderungsliste, Kalkulation, Produkttexte.
- Werkzeuge für Agenten: Dokument anlegen, neue Version schreiben, vorlegen, lesen; Nachricht in den Raum.
- Ansicht nach Entwurf: Raum, Brett, Dokumentliste mit Versionsvergleich.

**Gehört nicht dazu:**

- Der Ablauf der Produktentstehung mit seinen Stufen (Tasks 22 und 23). Hier entstehen nur Raum, Brett und Dokumente.
- Dateianhänge, Baupläne, Zeichnungen.
- Änderungsverfolgung mit Prüfstrecke (spätere Ausbaustufe 7).

## Hinweise und Tipps

- **Dokumente haben Felder, nicht nur Text.** Ein Lastenheft hat Pflichtfelder, eine Stückliste hat Zeilen mit Artikel, Menge und Einheit. Das System prüft den Aufbau beim Speichern; ein Agent, der ein unvollständiges Dokument liefert, bekommt eine klare Fehlermeldung und bessert nach.
- **Zahlen getrennt vom Fließtext speichern.** Mengen, Preise und Zeiten sind eigene Felder, damit das System damit rechnen kann (Kalkulation in Task_23). Eine Zahl, die nur im Text steht, ist für das System verloren.
- **Versionen sind unveränderlich.** Eine Änderung erzeugt eine neue Version; freigegeben wird immer eine bestimmte Version. So ist später klar, was genau genehmigt wurde.
- **Die Freigabe eines Dokuments ist ein Freigabeobjekt** aus Task_08, kein eigenes Verfahren. Wer freigibt, legt der jeweilige Ablauf fest (Tasks 22 und 23).
- **Agenten lesen nicht jede Nachricht im Raum mit.** Geweckt wird ein Agent nur, wenn er angesprochen wird, eine Aufgabe erhält oder ein Dokument für ihn vorgelegt wird. Wecken bei jeder Nachricht lässt fünf Agenten endlos aufeinander antworten und leert die Budgets.
- **Gespräche zwischen Agenten begrenzen.** Eine Obergrenze für Antworten in Folge ohne menschliche Nachricht oder neues Dokument, danach Meldung an die Projektleitung. Die Auffälligkeitsregeln aus Task_14 lassen sich dafür nutzen.
- **Die Datenklasse eines Dokuments wirkt weiter.** Ein vertrauliches Lastenheft zwingt jeden Aufruf, der es verwendet, auf das zugelassene Modell.
- **Projektbezug an Aufgaben nachziehen.** Seit Task_07 ist der Bezug zu einem Unternehmensziel Pflicht; ab jetzt genügt wahlweise der Bezug zu einem Projekt, das selbst an einem Ziel hängt.
- **Dokumente durchsuchbar machen** über die Such-Schnittstelle aus Task_13, mit Rechtefilter.
- **Dokumenttypen als Daten**, damit spätere Ausbaustufen eigene Typen ergänzen (Störbericht, Prüfbericht) ohne Kernänderung.

## Umsetzungsschritte

1. Datenmodell für Projekte und Teilnahme anlegen; Geltungsbereich „Projekt“ im Rechtemodell aktivieren.
2. Projektraum als Chat der Teilnehmer bauen, mit Weckregel und Obergrenze für Agenten-Gespräche.
3. Aufgaben um den Projektbezug erweitern; Aufgabenbrett bauen.
4. Dokumenttypen als Daten mit Aufbauprüfung umsetzen; die acht Typen anlegen.
5. Versionen, Zustände, Vorlegen und Freigabe über Freigabeobjekte umsetzen.
6. Werkzeuge für Agenten und Anbindung an die Suche ergänzen.
7. Ansicht nach Entwurf bauen, inklusive Versionsvergleich.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Nur Teilnehmer sehen Raum, Aufgaben und Dokumente eines Projekts; die Suche im Chat liefert Nicht-Teilnehmern nichts daraus.
- Ein Dokument mit fehlendem Pflichtfeld wird beim Speichern mit Angabe des Felds abgelehnt.
- Jede Änderung erzeugt eine neue Version; eine alte Version ist nicht änderbar; freigegeben ist eine bestimmte Version.
- Die Freigabe eines Dokuments läuft über ein Freigabeobjekt und hinterlässt Verlauf und Ereignisse.
- Ein Agent wird bei Ansprache, Aufgabe oder vorgelegtem Dokument geweckt, nicht bei einer beliebigen Nachricht im Raum.
- Nach Erreichen der Obergrenze für Agenten-Antworten in Folge stoppt das Gespräch und die Projektleitung erhält eine Meldung.
- Eine Aufgabe mit Projektbezug erscheint auf dem Brett des Projekts und ist auf ein Unternehmensziel zurückführbar.
- Ein Agent legt über sein Werkzeug ein gültiges Dokument an und legt es vor.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [ ] Im Browser lässt sich ein Projekt anlegen, mit Menschen und Agenten besetzen, ein Dokument in zwei Versionen schreiben und freigeben.
- [ ] Die Ansicht entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Hell und Dunkel, Desktop und Smartphone-Breite).
- [ ] Ein neuer Dokumenttyp lässt sich als Datei ergänzen und ist ohne Code-Änderung nutzbar.
- [ ] `Roadmap/README.md` beschreibt das Format der Dokumenttypen.

## Offene Fragen / Annahmen

- Die genauen Pflichtfelder der acht Dokumenttypen sind ein erster Entwurf aus dem Konzept (Abschnitt 8.1). Die Agenten der Tasks 22 und 23 schärfen sie, sobald die Abläufe damit arbeiten.
- Annahme: Die Obergrenze für Agenten-Antworten in Folge ist je Projekt einstellbar.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Aus Task_13 (09.12.2026):** Suche: eine `KnowledgeSource` für Projektdokumente und Raum-Nachrichten, die nur Teilnehmern Treffer liefert (Rezept `Roadmap/README.md`, Eintrag Task_13); Negativtest mit Blick in `test.calls`. Der zentrale Chat hat private Verläufe (`chat_entries`) und spricht Akteure über `POST /api/messages` an; ein Projektraum braucht eigene, geteilte Nachrichten. Bausteine und Polling-Muster (3 s, nur solange auf einen Agenten gewartet wird) stehen in `apps/web/src/pages/chat-page.tsx`.

- **Aus Task_11 (09.12.2026):** Kostenbuchungen (`model_costs`) tragen Agent (`actor_id`), Aufrufer und Aufgabe (`task_id`), aber noch kein Projekt. Mit den Projekträumen eine Spalte `project_id` ergänzen (aus der Aufgabe oder `ModelRequest.reason`) und in `GET /api/costs` je Projekt summieren.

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
