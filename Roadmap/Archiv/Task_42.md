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

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: anmelden, im Organigramm eine Aufgabe annehmen, eine Freigabe entscheiden und den Chat fragen, ohne die Seite zu wechseln; überall „Teamleitung“ statt „Teamleiter“.

## Offene Fragen / Annahmen

- Annahme: Die Übersicht (Startseite bisher) bleibt erreichbar, ist aber nicht mehr der Einstieg.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Task-Testbefehl grün: `tests/unit/web/neutral-labels.test.ts` (4), `tests/unit/web/work-overlay.test.ts` (2), `tests/e2e/org-home.spec.ts` (3 Fälle, Desktop und Smartphone). Der Browser-Fall „anmelden, Aufgabe annehmen, Freigabe entscheiden, Chat fragen, ohne die Seite zu wechseln“ ist `org-home.spec.ts` Fall 2.
- Unit 1089 grün, Lint und Typprüfung sauber; Browser-Suite ohne Bildvergleich: 174 grün, 10 übersprungen, 8 rot – nur die Bildvergleiche der Demo-Anmeldung (`demo.spec.ts:33/43`), die auch auf dem Stand vor diesem Task rot sind (Schriftglättung der Umgebung, auch die statische Entwurfsseite weicht ab; mit `git stash` geprüft).
- Bildvergleiche (`design-match.spec.ts`): vor dem Task 184 rot (Liste in den Sitzungsnotizen, über alle Screens außer dem Organigramm, Ursache wie oben die Umgebung). Die Navigation aller Entwurfsseiten (`docs/design/screens/*.html`) ist auf die neue kurze Navigation umgestellt (Seite und untere Leiste: Organigramm, Projekträume, Leitstand), die Zustände des Organigramms sind aus der Anwendung neu erzeugt; danach im Organigramm nur die 8 bekannten `org-chart-error`.
- Angepasste bestehende Tests (Auftrag des Nutzers „geschlechterneutral“ und „das ist meine Hauptseite“, jeweils mit Kommentar im Test): `approval-facts` (Meister → Fertigungsleitung), `approvals`, `tasks` (Zähler jetzt in der Leiste „Arbeit“), `base-chat`, `commissions`, `module-access`, `rights`, `roles`, `tasks:141` (Rollennamen), `demo`, `tenant-signup` (Startseite Organigramm), `page-error` (Navigation ohne Aufgaben), `org-linking` (die Testrolle heißt „Teamleitung HR“, weil die Vorlage jetzt „Teamleitung“ heißt), `org-context-menu` (leere Stelle wird gesucht statt geschätzt, Messung gegen die Fläche, weil die Seite unter der vollen Fläche scrollen kann), `roles` („Einpassen“ vor dem Klick, die höhere Fläche zeigt die Rollenspalte neben dem Inspektor), `design-match` (Zustand „darunter besetzen“ von oben aufgenommen), `side-forms` (`exact` für „Auftrag“; war schon seit Task_36 rot, weil die Ports „Beauftragungsweg …“ das Wort enthalten). `agents.spec.ts` Bild `agent-detail` neu (höhere Fläche, Leiste „Arbeit“).
- Gefundene und behobene Fehler: (1) Die Fläche ließ sich bei Fokus nativ scrollen (`overflow: hidden`), der Inhalt verrutschte gegen Linien und Zeichnung → `overflow: clip` (Test `org-home.spec.ts` Fall 3). (2) Ein am Klickpunkt angelegter Knoten ließ die Fläche neu einpassen, der Knoten sprang weg → `placedNew` hält die Ansicht einmal. (3) Ein frei platziertes Ziel wurde beim Auswählen in die Zielspalte links geschwenkt → das Schwenken zeigt das Ziel dort, wo es steht.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Startseite `/organization` (Anmeldung und Registrierung leiten dorthin, `/` bleibt als Übersicht erreichbar). Navigation nur Organigramm, Projekträume, Leitstand (Seite und untere Leiste). Leiste „Arbeit“ oben links auf der Fläche (`pages/org-work.tsx`: Übersicht, Aufgaben mit Zähler, Freigaben mit Akzent-Zähler, Chat, Postfach); jedes Ziel öffnet die vorhandene Seite als Popup über der Fläche (`CanvasHost` in `app.tsx`, `CanvasDialog` aus Task_41), Schließen führt zurück auf `/organization`, direkter Aufruf einer Adresse zeigt die Seite wie bisher. Statt „Popup am jeweiligen Knoten“ eine Leiste an der Fläche: Aufgaben, Freigaben und Postfach gehören keiner einzelnen Stelle, die Knoten „Chat“ und „Aufgaben“ einer Stelle aus Task_35 bleiben. Geschlechterneutrale Vorlagen und Texte (Teamleitung, Projektleitung, Fertigungsleitung, Instandhaltung, Mitarbeitende, Management, Verfahrensentwicklung, Unternehmensberatung; auch Agentenvorlage Instandhaltung, Demo-Firma und Szenario „Schraubenhersteller“, alle durch `neutral-labels.test.ts` geprüft). Fläche wächst mit dem Fenster (`100vh − 272px`, mindestens 560px; Smartphone `100vh − 300px`, mindestens 420px), auch in der leeren Firma.
- **Learnings & Stolpersteine:** `useParams` liefert außerhalb der `<Routes>` nichts: die Fläche liest die Stelle mit `useMatch('/organization/:actorId')`. `getByLabel('Auftrag')` trifft auch „Beauftragungsweg …“ (Teilwort, ohne Groß-/Kleinschreibung): `exact: true`. Gleiche Rollenamen von Vorlage und eigener Rolle sind jetzt möglich („Teamleitung“); Tests mit eigenen Rollen wählen eindeutige Namen. Die Bildvergleiche der statischen Entwurfsseiten und der Demo-Anmeldung sind in dieser Umgebung wegen der Schriftglättung rot, unabhängig vom Code. `overflow: hidden` verhindert kein Scrollen durch Fokus; für Flächen mit eigenem Schwenken `overflow: clip`.
- **Wichtige Entscheidungen und ihre Gründe:** Die Seiten bleiben eigenständig erreichbar (Rückfallweg, Links aus Mails und Ereignissen), das Popup rendert dieselben Seiten-Komponenten, damit keine zweite Fachlogik entsteht. Die Abweichung vom abgenommenen Navigationsentwurf (Task_02) ist in `docs/design.md` mit dem Auftrag des Nutzers begründet; die Entwurfsseiten zeigen jetzt dieselbe Navigation.
- **Auswirkungen auf Folge-Tasks:** Task_43 beginnt im Browser auf `/organization`; Arbeit über `useWorkOverlay().open(code)` oder die Leiste „Arbeit“ (Toolbar mit Namen „Arbeit“). Neue Ziele dieser Art in `WORK_TARGETS` (`lib/work-overlay.ts`). Rollennamen in Tests: „Teamleitung“, „Fertigungsleitung“, „Mitarbeitende“ usw.
- **Hinweise zu Tests und Befehlen:** Zähler offener Aufgaben/Freigaben stehen nicht mehr in der Navigation, sondern in `page.getByRole('toolbar', { name: 'Arbeit' })`. Popups: `page.getByRole('dialog', { name: 'Aufgaben' })` usw. Org-Bildreferenzen erneuern: Aufnahme der Zustände aus der Anwendung, daraus die Entwurfszustände in `organigramm.html`, dann `--update-snapshots` und die `org-chart-error`-Bilder zurücksetzen (Ablauf wie in Task_38 bis Task_41).
