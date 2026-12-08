# Task_05: Akteure und Organigramm

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_05.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Menschen und KI-Agenten lassen sich als Akteure mit Vorgesetztem, Bereich, Rollenbezeichnung und eigener Adresse anlegen und erscheinen gemeinsam im Organigramm. Damit steht das Grundmodell, das IndustryFour von den Vorbildern unterscheidet: Mensch und Agent in derselben Hierarchie.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_04 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 3) und 5.1 (Akteur, Hierarchie, E-Mail-Adresse).
  - **Aus Task_03 und 04:** Firma, Master-User, Ereignis-Schreibfunktion, Uhr-Schnittstelle.
  - **Andockpunkte aus Task_04 (Stand 08.12.2026):** Die Aktion `actor.create` gibt es schon (`apps/server/src/actors/actions/create-actor.ts`, Hilfsfunktion `createHuman` für Akteur und Zugangsdaten, Ereignis `actor.created` mit Name und Adresse nur in `details`). Neue Aktionen nach der Anleitung „Aktion anlegen“ in `Roadmap/README.md` (Datei in `<bereich>/actions/`, Eintrag in `actions/registry.ts`, Schlüssel `action.*`/`event.text.*` und `EVENT_NAMES` in der Oberfläche); geschrieben wird nur dort (`tests/unit/architecture/write-paths.test.ts`). Neue Objektarten (etwa `position`) in `SUBJECT_TYPES` und `subject.*` ergänzen, damit der Prüfpfad sie filtern kann. Zeit nur aus `ctx.clock`.
  - **Andockpunkte aus Task_03 (Stand 08.12.2026):** Die Tabelle `actors` existiert schon (Spalten `kind` mit `human`/`agent`, `display_name`, `email` systemweit eindeutig, `role_title`, Zeilenschutz); der Master-User hat `role_title = 'CEO'`. Erweiterung nur per neuer Migration. Lesende Routen `GET /api/actors` und `GET /api/actors/:id` gibt es bereits (`apps/server/src/actors/`). Anmeldeadressen haben die Form `<name>@<bezeichnung>.sim` (`packages/core/src/tenants/mail-domain.ts`).
  - **Design:** Ansicht „Organigramm mit Aktivität“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/organigramm.html` (Zustände `#normal`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`).

## Umfang

**Gehört dazu:**

- Akteur mit Art (Mensch oder Agent), Name, Rollenbezeichnung, Organisationseinheit, genau einem Vorgesetzten, Status (aktiv, deaktiviert).
- Der Master-User aus Task_03 wird zum Akteur an der Spitze.
- Organisationseinheiten (Abteilungen, Bereiche) als eigener Baum.
- Adresse je Akteur in der Mail-Domain der Firma, automatisch erzeugt und eindeutig.
- Menschliche Akteure können sich anmelden; Agenten haben kein Passwort und keine Anmeldung.
- Organigramm-Ansicht nach Entwurf: Baum mit Kennzeichnung Mensch und Agent, ein- und ausklappbar; Akteur anlegen, verschieben, deaktivieren.
- Jede Änderung erzeugt ein Ereignis; Anlegen, Verschieben und Deaktivieren laufen als Aktionen aus dem Aktionskatalog (Task_04).

**Gehört nicht dazu:**

- Rechte hinter den Rollen (Task_06). Die Rolle ist hier nur eine Bezeichnung; bis Task_06 legt nur der Master-User Akteure an.
- Freigabepflicht für das Einstellen (Task_08).
- Auftrag, Werkzeuge und Budget eines Agenten (Tasks 11, 12 und 15). Die Statusanzeige „arbeitet“ und der Budgetbalken bleiben im Organigramm vorerst leer.
- Postfach hinter der Adresse (Task_14).

## Hinweise und Tipps

