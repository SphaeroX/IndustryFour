# Testing-Strategie

> Wann lesen: bevor du Tests schreibst oder die Test-Konfiguration änderst.

## Testing-Suite

- **Vitest** für Fachlogik, Server und Bausteine der Oberfläche. Standard für TypeScript, schneller Einzellauf, passt zu Vite.
- **Playwright** für Abläufe im Browser und den Bildvergleich mit dem abgenommenen Design, am Schreibtisch und im Handy-Format.

Alle Tests liegen in `tests/` im Hauptverzeichnis. Das ist verbindlich (Roadmap-Regelwerk) und in `vitest.config.ts` und `playwright.config.ts` so eingestellt.

## TDD-Ablauf (verbindlich)

1. Red: Test schreiben, ausführen, Fehlschlag prüfen.
2. Green: minimalen Code schreiben, bis der Test besteht.
3. Refactor: aufräumen, Tests bleiben grün.

## Befehle

```bash
# Vitest: alle Tests / nur ein Bereich
npm test
npm run test:unit
npm run test:integration

# Vitest: eine Datei / ein einzelner Test
npx vitest run tests/unit/<bereich>/<thema>.test.ts
npx vitest run tests/unit/<bereich>/<thema>.test.ts -t "<Name des Tests>"

# Vitest: laufend beim Speichern
npm run test:watch

# Tests mit Datenbank: vorher die Datenbank starten (Docker Desktop muss laufen)
npm run db:up
npm run test:integration

# Playwright: einmalig den Browser laden, dann alle / eine Datei / nur ein Format
npx playwright install chromium
npm run test:e2e
npx playwright test tests/e2e/<ablauf>.spec.ts
npx playwright test --project desktop
```

Solange noch kein Test existiert, melden beide Werkzeuge „keine Tests gefunden“ und enden mit Fehlercode. Das ist bis zum ersten Test richtig so; es wird kein Platzhalter-Test angelegt.

## Welche Tests wann ausführen

| Änderung in | Ausführen |
|---|---|
| `packages/core` | `npm run test:unit`, gezielt die Datei des geänderten Bereichs zuerst |
| `apps/server` | zugehörige Dateien in `tests/integration`, dazu betroffene in `tests/unit` |
| `apps/web` | zugehörige Dateien in `tests/e2e`, dazu betroffene in `tests/unit` |
| gemeinsam genutzter Code, Konfiguration, Abhängigkeiten | alles: `npm test` und `npm run test:e2e` |

Vor dem Archivieren eines Roadmap-Tasks läuft immer alles.

## Fertig-Kriterien

Eine Aufgabe ist fertig, wenn mechanisch prüfbar gilt:

1. Die Tests des betroffenen Bereichs laufen grün (Befehle oben).
2. `npm run typecheck`, `npm run lint` und `npm run format:check` enden ohne Fehler.
3. Kein bestehender Test wurde geändert, gelöscht oder abgeschwächt (außer ausdrücklich beauftragt).

## Harte Regeln

- Bei fehlschlagendem Test wird die Implementierung korrigiert, nicht der Test.
- Höchstens 3 Reparaturversuche pro fehlschlagendem Test; danach anhalten und berichten.
- Muss ein bestehender Test geändert werden: Grund nennen und Freigabe abwarten.
- **Kein Test spricht einen echten Modellanbieter an.** Alle Tests laufen gegen das Testmodell (ab Task_09) und brauchen weder Netz noch Schlüssel.
- **Jeder Task mit neuen Daten bringt einen Test zur Mandantentrennung mit:** Eine zweite Firma versucht den Zugriff und scheitert.
- **Jede automatische Prüfung braucht eine Gegenprobe:** einen Test, der zeigt, dass sie bei einem Verstoß wirklich anschlägt.
- Bildvergleiche werden nur neu aufgenommen (`npx playwright test --update-snapshots`), wenn das Design geändert und vom Nutzer abgenommen wurde.

## Teststruktur

| Ordner | Inhalt | Dateiname |
|---|---|---|
| `tests/unit/<bereich>/` | Fachlogik ohne Datenbank und Netz; Testorakel aus den Research-Aufarbeitungen | `<thema>.test.ts` |
| `tests/integration/<bereich>/` | Server mit echter PostgreSQL-Datenbank | `<thema>.test.ts` |
| `tests/e2e/` | Abläufe im Browser, Bildvergleiche | `<ablauf>.spec.ts` |
| `tests/fixtures/` | Testdaten (Szenarien, Handrechnungen, vorgegebene Modellantworten) | sprechend benannt |

- Testnamen sind englisch und beschreiben das erwartete Verhalten.
- Tests mit Datenbank räumen hinter sich auf oder arbeiten in einer eigenen Firma je Test, damit sie in beliebiger Reihenfolge laufen.
- Simulationstests verwenden einen festen Startwert und die Uhr-Schnittstelle, nie Systemzeit oder Systemzufall.
- Eigenschaftstests (zum Beispiel „höherer Preis führt nie zu mehr Nachfrage“) sind ab Task_20 vorgesehen. Eine Bibliothek dafür ist noch nicht installiert; Auswahl mit Lizenzprüfung im betreffenden Task.

---
Pflege: Bei Änderungen an Testing-Suite oder -Strategie diese Datei sofort aktualisieren.
