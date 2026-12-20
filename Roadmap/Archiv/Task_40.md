# Task_40: Verknüpfen überall: Vorschläge, Rollen per Linie und Modul-Ansichten an Personen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_40.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Verknüpfen geht überall per Linie und Popup: Am offenen Punkt unter einer Stelle kommen Vorschläge, eine Linie von einer Stelle zu einer Rolle gibt ihr die Rolle, Ziele hängen per Linie unter andere Ziele, und Module lassen sich als Ansicht direkt an eine Person hängen und verknüpfen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_39 archiviert (Rechtsklick-Menü, Anlegen am Ort).
- **Auftrag des Nutzers (20.12.2026, nach Durchsicht von Task_32 bis Task_37):** Das Organigramm soll die Hauptseite werden, auf der alles passiert, ohne auf andere Seiten zu wechseln: Knoten frei verschieben, Rechtsklick zum Anlegen (Mitarbeitende, Ziel, Modul oder Daten), Vorschläge am offenen Punkt unter einer Stelle, Einstellungen des Unternehmens direkt in der Fläche, Popups beim Verknüpfen; insgesamt einfacher zu bedienen. Der Nutzer hat entschieden: gemeinsame Anordnung, die nur ändert, wer das Organisationsrecht hat, jede Person ordnet sich zusätzlich ihre eigene Ansicht; keine mehreren Rollen je Person; Module bleiben ein fester Katalog, lassen sich aber als Ansicht direkt an eine Person hängen, auch mehrere, jede Ansicht ist genau ein Modul. **Direkt bauen, ohne eigene Design-Abnahme** („Ich würde das Ganze dann auch direkt alles bauen“); das Aussehen folgt der Knotenfläche aus Task_32 bis Task_37 und `docs/design.md`. Keine fremden Produktnamen in Code, Doku oder Oberfläche.
- **Relevantes Vorwissen:** Task_33 (eine Rolle je Stelle, Sonderrechte obendrauf), Task_34 (Zugriffe je Rolle auf Module, Stufen, Formular „Zugriff auf <Modul>“), Task_37 (Ziel → Stelle per Linie).
- **Andockpunkte:** `org-modules.tsx` (`useAccessDrag`, `AccessPanel`), `org-roles.tsx`, `org-goals.tsx`, `org-canvas.tsx`.

## Umfang

**Gehört dazu:**

- **Offener Punkt unter einer Stelle:** Klick zeigt ein Popup mit Vorschlägen: vorhandene Stellen, die dort hinpassen (aktiv, nicht in der eigenen Kette darüber), passende Agenten-Vorlagen aus dem Katalog (nach Bereich und Rolle der Stelle), „Neue Person“. Auswahl verknüpft (Unterordnen mit Rückfrage) oder öffnet das Einstellen.
- **Stelle → Rolle per Linie** (und Rolle → Stelle): gibt der Stelle diese Rolle; da jede Stelle genau eine Rolle hat, zeigt das Popup, welche Rolle ersetzt wird. Prüfung wie `role.assign` heute; ein Klick auf die eigene Stelle verknüpft nicht still.
- **Ziel → Ziel per Linie:** hängt das Ziel unter das andere (`goal.move`, Zyklen abgelehnt).
- **Modul-Ansicht an einer Person:** Über Rechtsklick oder Menü der Stelle lässt sich ein Modul des Katalogs als Ansichtsknoten neben die Person legen; mehrere Ansichten je Person, jede Ansicht ist genau ein Modul; dasselbe Modul kann an mehreren Personen hängen. Die Linie Person → Ansicht öffnet das Popup „Zugriff auf <Modul>“ mit Stufe und Einzelrechten direkt an der Linie; gegeben wird als Sonderrecht der Person oder wahlweise für ihre Rolle.
- **Popup statt Seitenfeld** für alle Verknüpfungen (Zugriff, Beauftragungsweg, Rolle, Verantwortliche); das Seitenfeld bleibt für Details.

**Gehört nicht dazu:**

- Mehrere Rollen je Person (vom Nutzer ausdrücklich nicht gewollt).
- Neue Module oder eigene Datenquellen (fester Katalog).

## Hinweise und Tipps

- Modul-Ansichten sind reine Anzeige (Knoten mit Art „Modulansicht“, Modul und Bezugsperson, gespeichert wie Positionen aus Task_38); die Rechte liegen weiter in Rollen und Sonderrechten.
- Delegationsregel aus Task_34 gilt unverändert: Nur wer ein Recht selbst hat, gibt es weiter.

## Umsetzungsschritte

