# Task_32: Knoten-Oberfläche: Unternehmen, Organigramm und Zugriffe als Knoten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_32.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Das Organigramm wird zu einer Arbeitsfläche aus Knoten: Jede Stelle ist ein Knoten, Vorgesetzte und Untergebene sind durch Linien verbunden. Wer das Recht dazu hat, besetzt mit „+“ direkt unter einer Stelle eine neue Stelle (zum Beispiel einen Teamleiter unter sich und darunter einen Projektleiter) und ordnet Stellen neu zu, indem er eine Linie von einem Knoten zum anderen zieht. Das Organigramm wird dadurch übersichtlicher und direkt bedienbar.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Version 1 abgeschlossen, Task_31 archiviert. Auftrag des Nutzers vom 20.12.2026: „Ich möchte, dass das Organigramm aus Nodes besteht und ich selbst welche hinzufügen und verknüpfen kann, z. B. einen Teamleiter einstellen und mir unterordnen und da drunter einen Projektleiter, damit es optisch besser wird.“
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.1 (Akteur, Hierarchie); Task_05 (Akteure, Organigramm, Aktionen `actor.create`/`actor.move`/`actor.deactivate`, kein Kreis, menschliche Spitze), Task_06 (Rechte), Task_08 (Stelle besetzen unterhalb der Spitze erzeugt einen Antrag), Task_15 (Katalog, befristete Helfer).
- **Andockpunkte:** Seite `apps/web/src/pages/organization-page.tsx`, Hilfen `apps/web/src/lib/org-chart.ts`, Baum-Schnittstelle `GET /api/org-chart` (`OrgChartNodeView`, Nachladen mit `?root=`), Aktion `actor.move` (ohne Freigabe), Formular „Stelle besetzen“.
- **Erweiterung des Auftrags (Nutzer, 20.12.2026):** „Wir werden alles auf Nodes umstellen, das komplette Interface. Ganz oben das Unternehmen, da kann man die Einstellungen festlegen. Dann der CEO und alles darunter. Zu CEO, Teamleiter, Mitarbeiter usw. verknüpfen wir grafisch, ob sie das Chat-Modul mit der Datenbank benutzen können und auf welche Datenbankelemente sie Zugriff haben.“ Entwurf dazu: `docs/design/screens/knoten.html`.
- **Entscheidungen des Nutzers (20.12.2026):** Zugriffe werden **je Rolle** verknüpft (CEO, Teamleiter, Mitarbeiter usw.), nicht je Person. Chat und Aufgaben werden ebenfalls Knoten. Ein **Basis-Chat** ist für jede Rolle immer vorhanden: informativ, mit Überblick über alles, aber ohne Einzelheiten (Beispiel: Mitarbeiter an der Anlage fragt zu einem Produkt und bekommt, was er für Qualität und Weiterlernen braucht; Personaldaten wie Gehälter bekommt er nicht). Der **CEO hat immer alle Rechte** (fest, nicht einschränkbar). Weiter (20.12.2026): Rollen sollen sich **gegenseitig beauftragen und miteinander kommunizieren** können, auch Agenten untereinander (z. B. Teamleiter beauftragt HR, eine Marktforschung oder einen anderen Teamleiter). Einzelne Personen können **Sonderrechte** zusätzlich zu ihrer Rolle haben („on top“, ohne Gruppe).
- Entwurf 3 (`knoten.html`, Zustände `#gesamt`, `#unternehmen`, `#ceo`, `#zugriff`, `#chat`, `#chat-offen`) setzt das um: Rollen als eigene Knoten zwischen Stellen und Modulen; jede Stelle zeigt ihre Rolle; Linien Rolle → Modul tragen die Stufe; der Basis-Chat ist mit jeder Rolle fest verbunden (gepunktet). Basis-Chat nach Datenklassen (Konzept 5.7): öffentlich ja, intern im Überblick, vertraulich nur mit Zugriff der Rolle auf das Modul, streng vertraulich nie; Modul Personal nie im Basis-Chat. Nach der Abnahme wird geprüft, ob der Task geteilt wird (etwa: Fläche und Hierarchie; Unternehmensknoten mit Einstellungen; Module und Zugriffe).
- **Design:** Erster Entwurf (nur Organigramm) in `docs/design/screens/organigramm.html`, Zustände `#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen` (Stile in `screens.css`, Abschnitt „Organigramm als Knoten“). **Erst nach ausdrücklicher Abnahme durch den Nutzer umsetzen** (Regel 6 in `Roadmap/AGENTS.md`).

## Umfang

**Gehört dazu:**

