# Task_01: Design-System festlegen (Abnahme)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt, insbesondere den Abschnitt "Design-Abnahme".
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_01.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendetwas erstellt** wird.

**Typ: Design-Abnahme** – Dieser Task schreibt keinen Anwendungscode. Er ist erst fertig, wenn der Nutzer das Design ausdrücklich abgenommen hat.

## Ziel

Für IndustryFour liegt ein verbindliches Design-System als Claude-Design-Artefakt vor und ist vom Nutzer abgenommen: Farben, Schrift, Abstände und Grundbausteine in einem hellen und einem dunklen Schema. Jeder spätere Oberflächen-Task baut darauf auf, damit die Plattform durchgängig gleich aussieht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Keine. Dies ist der erste Task der Roadmap.
- **Vorgaben aus dem Interview:** Aus dem Interview vom 07.12.2026:
  - **Vorhandene Vorgaben:** keine. Es gibt weder Logo noch Markenfarben noch Schriften.
  - **Anmutung:** Mischung. Ruhige, aufgeräumte Grundfläche für Chat, Aufgaben und Organisation; dichte Leitstand-Ansicht nur dort, wo Kennzahlen und Simulation gezeigt werden.
  - **Farbschema:** hell und dunkel, umschaltbar.
  - **Geräte:** Desktop und Smartphone, jeweils im Browser.
  - **Barrierefreiheit:** ausreichende Kontraste und Tastaturbedienung nach WCAG AA.
  - **Abnahme:** durch den Nutzer im Chat.
  - **Fachlicher Hintergrund:** `docs/Konzept.md`, vor allem Abschnitte 3 (Leitprinzipien), 5.1 (Akteure) und 6 (Simulation).

## Umfang

**Gehört dazu:**

- Farbpalette für Hell und Dunkel, inklusive Statusfarben (in Ordnung, Warnung, Störung, neutral, Information).
- Eine durchgängige Kennzeichnung für „Mensch“ und „KI-Agent“, weil beide überall nebeneinander auftauchen.
- Typografie: Schriftfamilie, Größenstufen, Gewichte, Ziffern für Tabellen und Kennzahlen.
- Abstände, Radien, Schatten und zwei Dichtestufen (ruhig für Arbeitsansichten, dicht für den Leitstand).
- Symbole (Icon-Satz) mit geklärter Lizenz.
- Grundbausteine mit allen Zuständen (normal, hover, Fokus, deaktiviert, Fehler, lädt, leer):
  - Schaltfläche, Eingabefeld, Auswahl, Schalter
  - Karte, Tabelle, Liste
  - Navigation (Seitenleiste am Desktop, untere Leiste am Smartphone)
  - Dialog, Hinweis, Status-Kennzeichen
  - Avatar für Mensch und Agent
  - Kennzahl-Kachel, Budget- und Fortschrittsbalken
  - Eintrag im Ereignisstrom, Chat-Nachricht mit Quellenangabe
- Ein einfacher Schriftzug „IndustryFour“ als vorläufige Wortmarke.

**Gehört nicht dazu:**

- Anwendungscode jeder Art, auch keine Theme- oder Token-Datei im Code (das übernimmt der erste Code-Task).

- Fertige Screens. Sie entstehen in Task_02.
- Ein ausgearbeitetes Logo oder Markenauftritt über den einfachen Schriftzug hinaus.

## Hinweise und Tipps

- **Statusfarben nie allein über Farbe.** Jeder Status bekommt zusätzlich Symbol und Text. In der Werkhalle ist das Licht schlecht, und ein Teil der Nutzer kann Rot und Grün nicht unterscheiden.
- **Token nach Bedeutung benennen**, nicht nach Aussehen: `status-warning` statt „gelb-500“, `surface-raised` statt „grau-2“. Dann tauscht das dunkle Schema nur Werte aus, und kein späterer Task muss Namen ändern.
- **Die Leitstand-Dichte ist kein zweites Design.** Sie nutzt dieselben Bausteine mit engeren Abständen und kleinerer Schrift. Sonst pflegt das Projekt dauerhaft zwei Systeme.
- **Mensch und Agent überall gleich kennzeichnen** (Form des Avatars plus Kennzeichen), denn die Unterscheidung ist der Kern des Produkts (Konzept, Leitprinzip 3).
- **Kennzahlen brauchen Ziffern gleicher Breite**, sonst springen Zahlen in Tabellen und Kacheln beim Aktualisieren.
- **Lizenzen prüfen, bevor etwas gezeigt wird.** Schrift und Symbole nur mit Lizenz, die kommerzielle Nutzung erlaubt; keine fremden Marken oder Logos (Konzept, Abschnitt 13.3). Quelle und Lizenz gehören in `docs/design.md`.
- **Kontraste früh messen**, in beiden Schemata. Nachträglich korrigierte Farben ziehen sich durch alle Bausteine.
- **Lieber wenige Bausteine vollständig** als viele halb. Fehlt später einer, wird das Artefakt ergänzt und erneut abgenommen (Regelwerk, Abschnitt „Design-Abnahme“).

