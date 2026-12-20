# Task_32: Knotenfläche: Unternehmen und Organigramm als Knoten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_32.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Das Organigramm wird zur Hauptansicht als Fläche aus Knoten: ganz oben der Unternehmensknoten mit den Einstiegen in die Einstellungen, darunter der CEO und alle Stellen, verbunden durch Linien. Wer das Recht hat, besetzt mit „+“ direkt eine Stelle unter einer anderen (etwa einen Teamleiter unter sich und darunter einen Projektleiter) und ordnet Stellen neu zu, indem er eine Linie zieht. Dieser Task baut die Fläche, auf die Task_33 bis Task_36 Rollen, Module, Basis-Chat und Beauftragungswege setzen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_31 archiviert.
- **Auftrag des Nutzers (20.12.2026):** Die ganze Oberfläche wird eine Fläche aus Knoten: ganz oben das Unternehmen mit den Einstellungen, darunter der CEO und alle Stellen. Zugriffe werden **je Rolle** grafisch verknüpft (CEO, Teamleiter, Mitarbeiter …); einzelne Personen können **Sonderrechte** zusätzlich zur Rolle haben. Chat und Aufgaben sind Knoten. Ein **Basis-Chat** ist für jede Rolle immer da: informativ, Überblick über alles, ohne Einzelheiten, nie Personaldaten. Der **CEO hat immer alle Rechte**. Rollen und Agenten **beauftragen sich gegenseitig** und kommunizieren untereinander. Aufteilung in Task_32 bis Task_36 mit Zustimmung des Nutzers vom 20.12.2026 („Passt so, teile den Task auf“).
- **Design (abgenommen am 20.12.2026):** `docs/design/screens/knoten.html` (Entwurf 3) und für „+“ und Unterordnen per Linie `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Werte in `docs/design.md`, Abschnitte „Entwurf aus Task_32“, „Entwurf 2 …“ und „Entwurf 3 …“.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.1; Task_05 (Akteure, Organigramm, `actor.create`/`actor.move`/`actor.deactivate`, kein Kreis, menschliche Spitze), Task_08 (Stelle besetzen unterhalb der Spitze erzeugt einen Antrag), Task_15 (Katalog, befristete Helfer).
- **Andockpunkte:** `apps/web/src/pages/organization-page.tsx`, `apps/web/src/lib/org-chart.ts`, `GET /api/org-chart` (`OrgChartNodeView`, Nachladen mit `?root=`), Aktion `actor.move` (ohne Freigabe), Formular „Stelle besetzen“, Einstellungsseiten (KI-Modelle, Budgets, Freigaben, Postfach, Simulation).

## Umfang

**Gehört dazu:**

- Rahmen nach `knoten.html`: Navigationsleiste ab 1024px schmal (nur Symbole), Fläche über die ganze Seite mit Punkteraster; Werkzeugleisten (Bausteine Mensch, KI-Agent, Aus dem Katalog, Bereich; Zoom, Einpassen).
- Unternehmensknoten ganz oben; gewählt zeigt das Seitenfeld Fakten und die Liste „Einstellungen“ als Einstiege in die vorhandenen Seiten.
- Knoten je aktiver Stelle (Avatar, Name, KI-Kennzeichen, Rolle, Bereich; Zustand und Budget wie bisher), Linien Vorgesetzter → Untergebene, automatisch von oben nach unten angeordnet; Ansicht verschieben, zoomen, einpassen; Zweige ein- und ausklappen, Kinder nachladen.
- „+“ unter der gewählten Stelle und „Stelle darunter besetzen“: Formular mit vorausgewähltem „Berichtet an“, Vorschau-Knoten; Freigabepflicht unverändert.
- Linie ziehen zum Unterordnen mit Hinweis am Zeiger, Bestätigung „Neu unterordnen?“, Aktion `actor.move`; Kreise und unzulässige Ziele werden nicht angeboten.
- Einzelheiten als schließbares Seitenfeld über der Fläche (am Smartphone darunter).
- Ohne Bearbeitungsrecht: keine Punkte, kein „+“, kein Ziehen.
- Tastatur (WCAG 2.1 AA): Knoten als Baum mit Pfeiltasten, „Verschieben“ als Weg ohne Ziehen.
- Die Spalten „Rollen“ und „Module und Daten“ gibt es noch nicht; die Fläche ist so gebaut, dass Task_33 und Task_34 weitere Knotenarten und Linienarten ergänzen.

**Gehört nicht dazu:**

- Rollen, Module, Zugriffe, Basis-Chat, Beauftragungswege (Task_33 bis Task_36).
- Frei platzierbare Knoten, gespeicherte Positionen.
- Änderungen an Rechten, Freigaben oder dem Datenmodell.

## Hinweise und Tipps

- Bibliothek: `@xyflow/react` (React Flow, MIT, Lizenz frei erlaubt) für Fläche, Zoom und Verbinden; Anordnung als reine Funktion in `apps/web/src/lib/` (per Unit-Test prüfbar). Lizenz und Größe prüfen, in `docs/architecture.md` und `THIRD-PARTY-NOTICES.md` eintragen.
- Linienarten, Knotenarten und Seitenfeld als erweiterbare Bausteine anlegen: Task_33 bis Task_36 setzen darauf auf.
- Farben und Maße nur aus den Design-Tokens, auch für Linien und Raster.
- Die Bildvergleiche `organigramm#aufbau`, `#aufbau-ohne-recht`, `#aufbau-leer`, `#anlegen`, `#fehler`, `#rechte` zeigen die alte Baumdarstellung. Umstellung auf die neue Darstellung nur mit Zustimmung des Nutzers (offene Frage unten), nicht abschwächen.