- Arbeitsfläche (Punkteraster) mit Knoten je aktiver Stelle: Avatar, Name, KI-Kennzeichen, Rolle, Bereich; Zustandsplakette und Budgetbalken wie bisher, wo vorhanden.
- Verbindungslinien Vorgesetzter → Untergebene, automatisch von oben nach unten angeordnet (kein freies Verschieben der Knoten, keine gespeicherten Positionen).
- Verschieben der Ansicht (Ziehen der Fläche, Wischen am Handy), Zoom (Knöpfe, Mausrad, Zwei-Finger), „Einpassen“; Zweige ein- und ausklappen, Kinder nachladen wie bisher.
- „+“ unter der gewählten Stelle und „Stelle darunter besetzen“ in den Einzelheiten: öffnet „Stelle besetzen“ mit vorausgewähltem „Berichtet an“; die neue Stelle erscheint als gestrichelter Vorschau-Knoten. Freigabepflicht (Antrag) unverändert.
- Linie ziehen vom unteren Punkt eines Knotens auf einen anderen Knoten (oder vom oberen Punkt eines Knotens auf den neuen Vorgesetzten): Hinweis am Zeiger, Bestätigung „Neu unterordnen?“, dann Aktion `actor.move` (nur Vorgesetzter, Bereich bleibt). Kreise und unzulässige Ziele werden schon beim Ziehen nicht als Ziel angeboten; der Server lehnt sie weiterhin ab.
- Einzelheiten als Seitenfeld über der Fläche (am Smartphone darunter), schließbar.
- Ohne Bearbeitungsrecht: keine Punkte, kein „+“, kein Ziehen; Ansehen, Zoom und Verschieben der Ansicht bleiben.
- Bedienbar ohne Maus (WCAG 2.1 AA): Knoten als Baum mit Pfeiltasten (`role="tree"`), „Verschieben“ bleibt als Weg ohne Ziehen.

- **Erweiterung:** Die Knotenfläche wird die Hauptansicht (Fläche über die ganze Seite, Navigationsleiste schmal). Ganz oben der Unternehmensknoten; gewählt zeigt er die Einstellungen (Allgemein, KI-Modelle, Budgets, Freigaben, Postfach und Decision-KI, Simulation) als Einstiege in die vorhandenen Seiten.
- **Erweiterung (Entwurf 3):** Rollen als Knoten (aus den vorhandenen Rollenvorlagen); eine Stelle hat genau eine Rolle; Zugriffe hängen an der Rolle und gelten sofort für alle ihre Stellen. Die Rolle CEO hat fest alle Rechte. Chat und Aufgaben als Modulknoten; der Basis-Chat filtert die Wissenssuche nach Datenklasse und schließt Personal aus.
- **Erweiterung (Entwurf 3):** Beauftragungswege als dritte Linienart (Pfeil Rolle → Rolle, links an der Rollenspalte): erlaubt Aufgaben und Nachrichten an Stellen der Zielrolle (Zuweisung Mensch zuerst, Annahme/Ablehnung wie bisher). Heute hängt `task.create` am Bereich und `message.send` ist für Agenten gesperrt (`humansOnly`); beides muss für Wege zwischen Rollen geplant werden, Freigabepflichten und „Personal entscheidet ein Mensch“ bleiben.
- **Erweiterung (Entwurf 3):** Sonderrechte je Person: Linie von der Stelle zu einem Modul (oder einer Rolle als Beauftragungsweg); Kennzeichen „+n“ mit Stern am Knoten; im Seitenfeld getrennt „Aus der Rolle“ und „Sonderrechte“ mit Geber, Datum und Grund.
- **Erweiterung:** Module und Daten als eigene Knoten in einer Spalte rechts (Chat und Firmenwissen, Postfach, Aufträge und Angebote, Lager, Hauptbuch, Maschinen, Projekträume). Jedes Modul bündelt vorhandene Rechte (z. B. Lager = `stock.read`, `stock.move`, `goods_receipt.post`, `stock.correct`). Eine Linie vom rechten Punkt einer Rolle zu einem Modul gibt Zugriff (Stufe Ansehen, Bearbeiten, Bearbeiten mit Freigabe; Gültig für Bereich oder ganze Firma) über die vorhandene Aktion `permission.grant`; Entfernen über `permission.revoke`. Delegationsregel, `humansOnly` und Freigabepflichten bleiben unverändert.
- **Erweiterung:** Zugriffslinien standardmäßig nur für die Auswahl; Schalter „Alle Zugriffe“. Ein gewähltes Modul zeigt, wer Zugriff hat.

**Gehört nicht dazu:**

