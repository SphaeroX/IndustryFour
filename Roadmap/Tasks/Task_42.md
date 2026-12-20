# Task_42: Organigramm als Hauptseite und geschlechterneutrale Bezeichnungen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_42.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Das Organigramm ist die Hauptseite: Nach der Anmeldung landet man dort, Aufgaben, Freigaben, Chat und Postfach öffnen als Popup an ihren Knoten, die Navigation schrumpft auf das Nötigste. Alle Bezeichnungen von Rollen und Stellen sind geschlechterneutral.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_41 archiviert.
- **Auftrag des Nutzers (20.12.2026, nach Durchsicht von Task_32 bis Task_37):** Das Organigramm soll die Hauptseite werden, auf der alles passiert, ohne auf andere Seiten zu wechseln: Knoten frei verschieben, Rechtsklick zum Anlegen (Mitarbeitende, Ziel, Modul oder Daten), Vorschläge am offenen Punkt unter einer Stelle, Einstellungen des Unternehmens direkt in der Fläche, Popups beim Verknüpfen; insgesamt einfacher zu bedienen. Der Nutzer hat entschieden: gemeinsame Anordnung, die nur ändert, wer das Organisationsrecht hat, jede Person ordnet sich zusätzlich ihre eigene Ansicht; keine mehreren Rollen je Person; Module bleiben ein fester Katalog, lassen sich aber als Ansicht direkt an eine Person hängen, auch mehrere, jede Ansicht ist genau ein Modul. **Direkt bauen, ohne eigene Design-Abnahme** („Ich würde das Ganze dann auch direkt alles bauen“); das Aussehen folgt der Knotenfläche aus Task_32 bis Task_37 und `docs/design.md`. Keine fremden Produktnamen in Code, Doku oder Oberfläche.
- **Ergänzung des Nutzers (20.12.2026):** „Wir machen das geschlechterneutral“ (z. B. Teamleitung statt Teamleiter).
- **Relevantes Vorwissen:** Task_02 (Navigation, abgenommen), Task_35 (Chat und Aufgaben als Knoten), Task_08 (Freigaben).
- **Andockpunkte:** `apps/web/src/app.tsx` (Routen, Startseite), Navigation, `org-chat.tsx`, i18n `messages.de.ts`/`messages.en.ts`, Rollenvorlagen.

## Umfang

**Gehört dazu:**

- Startseite nach der Anmeldung ist das Organigramm (die Übersicht bleibt als Knoten bzw. Seite erreichbar).
- Aufgaben, Freigaben (mit Zähler), Chat und Postfach öffnen als Popup an ihrem Knoten; Entscheiden einer Freigabe geht im Popup (weiter nur durch einen Menschen mit Recht).
- Navigation: nur noch Organigramm, Projekträume, Leitstand und das Kontomenü; die übrigen Ziele sind Knoten. Abweichung vom abgenommenen Navigationsdesign aus Task_02 in `docs/design.md` begründen (Auftrag des Nutzers).
- Geschlechterneutrale Bezeichnungen in Deutsch: Rollen und Stellen (Teamleitung, Projektleitung, Meisterei bzw. Fertigungsleitung, Instandhaltung, Mitarbeitende, Konstruktion, Vertriebsleitung …), Texte der Oberfläche und Beispiele; Englisch ist bereits neutral.
- Bestehende Tests, die alte Bezeichnungen erwarten, werden mit Begründung (Auftrag des Nutzers) angepasst.

**Gehört nicht dazu:**

- Neue Fachlogik für Aufgaben, Freigaben oder Chat.

## Hinweise und Tipps

- Die Bildvergleiche vieler Screens ändern sich (Navigation, Bezeichnungen): neu erzeugen und begründen.
- Smartphone: untere Leiste mit dem Organigramm vorn; Popups als Vollbild-Blatt.

## Umsetzungsschritte

1. Bezeichnungen umstellen (Unit-Test für die Texte der Vorlagen).
2. Startseite und Navigation.
3. Popups für Aufgaben, Freigaben, Chat, Postfach.
4. Bildvergleiche, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/neutral-labels.test.ts && npx playwright test tests/e2e/org-home.spec.ts`

- Nach der Anmeldung zeigt die App das Organigramm.
- Eine Freigabe lässt sich im Popup am Knoten „Freigaben“ entscheiden; Aufgaben und Chat öffnen im Popup.
- Keine Rollen- oder Stellenbezeichnung der deutschen Texte nutzt die männliche Form (Liste der Vorlagen gegen eine Liste verbotener Formen).
- Die Navigation enthält nur noch die vorgesehenen Einträge; alle übrigen Wege sind über die Fläche erreichbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser: anmelden, im Organigramm eine Aufgabe annehmen, eine Freigabe entscheiden und den Chat fragen, ohne die Seite zu wechseln; überall „Teamleitung“ statt „Teamleiter“.

## Offene Fragen / Annahmen

- Annahme: Die Übersicht (Startseite bisher) bleibt erreichbar, ist aber nicht mehr der Einstieg.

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
