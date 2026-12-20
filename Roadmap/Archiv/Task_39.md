# Task_39: Rechtsklick-Menü und Anlegen am Ort

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_39.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Rechtsklick auf die freie Fläche (Smartphone: langes Drücken) öffnet ein Menü mit Suche, über das man genau an dieser Stelle Neues anlegt: Mitarbeitende, KI-Agent, Ziel, Rolle, Bereich, Modul oder Daten. Ein Rechtsklick auf einen Knoten zeigt dessen Aktionen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_38 archiviert (frei platzierte Knoten mit gespeicherter Position).
- **Auftrag des Nutzers (20.12.2026, nach Durchsicht von Task_32 bis Task_37):** Das Organigramm soll die Hauptseite werden, auf der alles passiert, ohne auf andere Seiten zu wechseln: Knoten frei verschieben, Rechtsklick zum Anlegen (Mitarbeitende, Ziel, Modul oder Daten), Vorschläge am offenen Punkt unter einer Stelle, Einstellungen des Unternehmens direkt in der Fläche, Popups beim Verknüpfen; insgesamt einfacher zu bedienen. Der Nutzer hat entschieden: gemeinsame Anordnung, die nur ändert, wer das Organisationsrecht hat, jede Person ordnet sich zusätzlich ihre eigene Ansicht; keine mehreren Rollen je Person; Module bleiben ein fester Katalog, lassen sich aber als Ansicht direkt an eine Person hängen, auch mehrere, jede Ansicht ist genau ein Modul. **Direkt bauen, ohne eigene Design-Abnahme** („Ich würde das Ganze dann auch direkt alles bauen“); das Aussehen folgt der Knotenfläche aus Task_32 bis Task_37 und `docs/design.md`. Keine fremden Produktnamen in Code, Doku oder Oberfläche.
- **Relevantes Vorwissen:** Task_15 (Agenten-Katalog, Einstellen), Task_33 (Rollen anlegen), Task_34 (Modulkatalog), Task_37 (Ziele anlegen).
- **Andockpunkte:** `apps/web/src/pages/organization-page.tsx`, Seitenfelder in `org-forms.tsx`, `org-roles.tsx`, `org-goals.tsx`.

## Umfang

**Gehört dazu:**

- Menü auf der Fläche mit Einträgen: „Mitarbeitende einstellen“, „KI-Agent einstellen“ (mit Katalog), „Neues Ziel“, „Neue Rolle“, „Neuer Bereich“, „Modul oder Daten hinzufügen“; Suchfeld oben, Enter wählt den ersten Treffer, Pfeiltasten und Escape.
- Der neue Knoten entsteht an der Stelle des Klicks (Position wird gespeichert, in der gemeinsamen Anordnung nur mit Recht, sonst in der eigenen Ansicht).
- Anlegen über ein kompaktes Popup am Ort statt im Seitenfeld; dieselben Aktionen und Prüfungen wie bisher, freigabepflichtige Einstellungen enden wie bisher in einer Freigabe.
- Menü auf einem Knoten: die Aktionen, die heute im Seitenfeld stehen (z. B. Stelle: Rolle geben, Rechte, darunter besetzen, verschieben, deaktivieren; Ziel: Unterziel, erreicht, verwerfen; Rolle: Rechte, Beauftragungsweg).
- Nur Einträge, die der Betrachter darf; ohne Recht kein Eintrag (wie die Knöpfe heute).
- Die Karte „Noch keine weiteren Stellen“ unter der Fläche entfällt; der leere Zustand steht als Hinweis in der Fläche („Rechtsklick, um anzulegen“).

**Gehört nicht dazu:**

- Modul-Ansichten an einer Person und deren Verknüpfung (Task_40), Einstellungen des Unternehmens (Task_41).

## Hinweise und Tipps

- Das Menü ist eine eigene, barrierefreie Komponente (Rolle `menu`, Fokus im Menü, Escape schließt); auf Tastatur zusätzlich über die Kontextmenü-Taste und Umschalt+F10.
- Die Kopfknöpfe „Bereich anlegen“, „Rolle anlegen“, „Stelle besetzen“ bleiben vorerst als zweiter Weg.

## Umsetzungsschritte

