# Tech-Stack und Architektur

> Wann lesen: vor Strukturänderungen, neuen Komponenten, neuen Abhängigkeiten.

Fachliche Grundlage ist [`Konzept.md`](Konzept.md). Die Grundregeln, die für jeden Task gelten (Mandantentrennung, Ereignisse, Uhr, Rechte, Geld, Modell-Schicht), stehen in [`../Roadmap/README.md`](../Roadmap/README.md) und werden hier nicht wiederholt.

## Tech-Stack

| Bereich | Wahl | Stand |
|---|---|---|
| Sprache | TypeScript, strenge Typprüfung (`tsconfig.json`, Web: `apps/web/tsconfig.json`) | installiert |
| Laufzeit | Node.js ab Version 26 (`engines` in `package.json`); führt `.ts` direkt aus (Type Stripping), kein Build-Schritt für Server und Skripte | installiert |
| Paketverwaltung | npm mit Workspaces (`apps/*`, `packages/*`) | eingerichtet |
| Oberfläche | React 19 mit Vite 8, Router `react-router` (MIT), Symbole `lucide-react` (ISC) | Task_03 |
| Server | Fastify 5 mit `@fastify/cookie` | Task_03 |
| Datenbank | PostgreSQL 19 in Docker (`compose.yaml`) | Task_03 |
| Datenbankzugriff | Drizzle ORM (Apache 2.0) mit `pg` (MIT); Migrationen als SQL-Dateien mit eigenem Ausführer | Task_03 |
| Passwort-Hash | Argon2id über `@node-rs/argon2` (MIT) | Task_03 |
| Tests | Vitest, Playwright | installiert, siehe [`testing.md`](testing.md) |
| Prüfwerkzeuge | ESLint mit typescript-eslint, Prettier, `tsc`, Lizenzprüfung, Farbprüfung | siehe [`code-style.md`](code-style.md) |

Genaue Versionen stehen in `package.json` und `package-lock.json`.

**TypeScript bleibt vorerst auf 6.0.** typescript-eslint 8.74 lässt nur TypeScript unter 6.1 zu. Ein Wechsel auf TypeScript 7 ist erst sinnvoll, wenn typescript-eslint es unterstützt.

## Architektur

Ein Repository, ein auslieferbares System (modularer Monolith), drei Workspaces:

| Workspace | Inhalt | Darf abhängen von |
|---|---|---|
| `packages/core` | Fachlogik: Akteure, Rechte, Aufgaben, Freigaben, Budgets, Hauptbuch, Simulation | nichts außer der Sprache selbst |
| `apps/server` | Schnittstelle nach außen, Datenbank, Agenten-Laufzeit, Modell-Schicht, Anbindungen | `packages/core` |
| `apps/web` | Oberfläche im Browser | Schnittstelle des Servers, gemeinsame Typen aus `packages/core` |

Workspaces werden direkt als TypeScript-Quelltext eingebunden (`exports` zeigt auf `src/index.ts`); relative Importe tragen die Endung `.ts`, damit Node sie ohne Build ausführt.

Weitere Ordner außerhalb der Workspaces: `tools/` (Lizenzprüfung, Abgleich mit dem Design, Farbprüfung, Prüfprogramm der Hash-Kette), `scripts/` (Startskripte für Entwicklung und Browser-Tests).

### Aufbau Server (`apps/server/src`)