- Neue Einzelrechte; Module sind eine Bündelung vorhandener Rechte. Offen für die Planung: Rollen als dauerhafte Verknüpfung statt einmal kopierter Vorlage ist eine Änderung am Rechtemodell (Task_06) und braucht einen eigenen Task mit Research.
- Frei platzierbare Knoten, Linien, die nicht „berichtet an“ bedeuten (etwa fachliche Zuständigkeit), Bereiche als eigene Rahmen auf der Fläche.
- Änderungen an Rechten, Freigaben oder dem Datenmodell.

## Hinweise und Tipps

- Bibliothek: `@xyflow/react` (React Flow, MIT, Lizenz frei erlaubt) für Fläche, Zoom und Verbinden; Anordnung als eigene kleine Baum-Anordnung in `apps/web/src/lib/` (reine Funktion, per Unit-Test prüfbar). Vor dem Einbau Lizenz und Größe prüfen und in `docs/architecture.md` sowie `THIRD-PARTY-NOTICES.md` eintragen.
- Farben und Maße nur aus den Design-Tokens, auch für Linien und Raster.
- Die Bildvergleiche `organigramm#aufbau`, `#aufbau-ohne-recht`, `#aufbau-leer`, `#anlegen`, `#fehler`, `#rechte` zeigen die alte Baumdarstellung. Sie werden nach der Abnahme nur mit Zustimmung des Nutzers auf die neue Darstellung umgestellt (Entwurf und Referenzbilder neu), nicht abgeschwächt.

## Umsetzungsschritte

1. Design-Abnahme durch den Nutzer einholen (Entwurf oben), Rückmeldungen am Entwurf einarbeiten.
2. Anordnung der Knoten als reine Funktion (Unit-Tests zuerst).
3. Abhängigkeit prüfen und einbauen; Fläche mit Knoten, Linien, Zoom, Einpassen, Ein-/Ausklappen.
4. „+“ mit vorausgewähltem Vorgesetzten; Vorschau-Knoten.
5. Linie ziehen mit Zielprüfung, Bestätigung, `actor.move`.
6. Tastatur, Smartphone, ohne Recht; Bildvergleiche nach Freigabe umstellen; Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/web/org-chart.test.ts tests/unit/web/org-chart-layout.test.ts && npx playwright test tests/e2e/org-chart.spec.ts tests/e2e/org-chart-nodes.spec.ts`

- Die Anordnung legt Knoten überschneidungsfrei ab, Eltern mittig über ihren Kindern, eingeklappte Zweige ohne Platz.
- „+“ an einer Stelle öffnet das Formular mit dieser Stelle als Vorgesetztem; danach hängt die neue Stelle (oder der Antrag) dort.
- Eine Linie vom Teamleiter zum Projektleiter ordnet den Projektleiter nach Bestätigung unter den Teamleiter; „Abbrechen“ ändert nichts.
- Ziehen auf einen eigenen Untergebenen wird nicht angeboten und vom Server abgelehnt.
- Ohne Recht keine Punkte und kein „+“.
- Tastatur: Pfeiltasten wechseln die Stelle, Enter öffnet die Einzelheiten.
- Bildvergleich der neuen Zustände in Hell und Dunkel, Desktop und Smartphone.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Design vom Nutzer abgenommen (Datum und Zustimmung unter „Abnahme“).
- [ ] Alle unter „Tests“ genannten Fälle laufen grün.
- [ ] Im Browser lässt sich unter der Spitze ein Teamleiter und darunter ein Projektleiter über „+“ besetzen und per Linie neu zuordnen.
- [ ] `docs/design.md`, `docs/architecture.md` und `THIRD-PARTY-NOTICES.md` sind aktuell.

## Abnahme

Entwurf 1 vorgelegt am 20.12.2026 (`docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`). Entwurf 2 (ganze Oberfläche) vorgelegt am 20.12.2026. Entwurf 3 (Rollen, Basis-Chat, Chat und Aufgaben als Knoten) vorgelegt am 20.12.2026 (`docs/design/screens/knoten.html#gesamt`, `#beauftragen`, `#sonderrecht`, `#unternehmen`, `#ceo`, `#zugriff`, `#chat`, `#chat-offen`). Abnahme durch den Nutzer: **steht aus.**

## Offene Fragen / Annahmen

- Annahme: Die Knoten werden automatisch angeordnet; freies Platzieren ist nicht gewünscht (würde gespeicherte Positionen je Firma brauchen).
- Annahme: Eine gezogene Linie ändert nur den Vorgesetzten, nicht den Bereich.
- Entschieden (Nutzer, 20.12.2026): je Rolle; Chat und Aufgaben als Knoten.
- Annahme: Freigaben bleiben in der schmalen Navigation.
- Frage an die Abnahme: Umstellung der bestehenden Bildvergleiche des Organigramms auf die neue Darstellung.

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

Vor der Archivierung vom Agenten auszufüllen.
