# Task_07: Aufgaben mit Zuweisung und Annahme

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_07.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Arbeit wird als Aufgabe erfasst, nach einer Regel einem Akteur zugewiesen, von ihm angenommen oder abgelehnt, bearbeitet, dokumentiert und abgeschlossen. Dasselbe Aufgabenobjekt trägt später Störmeldungen, Kundenanfragen, Bestellvorschläge und Prüfaufträge.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_06 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.4 (ein Aufgabenobjekt für alles, Annahme als eigener Schritt, Zuweisungsregeln, exklusive Übernahme, Rückführbarkeit).
  - **Aus früheren Tasks:** Akteure und Hierarchie (05), Rechteprüfung (06), Ereignisse und Uhr-Schnittstelle (04).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Neue Aktionen nennen ein Einzelrecht aus `PERMISSIONS` (`packages/core/src/permissions/permissions.ts`; neue wie `task.create`, `task.read` dort ergänzen) und geben mit `locate(scope, input)` die berührten Orte an; Leserouten deklarieren `config.access` und filtern Listen in SQL nach den Bereichen (Muster `EventVisibility`). Anleitung „Neues Einzelrecht anlegen“ in `Roadmap/README.md`, Eintrag Task_06; der Lücken-Test `tests/integration/permissions/access-gaps.test.ts` schlägt sonst fehl.
  - **Design:** Ansicht „Aufgaben und Freigaben“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/eingang.html` (Zustände `#aufgabe`, `#liste`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`); hier der Aufgaben-Teil.

## Umfang

**Gehört dazu:**

- Aufgabe mit Typ, Titel, Beschreibung, Ersteller, Zuständigem, Frist, Bezug (Unternehmensziel, später Projekt) und Zustand.
- Zustände: erstellt, zugewiesen, angenommen, abgelehnt, in Arbeit, dokumentiert, abgeschlossen.
- Aufgabentypen als erweiterbare Liste; je Typ eine Zuweisungsregel: Mensch zuerst (Standard), Agent zuerst oder nach Auslastung, jeweils innerhalb einer Organisationseinheit oder Rolle.
- Annahme und Ablehnung mit Begründung; nach Ablehnung oder Fristablauf geht die Aufgabe an den nächsten Kandidaten, zuletzt an den Vorgesetzten.
- Exklusive Übernahme: Eine Aufgabe gehört immer genau einem Akteur.
- Abschluss nur mit Dokumentation (was wurde getan).
- Unternehmensziele als einfache Liste, auf die sich Aufgaben beziehen.
- Eingang „Meine Aufgaben“ nach Entwurf; Aufgabe anlegen, annehmen, ablehnen, dokumentieren, abschließen.
- Einzelrechte für alle neuen Aktionen; jede Zustandsänderung läuft als Aktion aus dem Aktionskatalog (Task_04) und erzeugt ihr Ereignis.

**Gehört nicht dazu:**

- Freigaben (Task_08). Der Freigaben-Teil der Ansicht bleibt bis dahin leer.
- Agenten, die Aufgaben selbst bearbeiten (Task_12). Die Zuweisung an Agenten wird modelliert, aber noch nicht ausgeführt.
- Projekte und Aufgabenbrett (Task_16).
- Fachliche Aufgabentypen wie Störmeldung oder Kundenanfrage; sie entstehen in den Simulations-Tasks.

## Hinweise und Tipps