| Ort | Inhalt |
|---|---|
| `app.ts` | `buildApp()`: Fastify mit allen Routen, zentraler Anmeldeprüfung und `routeCatalog` (Liste aller Routen für den Test auf ungeschützte Schnittstellen) |
| `main.ts` | Start des Servers (`npm run start:server`, Teil von `npm run dev`) |
| `db/migrations/*.sql` | Datenbankschema, nach Dateinamen geordnet; maßgeblich für Tabellen, Zeilenschutz, Trigger und Funktionen |
| `db/schema.ts` | TypeScript-Sicht von Drizzle auf dieselben Tabellen (von Hand im Gleichschritt halten) |
| `db/database.ts` | Verbindung als Anwendungsrolle, `withTenant()` (einziger Zugang zu Firmendaten) |
| `db/migrate.ts` | Migrationen anwenden (`npm run db:migrate`), Anwendungsrolle anlegen, Testdatenbanken neu anlegen |
| `clock/system-clock.ts` | `systemClock`: die einzige Stelle, die die Systemzeit liest (ESLint-Regel `clockBoundary`) |
| `events/` | `event-store.ts` mit `appendEvent()` (einzige Schreibfunktion für Ereignisse), `event-hash.ts` (Hash-Regel), `event-repository.ts` (Prüfpfad lesen) |
| `actions/` | `catalog.ts` (Aktionskatalog: registrieren, beschreiben, ausführen), `registry.ts` (`buildActionCatalog()`: alle Aktionen der Anwendung) |
| `<bereich>/actions/*.ts` | je Datei eine Aktion, z. B. `tenants/actions/create-tenant.ts` (`tenant.create`), `actors/actions/create-actor.ts` (`actor.create`), `move-actor.ts` (`actor.move`), `deactivate-actor.ts` (`actor.deactivate`), `org-units/actions/create-org-unit.ts` (`org_unit.create`) |
| `actions/provisional-authorizer.ts` | `masterUserOnly`: vorläufige Rechteprüfung bis Task_06 |
| `auth/`, `tenants/`, `actors/`, `org-units/` | Anmeldung und Sitzungen, Firma anlegen (`sign-up.ts`), Akteure, Organisationseinheiten und Firma lesen |

### Schnittstelle zwischen Oberfläche und Server

- HTTP mit JSON unter `/api`. Gemeinsame Typen (`SessionView`, `ActorView`, `TenantView`, `EventView`, `EventDetailView`, `EventPage`, `ApiError`) und die Eingabeschemas (`createTenantInputSchema`, `loginInputSchema`, `parseEventQuery`) liegen in `packages/core`; Oberfläche und Server prüfen mit derselben Funktion.
- Fehler: `{ error: <code> }`, bei Eingabefehlern (422) zusätzlich `fields: { <feld>: <code> }` mit den Codes `required`, `too_short`, `too_long`, `invalid_format`, `not_selectable`, `taken` und seit Task_05 `not_found`, `inactive`, `creates_cycle`, `top_fixed` (Regelverstöße im Organigramm). Die Oberfläche übersetzt Codes über Textschlüssel; der Server liefert nie Text für Nutzer.
- Jede Route ist geschützt, außer sie trägt `config: { public: true }` (bisher nur `GET /api/health`, `POST /api/session`, `POST /api/tenants`). Ein Integrationstest zählt alle Routen auf.
- Routen bisher: `POST /api/tenants` (Firma mit Master-User anlegen über die Aktion `tenant.create`, meldet an), `POST/GET/DELETE /api/session` (anmelden, Sitzung lesen, abmelden), `GET /api/tenant`, `GET /api/actors`, `GET /api/actors/:id`, `GET /api/events` (Prüfpfad: Filter `from`, `to`, `actor` (Kennung oder `system`), `subjectType`, `subjectId`, `name`, Blättern mit `cursor` und `limit` bis 200), `GET /api/events/:id` (Einzelheiten mit Nutzdaten, Hash und auslösendem Ereignis). Eine fremde oder unbekannte Kennung ergibt beide `404 not_found`; den Prüfpfad liest bis Task_06 nur der Master-User, sonst `403 forbidden`.
- Seit Task_05: `GET /api/org-chart?root=<id>&depth=<1..10>` (Baum der aktiven Akteure ab der Spitze oder ab `root`, Standardtiefe 3; Knoten mit `childCount` und `children: null`, wenn unterhalb der Tiefe; dazu alle Organisationseinheiten und `permissions` aus der Rechteprüfung des Katalogs), `POST /api/actors` (201, Aktion `actor.create`), `POST /api/actors/:id/move` (`actor.move`), `POST /api/actors/:id/deactivate` (`actor.deactivate`), `POST /api/org-units` (201, `org_unit.create`). Abgelehnte Rechte ergeben `403 forbidden`, Regelverstöße `422` mit `fields`.

