# Namenskonventionen und Best Practices

> Wann lesen: bei Benennung, Dateiorganisation, Commits und beim Anlegen neuer Komponenten.

## Namenskonventionen

- Dateien und Ordner: `kebab-case` (`standing-approval.ts`); React-Bausteine ebenfalls, der Baustein selbst heißt `PascalCase`.
- Typen, Klassen, React-Bausteine: `PascalCase`. Funktionen und Variablen: `camelCase`. Unveränderliche Konstanten auf Modulebene: `UPPER_SNAKE_CASE`.
- Tabellen und Spalten der Datenbank: `snake_case`. Jede Tabelle mit Firmendaten hat die Spalte `tenant_id`.
- Ereignisnamen: Objekt und Vorgang, klein, mit Punkt (`tenant.created`, `task.accepted`). Task_04 legt das Muster verbindlich fest.
- Einzelrechte: Objekt und Handlung (`order.place`). Task_06 legt das Muster verbindlich fest.
- Textschlüssel der Oberfläche: Bereich und Bedeutung, mit Punkt (`tasks.accept.button`), nicht der deutsche Wortlaut.
- Tests: siehe [`testing.md`](testing.md), Abschnitt „Teststruktur“.
- Fachbegriffe: englische Entsprechungen laut `Roadmap/README.md`, Abschnitt „Begriffe“. Keine eigenen Synonyme einführen.

## Struktur und Organisation

- Neue Fachlogik gehört nach `packages/core`, gegliedert nach Fachbereich (zum Beispiel `approvals`, `ledger`, `simulation`), nicht nach technischer Art.
- Alles, was Datenbank, Netz oder Dateien berührt, gehört nach `apps/server`.
- Ein Fachbereich gibt nach außen nur frei, was andere Bereiche brauchen (eine Eingangsdatei je Bereich). Andere Bereiche greifen nicht in dessen Innenleben.
- Verhalten, das sich je Firma oder Szenario unterscheidet, steht in Daten (Einstellungen, Szenario-Datei, Vorlagen), nicht im Code.
- Aufarbeitungen der Research-Tasks liegen unter `docs/research/Task_NN-<thema>.md`.

## Best Practices (projektspezifisch)

- **Neue Abhängigkeit:** erst Lizenz prüfen, dann Dokumentation lesen, dann installieren ([`architecture.md`](architecture.md), Abschnitt „Abhängigkeiten und Lizenzen“).
- **Geheimnisse** (Schlüssel, Zugangsdaten) kommen nur aus der Umgebung. Sie stehen nie im Code, in Tests, in Protokollen, in Ereignissen oder in einer Nachricht an ein Modell.
- **Fehler an Nutzer** verraten nichts über fremde Firmen oder das Vorhandensein von Konten.
- **Protokollausgaben** enthalten keine Inhalte der Datenklassen „vertraulich“ und „streng vertraulich“.
- **Annahmen** nicht stillschweigend treffen: im laufenden Roadmap-Task unter „Offene Fragen / Annahmen“ festhalten.

## Git

- Commit-Nachrichten: Conventional Commits auf Englisch (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`), Betreff im Imperativ.
- Es wird auf `main` gearbeitet. Ein Roadmap-Task endet mit mindestens einem Commit, der Code, Tests, Dokumentation und die verschobene Task-Datei enthält.
- Push nur auf Anweisung des Nutzers.

---
Pflege: Bei neuen Konventionen oder Komponenten diese Datei sofort aktualisieren.