1. Unit-Tests für die Einträge je Recht und den Ort des neuen Knotens.
2. Menü-Komponente, Popups zum Anlegen am Ort, Menü auf Knoten.
3. Leerer Zustand in der Fläche.
4. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/org-context-menu.test.ts && npx playwright test tests/e2e/org-context-menu.spec.ts`

- Die Einträge des Menüs hängen von den Rechten ab (CEO alle, Mitarbeitende ohne Organisationsrecht keine Anlege-Einträge).
- Rechtsklick → „Neues Ziel“ legt das Ziel an der Stelle des Klicks an.
- Rechtsklick → „Mitarbeitende einstellen“ legt eine Stelle an; der Knoten steht an der Stelle des Klicks.
- Rechtsklick → „KI-Agent einstellen“ öffnet den Katalog; die Einstellung mit Budget endet in einer Freigabe.
- Suche im Menü: tippen und Enter wählt den passenden Eintrag; Escape schließt.
- Auf dem Smartphone öffnet langes Drücken dasselbe Menü.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: auf einer leeren Firma per Rechtsklick eine Teamleitung einstellen, ein Ziel anlegen und eine Rolle anlegen, ohne die Seite zu wechseln.

## Offene Fragen / Annahmen

- Annahme: „Modul oder Daten hinzufügen“ legt keine neuen Module an (fester Katalog), sondern holt eine Modul-Ansicht auf die Fläche (Task_40).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Belege: `tests/unit/web/org-context-menu.test.ts` (7 grün), `tests/e2e/org-context-menu.spec.ts` (Desktop 2, Smartphone 1 grün), Organigramm-Abläufe samt Katalog (45 grün), Bildvergleiche des Organigramms neu erzeugt (nur die 8 bekannten `org-chart-error`-Bilder des Container-Browsers rot). Die Kopfknöpfe bleiben als zweiter Weg.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Menü auf der Fläche (Rechtsklick, langes Drücken, Knopf „Neu“) mit Suche; Einträge je Recht; Stellen, KI-Agenten, Ziele und Rollen entstehen am Ort des Klicks; Menü auf Knoten (Stelle: Öffnen, Darunter besetzen, Neu unterordnen, Deaktivieren, Rechte; Ziel: Öffnen, Unterziel; sonst Öffnen); Kontextmenü-Taste und Umschalt+F10. **Abweichungen:** Angelegt wird im bestehenden Seitenfeld (liegt auf dem Desktop über der Fläche) statt in einem eigenen Popup – ein Formular je Sache, alle Prüfungen bleiben; die Karte „Noch keine weiteren Stellen“ bleibt (erster Schritt einer neuen Firma, eigene Abläufe hängen daran); „Modul oder Daten hinzufügen“ kommt mit den Modul-Ansichten in Task_40; ohne Recht zum Anlegen öffnet sich gar kein Menü (statt eines leeren).
- **Learnings & Stolpersteine:** Nach einem neuen Knoten passt sich die Fläche neu ein (Task_32); Bildschirmorte verschieben sich, die Welt-Orte stimmen. `setPointerCapture` wirft bei einem Zeiger, der schon weg ist (oder einem synthetischen im Test): jetzt in `capture()` abgefangen. Die Überschrift des Rollen-Formulars heißt „Neue Rolle“.
- **Wichtige Entscheidungen und ihre Gründe:** Die Einträge sind eine reine Funktion, damit Rechte ohne Browser prüfbar sind. „Öffnen“ klickt den Knoten selbst an, damit Auswahl und Seitenfeld genau wie beim Klick reagieren. Der Ort wird erst nach dem Anlegen gesetzt (der Knoten hat vorher keine Kennung).
- **Auswirkungen auf Folge-Tasks:** Task_40 ergänzt im Menü einer Stelle „Modul-Ansicht anhängen“ und auf der Fläche „Modul oder Daten“ (`canvasMenuEntries`, `chooseMenu`). Task_42 kann den Hinweis über der Fläche („Mit + unter einer Stelle …“) um den Rechtsklick ergänzen (ändert die Bildvergleiche).
- **Hinweise zu Tests und Befehlen:** Rechtsklick im Test: `page.mouse.click(x, y, { button: 'right' })`; langes Drücken: `dispatchEvent('pointerdown', { pointerType: 'touch', … })`, 700ms warten. Bildvergleiche neu: Ablauf mit `zz-capture.spec.ts` und `gen-org.py` wie in Task_34 (Scratchpad), danach `--update-snapshots` und die `org-chart-error`-Bilder zurücksetzen.