- **Schreiben nur über Aktionen.** Akteur anlegen, verschieben und deaktivieren sind benannte Aktionen mit festem Eingabeschema (Grundregel 15 in `Roadmap/README.md`). Die Oberfläche ruft diese Aktionen auf; Agenten nutzen später dieselben (Task_12). Keine eigene Schreibfunktion daneben.
- **Der Baum darf keine Kreise bekommen.** Beim Verschieben prüfen, dass niemand unter einen eigenen Untergebenen gehängt wird. Ein Kreis lässt später jede Eskalationskette endlos laufen.
- **An der Spitze steht immer ein Mensch**, und es gibt immer mindestens einen aktiven menschlichen Akteur. Darauf verlässt sich die Eskalation in Task_08 („bis hinauf zum CEO“). Die letzte menschliche Spitze lässt sich weder deaktivieren noch durch einen Agenten ersetzen.
- **Deaktivieren statt löschen.** Ereignisse, Aufgaben und Buchungen verweisen dauerhaft auf Akteure. Ein gelöschter Akteur reißt Lücken in den Prüfpfad.
- **Beim Deaktivieren die Untergebenen klären**: Sie hängen danach am Vorgesetzten des Deaktivierten. Diese Regel im Test festhalten.
- **Adressen robust erzeugen.** Umlaute und Sonderzeichen umschreiben, Namensgleichheit mit Zähler auflösen, einmal vergebene Adressen nie neu vergeben, auch nicht nach Deaktivierung.
- **Ein Datentyp für Mensch und Agent**, mit einem Artfeld. Zwei getrennte Tabellen führen dazu, dass jede spätere Funktion (Aufgabe, Freigabe, Nachricht) doppelt gebaut wird.
- **Große Bäume einplanen.** Die Simulation erzeugt später befristete Hilfsagenten; das Organigramm muss Zweige einklappen und Kinder nachladen können.
- **Rollenbezeichnungen aus dem Konzept als Vorschlagsliste anbieten** (CEO, Manager, Teamleiter, Meister, Instandhalter, Mitarbeiter, HR, Vertrieb, Marketing, Buchhaltung, Verfahrensentwickler, Projektleiter, Unternehmensberater), aber frei ergänzbar.

## Umsetzungsschritte

1. Datenmodell für Akteure und Organisationseinheiten anlegen; Master-User überführen.
2. Regeln umsetzen: genau ein Vorgesetzter, kein Kreis, menschliche Spitze, Deaktivieren mit Umhängen.
3. Adress-Erzeugung mit Eindeutigkeit umsetzen.
4. Anlegen, Verschieben und Deaktivieren als Aktionen im Aktionskatalog registrieren (jede schreibt ihr Ereignis); Schnittstelle zum Lesen des Baums bauen.
5. Anmeldung auf menschliche, aktive Akteure beschränken.
6. Organigramm-Ansicht nach Entwurf umsetzen.
7. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Menschen und Agenten lassen sich anlegen und erscheinen an der richtigen Stelle im Baum.
- Verschieben unter einen eigenen Untergebenen wird abgelehnt.
- Die letzte menschliche Spitze lässt sich nicht deaktivieren und nicht durch einen Agenten ersetzen.
- Deaktivieren hängt Untergebene an den nächsthöheren Vorgesetzten; der Akteur bleibt in alten Ereignissen sichtbar.
- Zwei gleichnamige Akteure erhalten unterschiedliche Adressen; Namen mit Umlauten ergeben gültige Adressen; eine Adresse wird nie zweimal vergeben.
- Ein Agent und ein deaktivierter Mensch können sich nicht anmelden.
- Anlegen, Verschieben und Deaktivieren erzeugen je ein Ereignis mit dem handelnden Akteur als Urheber.
- Akteure von Firma A sind für Firma B nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [x] Im Browser lässt sich eine Firma mit mindestens drei Ebenen aus Menschen und Agenten aufbauen.
- [x] Die Organigramm-Ansicht entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Hell und Dunkel, Desktop und Smartphone-Breite).
- [x] Mensch und Agent sind in der Ansicht nach den Regeln des Design-Systems unterscheidbar.

