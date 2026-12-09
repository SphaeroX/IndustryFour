# Namenskonventionen und Best Practices

> Wann lesen: bei Benennung, Dateiorganisation, Commits und beim Anlegen neuer Komponenten.

## Namenskonventionen

- Dateien und Ordner: `kebab-case` (`standing-approval.ts`); React-Bausteine ebenfalls, der Baustein selbst heißt `PascalCase`.
- Typen, Klassen, React-Bausteine: `PascalCase`. Funktionen und Variablen: `camelCase`. Unveränderliche Konstanten auf Modulebene: `UPPER_SNAKE_CASE`.
- Tabellen und Spalten der Datenbank: `snake_case`. Jede Tabelle mit Firmendaten hat die Spalte `tenant_id`.
- Ereignisnamen (verbindlich seit Task_04): `<objekt>.<vorgang>` im Partizip, klein, Wörter mit Unterstrich (`tenant.created`, `actor.login_failed`, `order.shipped`); Muster `EVENT_NAME_PATTERN` in `packages/core`, Einzelheiten in `Roadmap/README.md`.
- Aktionsnamen: `<objekt>.<verb>` im Präsens (`tenant.create`, `actor.create`); die Aktion schreibt die passenden Ereignisse (`tenant.created`).
- Einzelrechte (seit Task_06): `<objekt>.<verb>` wie Aktionen (`actor.create`, `audit.read`, `permission.grant`); eine Aktion nennt genau eines. Neue Rechte stehen in `PERMISSIONS` (`packages/core/src/permissions/permissions.ts`) und bekommen einen Text `permission.<name>` in beiden Sprachdateien. Im Code wird nie nach Rollen oder Rollenbezeichnungen gefragt, nur nach Einzelrechten.
- Einzelrechte: Objekt und Handlung (`order.place`). Task_06 legt das Muster verbindlich fest.
- Textschlüssel der Oberfläche: Bereich und Bedeutung, mit Punkt (`tasks.accept.button`), nicht der deutsche Wortlaut. Fehlertexte zu Feldern: `<seite>.<feldname>.error.<code>` mit dem Feldnamen der Schnittstelle und dem Code aus `packages/core` (`signup.mailDomainLabel.error.taken`).
- API-Pfade: `/api/<objekt im Plural>` bzw. `/api/<objekt>/:id`; Felder in JSON `camelCase`, Fehlercodes `snake_case`.
- Tests: siehe [`testing.md`](testing.md), Abschnitt „Teststruktur“.
- Fachbegriffe: englische Entsprechungen laut `Roadmap/README.md`, Abschnitt „Begriffe“. Keine eigenen Synonyme einführen.

## Struktur und Organisation

- Neue Fachlogik gehört nach `packages/core`, gegliedert nach Fachbereich (zum Beispiel `approvals`, `ledger`, `simulation`), nicht nach technischer Art.
- Alles, was Datenbank, Netz oder Dateien berührt, gehört nach `apps/server`; dort ein Ordner je Fachbereich (`tenants/`, `auth/`, `actors/`, `org-units/`). Ereignis- und Aktionsnamen mit zwei Wörtern verbinden diese mit Unterstrich (`org_unit.create`, `org_unit.created`). Jede Aktion liegt als eigene Datei in `<bereich>/actions/` (`tenants/actions/create-tenant.ts`) und wird in `apps/server/src/actions/registry.ts` eingetragen; nur dort dürfen Fachdaten geschrieben werden (automatische Prüfung). Datenbankschema als nummerierte SQL-Datei in `apps/server/src/db/migrations/` (`0002_<thema>.sql`). Eine angewendete Migration wird nie geändert, nur durch eine neue ergänzt.
- Oberfläche: Seiten in `apps/web/src/pages/`, wiederverwendbare Bausteine in `apps/web/src/components/`, Serverzugriff nur über `apps/web/src/api/client.ts`.
- Werkzeuge für Entwicklung und Prüfung in `tools/`, Startskripte in `scripts/`.
- Ein Fachbereich gibt nach außen nur frei, was andere Bereiche brauchen (eine Eingangsdatei je Bereich). Andere Bereiche greifen nicht in dessen Innenleben.
- Verhalten, das sich je Firma oder Szenario unterscheidet, steht in Daten (Einstellungen, Szenario-Datei, Vorlagen), nicht im Code.
- Aufarbeitungen der Research-Tasks liegen unter `docs/research/Task_NN-<thema>.md`.

