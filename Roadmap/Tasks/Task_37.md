# Task_37: Ziele als Knoten mit Unterzielen und Verantwortlichen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_37.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Unternehmensziele werden Knoten der Fläche: Sie lassen sich dort anlegen, mit den Stellen verknüpfen, die sie zu erfüllen haben, und unter einem Ziel hängen weitere Ziele (Unterziele, beliebig tief). Aufgaben und Projekte bleiben auf ein Ziel rückführbar.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_36 archiviert (Knotenfläche mit Rollen, Modulen, Chat, Aufgaben und Beauftragungswegen).
- **Auftrag des Nutzers (20.12.2026, während Task_33):** „Wichtig, Ziele sollen dort auch erstellt werden können und verknüpft werden mit Leuten, die diese zu erfüllen haben, und unter den Zielen kann man weitere Ziele etc. verknüpfen und halt auch eben Unterziele.“ Der Nutzer hat für die Tasks der Knoten-Oberfläche volle Handhabe gegeben („programmiere alle Tasks komplett durch“); eine eigene Design-Abnahme ist deshalb nicht nötig, das Aussehen folgt der Knotenfläche aus Task_32 und `docs/design.md`.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.4 („Rückführbarkeit: Jede Aufgabe hängt an einem Projekt oder Unternehmensziel“); Task_07 (Ziele, Aktion `goal.create`, Tabelle `goals` nur mit Titel), Task_16 (Projekte), Task_32 (Knotenfläche, `extra`-Spalten der `OrgCanvas`), Task_33 (Rollen, Rechteprüfung über `listGrants`).
- **Andockpunkte:** `apps/server/src/goals/`, Tabelle `goals`, Aufgaben mit `goalId`, `apps/web/src/pages/org-canvas.tsx`.

## Umfang

**Gehört dazu:**

- Datenmodell: Ziel mit Oberziel (Baum, keine Zyklen), Beschreibung, Zustand (offen, erreicht, verworfen) und Verantwortlichen (eine oder mehrere Stellen); bestehende Ziele werden Wurzelziele ohne Verantwortliche.
- Aktionen mit Ereignissen: Ziel anlegen (auch als Unterziel), Ziel umhängen, Verantwortliche verknüpfen und lösen, Zustand ändern. Rechte: `goal.create` wie bisher, neues Recht für das Verknüpfen von Verantwortlichen nur im Bereich des eigenen Rechts; Unterziele erben nichts automatisch.
- Fläche: Spalte „Ziele“ mit Zielknoten als Baum (Unterziele darunter), Linie vom Ziel zu jeder verantwortlichen Stelle; „+“ am Ziel legt ein Unterziel an; Linie vom Ziel zu einer Stelle ziehen verknüpft sie als Verantwortliche; Seitenfeld mit Unterzielen, Verantwortlichen, Aufgaben und Fortschritt (Anteil erreichter Unterziele und erledigter Aufgaben).
- Seitenfeld der Stelle: „Verantwortlich für“ mit ihren Zielen.
- Agenten sehen ihre Ziele im Kontext ihres Laufs (Mission bleibt, Ziele kommen dazu).

**Gehört nicht dazu:**

- Kennzahlen und automatische Messung von Zielen (OKR-Werte aus Daten) – später.
- Budgets je Ziel.

## Hinweise und Tipps

- Zyklen beim Umhängen verhindern wie beim Organigramm (`checkMove`).
- Ein Ziel mit offenen Aufgaben oder Unterzielen wird nicht still verworfen: vorher zeigen, was daran hängt.
- Mandantentrennung und Ereignisse wie in jeder Tabelle; ein Test mit zwei Firmen.

## Umsetzungsschritte

1. Datenmodell und Migration (Tests zuerst: Baum, Zyklus, Verantwortliche).
2. Aktionen mit Ereignissen und Rechten.
3. Zielspalte, Linien, „+“ und Ziehen auf der Fläche; Seitenfelder.
4. Ziele im Kontext der Agentenläufe.
5. Doku (`docs/architecture.md`, `docs/design.md`, `Roadmap/README.md`).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/goals && npx vitest run --project integration tests/integration/goals && npx playwright test tests/e2e/goals.spec.ts`

- Ein Ziel mit zwei Unterzielen und einem Unter-Unterziel lässt sich anlegen; das Umhängen unter ein eigenes Unterziel wird abgelehnt.
- Eine Stelle wird als Verantwortliche verknüpft und wieder gelöst; beides erzeugt ein Ereignis mit Urheber.
- Ohne Recht im Bereich der Stelle wird das Verknüpfen abgelehnt.
- Der Fortschritt eines Ziels zählt erreichte Unterziele und erledigte Aufgaben.
- Ein Agent sieht im Lauf die Ziele, für die er verantwortlich ist.
- Ziele von Firma A sind für Firma B nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser: Ziel „Umsatz 2027“ anlegen, Unterziel „Neukunden Nord“ darunter, Teamleiter per Linie als Verantwortlichen verknüpfen.

## Offene Fragen / Annahmen

- Annahme: Ein Ziel kann mehrere Verantwortliche haben; die Rolle des Nutzers („Leute, die diese zu erfüllen haben“) spricht für Personen, nicht für Rollen. Ziele an Rollen kommen bei Bedarf später.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- 20.12.2026 (aus Task_34): Die Fläche nimmt rechts weitere Spalten über `extra` auf (`CanvasExtra.render(origin, chart, tools)`), `revealExtra` schiebt eine gewählte Spalte neben das Seitenfeld. Linien zwischen Knoten zeichnet die Modulspalte als SVG mit `data-line`; das Ziehen einer Linie macht `useAccessDrag` (`pages/org-modules.tsx`), wiederverwendbar für Ziel → Stelle.
- 20.12.2026 (aus Task_36): Ein zweites Ziehen zwischen Knoten gibt es als `useCommissionDrag` (`pages/org-commissions.tsx`): Ziel ist ein Element mit `data-role-id`; für Ziel → Stelle ein eigenes Datenattribut nehmen. Ziele kennt bisher `goals` (nur Titel, Task_07); Aufgaben über einen Beauftragungsweg verlangen ein Ziel (`task.commission`), Unterziele müssen dort auswählbar bleiben.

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