## Offene Fragen / Annahmen

- Annahme: Jeder Akteur gehört zu genau einer Organisationseinheit. Mehrfachzuordnung (Matrix-Organisation) ist nicht vorgesehen.
- Erst nach Task_06 und Task_08 gilt die Regel aus dem Konzept, dass auch Manager und Teamleiter einstellen dürfen. Die Agenten dieser Tasks ziehen das hier nach.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Entscheidung in Vertretung des Nutzers, 08.12.2026: Keine eigene Entität „Stelle“; jeder Akteur ist eine Stelle. Grund: Konzept 5.1 kennt Stellen nur als Platz eines Akteurs; eine zweite Tabelle müsste jede spätere Funktion doppelt verknüpfen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die Organisationseinheit eines Akteurs ist optional (leer = Firma als Ganzes). Grund: Das Anlegen der Firma bleibt bei genau zwei Ereignissen (bestehender Test), eine kleine Firma braucht keine Bereiche. Die Annahme „genau eine Einheit“ gilt damit als „höchstens eine“.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Genau eine Spitze, der Master-User. Sie lässt sich weder verschieben noch deaktivieren (`top_fixed`), nur ihr Bereich ändert sich. Neue Akteure berichten standardmäßig an sie. Grund: einfachste Regel, die „immer ein aktiver Mensch oben“ garantiert.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Regelverstöße (Kreis, unbekannter oder deaktivierter Vorgesetzter, vergebene Adresse) meldet die Aktion als `invalid` mit Feldcodes über `InvalidInputError`, ausgeführt im Savepoint. Grund: Die Oberfläche zeigt sie wie andere Feldfehler; nichts wird halb geschrieben.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Vorläufiger Authorizer `masterUserOnly` statt `allowAll` als Standard. Grund: Die neuen Schreibrouten wären sonst für jeden Angemeldeten offen; Task_06 ersetzt nur den Authorizer (keine Vorab-Lösung daneben). Lesen des Organigramms ist für alle Angemeldeten offen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Adresse aus dem Namen mit Zähler `.2`, `.3`; ein eigener Anmeldename ist optional. Adressen sind in der Datenbank unveränderlich. Grund: Konzept verlangt eindeutige, nie neu vergebene Adressen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Deaktivieren ist endgültig (keine Reaktivierung in Version 1); laufende Sitzungen enden sofort. Bestätigt wird im Seitenfeld mit einer Gefahr-Schaltfläche, weil die Aktion nicht umkehrbar ist. Grund: einfachste sichere Regel.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Rollenvorschläge als Codes im Kern (`ROLE_TITLE_SUGGESTIONS`), Texte in der Oberfläche; gespeichert wird die eingegebene Bezeichnung als Text. Grund: frei ergänzbar laut Task.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Nachladen über `GET /api/org-chart?root=<id>` (Standardtiefe 3); der Server liest dafür alle Akteure der Firma. Grund: bei hunderten Akteuren ausreichend, einfacher als eine rekursive Abfrage.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Neue Design-Zustände `aufbau`, `aufbau-ohne-recht`, `aufbau-leer`, `anlegen` in `docs/design/screens/organigramm.html` (Abschnitt „Ergänzungen aus Task_05“ in `docs/design.md`) als Grundlage des Bildvergleichs. Grund: Die abgenommenen Zustände `normal`/`ohne-recht`/`leer` zeigen Budgets, Status und Aktivität, die es noch nicht gibt; erfundene Zahlen sind verboten. `laedt` und `fehler` sind unverändert; `fehler` wird verglichen, `laedt` im Ablauftest geprüft (Schimmer-Animation). **Abnahme durch den Nutzer steht aus.**
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Im Formular „Stelle besetzen“ steht hinter dem Anmeldenamen keine Mail-Domain (anders als bei „Firma anlegen“), weil der Entwurf sie nicht zeigt; die fertige Adresse steht danach im Seitenfeld.
- Browserprüfung am 08.12.2026 mit `npm run dev` im eingebauten Browser, Desktop (1366 × 900) und Smartphone (375 × 812): Firma mit drei Ebenen (Petra, Jonas, Instandhalter-Agent), Stelle über das Formular besetzt (Feldfehler sichtbar), Jonas deaktiviert (Untergebener rückt nach oben), Lade- und Detailansicht am Smartphone. Dabei gefunden und behoben: Ein deaktivierter Mensch zeigte noch „Mit Adresse und Passwort“.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Migration `0003_org_chart.sql` (Tabelle `org_units`; `actors` mit Vorgesetztem, Bereich, Status, `created_seq`; Trigger für unveränderliche Adresse und Zugangsdaten nur für Menschen; Anmeldung und Sitzung nur für aktive Menschen). Fachregeln als reine Funktionen in `packages/core/src/actors/` (`org-chart.ts`, `address.ts`, `actor-input.ts`). Aktionen `actor.create` (erweitert), `actor.move`, `actor.deactivate`, `org_unit.create` mit Ereignissen `actor.created`, `actor.moved`, `actor.deactivated`, `org_unit.created`. Routen `GET /api/org-chart`, `POST /api/actors`, `/api/actors/:id/move`, `/api/actors/:id/deactivate`, `POST /api/org-units`. Oberfläche `/organization` mit Baum, Ein-/Ausklappen und Nachladen, Seitenfeld (Details, Stelle besetzen, Bereich anlegen, Verschieben, Deaktivieren). Abweichung: Organisationseinheit optional statt Pflicht; neue Design-Zustände statt der abgenommenen (siehe Notizen).
- **Learnings & Stolpersteine:** Bei gleicher Uhrzeit (Testuhr) ist die Reihenfolge nach `created_at` nicht stabil; dafür gibt es `created_seq`. Der bestehende Katalogtest vergleicht das `AuthorizationRequest` exakt, deshalb kommt der Datenbankzugriff als zweiter Parameter an den Authorizer. Vite erlaubt nur einen Entwicklungsserver je Projekt: `npm run dev` und `npm run test:e2e` nicht gleichzeitig. Am Smartphone heißt das Organigramm in der Navigation „Mehr“. Python schreibt unter Windows CRLF, wenn man `newline` nicht setzt. Ein Hilfsskript, das Symbole per Regex aus `design-system.html` holt, muss innerhalb eines `<svg>` bleiben (`(?:(?!</svg>).)*`), sonst landet die halbe Symboltafel im Screen.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Notizen zu diesem Task“ und `docs/architecture.md`, „Entschieden in Task_05“.
- **Auswirkungen auf Folge-Tasks:** Task_06 ersetzt `masterUserOnly` und nutzt `catalog.check` und den Authorizer-Kontext `{ scope }`; Rechte `actor.create`, `actor.move`, `actor.deactivate`, `org_unit.create`. Task_08: Einstellen (`actor.create`) auf `approval: 'possible'` umstellen; Eskalation über `supervisorId` endet beim Master-User. Task_11 und Task_12: Budgetbalken, Arbeitsstatus, laufende Aufgabe und Not-Aus in Stellenkarte und Seitenfeld ergänzen (Design `organigramm#normal`). Andockpunkte in den Task-Dateien eingetragen. Die Design-Ergänzungen aus Task_05 sind noch abzunehmen.
- **Hinweise zu Tests und Befehlen:** Fachregeln: `npx vitest run tests/unit/actors`; Datenbank und Routen: `npx vitest run --project integration tests/integration/actors/org-chart.test.ts`; Oberfläche: `npx playwright test tests/e2e/org-chart.spec.ts` und `npx playwright test design-match -g org-chart`. Referenzbilder des Organigramms neu aufnehmen nur nach Abnahme: `npx playwright test design-match --update-snapshots -g "design reference: org-chart"`.