## Umsetzungsschritte

1. Anordnung der Knoten als reine Funktion (Unit-Tests zuerst).
2. Abhängigkeit prüfen und einbauen; Rahmen mit schmaler Leiste; Fläche mit Unternehmensknoten, Stellen, Linien, Zoom, Einpassen, Ein-/Ausklappen.
3. Seitenfeld: Einzelheiten der Stelle, Unternehmen mit Einstellungen.
4. „+“ mit vorausgewähltem Vorgesetzten; Vorschau-Knoten.
5. Linie ziehen mit Zielprüfung, Bestätigung, `actor.move`.
6. Tastatur, Smartphone, ohne Recht; Bildvergleiche nach Freigabe umstellen; Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/org-chart.test.ts tests/unit/web/org-chart-layout.test.ts && npx playwright test tests/e2e/org-chart.spec.ts tests/e2e/org-chart-nodes.spec.ts`

- Die Anordnung legt Knoten überschneidungsfrei ab, Eltern mittig über ihren Kindern, das Unternehmen über der Spitze, eingeklappte Zweige ohne Platz.
- Der Unternehmensknoten zeigt die Einstellungen; jeder Eintrag führt zur vorhandenen Seite.
- „+“ an einer Stelle öffnet das Formular mit dieser Stelle als Vorgesetztem; danach hängt die neue Stelle (oder der Antrag) dort.
- Eine Linie vom Teamleiter zum Projektleiter ordnet den Projektleiter nach Bestätigung unter den Teamleiter; „Abbrechen“ ändert nichts.
- Ziehen auf einen eigenen Untergebenen wird nicht angeboten und vom Server abgelehnt.
- Ohne Recht keine Punkte und kein „+“.
- Tastatur: Pfeiltasten wechseln die Stelle, Enter öffnet die Einzelheiten.
- Bildvergleich der neuen Zustände in Hell und Dunkel, Desktop und Smartphone.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Design vom Nutzer abgenommen (Datum und Zustimmung unter „Abnahme“).
- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser lässt sich unter der Spitze ein Teamleiter und darunter ein Projektleiter über „+“ besetzen und per Linie neu zuordnen.
- [ ] `docs/design.md`, `docs/architecture.md` und `THIRD-PARTY-NOTICES.md` sind aktuell.

## Abnahme

- Entwurf 1 (nur Organigramm) vorgelegt am 20.12.2026: `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`.
- Entwurf 2 (ganze Oberfläche mit Unternehmen und Modulen) vorgelegt am 20.12.2026, ersetzt durch Entwurf 3.
- Entwurf 3 (Rollen, Basis-Chat, Chat und Aufgaben als Knoten, Beauftragungswege, Sonderrechte) vorgelegt am 20.12.2026: `docs/design/screens/knoten.html#gesamt`, `#beauftragen`, `#sonderrecht`, `#unternehmen`, `#ceo`, `#zugriff`, `#chat`, `#chat-offen`.
- **Abgenommen am 20.12.2026 durch den Nutzer:** „Passt so, teile den Task auf.“ Die Abnahme gilt für Entwurf 3 und für die Interaktionen „+“ und Unterordnen per Linie aus Entwurf 1.

## Offene Fragen / Annahmen

- Annahme: Die Knoten werden automatisch angeordnet; freies Platzieren ist nicht gewünscht.
- Annahme: Eine gezogene Linie ändert nur den Vorgesetzten, nicht den Bereich.
- Annahme: Freigaben bleiben in der schmalen Navigation; Chat und Aufgaben werden in Task_35 Knoten, bis dahin bleiben sie in der Leiste.
- Offen, Frage an den Nutzer: Dürfen die bestehenden Bildvergleiche des Organigramms (alte Baumdarstellung) auf die neue Darstellung umgestellt werden (Entwurf und Referenzbilder neu)?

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
