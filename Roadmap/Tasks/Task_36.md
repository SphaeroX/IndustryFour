# Task_36: Beauftragungswege zwischen Rollen und Agenten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_36.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Rollen beauftragen sich gegenseitig und schreiben sich, Menschen wie Agenten: Ein Teamleiter gibt der HR, der Marktforschung oder einem anderen Teamleiter eine Aufgabe oder schickt eine Nachricht. Welche Wege erlaubt sind, wird auf der Fläche als Pfeil von Rolle zu Rolle verknüpft, für einzelne Personen auch als Sonderrecht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_35 archiviert.
- **Auftrag des Nutzers (20.12.2026):** Die ganze Oberfläche wird eine Fläche aus Knoten: ganz oben das Unternehmen mit den Einstellungen, darunter der CEO und alle Stellen. Zugriffe werden **je Rolle** grafisch verknüpft (CEO, Teamleiter, Mitarbeiter …); einzelne Personen können **Sonderrechte** zusätzlich zur Rolle haben. Chat und Aufgaben sind Knoten. Ein **Basis-Chat** ist für jede Rolle immer da: informativ, Überblick über alles, ohne Einzelheiten, nie Personaldaten. Der **CEO hat immer alle Rechte**. Rollen und Agenten **beauftragen sich gegenseitig** und kommunizieren untereinander. Aufteilung in Task_32 bis Task_36 mit Zustimmung des Nutzers vom 20.12.2026 („Passt so, teile den Task auf“).
- **Design (abgenommen am 20.12.2026):** `docs/design/screens/knoten.html` (Entwurf 3) und für „+“ und Unterordnen per Linie `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Werte in `docs/design.md`, Abschnitte „Entwurf aus Task_32“, „Entwurf 2 …“ und „Entwurf 3 …“.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.1 und 5.4 (Aufgaben und Zuweisung: Mensch zuerst, Annahme und Ablehnung); Task_07 (Aufgaben, `task.create` hängt heute am Bereich), Task_08 (Freigaben), Task_12 (Agenten-Laufzeit, Auslöser Zuweisung und Nachricht), Task_14 (Postfach; `message.send` ist für Agenten heute `humansOnly`, Entscheidung vom 09.12.2026 in `Roadmap/README.md`), Task_33 (Rollen, Sonderrechte).

## Umfang

**Gehört dazu:**

- Beauftragungsweg Rolle → Rolle (auch innerhalb einer Rolle, „untereinander“) als eigenes Objekt mit Ereignissen; Sonderweg je Person.
- Aufgabe an eine Rolle: Zuweisung an eine Stelle der Zielrolle nach den vorhandenen Regeln (Mensch zuerst, nach Auslastung), Annahme oder Ablehnung wie bisher; Nachricht an eine Rolle oder eine Stelle der Zielrolle.
- Agenten dürfen entlang erlaubter Wege Aufgaben geben und Nachrichten senden (Werkzeuge der Agenten-Laufzeit); ohne Weg bleibt beides gesperrt. Die Entscheidung vom 09.12.2026 (`message.send` nur für Menschen) wird dafür mit dem Nutzer neu gefasst.
- Fläche: lila Pfeile links an der Rollenspalte, Schleife „untereinander“; Ziehen vom linken Punkt einer Rolle zu einer anderen; Seitenfeld „Darf beauftragen“ und „Zuletzt“ (Aufträge mit Zustand).

**Gehört nicht dazu:**

- Personalentscheidungen durch Agenten: Ein HR-Agent bereitet vor, über Personal entscheidet ein Mensch (Freigabe bleibt).

## Hinweise und Tipps

- Schutz gegen Schleifen: Agenten, die sich gegenseitig endlos beauftragen, brauchen eine Grenze (Tiefe der Kette, Budget, Schritte je Lauf aus Task_12).
- Nachrichten von Agenten an Agenten machen einen Lauf nicht `tainted`, solange sie aus der Firma kommen; Nachrichten von außen bleiben wie bisher.
- Freigabepflichtige Aktionen bleiben freigabepflichtig, egal über welchen Weg beauftragt wurde.

## Umsetzungsschritte

1. Mit dem Nutzer klären, wie die Entscheidung zu `message.send` für Agenten neu gefasst wird.
2. Datenmodell und Aktionen für Beauftragungswege (Tests zuerst).
3. Aufgabe und Nachricht an eine Rolle; Prüfung des Wegs in der zentralen Rechteprüfung.
4. Werkzeuge der Agenten, Schleifenschutz.
5. Pfeile, Ziehen, Seitenfeld auf der Fläche; Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/tasks && npx vitest run --project integration tests/integration/tasks tests/integration/agents && npx playwright test tests/e2e/commissions.spec.ts`

- Mit Weg Teamleiter → Marktforschung gibt ein Teamleiter dem Marktforschung-Agent eine Aufgabe; ohne Weg wird sie abgelehnt.
- Teamleiter untereinander: Tim Becker beauftragt Lea Hoffmann.
- Ein Agent gibt entlang eines Wegs eine Aufgabe und sendet eine Nachricht; ohne Weg scheitert beides.
- Eine Kette von Agenten-Aufträgen endet an der Grenze, nicht in einer Schleife.
- Ein Auftrag an den HR-Agent, der eine Personalentscheidung braucht, endet in einer Freigabe für einen Menschen.
- Ein Sonderweg gilt nur für die eine Person.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser: Weg Teamleiter → HR verknüpfen, Aufgabe an HR geben, im Seitenfeld unter „Zuletzt“ sehen.
- [ ] Die neu gefasste Entscheidung zu Nachrichten von Agenten steht in `Roadmap/README.md`.

## Offene Fragen / Annahmen

- Offen: Dürfen Agenten künftig über Beauftragungswege Nachrichten senden? Der Auftrag des Nutzers spricht dafür („dass sie untereinander auch kommunizieren, die Agenten“); die Entscheidung vom 09.12.2026 wird in Schritt 1 neu gefasst.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 20.12.2026 (aus Task_33): Rollen sind Objekte mit Kennung (`roles`), jede Stelle hat genau eine (`actors.role_id`); ein Beauftragungsweg Rolle → Rolle kann daran hängen. `message.send` ist Eintrag `humansOnly` der Startrollen: Agenten bekommen es weder über die Rolle noch als Sonderrecht. Die Entscheidung, ob Agenten über einen Beauftragungsweg Nachrichten schicken dürfen, ist in diesem Task zu treffen (Vollmacht des Nutzers vom 20.12.2026).
- 20.12.2026 (aus Task_35): Jede Rolle hat den Basis-Chat (`knowledge.search`) fest; Agenten sehen damit freigegebene Unterlagen im Überblick, nie Personaldaten. Für Beauftragungen bleibt `message.send` in Rollen `humansOnly` (Postfach, Stufe „Bearbeiten“): die Entscheidung, ob Agenten andere Stellen beauftragen dürfen, setzt dort an.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