### Mandantentrennung, Anmeldung und Sitzungen (Task_03)

- **Zeilenschutz ist eingeschaltet** (Row Level Security auf allen Firmentabellen, Richtlinie `tenant_isolation`). Die Anwendung verbindet sich als Rolle `industryfour_app` (`APP_DATABASE_URL`, ohne `BYPASSRLS`, nicht Eigentümer der Tabellen). Migrationen laufen als Eigentümerrolle (`DATABASE_URL`).
- `withTenant(db, tenantId, fn)` öffnet eine Transaktion und setzt `app.tenant_id`; die Datenbank liefert dann nur Zeilen dieser Firma, ohne gesetzte Firma gar keine. Zusätzlich filtern die Abfragen im Code nach `tenant_id` (erste Sicherung). Routen erhalten die Firma nur aus der Sitzung (`inTenant(db, request, fn)`), nie aus der Anfrage.
- Zwei eng begrenzte Funktionen mit Eigentümerrechten (`security definer`) gibt es für die Schritte, bevor die Firma bekannt ist: `auth_find_login(email)` und `auth_find_session(token_hash, now)` (seit Task_04 mit der Zeit der Uhr statt `now()` der Datenbank). Jede weitere solche Funktion ist eine Sicherheitsentscheidung und gehört in diese Datei.
- Fremdschlüssel innerhalb einer Firma sind zusammengesetzt (`tenant_id`, `id`), damit kein Datensatz auf einen anderen Mandanten zeigen kann.
- Die Betriebsart ist per Trigger unveränderlich; `live` existiert im Schema, ist aber nicht wählbar (`SELECTABLE_OPERATING_MODES` in `packages/core`).
- Passwörter: Argon2id mit den Standardwerten der Bibliothek (19 MiB, 2 Durchläufe), Parameter stehen im Hash. Unbekannte Adresse und falsches Passwort ergeben dieselbe Antwort und etwa dieselbe Laufzeit (Prüfung gegen einen Platzhalter-Hash).
- Sitzungen: 32 Zufallsbytes als Cookie `i4_session` (`HttpOnly`, `SameSite=Lax`, `Secure` bei `NODE_ENV=production`), in der Datenbank nur der SHA-256-Wert; feste Laufzeit 12 Stunden, gerechnet mit der Uhr der Anwendung (seit Task_04; die Sitzung läuft immer auf der echten Uhr, nie auf der Simulationszeit). Abmelden löscht die Sitzung. Schutz gegen fremde Seiten: `SameSite=Lax` und JSON-Pflicht für Schreibzugriffe.
- Die Mail-Domain einer Simulationsfirma ist `<bezeichnung>.sim` und systemweit eindeutig; daraus ergibt sich die systemweit eindeutige Anmeldeadresse `<name>@<bezeichnung>.sim`.

### Oberfläche (`apps/web/src`)

- Gestaltung kommt ausschließlich aus `styles/tokens.css`, `styles/components.css` und `styles/layout.css`. Diese drei Dateien werden mit `npm run design:sync` aus `docs/design/screens/screens.css` erzeugt und nie von Hand geändert; ein Test schlägt fehl, wenn sie veraltet sind. Nur `tokens.css` darf Farbwerte enthalten (automatische Prüfung).
- Schrift Inter 4.1 liegt als `public/fonts/inter/InterVariable.woff2` mit `LICENSE.txt` im Projekt (Quelle: github.com/rsms/inter, Release v4.1).
- Texte über `useI18n().t(key)`; Sprachdateien `i18n/messages.de.ts` und `messages.en.ts`. Sprache und Farbschema werden im Browser gespeichert (`i4-language`, `i4-theme`), sonst Browsersprache bzw. Systemeinstellung.
- Kein Zustands-Paket: Sitzung als React-Kontext (`session/session.tsx`), Serverzugriffe nur über `api/client.ts`.
- Organigramm (`pages/organization-page.tsx`, Routen `/organization` und `/organization/:actorId`): lädt Baum und Akteursliste, zeigt nur die Schaltflächen, die `permissions` erlaubt; ein eingeklappter Zweig ohne geladene Kinder lädt mit `?root=<id>` nach. Reine Hilfen (Zusammenfassung, Zweig ersetzen) in `lib/org-chart.ts`. Budget, Arbeitsstatus und Not-Aus der Agenten kommen mit Task_09 ff. dazu.
- Prüfpfad (`pages/audit-trail-page.tsx`, Routen `/audit-trail` und `/audit-trail/:eventId`): Filter stehen in der Adresszeile, das gewählte Ereignis im Pfad. Sätze, Beschriftungen und die Umrechnung der Filter in die Abfrage liegen als reine Funktionen in `lib/event-text.ts` (mit Vitest geprüft). Jeder neue Ereignisname braucht dort einen Eintrag in `EVENT_NAMES` und Texte `event.text.<name>` und `event.kind.<name>`; jede neue Aktion einen Text `action.<name>`.

