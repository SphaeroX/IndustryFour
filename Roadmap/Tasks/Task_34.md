# Task_34: Module und Zugriffe per Linie

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_34.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Module und Daten (Chat, Aufgaben, Postfach, Aufträge und Angebote, Lager, Hauptbuch, Maschinen, Projekträume, Personal) erscheinen als Knoten. Eine Linie von einer Rolle zu einem Modul gibt der Rolle Zugriff in einer Stufe (Ansehen, Bearbeiten, Bearbeiten mit Freigabe), eine Linie von einer Person gibt ein Sonderrecht. Ein gewähltes Modul zeigt, wer Zugriff hat.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_33 archiviert (Rollen und Sonderrechte).
- **Auftrag des Nutzers (20.12.2026):** Die ganze Oberfläche wird eine Fläche aus Knoten: ganz oben das Unternehmen mit den Einstellungen, darunter der CEO und alle Stellen. Zugriffe werden **je Rolle** grafisch verknüpft (CEO, Teamleiter, Mitarbeiter …); einzelne Personen können **Sonderrechte** zusätzlich zur Rolle haben. Chat und Aufgaben sind Knoten. Ein **Basis-Chat** ist für jede Rolle immer da: informativ, Überblick über alles, ohne Einzelheiten, nie Personaldaten. Der **CEO hat immer alle Rechte**. Rollen und Agenten **beauftragen sich gegenseitig** und kommunizieren untereinander. Aufteilung in Task_32 bis Task_36 mit Zustimmung des Nutzers vom 20.12.2026 („Passt so, teile den Task auf“).
- **Design (abgenommen am 20.12.2026):** `docs/design/screens/knoten.html` (Entwurf 3) und für „+“ und Unterordnen per Linie `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Werte in `docs/design.md`, Abschnitte „Entwurf aus Task_32“, „Entwurf 2 …“ und „Entwurf 3 …“.
- **Relevantes Vorwissen:** Task_06 (Einzelrechte, Stufen `full`/`with_approval`), Task_33 (Rollen, Sonderrechte), Einzelrechte in `packages/core/src/permissions/permissions.ts`.

## Umfang

**Gehört dazu:**

- Modulkatalog im Kern: je Modul die gebündelten Einzelrechte je Stufe (z. B. Lager: Ansehen = `stock.read`; Bearbeiten = zusätzlich `stock.move`, `goods_receipt.post`; `stock.correct` nur ausdrücklich). Jedes Einzelrecht gehört zu höchstens einem Modul; Rechte ohne Modul bleiben über „Einzelrechte“ erreichbar. Personal als eigenes Modul (Grundlage für den Ausschluss im Basis-Chat, Task_35).
- Spalte „Module und Daten“ mit Modulknoten; Zugriffslinien Rolle → Modul mit Stufe; Sonderrecht-Linie Person → Modul (orange, „Sonderrecht“); Schalter „Zugriffe der Auswahl“ und „Alle Zugriffe“.
- Linie ziehen öffnet „Zugriff auf <Modul>“: Stufe, Gültig für (eigener Bereich der Stelle oder ganze Firma), aufklappbare Einzelrechte, Hinweis zur Delegationsregel; „Zugriff geben“ über die Aktionen aus Task_33. Zugriff nehmen im Seitenfeld.
- Seitenfeld eines Moduls: wer Zugriff hat (über Rolle oder Sonderrecht), mit „nehmen“.
- Linien der Rolle CEO zu allen Modulen fest, ohne Stufe und ohne Entfernen.

**Gehört nicht dazu:**

- Neue Einzelrechte; der Basis-Chat und das Öffnen von Chat und Aufgaben im Seitenfeld (Task_35); Beauftragungswege (Task_36).

## Hinweise und Tipps

- Die Stufe ist nur eine Bündelung; geprüft wird weiter je Einzelrecht. Hat eine Rolle Einzelrechte, die zu keiner Stufe passen, zeigt die Linie „Eigene Auswahl“.
- „Bearbeiten mit Freigabe“ entspricht der vorhandenen Stufe `with_approval`.
- Linien bündeln: Standard nur die Zugriffe der Auswahl, sonst wird die Fläche unlesbar.

## Umsetzungsschritte

1. Modulkatalog mit Unit-Tests (vollständige, überschneidungsfreie Zuordnung).
2. Stufe ↔ Einzelrechte umrechnen (beide Richtungen, Tests zuerst).
3. Modulspalte, Zugriffslinien, Ziehen und Formular, Seitenfeld des Moduls.
4. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/permissions/modules.test.ts && npx playwright test tests/e2e/module-access.spec.ts`

- Jedes Einzelrecht gehört zu höchstens einem Modul; die Stufen eines Moduls sind aufsteigend.
- Eine Linie Rolle Mitarbeiter → Maschinen mit „Ansehen“ gibt allen Mitarbeitern `machine.read`, sonst nichts.
- Eine Sonderrecht-Linie gibt das Recht nur der einen Person.
- Ein gewähltes Modul listet alle mit Zugriff, über Rolle und Sonderrecht getrennt.
- Wer ein Recht nicht hat, kann es nicht per Linie geben.
- Die Linien der Rolle CEO lassen sich nicht entfernen.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser: der Rolle Mitarbeiter Zugriff auf Maschinen geben, einer Person ein Sonderrecht auf Lager, beides im Modul sehen und wieder nehmen.

## Offene Fragen / Annahmen

- Annahme: Die Modulliste aus dem Entwurf ist vollständig genug für Version 1; weitere Module kommen mit späteren Ausbaustufen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 20.12.2026 (aus Task_33): Rollen gibt es jetzt (`roles`, `role_permissions` mit Bereichsart `tenant`/`own_unit`/`own_place`). Eine Zugriffslinie ist ein Bündel von `role.update` (je Einzelrecht `change: 'add'|'remove'`); die Prüfung `checkRoleEdit` verlangt `role.manage` und das Recht selbst firmenweit. Sonderrechte laufen über `permission.grant` mit optionalem `reason`. `GET /api/roles` liefert Rollen mit Einträgen und Stellen. Die Fläche hat genau einen Einhängepunkt `extra` (`org-canvas.tsx`), den heute die Rollen-Spalte (`pages/org-roles.tsx`) belegt: Für die Spalte „Module und Daten“ wird daraus eine Liste. Auf dem Desktop liegt alles rechts vom Organigramm unter dem offenen Seitenfeld; Tastaturfokus schiebt die Fläche ins Bild (`panToShow`).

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
