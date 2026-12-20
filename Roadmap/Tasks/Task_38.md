# Task_38: Freie Anordnung der Knotenfläche

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_38.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Knoten der Fläche (Unternehmen, Stellen, Ziele, Rollen, Module, Chat, Aufgaben) lassen sich frei verschieben; die Linien folgen. Es gibt eine gemeinsame Anordnung der Firma, die nur ändert, wer das Organisationsrecht hat, und darüber für jede Person eine eigene Ansicht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_37 archiviert (Fläche mit `leading` für Ziele und `extra` für Rollen und Module).
- **Auftrag des Nutzers (20.12.2026, nach Durchsicht von Task_32 bis Task_37):** Das Organigramm soll die Hauptseite werden, auf der alles passiert, ohne auf andere Seiten zu wechseln: Knoten frei verschieben, Rechtsklick zum Anlegen (Mitarbeitende, Ziel, Modul oder Daten), Vorschläge am offenen Punkt unter einer Stelle, Einstellungen des Unternehmens direkt in der Fläche, Popups beim Verknüpfen; insgesamt einfacher zu bedienen. Der Nutzer hat entschieden: gemeinsame Anordnung, die nur ändert, wer das Organisationsrecht hat, jede Person ordnet sich zusätzlich ihre eigene Ansicht; keine mehreren Rollen je Person; Module bleiben ein fester Katalog, lassen sich aber als Ansicht direkt an eine Person hängen, auch mehrere, jede Ansicht ist genau ein Modul. **Direkt bauen, ohne eigene Design-Abnahme** („Ich würde das Ganze dann auch direkt alles bauen“); das Aussehen folgt der Knotenfläche aus Task_32 bis Task_37 und `docs/design.md`. Keine fremden Produktnamen in Code, Doku oder Oberfläche.
- **Relevantes Vorwissen:** Task_32 (eigene Fläche ohne Bibliothek, `layoutChart`, `panToShow`), Task_34 bis Task_37 (Spalten für Rollen, Module, Ziele; Linien als SVG mit `data-line`).
- **Andockpunkte:** `apps/web/src/pages/org-canvas.tsx`, `org-roles.tsx`, `org-modules.tsx`, `org-goals.tsx`, `apps/web/src/lib/org-layout.ts`.

## Umfang

**Gehört dazu:**

- Datenmodell: Positionen je Firma und Knoten (Art und Kennung des Knotens, x, y) für die gemeinsame Anordnung; Aktion zum Speichern mit Ereignis, Recht `actor.move` oder ein neues Recht für das Anordnen (im Research entscheiden), firmenweit.
- Eigene Ansicht je Person: Abweichungen der Positionen nur für diese Person (Tabelle je Akteur, kein Ereignis nötig, aber Mandantentrennung), Knopf „Gemeinsame Anordnung“ zum Zurücksetzen.
- Ziehen am Körper eines Knotens verschiebt ihn; Ziehen an einem Punkt zieht wie bisher eine Linie. Verschieben ändert nie Hierarchie, Rollen oder Zugriffe.
- Knoten ohne gespeicherte Position bekommen eine automatische Position (heutige Anordnung als Vorschlag); Knopf „Anordnen“ legt alles neu an (nur mit Recht für die gemeinsame Anordnung, sonst für die eigene Ansicht).
- Ziele, Rollen und Module verlieren die festen Spalten; Ober- und Unterziele sind per Linie verbunden statt eingerückt.
- Raster zum Ausrichten, Zoom und Ausschnitt je Person merken.
- Tastatur: Pfeiltasten verschieben einen gewählten Knoten (Barrierefreiheit), Smartphone: Verschieben nur über langes Drücken, sonst bleibt die Fläche wie heute bedienbar.

**Gehört nicht dazu:**

- Rechtsklick-Menü und Anlegen am Ort (Task_39), neue Verknüpfungen (Task_40).

## Hinweise und Tipps

- Positionen gehören zur Firma (Mandantentrennung, RLS, Ereignis beim Speichern der gemeinsamen Anordnung); viele kleine Bewegungen zu einem Speichern am Ende des Ziehens zusammenfassen.
- Knoten, die es nicht mehr gibt, verlieren ihre Position still (keine Waisen in der Anzeige).
- Die Bildvergleiche des Organigramms ändern sich; neu erzeugen und begründen.

## Umsetzungsschritte

1. Datenmodell und Migration, Aktion „Anordnung speichern“ (Tests zuerst: Recht, Ereignis, eigene Ansicht, zwei Firmen).
2. Fläche auf frei platzierte Knoten umstellen (reine Funktionen für Startpositionen und Linienwege mit Unit-Tests).
3. Ziehen, Raster, „Anordnen“, eigene Ansicht, Tastatur.
4. Doku (`docs/architecture.md`, `docs/design.md`, `docs/testing.md`, `Roadmap/README.md`).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/org-placement.test.ts && npx vitest run --project integration tests/integration/organization/canvas-layout.test.ts && npx playwright test tests/e2e/org-free-layout.spec.ts`

- Ohne gespeicherte Positionen entspricht die Startanordnung der heutigen (Unternehmen oben, Stellen darunter, Ziele links, Rollen und Module rechts).
- Ein Knoten wird verschoben; die Position bleibt nach dem Neuladen; Linien beginnen und enden an den neuen Kanten.
- Die gemeinsame Anordnung ändert nur, wer das Recht hat; das Speichern erzeugt ein Ereignis mit Urheber.
- Eine Person ohne das Recht verschiebt nur in ihrer eigenen Ansicht; andere sehen davon nichts; „Gemeinsame Anordnung“ setzt sie zurück.
- Verschieben ändert weder Vorgesetzten noch Rolle noch Zugriffe.
- Positionen von Firma A sind für Firma B nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser: CEO verschiebt die Stelle einer Teamleitung und ein Ziel frei, lädt neu, alles steht noch dort; eine Mitarbeiterin ohne Recht sieht diese Anordnung und ordnet sich ihre eigene.

## Offene Fragen / Annahmen

- Annahme: Die Hierarchie (wer wem untersteht) ändert sich weiterhin nur über eine gezogene Linie mit Rückfrage, nie durch bloßes Verschieben.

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

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