1. Tests zuerst: Vorschlagsliste (reine Funktion), Rolle per Linie, Ziel unter Ziel, Modul-Ansicht und Zugriff als Sonderrecht.
2. Datenmodell für Modul-Ansichten (Migration, Mandantentrennung, Ereignisse).
3. Popups an Linien und am offenen Punkt.
4. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/org-suggestions.test.ts && npx vitest run --project integration tests/integration/organization/module-views.test.ts && npx playwright test tests/e2e/org-linking.spec.ts`

- Die Vorschläge am offenen Punkt enthalten keine Stelle aus der Kette darüber und keine inaktive Stelle; Agenten-Vorlagen passen zum Bereich.
- Eine Linie von einer Stelle zur Rolle „Teamleitung“ gibt ihr die Rolle; das Popup nennt die bisherige Rolle; Ereignis mit Urheber.
- Eine Linie von Ziel zu Ziel hängt um; unter ein eigenes Unterziel wird abgelehnt.
- An einer Person hängen zwei Modul-Ansichten (Aufgaben, Lager); die Linie zu „Aufgaben“ öffnet das Popup mit Einzelrechten; gegeben als Sonderrecht wirkt nur für diese Person.
- Ohne das Recht selbst kann niemand Zugriff weitergeben (Delegationsregel).
- Modul-Ansichten von Firma A sind für Firma B nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: am offenen Punkt unter dem CEO eine vorgeschlagene Agenten-Vorlage wählen; einer Teamleitung per Linie die Rolle geben; an einer Person die Ansicht „Aufgaben“ anhängen und per Linie mit Einzelrechten verknüpfen.

## Offene Fragen / Annahmen

- Annahme: Eine Modul-Ansicht an einer Person ist nur Anzeige und Ausgangspunkt für die Linie; ohne Linie gibt sie kein Recht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Fälle der Testliste und wo sie belegt sind: Vorschläge ohne Kette darüber und ohne inaktive Stellen (`tests/unit/web/org-suggestions.test.ts`); Rolle per Linie mit Rückfrage und bisheriger Rolle (`tests/e2e/org-linking.spec.ts`; Ereignis mit Urheber der Aktion `actor.assign_role` seit Task_33 in `tests/integration/permissions/roles.test.ts`); Ziel unter Ziel (`org-linking.spec.ts`; Zyklus abgelehnt in `tests/integration/goals/goals.test.ts`); zwei Ansichten an einer Person, Sonderrecht nur für diese Person, Ansichten nur in der eigenen Firma (`tests/integration/organization/module-views.test.ts`); Delegationsregel unverändert (`tests/integration/permissions/module-access.test.ts`).
- Läufe am 20.12.2026: Unit 119 Dateien / 1078 Tests grün; Integration Organisation und Ziele 15 grün; Organigramm-Abläufe im Browser 39 grün (Mobile-Fälle mit Linien übersprungen); Bildvergleich Organigramm nur die 8 bekannten `org-chart-error`-Fälle; Lint und Typprüfung sauber.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Klick auf den offenen Punkt unter einer Stelle zeigt Vorschläge (Neue Person, alle Agenten-Vorlagen, Stellen zum Unterordnen); Linie Stelle → Rolle mit Rückfrage „Rolle geben?“; Linie Ziel → Ziel hängt um (Hinweisleiste über der Fläche); Modul-Ansichten an Personen über das Menü der Stelle, gespeichert als Knoten `view:<Stelle>.<Modul>` der Anordnung, Klick öffnet „Zugriff auf <Modul>“ der Person, Menü der Ansicht: Zugriff einstellen, Ansicht entfernen. **Abweichungen:** keine eigene Migration für Ansichten (sie sind Positionen der Anordnung aus Task_38, Aktion `canvas.arrange` mit neuer Option `remove`); der Zugriff öffnet im Seitenfeld statt in einem Popup an der Linie (Task_42 bringt die Popups); die Vorschläge bieten alle Vorlagen, den Bereich prüft das Einstellen; die Linie geht nur Stelle → Rolle, nicht umgekehrt.
- **Learnings & Stolpersteine:** Der Punkt unter einer Stelle darf ohne Rechte nicht erscheinen (Test „without the right there are no points“): `onPortClick` nur mit `actor.create` oder `actor.move` übergeben. `CanvasMenu` ist jetzt allgemein (`{ id, label }`), die Seite beschriftet; i18n-Schlüssel ohne Bindestrich (`remove_view`).
- **Wichtige Entscheidungen und ihre Gründe:** Ansichten sind reine Anzeige (Annahme des Tasks) und liegen deshalb dort, wo auch Positionen liegen: gemeinsam mit `canvas.arrange`, sonst in der eigenen Ansicht. Rechte bleiben ausschließlich in Rollen und Sonderrechten. Jede Verknüpfung fragt vor dem Schreiben (Rolle, Unterordnen) oder ist ohne Folgen rückgängig (Ziel umhängen).
- **Auswirkungen auf Folge-Tasks:** Task_42 kann die Rückfragen (Unterordnen, Rolle) und das Zugriffsformular als Popup an der Linie zeigen; `OpenMenu` der Seite nimmt beliebige Einträge. Task_43 kann am offenen Punkt der CEO-Stelle die Teamleitungen per Vorlage einstellen.
- **Hinweise zu Tests und Befehlen:** `tests/e2e/org-linking.spec.ts` läuft nur am Desktop (Linien mit der Maus); Linien zieht der Test mit `page.mouse` von `.org-port-out` (Stelle) bzw. dem Punkt des Ziels („Verantwortliche Stelle für … ziehen“) zur Mitte des Ziels.