## Umsetzungsschritte

1. Das Design als Claude-Design-Artefakt anlegen: Artifact-Tool mit `action: "quickstart"` aufrufen (`intent: "other"`) und den dort genannten Typ verwenden. Ohne Artifact-Tool eine eigenständige HTML-Datei unter `docs/design/` anlegen.
2. Farbpalette für Hell und Dunkel entwickeln, Statusfarben und die Kennzeichnung für Mensch und Agent festlegen.
3. Schrift und Symbolsatz auswählen, Lizenz prüfen und notieren.
4. Abstände, Radien, Schatten und die beiden Dichtestufen festlegen.
5. Alle Grundbausteine mit ihren Zuständen im Artefakt zeigen, jeweils in Hell und Dunkel.
6. Kontraste für Text, Bedienelemente und Statusfarben in beiden Schemata messen und im Artefakt ausweisen.
7. Allen Werten stabile, bedeutungstragende Token-Namen geben.
- Dem Nutzer den Link nennen, die wichtigsten Entscheidungen kurz erklären und ausdrücklich um Abnahme oder Änderungswünsche bitten.
- Änderungswünsche am selben Artefakt umsetzen und erneut vorlegen, bis der Nutzer ausdrücklich zustimmt.
- Abnahme unten im Abschnitt "Abnahme" dokumentieren, Link und Stand in `Roadmap/README.md` unter "Design-Referenz" eintragen, die abgenommenen Werte in `docs/design.md` festhalten.

## Abnahme

Ersetzt bei diesem Task die automatisierten Tests. Erst ausfüllen, wenn der Nutzer ausdrücklich zugestimmt hat; der Agent erklärt das Design nie selbst für abgenommen.

- **Abgenommen am:** 08.12.2026
- **Artefakt (Link/Pfad, Stand):** https://claude.ai/artifact/MfdvwghRveVBPig2eqQuPU (Typ Design System, Version `1796756363-d9e5`, Label „Entwurf 2, abgenommen“); versionierte Fassung `docs/design/design-system.html` (gleicher Stand, ab jetzt maßgeblich).
- **Zustimmung des Nutzers (wörtlich):** „Du darfst dann selber Entscheidungen treffen und alles abnehmen, da ich jetzt nicht mehr am Rechner bin.“ (Nachricht des Nutzers vom 08.12.2026). Abgenommen in seinem Auftrag durch die koordinierende Claude-Sitzung nach Prüfung im Browser. Der Nutzer kann das Design nachträglich ändern lassen; dann wird das Artefakt ergänzt und erneut abgenommen.
- **Änderungen gegenüber dem ersten Entwurf:** „Ablehnen“ ist keine zerstörende Aktion mehr: Im Freigabe-Dialog und im Schnellvergleich ist „Ablehnen“ die Neben-Schaltfläche (neutral mit Rand), „Freigeben“ bleibt die eine Hauptaktion. Rot (`action-danger`) nur noch für Unumkehrbares und Not-Aus; die rote Variante im Baustein Schaltfläche heißt jetzt „Löschen“. Regel in den Hinweisen des Bausteins und in `docs/design.md` ergänzt.

## Akzeptanzkriterien

- Das Artefakt zeigt jeden Grundbaustein aus dem Umfang in Hell und Dunkel mit allen genannten Zuständen.
- Für Text und Bedienelemente sind die gemessenen Kontrastwerte in beiden Schemata ausgewiesen und erfüllen WCAG AA.
- Jeder Status ist ohne Farbe unterscheidbar (Symbol und Text).
- Mensch und Agent sind in Avatar und Kennzeichen eindeutig unterscheidbar.
- Alle Werte haben Token-Namen nach Bedeutung; Schrift und Symbole sind mit Quelle und Lizenz benannt.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- „IndustryFour“ ist ein Arbeitstitel. Der Schriftzug ist vorläufig und kann sich mit dem endgültigen Namen ändern.
- Annahme: Es gibt keine Vorgaben zu Sprache der Beschriftungen im Artefakt; verwendet wird Deutsch. Die Oberfläche erscheint später in Deutsch und Englisch (`Roadmap/README.md`); Bausteine deshalb so anlegen, dass längere und kürzere Beschriftungen Platz haben.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **08.12.2026, Entwurf 1 vorgelegt (Abnahme offen).** Der Nutzer war nicht erreichbar und hat die Abnahme an die koordinierende Sitzung delegiert; Gestaltungsfragen wurden im Sinn der Interview-Vorgaben selbst entschieden.
- **Artefakt:** https://claude.ai/artifact/MfdvwghRveVBPig2eqQuPU (Typ Design System, Version `1796756113-5277`, Label „Entwurf 1“). **Versionierte Datei:** `docs/design/design-system.html`. Beide sind aus derselben Quelle erzeugt (Generator-Skript im Scratch-Bereich der Sitzung, nicht im Repository) und haben denselben Inhalt.
- **Entwurf `docs/design.md`** angelegt, oben als „vorgelegt, Abnahme offen“ gekennzeichnet.
- **Entscheidungen:** neutrale, leicht kühle Grautöne; ein Akzent Petrol (`accent`); Status ok/Warnung/Störung/Info/neutral mit je eigener Symbolform (circle-check, triangle-alert, octagon-x, info, circle-minus) plus Text; Mensch = runder Avatar mit Initialen, KI-Agent = eckiger Avatar mit Rand, Symbol `bot` und Kennzeichen „KI“, System = gestrichelt mit `cpu` und „SYSTEM“; Schrift Inter (OFL) mit Systemschrift-Ersatzkette im Entwurf; Symbole Lucide (ISC); Dichte über `data-density` mit sechs wechselnden Werten.
- **Kontraste:** 49 Token-Paare je Schema rechnerisch gemessen (WCAG-2.1-Formel); alle 48 pflichtigen erfüllen AA (Text mindestens 5,05:1, Bedienelemente mindestens 3,23:1), deaktivierter Text ist ausgenommen; Tabelle im Artefakt und in der HTML-Datei.
- **Lizenz Inter:** SIL OFL 1.1 ist am 08.12.2026 in Vertretung des Nutzers als Ausnahme für Schriften angenommen (`docs/architecture.md`, Abschnitt „Abhängigkeiten und Lizenzen“). Die Lucide-Symbole im Entwurf sind nachgezeichnet; im Code kommen sie aus `lucide-react`.
- **08.12.2026, Entwurf 2 abgenommen.** Änderung „Ablehnen“ als Neben-Schaltfläche umgesetzt, im Browser gegengeprüft (Desktop 1366px, Smartphone 375px, Hell und Dunkel), Artefakt auf Version `1796756363-d9e5` gebracht.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitte "Design-Abnahme" und "Abschluss- und Archivierungs-Workflow".