### Ereignisprotokoll, Aktionskatalog und Uhr (Task_04)

- **Uhr:** `Clock` (`now(): Date`) in `packages/core`; `systemClock` im Server ist die einzige Stelle, die die Systemzeit liest. Tests nutzen `manualClock()` oder `fixedClock()`. ESLint (`clockBoundary`) verbietet `Date.now()` und `new Date()` ohne Argument in `apps/`, `packages/` und `tools/`; Spalten haben keinen Standardwert `now()` mehr, jeder Zeitstempel kommt aus der Uhr.
- **Ereignistabelle `events`:** Schlüssel (`tenant_id`, `seq`), `seq` lückenlos je Firma. Felder: Name, Urheber (`actor_kind` human/agent/system, `actor_id`), Objekt (`subject_type`, `subject_id`), `caused_by` (auslösendes Ereignis derselben Firma), `data_class` (public, internal, confidential, strictly_confidential; Standard `confidential`), `payload` (gehasht), `details` (nicht gehasht, für Personenbezogenes), `occurred_at` (echte Zeit), `simulated_at` (Simulationszeit, bis Task_17 leer), `prev_hash`, `hash`. Indizes auf Firma und Zeit, Urheber, Objekt und Name.
- **Nur anfügen, in der Datenbank erzwungen:** Die Anwendungsrolle hat nur `select` und `insert`; Trigger lehnen `update`, `delete` und `truncate` für alle Rollen ab. Zeilenschutz wie bei allen Firmentabellen.
- **Eine Schreibfunktion:** `appendEvent(scope, clock, event)` in `events/event-store.ts` läuft in der Transaktion der auslösenden Änderung, sperrt die Kette der Firma (`pg_advisory_xact_lock`), liest den Vorgänger und schreibt Nummer und Hash. Nutzdaten dürfen nur Verweise und Codes enthalten (keine Namen, Adressen, freien Texte; keine Schlüssel wie `password`, `token`, `session`); Personenbezogenes gehört in `details`.
- **Hash-Regel `i4-event-v1`:** SHA-256 über JSON mit sortierten Schlüsseln aus Version, Firma, Nummer (als Text), Kennung, Name, Urheberart, Urheber, Objektart, Objekt, Anlass, Datenklasse, Nutzdaten, `occurred_at` und `simulated_at` (ISO 8601 mit Millisekunden, UTC) und Vorgänger-Hash. Startwert des ersten Ereignisses: 64 Nullen. Einzelheiten und Begründung in `Roadmap/README.md`.
- **Prüfprogramm:** `npm run audit:verify [-- --tenant <id>] [-- --database-url <url>]` liest als Eigentümerrolle (`DATABASE_URL`) in einer Momentaufnahme, rechnet die Kette jeder Firma mit eigener Umsetzung der Hash-Regel nach (`tools/audit/`, darf per ESLint-Regel `auditBoundary` keinen Code aus `apps/` oder `packages/` verwenden) und meldet je Firma die erste Bruchstelle (Nummer, Ereignis, erwarteter und gefundener Hash). Rückgabe 0 = alle Ketten in Ordnung, 1 = Bruch, 2 = Prüfung nicht möglich. Grenze: Ein gelöschtes letztes Ereignis fällt ohne externe Verankerung nicht auf.
- **Aktionskatalog (`actions/catalog.ts`):** Eine Aktion hat Name (Muster wie Ereignisse, Verb im Präsens: `tenant.create`), Beschreibung, Eingabeschema, benötigtes Einzelrecht (`permission`, bis Task_06 Platzhalter), die Ereignisse, die sie schreiben darf, Wirkung (`read`, `write`, `irreversible`), Außenwirkung (`external`) und Freigabe (`none`, `possible`). Ausführen: Eingabe prüfen (`invalid`), Rechteprüfung über den Einhängepunkt `authorize` (`denied`), Freigabe-Einhängepunkt (`approval_required`; bis Task_08 hält jede Aktion mit `approval: 'possible'` hier an), dann Handler und Ereignisse in derselben Transaktion. Schreibt eine Aktion kein Ereignis, wird alles zurückgerollt (`ActionWithoutEventError`). Jedes Ereignis trägt `action: <name>` in den Nutzdaten; Folgeereignisse derselben Aktion hängen über `caused_by` am ersten. Werte von Feldern mit `sensitive: true` dürfen in keinem Ereignis stehen (Prüfung beim Schreiben). `describe()` liefert je Aktion das JSON-Schema der Eingabe (sensible Felder `writeOnly`) für Task_12.
- **Einziger Schreibweg, automatisch geprüft:** `tests/unit/architecture/write-paths.test.ts` sucht alle schreibenden Zugriffe (Drizzle `insert/update/delete` auf eine Tabelle und SQL-Text) in `apps/server/src`. Erlaubt sind Fachdaten nur in `<bereich>/actions/*.ts`, Ereignisse nur in `events/event-store.ts` und Sitzungen in `auth/sessions.ts` (technischer Zustand, keine Fachdaten). Anmelden, Abmelden und fehlgeschlagene Anmeldung schreiben Ereignisse direkt über `appendEvent()`, sind aber keine Aktionen (sie ändern keine Fachdaten).
- **Master-User:** `tenants.master_actor_id` zeigt auf den Gründer; bis Task_06 ist das die Rechteprüfung für den Prüfpfad (`isMasterUser()`).

