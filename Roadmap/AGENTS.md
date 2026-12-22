# Roadmap-Regelwerk für KI-Agenten – IndustryFour

Diese Datei legt fest, wie Tasks dieses Projekts abgearbeitet werden. Lies sie vollständig, bevor du an einem Task arbeitest, und halte dich strikt daran. Die Regeln sind bewusst starr: Mehrere Agenten arbeiten nacheinander am selben Projekt, und nur ein einheitlicher Ablauf stellt sicher, dass jeder den Stand des Vorgängers findet.

## 1. Ordner-Logik

| Ort | Inhalt |
|---|---|
| `Roadmap/Tasks/` | Offene und aktuell laufende Tasks (`Task_01.md`, `Task_02.md`, ...). |
| `Roadmap/Archiv/` | Vollständig erledigte Tasks. |
| `tests/` (Hauptverzeichnis des Projekts, **nicht** in `Roadmap/`) | Die permanente Testing-Suite des Projekts. |
| `Roadmap/README.md` | Projekt- und taskübergreifendes Gedächtnis: Ziel, Status, globale Entwicklungsinfos, Auffälligkeiten. |

## 2. Strikte Reihenfolge

Die Tasks in `Roadmap/Tasks/` werden streng numerisch nacheinander abgearbeitet: erst `Task_01`, dann `Task_02`, dann `Task_03` und so weiter. Es wird nie ein Task übersprungen, vorgezogen oder parallel begonnen. Der nächste Task ist immer der mit der kleinsten Nummer, der noch in `Roadmap/Tasks/` liegt.

Liegt dort eine Datei mit dem Präfix `RUN_`, ist das der laufende Task: Mache dort weiter, statt einen neuen zu beginnen. Es darf nie mehr als eine `RUN_`-Datei geben.

## 3. Start-Prozedur (`RUN`-Kürzel)

Wenn du einen Task beginnst, ist die **allererste Aktion** das Umbenennen der Task-Datei: Setze `RUN_` vor den Dateinamen.

```
Task_01.md  →  RUN_Task_01.md
```

Das passiert vor allem anderen: bevor du Code schreibst, planst oder recherchierst. So ist auf einen Blick erkennbar, welcher Task gerade läuft. Verwende `git mv`, wenn das Projekt ein Git-Repository ist.

Danach, in dieser Reihenfolge:

1. `Roadmap/README.md` lesen.
2. Den laufenden Task vollständig lesen.
3. Die Abschnitte "Erkenntnisse für Folge-Agenten" der Vorgänger-Tasks in `Roadmap/Archiv/` lesen, mindestens die der Tasks, von denen dieser Task abhängt.
4. Enthält der Task einen Abschnitt "Research vorab", diesen vollständig abarbeiten, bevor Code entsteht: Theorie recherchieren und in `docs/research/` aufarbeiten, Testorakel ableiten, Link im Task eintragen. Den Abschnitt nie überspringen und nie erst nach dem Code nachholen; einen fehlenden Abschnitt nicht eigenmächtig hinzufügen, sondern bei Bedarf beim Nutzer anregen.

## 4. Informations-Trennung

- **Taskspezifische** Informationen (Entscheidungen, Stolpersteine, Notizen zu diesem Task) gehören in die jeweilige Task-Datei.
- **Projekt- und taskübergreifende** Informationen (Architekturentscheidungen, globales Wissen, Besonderheiten, die mehrere Tasks betreffen) gehören in `Roadmap/README.md`.

Im Zweifel: Würde ein Agent bei einem *anderen* Task davon profitieren? Dann in die README.

## 5. Testing-Pflicht

Ist ein Task fertig programmiert, muss er zwingend durch Testing bestätigt werden. Die dafür erstellten Tests liegen **permanent** im Hauptverzeichnis unter `tests/` und bauen dort eine dauerhafte Testing-Suite auf. Sie werden nie in `Roadmap/` abgelegt und beim Archivieren eines Tasks nie gelöscht.

Testing-Suite ist Vitest (Fachlogik, Server) und Playwright (Abläufe im Browser, Bildvergleich mit dem Design). Die exakten Befehle, die Ordner unter `tests/` und die Fertig-Kriterien stehen in `docs/testing.md`.

Es gibt zwei Teststufen mit festen Auslösern:

