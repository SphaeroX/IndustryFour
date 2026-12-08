# Task_02: Kern-Screens entwerfen (Abnahme)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt, insbesondere den Abschnitt "Design-Abnahme".
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_02.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendetwas erstellt** wird.

**Typ: Design-Abnahme** – Dieser Task schreibt keinen Anwendungscode. Er ist erst fertig, wenn der Nutzer das Design ausdrücklich abgenommen hat.

## Ziel

Die vier wichtigsten Ansichten von IndustryFour sowie Anmeldung und Grundgerüst sind auf Basis des abgenommenen Design-Systems als Claude-Design-Artefakt entworfen und vom Nutzer abgenommen. Damit steht fest, wie die Plattform aussieht, bevor die erste Zeile Oberflächen-Code entsteht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_01 ist archiviert; das Design-System ist abgenommen und in `Roadmap/README.md` unter „Design-Referenz“ verlinkt.
- **Vorgaben aus dem Interview:** Aus dem Interview vom 07.12.2026:
  - **Vom Nutzer gewählte Kern-Screens:** Organigramm mit Aktivität, Chat und Projektraum, Aufgaben und Freigaben, Simulations-Leitstand.
  - **Anmutung:** ruhige Grundfläche; dichte Darstellung nur im Leitstand.
  - **Geräte:** Desktop und Smartphone im Browser; Hell und Dunkel.
  - **Abnahme:** durch den Nutzer im Chat.
  - **Fachliche Grundlage der Inhalte:** `docs/Konzept.md`, Abschnitte 5.1, 5.3, 5.4, 5.5, 6 und 8.1.
- **Ergebnis aus Task_01 (abgenommen am 08.12.2026):** Design-System im Artefakt https://claude.ai/artifact/MfdvwghRveVBPig2eqQuPU und maßgeblich in `docs/design/design-system.html` (von Hand gepflegt); Werte und Regeln in `docs/design.md`. Die Screens nutzen nur diese Tokens und Bausteine, auch die Kennzeichnung Mensch/KI-Agent/System, das Kennzeichen „Simulation“ in der Navigation, die Dichte „dicht“ nur im Leitstand und die Regel „Ablehnen ist Neben-Schaltfläche, Rot nur für Unumkehrbares“. Fehlt ein Baustein, zuerst im Design-System ergänzen (HTML-Datei und Artefakt) und abnehmen lassen.

## Umfang

**Gehört dazu:**

- **Grundgerüst:** Navigation, Kopfzeile mit Firma, Nutzer und Umschalter für Hell und Dunkel.
- **Anmeldung und „Firma anlegen“:** schlichte Formulare. Sie sind nicht vom Nutzer gewählt, werden aber vom ersten Code-Task (Task_03) gebraucht.
- **Organigramm mit Aktivität:** Hierarchie aus Menschen und Agenten; je Stelle Rolle, Status (ruht, arbeitet, angehalten), Budgetbalken bei Agenten, laufende Aufgabe; Aktionen einstellen und anhalten.
- **Chat und Projektraum:** Chat-Verlauf mit Antworten samt Quellenangaben, direkte Ansprache von Akteuren; Projektraum mit Teilnehmern, Aufgabenbrett und Übergabedokumenten.
- **Aufgaben und Freigaben:** Eingang mit zugewiesenen Aufgaben (annehmen, ablehnen) und offenen Freigaben (genehmigen, ablehnen, Überarbeitung verlangen) mit Begründung und Verlauf.
- **Simulations-Leitstand:** Uhr mit Pause, Schritt und Tempo; Kontostand, Auftragsbestand, Maschinen mit Status, Gesamtanlageneffektivität, Agentenkosten, Ereignisstrom, Vergleichsfirma.
- Jede Ansicht für Desktop und Smartphone; jede Ansicht mindestens einmal im dunklen Schema.
- Für jede Ansicht die Zustände leer, lädt und Fehler.

**Gehört nicht dazu:**

- Anwendungscode jeder Art, auch keine Theme- oder Token-Datei im Code (das übernimmt der erste Code-Task).

- Ansichten späterer Ausbaustufen (App-Pool, Störmeldung mit Foto, Änderungsverfolgung).
- Neue Grundbausteine am Design-System vorbei. Fehlt einer, wird zuerst das Design-System-Artefakt aus Task_01 ergänzt und vom Nutzer abgenommen.

## Hinweise und Tipps