### Akteure und Organigramm (Task_05)

- **Ein Datentyp für Mensch und Agent:** Tabelle `actors` mit `kind`, `supervisor_id` (genau ein Vorgesetzter, nur die Spitze hat keinen), `org_unit_id` (optional; leer heißt „Firma als Ganzes“), `status` (`active`, `deactivated`), `deactivated_at` und `created_seq` (Reihenfolge der Geschwister im Baum, unabhängig von der Uhr). Jeder Akteur ist eine Stelle im Organigramm; eine eigene Tabelle für Stellen gibt es nicht. Migration `0003_org_chart.sql`.
- **Organisationseinheiten:** Tabelle `org_units` (`name` je Firma eindeutig ohne Groß-/Kleinschreibung, `parent_id` für den eigenen Baum), Zeilenschutz wie alle Firmentabellen.
- **In der Datenbank erzwungen:** Adresse, Art und Firma eines Akteurs sind unveränderlich (Trigger `actors_keep_identity`; eine Adresse wird darum nie neu vergeben, auch nicht nach Deaktivierung); Zugangsdaten nur für Menschen (Trigger `credentials_only_for_humans`); `auth_find_login` liefert nur aktive Menschen, `auth_find_session` beendet Sitzungen deaktivierter Akteure.
- **Regeln im Fachkern** (`packages/core/src/actors/org-chart.ts`, reine Funktionen): Vorgesetzter muss existieren und aktiv sein; kein Kreis (`creates_cycle`); die Spitze ist der Master-User, ein Mensch, und bleibt fest (`top_fixed`: weder verschieben noch deaktivieren, nur ihren Bereich ändern). Deaktivieren hängt die Untergebenen an den Vorgesetzten des Deaktivierten (je Untergebenem ein Ereignis `actor.moved` mit `reason: 'supervisor_deactivated'`). `buildOrgTree()` baut den Baum bis zu einer Tiefe.
- **Adressen** (`packages/core/src/actors/address.ts`): aus dem Namen gebildet (Umlaute ausgeschrieben, Akzente entfernt, Wörter mit Punkt verbunden), bei Gleichheit mit Zähler `.2`, `.3`; optional ein eigener Anmeldename.
- **Regelverstöße im Handler:** Ein Handler wirft `InvalidInputError(fields)`; der Katalog führt jeden Handler in einem Savepoint aus, rollt ihn zurück und meldet `invalid` mit Feldcodes, wie bei Fehlern im Eingabeschema.
- **Rechteprüfung:** `Authorizer = (request, { scope })`: Der zweite Parameter gibt Datenbankzugriff in der Firma. Standard bis Task_06 ist `masterUserOnly` (erlaubt `tenant.create` und alles für den Master-User, sonst `denied` mit `master_user_only`). `catalog.check(scope, invocation, name)` fragt die Rechteprüfung ohne Ausführung (Eingabe `null`), z. B. für die Schaltflächen der Oberfläche.