- **Den Zustandsautomaten ausdrücklich bauen.** Eine Tabelle legt fest, welcher Übergang von welchem Zustand durch wen erlaubt ist; alles andere wird abgelehnt. Verstreute Wenn-Abfragen führen zu Aufgaben in unmöglichen Zuständen.
- **Übergänge sind Aktionen.** Anlegen, zuweisen, annehmen, ablehnen, dokumentieren und abschließen sind je eine Aktion im Aktionskatalog mit festem Eingabeschema (Grundregel 15 in `Roadmap/README.md`). Auch der Hintergrundlauf für Fristen schreibt über diese Aktionen, mit „System“ als Urheber. In Task_12 bearbeiten Agenten Aufgaben über genau dieselben Aktionen.
- **Die Annahme muss in der Datenbank unteilbar sein.** Zwei Akteure, die gleichzeitig annehmen, dürfen nicht beide gewinnen. Ein Test mit echter Gleichzeitigkeit belegt das; auf diese Eigenschaft baut die Agenten-Laufzeit in Task_12.
- **Fristen nur über die Uhr-Schnittstelle** aus Task_04. In Task_17 läuft die Zeit simuliert und beschleunigt; jede direkte Abfrage der Systemzeit wird dann zum Fehler.
- **Fristablauf als Hintergrundlauf**, der wiederholbar ist: Läuft er zweimal, darf die Aufgabe nicht zweimal weiterwandern.
- **Die Kandidatenreihenfolge festhalten.** Welche Akteure in welcher Reihenfolge gefragt wurden, gehört an die Aufgabe, damit niemand zweimal gefragt wird und die Kette beim Vorgesetzten endet.
- **„Nach Auslastung“ braucht eine einfache, nachvollziehbare Zahl**, etwa die Anzahl offener angenommener Aufgaben. Diese Zahl rechnet das System (Konzept, Leitprinzip 7).
- **Dokumentation ist Pflicht, weil sie Wissen wird.** Der Eintrag beim Abschluss ist das „Tagebuch“ aus dem Diktat und speist später die Wissensdatenbank. Ein leerer Eintrag darf nicht genügen.
- **Aufgabentypen als Daten anlegen**, nicht als Code-Zweige. Die Simulations-Tasks fügen neue Typen hinzu, ohne den Kern anzufassen.
- **Auswertungen der Auslastung einzelner Menschen sind heikel** (Konzept, Abschnitt 9, Mitbestimmung). Die Zahl dient der Zuweisung; keine Rangliste daraus bauen.

## Umsetzungsschritte

1. Zustandsautomat als Tabelle festlegen und umsetzen.
2. Datenmodell für Aufgaben, Aufgabentypen, Zuweisungsregeln und Unternehmensziele anlegen.
3. Zuweisung mit den drei Regeln und der Kandidatenreihenfolge umsetzen.
4. Annahme, Ablehnung und exklusive Übernahme unteilbar umsetzen.
5. Fristablauf als wiederholbaren Hintergrundlauf über die Uhr-Schnittstelle bauen.
6. Abschluss mit Pflicht-Dokumentation umsetzen; Einzelrechte und Ereignisse ergänzen.
7. Eingang „Meine Aufgaben“ nach Entwurf bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder erlaubte Übergang gelingt, jeder nicht erlaubte wird abgelehnt (vollständig aus der Tabelle erzeugt).
- Regel „Mensch zuerst“ weist einem Menschen zu, solange einer verfügbar ist; „Agent zuerst“ und „nach Auslastung“ entsprechend.
- Zwei gleichzeitige Annahmen: genau eine gelingt.
- Nach Ablehnung geht die Aufgabe an den nächsten Kandidaten, nach dem letzten an den Vorgesetzten; niemand wird zweimal gefragt.
- Mit einer Test-Uhr läuft die Frist ab und die Aufgabe wandert genau einmal weiter, auch wenn der Hintergrundlauf doppelt läuft.
- Abschluss ohne Dokumentation wird abgelehnt.
- Ein Akteur ohne Recht kann fremde Aufgaben weder sehen noch ändern.
- Jede Zustandsänderung erzeugt ein Ereignis mit Bezug zur Aufgabe.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [ ] Im Browser lässt sich eine Aufgabe anlegen, zuweisen, ablehnen, vom nächsten Kandidaten annehmen, dokumentieren und abschließen.
- [ ] Der Aufgaben-Eingang entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Desktop und Smartphone-Breite).
- [ ] Kein Code im Aufgabenmodul liest die Systemzeit an der Uhr-Schnittstelle vorbei (per Suche belegt).
- [ ] `Roadmap/README.md` beschreibt, wie ein späterer Task einen neuen Aufgabentyp anlegt.

## Offene Fragen / Annahmen

- Annahme: Standardfrist für die Annahme ist je Aufgabentyp einstellbar; ohne Einstellung gilt ein Tag.
- Annahme: Solange Projekte fehlen (bis Task_16), ist der Bezug zu einem Unternehmensziel Pflicht.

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

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