## Best Practices (projektspezifisch)

- **Neue Abhängigkeit:** erst Lizenz prüfen, dann Dokumentation lesen, dann installieren ([`architecture.md`](architecture.md), Abschnitt „Abhängigkeiten und Lizenzen“).
- **Geheimnisse** (Schlüssel, Zugangsdaten) kommen nur aus der Umgebung. Sie stehen nie im Code, in Tests, in Protokollen, in Ereignissen oder in einer Nachricht an ein Modell. Eingabefelder mit Geheimnissen tragen im Aktionsschema `sensitive: true`; der Katalog lehnt jedes Ereignis ab, das ihren Wert enthält.
- **Personenbezogenes im Ereignis** nur in `details` (nicht gehasht), in den gehashten Nutzdaten nur Kennungen und Codes.
- **Fehler an Nutzer** verraten nichts über fremde Firmen oder das Vorhandensein von Konten.
- **Protokollausgaben** enthalten keine Inhalte der Datenklassen „vertraulich“ und „streng vertraulich“.
- **Geld** immer als ganze Cent (`bigint` in der Datenbank, `number` als sichere Ganzzahl im Code) mit Währungscode; formatieren mit `formatMinorUnits`, Eingaben lesen mit `parseMoneyInput` (`packages/core/src/money/money.ts`). Nie Gleitkomma für Beträge.
- **Freigabepflicht einer Aktion** (seit Task_08) steht in ihrer Definition: `approval` (`possible` oder `for_agents`) mit `approvalClass`; geheime Felder brauchen `seal()`, Geldaktionen `spending()` (Betrag, Währung, Gegenpartei, Zweck für Dauerfreigaben). Keine Abkürzung, die eine freigabepflichtige Aktion ohne Freigabe ausführt, auch nicht in Tests oder Simulation.
- **Kosten der KI-Modelle** (seit Task_11) in Mikro-US-Dollar als ganze Zahl, Namen mit Endung `Micros` (`amountMicros`, `limitMicros`), Preise in `…MicrosPerMTok`; gerechnet mit `BigInt` in `packages/core/src/costs/costs.ts`, angezeigt mit `formatMicros`. Geldbeträge der Firma bleiben Cent (`amountMinor`).
- **KI-Modelle** (seit Task_09) nur über die Modell-Schicht (`app.models.call`); nirgends sonst ein Anbieter, eine Anbieter-Bibliothek, ein Schlüssel oder ein `fetch` im Server (`tests/unit/architecture/model-boundary.test.ts`). Jede Eingabe an ein Modell trägt ihre Datenklasse (`dataClass`); ohne Kennzeichnung gilt sie als vertraulich. Modellnamen sind Einstellungen der Firma, nie Code.
- **Annahmen** nicht stillschweigend treffen: im laufenden Roadmap-Task unter „Offene Fragen / Annahmen“ festhalten.

## Git

- Commit-Nachrichten: Conventional Commits auf Englisch (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`), Betreff im Imperativ.
- Es wird auf `main` gearbeitet. Ein Roadmap-Task endet mit mindestens einem Commit, der Code, Tests, Dokumentation und die verschobene Task-Datei enthält.
- Push nur auf Anweisung des Nutzers.

---
Pflege: Bei neuen Konventionen oder Komponenten diese Datei sofort aktualisieren.