Regeln, die aus dem Konzept folgen:

- **Der Fachkern kennt keine Außenwelt.** `packages/core` enthält keinen Zugriff auf Datenbank, Netz, Dateien, Systemzeit oder Systemzufall. Zeit und Zufall kommen über Schnittstellen herein. Nur so läuft derselbe Kern im Echtbetrieb und in der Simulation, und nur so sind Läufe wiederholbar.
- **Außenwelt als austauschbare Anbindung.** Bank, Nachrichten, Lieferanten, Maschinen, Markt und die Modell-Schicht sind Schnittstellen im Kern mit Umsetzungen im Server. Eine Simulationsfirma kann nur simulierte Umsetzungen laden.
- **Grenzen werden automatisch geprüft.** Verbotene Importe je Ordner stehen als ESLint-Regeln in `eslint.config.mjs`. Jeder Task, der eine Grenze einführt, trägt die Regel dort ein und belegt sie mit einer Gegenprobe.
- **Die Oberfläche spricht nur mit der Schnittstelle des Servers**, nie direkt mit der Datenbank oder einem Modellanbieter.
- **Ein Schreibweg: der Aktionskatalog.** Fachliche Änderungen laufen nur über benannte Aktionen mit festem Eingabeschema, Rechteprüfung und Ereignis im selben Datenbankschritt (Grundregel 15 in [`../Roadmap/README.md`](../Roadmap/README.md), seit Task_04, Einzelheiten oben). Oberfläche und Agenten-Werkzeuge rufen dieselben Aktionen auf.
- **Mandantentrennung zweifach:** im Anwendungscode und zusätzlich durch den Zeilenschutz von PostgreSQL (Row Level Security). Seit Task_03 eingeschaltet (Einzelheiten unten); Task_06 prüft ihn erneut.

## Umgebung