- **Mit glaubwürdigen Beispieldaten arbeiten.** Das erste Szenario ist ein Schraubenhersteller mit drei Maschinen (Konzept, Abschnitt 12). Echte Begriffe wie „Presse 3“, „Bilderrahmen-Schraube“ oder „Bestellung Handschuhe“ zeigen Platzprobleme, die Blindtext versteckt.
- **Die Freigabe sichtbar machen.** Mindestens ein Entwurf zeigt einen Agenten, der auf eine menschliche Freigabe wartet. Das ist die Kernaussage des Produkts und muss ohne Erklärung erkennbar sein.
- **Smartphone heißt nicht „alles kleiner“.** Am Handy zählen Aufgaben, Freigaben und Chat. Der Leitstand darf dort auf wenige Kennzahlen und den Ereignisstrom reduziert sein.
- **Leere Zustände ernst nehmen.** Eine neu angelegte Firma hat kein Organigramm, keine Aufgaben und keinen Kontostand. Genau diesen Zustand sieht jeder neue Nutzer zuerst und Task_03 baut ihn als Erstes.
- **Zahlen im Leitstand sind Systemwerte.** Der Entwurf sollte erkennen lassen, was gemessen und was geschätzt ist, etwa bei Agentenkosten (Konzept, Abschnitt 5.6).
- **Der Leitstand wächst schrittweise.** Task_17 baut das Gerüst mit der Uhr, die Tasks 18 bis 25 ergänzen je eine Kachel. Der Entwurf sollte deshalb aus klar getrennten Kacheln bestehen, die einzeln sinnvoll aussehen.
- **Jede Aktion im Entwurf braucht ein Recht.** Schaltflächen wie „einstellen“ oder „genehmigen“ gibt es später nur für Berechtigte; der Entwurf zeigt auch die Ansicht ohne dieses Recht.
- **Anregung, kein zusätzlicher Umfang:** Im Projektraum oder an einer Aufgabe kann die Arbeit eines Agenten als Folge von Karten je Arbeitsschritt erscheinen (geplant, läuft, fertig, fehlgeschlagen; ein Klick zeigt Eingaben und Ergebnis aus dem Ereignisprotokoll). Wenn es in die vier Kern-Screens passt, gern aufgreifen; sonst bleibt es eine Idee für später (Konzept, Abschnitt 5.10). Der Umfang dieses Tasks ändert sich dadurch nicht.

## Umsetzungsschritte

1. Das Design als Claude-Design-Artefakt anlegen: Artifact-Tool mit `action: "quickstart"` aufrufen (`intent: "design"`, mit dem abgenommenen Design-System aus Task_01 als Grundlage) und den dort genannten Typ verwenden. Ohne Artifact-Tool eine eigenständige HTML-Datei unter `docs/design/` anlegen.
2. Grundgerüst mit Navigation für Desktop und Smartphone entwerfen.
3. Anmeldung und „Firma anlegen“ entwerfen.
4. Organigramm mit Aktivität entwerfen, inklusive eines Agenten, der auf eine Freigabe wartet.
5. Chat mit Quellenangaben und den Projektraum mit Aufgabenbrett und Übergabedokumenten entwerfen.
6. Eingang für Aufgaben und Freigaben entwerfen, mit Begründungsfeld und Verlauf.
7. Simulations-Leitstand in dichter Darstellung aus einzeln stehenden Kacheln entwerfen.
8. Für jede Ansicht die Zustände leer, lädt und Fehler sowie eine dunkle Variante ergänzen.
- Dem Nutzer den Link nennen, die wichtigsten Entscheidungen kurz erklären und ausdrücklich um Abnahme oder Änderungswünsche bitten.
- Änderungswünsche am selben Artefakt umsetzen und erneut vorlegen, bis der Nutzer ausdrücklich zustimmt.
- Abnahme unten im Abschnitt "Abnahme" dokumentieren, Link und Stand in `Roadmap/README.md` unter "Design-Referenz" eintragen, die abgenommenen Werte in `docs/design.md` festhalten.

## Abnahme

Ersetzt bei diesem Task die automatisierten Tests. Erst ausfüllen, wenn der Nutzer ausdrücklich zugestimmt hat; der Agent erklärt das Design nie selbst für abgenommen.

<!-- ABNAHME-OFFEN: Nach der ausdrücklichen Zustimmung des Nutzers ausfüllen und diese Zeile löschen. -->

- **Abgenommen am:**
- **Artefakt (Link/Pfad, Stand):**
- **Zustimmung des Nutzers (wörtlich):**
- **Änderungen gegenüber dem ersten Entwurf:**

## Akzeptanzkriterien

- Das Artefakt enthält alle sechs Ansichten aus dem Umfang, jeweils für Desktop und Smartphone.
- Jede Ansicht liegt mindestens einmal im dunklen Schema vor und zeigt die Zustände leer, lädt und Fehler.
- Die Entwürfe verwenden ausschließlich Bausteine und Token des abgenommenen Design-Systems.
- Die Beispieldaten stammen aus dem Schraubenhersteller-Szenario.
- Der Leitstand besteht aus einzeln benannten Kacheln, deren Liste in `docs/design.md` steht.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- Anmeldung und „Firma anlegen“ wurden nicht vom Nutzer als Kern-Screen gewählt, sondern ergänzt, weil Task_03 sie braucht. Der Nutzer bestätigt das mit der Abnahme.
- Annahme: Der Projektraum ist eine eigene Ansicht neben dem zentralen Chat, kein Reiter darin. Lässt sich im Entwurf anders zeigen, falls der Nutzer es wünscht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitte "Design-Abnahme" und "Abschluss- und Archivierungs-Workflow".

- [ ] Design vom Nutzer ausdrücklich abgenommen, Abschnitt "Abnahme" ausgefüllt
- [ ] `Roadmap/README.md` (Design-Referenz) und `docs/design.md` aktualisiert
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks geprüft: UI-Tasks verweisen auf das abgenommene Design
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Wichtige Design-Entscheidungen und ihre Gründe:**
- **Was der Nutzer ausdrücklich wollte oder abgelehnt hat:**
- **Auswirkungen auf Folge-Tasks (Tokens, Komponenten, Screens):**