- **Task-Tests (nach jedem Task):** Ausgeführt werden nur die Tests, die dieser Task geschrieben oder geändert hat, mit dem gezielten Befehl aus dem Abschnitt "Tests" der Task-Datei (Zeile "Task-Testbefehl:"), dazu Lint und Format für die geänderten Dateien. Sind sie grün, gilt das Testing des Tasks als bestanden. Die komplette Suite wird nach einem Task **nicht** gestartet. Beispiele: `npx vitest run tests/unit/ledger`, `npx vitest run tests/integration/purchasing/purchasing.test.ts`, `npx playwright test tests/e2e/ledger.spec.ts`.
- **Gesamt-Suite (nur vor Push, Merge, Release und am Ende der Roadmap):** Erst vor einem `git push`, vor einem Merge in `main`, vor einem Release und wenn die Roadmap abgeschlossen ist, läuft die komplette Testing-Suite samt vollem Lint (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run test:e2e`; automatisch durch `.githooks/pre-push`). Ist sie rot, wird nicht gepusht, gemergt oder released. Die Regression wird zuerst behoben: mit einem Test, der den Fehler reproduziert, und einer Korrektur der Implementierung. Ist die Korrektur komplex, wird sie als neuer Task angelegt (Regel der Root-`AGENTS.md`).

Ausnahme: Design-Tasks (`Typ: Design-Abnahme`) schreiben keinen Code; bei ihnen ersetzt die ausdrückliche Abnahme durch den Nutzer das Testing (Abschnitt 6).

Schlagen die Task-Tests fehl, wird der Task nicht archiviert: Er bleibt als `RUN_Task_NN.md` in `Roadmap/Tasks/`, bis die Tests bestehen. Bestehende Tests werden nicht abgeschwächt oder gelöscht, um Grün zu erreichen; der Fehler liegt in der Implementierung.

## 6. Design-Abnahme

Dieses Projekt hat eine Benutzeroberfläche. Das Design wird vor dem ersten UI-Code in festen Design-Tasks (Task_01 und Task_02) erstellt und vom Nutzer abgenommen.

- **Design-Tasks** (Kennzeichnung `Typ: Design-Abnahme` oben in der Task-Datei) erstellen das Design als Claude-Design-Artefakt (Artifact-Tool: zuerst `quickstart`, dann den Typ Design System bzw. Design verwenden; ohne Artifact-Tool als HTML-Datei unter `docs/design/`). Sie schreiben keinen Anwendungscode.
- **Abnahme statt Tests.** Für Design-Tasks ersetzt die ausdrückliche Abnahme durch den Nutzer die Testing-Pflicht aus Abschnitt 5. Lege das Design vor, iteriere am selben Artefakt, bis der Nutzer ausdrücklich zustimmt. Erkläre ein Design nie selbst für abgenommen; ohne Zustimmung bleibt der Task als `RUN_` liegen.
- **Dokumentation der Abnahme:** Datum, Link des Artefakts und die Zustimmung des Nutzers im Abschnitt "Abnahme" der Task-Datei; Link und Stand in `Roadmap/README.md` unter "Design-Referenz"; die abgenommenen Werte (Tokens, Komponenten, Screens) in `docs/design.md`.
- **Design-Treue:** Alle späteren Tasks setzen das abgenommene Design um. Gestaltungswerte kommen nur aus den zentralen Design-Tokens, nie fest eingetragen. Was das Design nicht abdeckt (neue Komponente, neues Muster, Abweichung), wird zuerst im Artefakt ergänzt und vom Nutzer abgenommen, dann implementiert.

## 7. Abschluss- und Archivierungs-Workflow

Waren die Task-Tests erfolgreich (bei Design-Tasks: liegt die ausdrückliche Abnahme des Nutzers vor), passieren vor dem Verschieben ins Archiv noch genau drei Dinge, in dieser Reihenfolge:

1. **Erkenntnisse dokumentieren.** Schreibe wichtige Erkenntnisse, Learnings und Details unten in die aktuelle Task-Datei, in den Abschnitt "Erkenntnisse für Folge-Agenten". Nachfolgende Agenten profitieren davon bei späteren Tasks.
2. **Folge-Tasks prüfen und anpassen.** Wenn vorne etwas fertig wird, ändert sich hinten oft etwas. Prüfe, ob sich für die darauffolgenden Tasks (`Task_02`, `Task_03` usw.) etwas geändert hat, und passe sie bei Bedarf an. Aktualisiere ebenso die `Roadmap/README.md`: den aktuellen Status und alle neuen taskübergreifenden Erkenntnisse.
3. **Ins Archiv verschieben.** Erst wenn Testing bzw. Abnahme, Erkenntnis-Dokumentation und die Anpassung der Folge-Tasks erledigt sind, wird der Task **ohne** das `RUN_`-Präfix nach `Roadmap/Archiv/` verschoben:

   ```
   Roadmap/Tasks/RUN_Task_01.md  →  Roadmap/Archiv/Task_01.md
   ```

Danach kann der nächste Task begonnen werden (Abschnitt 3). Liegt in `Roadmap/Tasks/` kein Task mehr, ist die Roadmap abgeschlossen: Führe die Gesamt-Suite aus (Abschnitt 5), setze den Status in der `Roadmap/README.md` entsprechend und melde das dem Nutzer samt Ergebnis der Gesamt-Suite.

## 8. Zusammenspiel mit dem restlichen Projekt

Die Root-`AGENTS.md` und `docs/` gelten zusätzlich (z. B. TDD, Umgebung, Code-Style). Bei Widerspruch zu diesem Regelwerk anhalten und beim Nutzer nachfragen.
