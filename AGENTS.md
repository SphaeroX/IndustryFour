# IndustryFour

Quelloffene Web-Plattform für Fertigungsbetriebe, in der Menschen und KI-Agenten im selben Organigramm arbeiten; Version 1 umfasst Plattformkern, Agentenkern und einen Simulationsmodus. TypeScript durchgängig: React mit Vite, Fastify, PostgreSQL. Fachliche Grundlage ist `docs/Konzept.md`.

## Oberste Regeln

1. **Test-Driven Development ist Pflicht.** Immer zuerst einen fehlschlagenden Test mit Vitest (Abläufe im Browser: Playwright) schreiben, dann den minimalen Code, dann refaktorieren (Red, Green, Refactor). Kein Produktivcode ohne vorher fehlschlagenden Test. Bugfixes beginnen mit einem Test, der den Fehler reproduziert.
   - Bestehende Tests nie ändern, löschen oder abschwächen, um Grün zu erreichen. Schlägt ein Test fehl, wird die Implementierung korrigiert. Ist der Test selbst falsch, begründen und Freigabe einholen.
   - Reparaturbudget: höchstens 3 Versuche pro fehlschlagendem Test, danach anhalten und berichten (welche Tests, was versucht, Vermutung zur Ursache).
   - **Zwei Teststufen.** Nach einer Aufgabe bzw. einem Task nur die Tests ausführen, die zu dieser Änderung gehören (gezielter Befehl, siehe `docs/testing.md`), nie die komplette Suite – auch nicht vor dem Archivieren eines Tasks. Die **Gesamt-Suite** läuft nur vor `git push`, vor einem Merge in `main`, vor einem Release und am Ende der Roadmap; der `pre-push`-Hook (`.githooks/pre-push`) erzwingt das. Ist sie rot, wird nicht gepusht, sondern die Regression zuerst behoben.
   - Tests liegen ausschließlich in `tests/` im Hauptverzeichnis und sprechen nie einen echten Modellanbieter an.
2. **Dokumentation aktuell halten.** Ändert sich Tech-Stack, Architektur, Konventionen, Code-Style oder Testing, aktualisiere sofort im selben Arbeitsschritt die passende Datei in `docs/`. Eine Aufgabe ist erst erledigt, wenn `docs/` stimmt.
3. **Nur `npm`, nur aus dem Hauptverzeichnis.** Kein anderer Paketmanager, keine globalen Installationen. Node.js ab Version 26 (`engines` in `package.json`). Das Lockfile wird eingecheckt.
4. **Komplexe Aufgaben laufen über die Roadmap.** Prüfe vor jeder neuen Aufgabe, wie groß sie ist.
   - **Komplex** (neues Feature, Änderung über mehrere Module oder viele Dateien, Architektur- oder Schnittstellenänderung, mehrere Arbeitsschritte, unklare Anforderungen): Nicht direkt umsetzen. Zuerst einen Task in `Roadmap/Tasks/` anlegen, nach den Regeln in `Roadmap/AGENTS.md`, und erst dann abarbeiten.
   - **Einfach** (Bugfix an einer Stelle, kleine Anpassung in wenigen Dateien, Tippfehler, Konfigurationsdetail, Doku-Korrektur): Direkt umsetzen, ohne Task. TDD und Doku-Pflege gelten trotzdem.
   - Im Zweifel kurz beim Nutzer nachfragen, ob ein Task angelegt werden soll.

## Roadmap

Die Arbeit an Roadmap-Tasks richtet sich nach [Roadmap/AGENTS.md](Roadmap/AGENTS.md). Die aktuellen Task-Dateien liegen in `Roadmap/Tasks/`; der nächste Task ist immer der mit der kleinsten Nummer. Vor jedem Task `Roadmap/README.md` lesen: Dort stehen die Grundregeln, die für jeden Task gelten (Mandantentrennung, Ereignisse, Uhr, Rechte, Geld, Modell-Schicht).

## Befehle

```bash
npm install                 # Abhängigkeiten installieren
npx vitest run tests/unit/<bereich>/<thema>.test.ts   # Task-Tests: eine Datei (nach jeder Aufgabe)
npx vitest run tests/unit/<bereich>/<thema>.test.ts -t "<Name des Tests>"   # Task-Tests: ein einzelner Test
npm test                    # Gesamt-Suite: alle Vitest-Tests (nur vor Push/Merge/Release)
npm run db:up               # PostgreSQL starten (Docker Desktop muss laufen)
npm run test:integration    # Tests mit Datenbank
npm run test:e2e            # Gesamt-Suite: Abläufe im Browser (einmalig vorher: npx playwright install chromium); gezielt: npx playwright test tests/e2e/<ablauf>.spec.ts
npm run typecheck           # Typprüfung
npm run lint                # ESLint
npm run format              # Prettier
```

## Dokumentation (bei Bedarf laden)

Lies nur die Dateien, die für deine aktuelle Aufgabe relevant sind:

- [docs/Konzept.md](docs/Konzept.md) – Lies den genannten Abschnitt, wenn ein Task darauf verweist oder eine fachliche Frage offen ist. Vollständiges Konzept; lang, deshalb gezielt lesen.
- [docs/architecture.md](docs/architecture.md) – Lies das vor Strukturänderungen, neuen Komponenten oder Abhängigkeiten. Tech-Stack, Architektur, Lizenzregeln.
- [docs/testing.md](docs/testing.md) – Lies das, bevor du Tests schreibst oder die Test-Konfiguration änderst. Testing-Strategie, Vitest und Playwright.
- [docs/code-style.md](docs/code-style.md) – Lies das vor dem Schreiben oder Formatieren von Code. Styling und Formatierung.
- [docs/conventions.md](docs/conventions.md) – Lies das bei Benennung, Dateiorganisation oder Commits. Namenskonventionen und Best Practices.
- [docs/project-brief.md](docs/project-brief.md) – Lies das, wenn Ziel, Umfang oder Nicht-Ziele des Projekts unklar sind.
- `docs/design.md` – Lies das, bevor du an der Oberfläche arbeitest (entsteht mit der Design-Abnahme in den Design-Tasks).
- `docs/research/` – Lies die Aufarbeitung eines Tasks, bevor du dessen Fachlogik änderst (entsteht in den Research-Tasks).
- [Roadmap/AGENTS.md](Roadmap/AGENTS.md) – Lies das, bevor du einen Task anlegst oder abarbeitest. Task-System und Workflow.

## Grenzen

- **Keine neue Abhängigkeit ohne Lizenzprüfung.** Frei erlaubt sind nur MIT, BSD, Apache 2.0 und ISC; alles andere erst nach Rückfrage beim Nutzer (`docs/architecture.md`). Kein fremder Code, keine fremden Namen oder Logos ins Projekt kopieren.
- **Kein Aufruf eines Modellanbieters außerhalb der Modell-Schicht**, und kein Lauf mit echten Modellen ohne Absprache mit dem Nutzer: Er kostet echtes Geld.
- **Keine Geheimnisse einchecken.** Schlüssel und Zugangsdaten kommen nur aus `.env`; `.env.example` enthält nur Werte für die lokale Entwicklung.
- **Die Regeln in `Roadmap/AGENTS.md` und die festen Blöcke der Task-Dateien nicht umformulieren.**
- **Geld und Personal entscheidet im Produkt immer ein Mensch.** Keine Abkürzung einbauen, die eine freigabepflichtige Aktion ohne Freigabe ausführt, auch nicht für Tests oder die Simulation.
- **Push nur auf Anweisung des Nutzers.**