- **Anwendung starten:** `npm run db:up`, einmalig `.env` aus `.env.example` anlegen, dann `npm run dev`. Das wendet die Migrationen an und startet den Server (Port 3000, startet bei Änderungen neu) und die Oberfläche (http://127.0.0.1:5173, leitet `/api` an den Server weiter). Beenden mit Strg+C.
- Ausschließlich `npm` verwenden, keinen anderen Paketmanager. Abhängigkeiten immer mit `npm install` aus dem Hauptverzeichnis; das Lockfile wird eingecheckt.
- Die Datenbank läuft lokal in Docker: `npm run db:up` startet sie, `npm run db:down` stoppt sie. Docker Desktop muss dafür laufen.
- Lokale Einstellungen stehen in `.env` (Vorlage: `.env.example`). `.env` wird nie eingecheckt.

## Abhängigkeiten und Lizenzen

Verbindlich ist [`Konzept.md`](Konzept.md), Abschnitt 13. Kurzfassung für die tägliche Arbeit:

- Vor jeder neuen Abhängigkeit Lizenz prüfen (`npm view <paket> license`) und die aktuelle Dokumentation lesen.
- Frei erlaubt: MIT, BSD, Apache 2.0, ISC. Alles andere nur nach Rückfrage beim Nutzer; ohne Lizenz oder mit Nutzungsbeschränkung gar nicht.
- Ausnahme für Schriften: Schriften dürfen zusätzlich unter SIL OFL 1.1 stehen (entschieden am 08.12.2026 in Vertretung des Nutzers; der Nutzer wird im Abschlussbericht informiert). Die Ausnahme gilt nur für Schriftdateien, nicht für Code; der Lizenztext liegt neben der Schriftdatei. Betrifft derzeit Inter (`docs/design.md`).
- Kleine und mittlere Funktionen selbst bauen statt eine Abhängigkeit aufzunehmen. Ausnahme: Kryptografie (zum Beispiel Passwort-Hash) kommt immer aus einer etablierten Bibliothek.
- **Lizenzprüfung im Testlauf:** `tools/licenses/` liest alle Pakete aus `package-lock.json` (auch indirekte) und prüft sie gegen `tools/licenses/policy.ts`; dabei entsteht `THIRD-PARTY-NOTICES.md` (Name, Version, Lizenz, Laufzeit/Entwicklung, direkt/indirekt). Von Hand: `npm run licenses`. Ausnahmen nur für Entwicklungswerkzeuge und nur mit Begründung: `lightningcss` (MPL-2.0, von Vite benötigt) und `minimatch` samt `@isaacs/nonrecursive-glob-match` (BlueOak-1.0.0); beide waren schon vor Task_03 über Vitest im Bestand, die Entscheidung des Nutzers steht aus. Kopierte Dateien (Schriften) stehen in `VENDORED_ASSETS`.
- Das Projekt selbst steht unter `AGPL-3.0-or-later` (Feld `license` in `package.json`). Eine Datei `LICENSE` mit dem vollen Text fehlt noch.
- **Bekannte Lizenzfallen** (laut älterem Konzept des Nutzers, Stand 02.12.2026, nicht nachgeprüft; vor jeder Nutzung selbst prüfen): TimescaleDB (wichtige Teile unter einer eigenen Lizenz des Herstellers, nicht nur Apache 2.0), immudb (Business Source License), Restate (Business Source License), Stalwart (AGPL). Keiner dieser Bausteine ist für Version 1 vorgesehen.
- **Fremde Projekte als Lesequelle, nicht als Baustein.** Für Rechte (OpenFGA, Cedar), Erkennen personenbezogener Daten (Presidio) und dauerhafte Ausführung von Agentenläufen (DBOS, Temporal) dienen bekannte Projekte nur als Vorbild in den Research-Blöcken; gebaut wird selbst in TypeScript.

## Offene Entscheidungen

| Punkt | Wird entschieden in |
|---|---|
| Laufende Aktualisierung der Oberfläche (Ereignisstrom, Chat); der Prüfpfad lädt bisher beim Öffnen und beim Filtern | Task_13 (spätestens Task_17 für den Leitstand) |
| Externe Verankerung der Hash-Kette und „Löschen trotz Kette“ | nach Version 1 (Konzept, Abschnitt 5.5) |
| Ausliefern der gebauten Oberfläche durch den Server (Betrieb ohne Vite) | spätestens mit dem Selbstbetrieb |
| Hosting und automatische Prüfung bei jedem Commit (CI) | noch offen, nicht Teil von Version 1 |

Entschieden in Task_03 (08.12.2026, in Vertretung des Nutzers):

| Punkt | Entscheidung | Grund |
|---|---|---|
| Datenbankzugriff | Drizzle ORM + `pg`, Schema in SQL-Migrationen | typsichere Abfragen; Zeilenschutz, Trigger und Funktionen lassen sich in SQL klar ausdrücken; kein Generator-Werkzeug (`drizzle-kit`) mit vielen Abhängigkeiten |
| Passwort-Hash | `@node-rs/argon2` (Argon2id) | von OWASP empfohlenes Verfahren, vorkompiliert ohne Build-Werkzeuge, MIT |
| Sitzungen | eigene Tabelle mit Zufallstoken, Cookie über `@fastify/cookie` | sofort widerrufbar (Abmelden), keine weitere Bibliothek; Kryptografie nur aus `node:crypto` |
| Schnittstelle | JSON über HTTP, gemeinsame Typen und Prüffunktionen in `packages/core` | keine Schema-Bibliothek nötig für vier Formulare; Task_04 wählt eine für den Aktionskatalog |
| Router | `react-router` | verbreitet, MIT; spätere Ansichten brauchen Routen |
| Zustand im Frontend | React-Kontext, kein Paket | eine Sitzung und zwei Einstellungen rechtfertigen keine Abhängigkeit |
| Texte | eigene kleine Übersetzung (`apps/web/src/i18n`) | wenige Zeilen, Typprüfung erzwingt gleiche Schlüssel in beiden Sprachen |
| React-Bausteine in Vitest | vorerst keine; Oberfläche wird mit Playwright geprüft, reine Logik mit Vitest | keine weitere Testumgebung (jsdom) nötig |
| Zeilenschutz | sofort eingeschaltet | Konzept Abschnitt 4; nachträglich ist es teurer |

Entschieden in Task_04 (08.12.2026, in Vertretung des Nutzers):

| Punkt | Entscheidung | Grund |
|---|---|---|
| Schema-Bibliothek für Aktionen | keine Bibliothek: eigenes kleines Schema-Modul `packages/core/src/validation/schema.ts` (`s.object`, `s.string`, `s.uuid`, `s.integer`, `s.optional`) mit `parse()` und `toJsonSchema()` | `packages/core` darf nichts importieren (Architekturgrenze), die Schemas werden aber in Oberfläche und Server gebraucht; der Bedarf (flache Formulare, Fehlercodes statt Texte, JSON-Schema für Task_12) ist klein. Zod (MIT) wäre die Alternative, bräuchte eine Ausnahme der Kerngrenze und eigene Fehlercodes. Bei verschachtelten Eingaben (Task_12, Task_18) erneut prüfen. |
| Hash-Kette | SHA-256 aus `node:crypto`, Regel `i4-event-v1`, Sperre je Firma mit `pg_advisory_xact_lock` | keine Abhängigkeit; die Sperre verhindert zwei Ereignisse mit demselben Vorgänger |
| Prüfprogramm | eigener Befehl `npm run audit:verify` in `tools/audit/`, eigene Umsetzung der Hash-Regel | Aufgabe verlangt, dass ein Fehler der Schreibseite sich nicht selbst bestätigt |
| Rechteprüfung des Prüfpfads | Master-User über `tenants.master_actor_id` | bis Task_06 die einfachste sichere Regel |

Entschieden in Task_05 (08.12.2026, in Vertretung des Nutzers):

| Punkt | Entscheidung | Grund |
|---|---|---|
| Stelle | keine eigene Tabelle: jeder Akteur ist eine Stelle | Konzept 5.1 kennt Stellen nur als Platz eines Akteurs; eine zweite Tabelle müsste jede Funktion doppelt verknüpfen |
| Spitze | genau eine, der Master-User; fest | Eskalation in Task_08 braucht immer einen aktiven Menschen oben; einfacher als eine wählbare Spitze |
| Organisationseinheit | optional | das Anlegen der Firma bleibt bei zwei Ereignissen; eine kleine Firma braucht keine Bereiche |
| Vorläufige Rechte | `masterUserOnly` als Standard-Authorizer | die neuen Schreibrouten sind bis Task_06 sicher; Task_06 ersetzt nur den Authorizer |
| Deaktivieren | endgültig, keine Reaktivierung in Version 1 | einfachste Regel; Adressen und alte Ereignisse bleiben gültig |
| Nachladen | `?root=<id>`; der Server liest dafür alle Akteure der Firma | bei den erwarteten Größen (hunderte Akteure) ausreichend; bei Bedarf rekursive SQL-Abfrage |

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