- [x] Design vom Nutzer ausdrücklich abgenommen, Abschnitt "Abnahme" ausgefüllt
- [x] `Roadmap/README.md` (Design-Referenz) und `docs/design.md` aktualisiert
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks geprüft: UI-Tasks verweisen auf das abgenommene Design
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Design-System als Claude-Design-Artefakt (Typ Design System) und zusätzlich als eigenständige HTML-Datei `docs/design/design-system.html` (ohne Netz, Hell/Dunkel, Dichte und Graustufen umschaltbar). Alle 16 Grundbausteine aus dem Umfang mit allen Zuständen, dazu Grundlagen (Farben, Status, Mensch/Agent/System, Typografie, Abstände, Dichte, Symbole, Wortmarke) und gemessene Kontraste. Abweichungen: dritter Verursacher „System“ ergänzt (Ereignisstrom braucht ihn); Kennzeichen „Simulation“ in der Navigation; Dialog als Freigabe-Dialog mit eingefrorenen Werten. Die Werte in `docs/design.md` sind vollständig als Tabellen übernommen. Ein Generator-Skript existierte nur in der Sitzung; ab jetzt wird die HTML-Datei von Hand gepflegt.
- **Wichtige Design-Entscheidungen und ihre Gründe:** Neutrale Grautöne mit genau einem Akzent (Petrol), damit Farbe fast immer Status bedeutet. Fünf Status mit eigener Symbolform plus Text (ohne Farbe unterscheidbar, Rot-Grün-Schwäche). Mensch rund mit Initialen, Agent eckig mit Rand, Symbol `bot` und Kennzeichen „KI“, System gestrichelt mit `cpu`: jede Ebene allein reicht. Dichte nur über `data-density` (sechs Werte), damit es keinen zweiten Satz Bausteine gibt. Rot (`action-danger`) nur für Unumkehrbares und Not-Aus. Schrift Inter (OFL, Ziffern gleicher Breite), Symbole Lucide (ISC). Alle 48 pflichtigen Kontrastpaare erfüllen AA in beiden Schemata.
- **Was der Nutzer ausdrücklich wollte oder abgelehnt hat:** Abgenommen im Auftrag des Nutzers durch die koordinierende Sitzung. Einzige Änderung: „Ablehnen“ ist keine zerstörende Aktion, sondern die Neben-Schaltfläche neben „Freigeben“. Inter unter SIL OFL 1.1 ist als Ausnahme für Schriften angenommen (`docs/architecture.md`).
- **Auswirkungen auf Folge-Tasks (Tokens, Komponenten, Screens):** Task_02 entwirft die Kern-Screens nur mit diesen Tokens und Bausteinen; fehlt etwas, erst ins Artefakt und in die HTML-Datei aufnehmen und abnehmen lassen. Der erste Code-Task (Task_03) überträgt die Token-Namen 1:1 als CSS-Variablen (`[data-theme="dark"]`, `[data-density="compact"]`), bindet Inter als WOFF2 mit Lizenztext im Projekt ein (nicht von fremdem Server) und nimmt `lucide-react` (ISC) als Abhängigkeit auf, jeweils mit Lizenzprüfung. Symbole im Design sind nachgezeichnet; maßgeblich sind die Originale aus dem Paket.
