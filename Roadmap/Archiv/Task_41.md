# Task_41: Einstellungen im Unternehmensknoten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_41.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Einstellungen des Unternehmens (KI-Modelle, Betriebsbudgets, Dauerfreigaben, Postfach und Sammeladressen, Simulation) lassen sich direkt in der Fläche öffnen und ändern, ohne auf eine andere Seite zu wechseln.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_40 archiviert.
- **Auftrag des Nutzers (20.12.2026, nach Durchsicht von Task_32 bis Task_37):** Das Organigramm soll die Hauptseite werden, auf der alles passiert, ohne auf andere Seiten zu wechseln: Knoten frei verschieben, Rechtsklick zum Anlegen (Mitarbeitende, Ziel, Modul oder Daten), Vorschläge am offenen Punkt unter einer Stelle, Einstellungen des Unternehmens direkt in der Fläche, Popups beim Verknüpfen; insgesamt einfacher zu bedienen. Der Nutzer hat entschieden: gemeinsame Anordnung, die nur ändert, wer das Organisationsrecht hat, jede Person ordnet sich zusätzlich ihre eigene Ansicht; keine mehreren Rollen je Person; Module bleiben ein fester Katalog, lassen sich aber als Ansicht direkt an eine Person hängen, auch mehrere, jede Ansicht ist genau ein Modul. **Direkt bauen, ohne eigene Design-Abnahme** („Ich würde das Ganze dann auch direkt alles bauen“); das Aussehen folgt der Knotenfläche aus Task_32 bis Task_37 und `docs/design.md`. Keine fremden Produktnamen in Code, Doku oder Oberfläche.
- **Relevantes Vorwissen:** Task_09/Task_31 (Seite KI-Modelle), Task_11 (Budgets), Task_08 (Dauerfreigaben), Task_14 (Postfach, Entscheidungs-KI), Task_17 (Simulation), Task_32 (Unternehmensknoten mit Einstellungen als Links).
- **Andockpunkte:** die heutigen Seiten unter `apps/web/src/pages/` (Einstellungen), `CompanyDetail` in `organization-page.tsx`.

## Umfang

**Gehört dazu:**

- Die Inhalte der Einstellungsseiten werden zu Bausteinen, die in einem großen Popup über der Fläche laufen (dieselben Aktionen, Rechte und Prüfungen); die Seiten selbst nutzen dieselben Bausteine und bleiben als Rückfallweg.
- Klick auf eine Einstellung im Unternehmensknoten öffnet das Popup statt einer Seite; Schließen führt zurück zur Fläche an dieselbe Stelle.
- Einstellungen lassen sich als eigene Knoten auf die Fläche holen (z. B. „KI-Modelle“ mit Linien zu den Agenten, die ein Modell nutzen; „Budgets“ mit Linien zu Agenten mit Budget).
- Tiefe Links funktionieren weiter (z. B. aus einer Freigabe auf die Budgets).

**Gehört nicht dazu:**

- Neue Einstellungen; Änderungen an der Fachlogik der Einstellungen.

## Hinweise und Tipps

- Bestehende Tests und Bildvergleiche der Einstellungsseiten müssen unverändert bestehen (die Seiten bleiben).
- Geheimnisse (Schlüssel der Modellanbieter) bleiben wie bisher nur in `.env` bzw. verschlüsselt; nichts davon in Knoten oder Ereignissen.

## Umsetzungsschritte

1. Seiten in Bausteine zerlegen (Tests der Seiten bleiben grün).
2. Popup in der Fläche, Einstellungen als Knoten.
3. Browser-Tests, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx playwright test tests/e2e/org-settings.spec.ts`

- Klick auf „KI-Modelle“ im Unternehmensknoten öffnet das Popup in der Fläche; die URL der Fläche bleibt; ein Wechsel des Anbieters wird gespeichert.
- Budgets, Dauerfreigaben, Postfach und Simulation öffnen ebenso im Popup.
- Ohne Recht fehlen die Einträge (wie heute).
- Die bisherigen Seiten und ihre Tests bestehen unverändert.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: im Organigramm auf das Unternehmen klicken, KI-Modelle öffnen, ein Budget ändern und die Simulation ansehen, ohne die Seite zu verlassen.

## Offene Fragen / Annahmen

- Annahme: Die eigenen Seiten bleiben erreichbar (Lesezeichen, tiefe Links), sind aber nicht mehr der Hauptweg.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Angepasster bestehender Test (begründet, unter der Vollmacht des Nutzers vom 20.12.2026 und seinem Auftrag „Einstellungen des Unternehmens direkt in der Fläche“): `tests/e2e/org-chart-nodes.spec.ts`, „the company node leads to the settings“ erwartete, dass ein Klick die Seite öffnet. Das ist genau das Verhalten, das der Task ändert. Jetzt prüft der Schritt das Popup und die gleich bleibende Adresse; die Prüfung, dass jeder Eintrag auf seine Seite verweist (`href`), bleibt unverändert.
- Läufe am 20.12.2026: Unit 120 Dateien / 1083 Tests grün; `org-settings.spec.ts` 5 grün (1 am Smartphone übersprungen); Einstellungsseiten (KI-Modelle, Kosten, Leitstand, Postfach, Freigaben) und Organigramm-Abläufe grün (der Leitstand-Test scheiterte einmal im großen Lauf unter Last und lief danach allein grün); Bildvergleich Organigramm nur die 8 bekannten Fälle; Integration Organisation 8 grün; Lint, Prettier und Typprüfung sauber.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Ein einfacher Klick auf eine Einstellung im Unternehmensknoten öffnet sie als großes Popup über der Fläche (Adresse bleibt, Escape/„Schließen“/Klick daneben zurück, danach frische Daten der Fläche); Einstellungen kommen über das Menü des Unternehmens als Knoten `setting:<code>` mit Linien (KI-Modelle → aktive Agenten, Budgets → Stellen mit Budget) auf die Fläche. **Abweichung:** Die Seiten wurden nicht in kleinere Bausteine zerlegt; Baustein ist die Seitenkomponente selbst (samt Seitenkopf), so bleiben Seiten, Tests und Bildvergleiche unverändert und es gibt keinen zweiten Code-Pfad.
- **Learnings & Stolpersteine:** „Freigaben“ und „Schließen“ gibt es mehrfach auf der Seite (Hauptnavigation, Seitenfeld): im Test immer im Bereich („Einstellungen“ bzw. Dialog) suchen. Der Leitstand-Test ist im großen parallelen Lauf zeitempfindlich.
- **Wichtige Entscheidungen und ihre Gründe:** Links bleiben echte Links (neuer Tab, tiefe Links aus Freigaben); nur der einfache Klick wird abgefangen. Einstellungsknoten sind reine Anzeige wie Modul-Ansichten (Task_40) und liegen in der Anordnung, keine eigene Tabelle.
- **Auswirkungen auf Folge-Tasks:** Task_42 kann Aufgaben, Freigaben und Chat mit demselben `SettingsDialog`-Muster als Popup öffnen (Seitenkomponente im Dialog).
- **Hinweise zu Tests und Befehlen:** `npx playwright test tests/e2e/org-settings.spec.ts`; der Test „als Knoten“ läuft nur am Desktop (Rechtsklick).
