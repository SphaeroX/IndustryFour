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
| `permissions/` | Rechtemodell im Server (Task_06): `authorizer.ts` (`rightsAuthorizer`, Standard des Katalogs), `permission-repository.ts` (Rechte, Bereichsbaum, Ort eines Akteurs lesen), `permission-views.ts` (eigene Rechte, Rechte eines Akteurs, Sichtbarkeit des Prüfpfads), `route-access.ts` (`RouteAccess`, `findAccessGaps()`), `actions/` (`permission.grant`, `permission.revoke`) |
| `auth/`, `tenants/`, `actors/`, `org-units/` | Anmeldung und Sitzungen, Firma anlegen (`sign-up.ts`), Akteure, Organisationseinheiten und Firma lesen |

### Schnittstelle zwischen Oberfläche und Server

- HTTP mit JSON unter `/api`. Gemeinsame Typen (`SessionView`, `ActorView`, `TenantView`, `EventView`, `EventDetailView`, `EventPage`, `ApiError`) und die Eingabeschemas (`createTenantInputSchema`, `loginInputSchema`, `parseEventQuery`) liegen in `packages/core`; Oberfläche und Server prüfen mit derselben Funktion.
- Fehler: `{ error: <code> }`, bei Eingabefehlern (422) zusätzlich `fields: { <feld>: <code> }` mit den Codes `required`, `too_short`, `too_long`, `invalid_format`, `not_selectable`, `taken` und seit Task_05 `not_found`, `inactive`, `creates_cycle`, `top_fixed` (Regelverstöße im Organigramm). Die Oberfläche übersetzt Codes über Textschlüssel; der Server liefert nie Text für Nutzer.
- Jede Route ist geschützt, außer sie trägt `config: { public: true }` (bisher nur `GET /api/health`, `POST /api/session`, `POST /api/tenants`). Ein Integrationstest zählt alle Routen auf.
- Seit Task_06 deklariert jede geschützte Route zusätzlich `config.access`: `'authenticated'` (jeder Angemeldete, bewusst; z. B. eigene Sitzung, Organigramm lesen), `{ permission }` (ein Einzelrecht irgendwo; die Liste filtert nach dessen Bereichen) oder `{ action }` (die Route führt diese Aktion aus). Eine Route ohne Angabe wird zur Laufzeit mit `403 forbidden` abgelehnt und lässt den Lücken-Test fehlschlagen. In `app.ts` dafür die Kürzel `anyone` und `action(name)`.
- Seit Task_06: `GET /api/session/permissions` (eigene Rechte), `GET /api/actors/:id/permissions` (Rechte eines Akteurs: die eigenen immer, fremde mit `permission.read` für dessen Ort, sonst `403`; mit `grantable` und `revocable` nach der Delegationsregel), `POST /api/actors/:id/permissions` (201, `permission.grant`) und `POST /api/actors/:id/permissions/revoke` (`permission.revoke`), Eingabe `{ permission, scopeType: 'tenant'|'org_unit', scopeId? }`. `POST /api/actors` nimmt optional `roleTemplate`.
- Routen bisher: `POST /api/tenants` (Firma mit Master-User anlegen über die Aktion `tenant.create`, meldet an), `POST/GET/DELETE /api/session` (anmelden, Sitzung lesen, abmelden), `GET /api/tenant`, `GET /api/actors`, `GET /api/actors/:id`, `GET /api/events` (Prüfpfad: Filter `from`, `to`, `actor` (Kennung oder `system`), `subjectType`, `subjectId`, `name`, Blättern mit `cursor` und `limit` bis 200), `GET /api/events/:id` (Einzelheiten mit Nutzdaten, Hash und auslösendem Ereignis). Eine fremde oder unbekannte Kennung ergibt beide `404 not_found`; den Prüfpfad liest seit Task_06, wer `audit.read` hat, und zwar nur Ereignisse in dessen Bereichen (sonst `403 forbidden`, ein Ereignis außerhalb `404`).
- Seit Task_05: `GET /api/org-chart?root=<id>&depth=<1..10>` (Baum der aktiven Akteure ab der Spitze oder ab `root`, Standardtiefe 3; Knoten mit `childCount` und `children: null`, wenn unterhalb der Tiefe; dazu alle Organisationseinheiten und `permissions` aus der Rechteprüfung des Katalogs), `POST /api/actors` (201, Aktion `actor.create`), `POST /api/actors/:id/move` (`actor.move`), `POST /api/actors/:id/deactivate` (`actor.deactivate`), `POST /api/org-units` (201, `org_unit.create`). Abgelehnte Rechte ergeben `403 forbidden`, Regelverstöße `422` mit `fields`.

### Mandantentrennung, Anmeldung und Sitzungen (Task_03)

- **Zeilenschutz ist eingeschaltet** (Row Level Security auf allen Firmentabellen, Richtlinie `tenant_isolation`). Die Anwendung verbindet sich als Rolle `industryfour_app` (`APP_DATABASE_URL`, ohne `BYPASSRLS`, nicht Eigentümer der Tabellen). Migrationen laufen als Eigentümerrolle (`DATABASE_URL`).
- `withTenant(db, tenantId, fn)` öffnet eine Transaktion und setzt `app.tenant_id`; die Datenbank liefert dann nur Zeilen dieser Firma, ohne gesetzte Firma gar keine. Zusätzlich filtern die Abfragen im Code nach `tenant_id` (erste Sicherung). Routen erhalten die Firma nur aus der Sitzung (`inTenant(db, request, fn)`), nie aus der Anfrage.
- Zwei eng begrenzte Funktionen mit Eigentümerrechten (`security definer`) gibt es für die Schritte, bevor die Firma bekannt ist: `auth_find_login(email)` und `auth_find_session(token_hash, now)` (seit Task_04 mit der Zeit der Uhr statt `now()` der Datenbank). Seit Task_07 eine dritte: `tasks_expired_tenants(now)` liefert nur die Kennungen der Firmen, in denen eine Annahmefrist abgelaufen ist (keine Inhalte), damit der Fristlauf danach je Firma unter dem Zeilenschutz arbeitet; ausführen darf sie nur die Anwendungsrolle. Seit Task_08 eine vierte nach demselben Muster: `approvals_overdue_tenants(now)` (Firmen mit überfälliger Freigabe-Entscheidung). Jede weitere solche Funktion ist eine Sicherheitsentscheidung und gehört in diese Datei.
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

- **Uhr:** `Clock` (`now(): Date`) in `packages/core`; `systemClock` im Server ist die einzige Stelle, die die Systemzeit liest. Tests nutzen `manualClock()` oder `fixedClock()`. ESLint (`clockBoundary`) verbietet `Date.now()` und `new Date()` ohne Argument in `apps/`, `packages/` und `tools/`; Spalten haben keinen Standardwert `now()` mehr, jeder Zeitstempel kommt aus der Uhr. Ausnahmen von der Uhr-Regel (abschließende Liste): `apps/server/src/clock/system-clock.ts` (liest die Systemzeit) und die Dauer eines Modellaufrufs in `apps/server/src/models/model-layer.ts`, gemessen mit `performance.now()` (seit Task_10 hier festgehalten). Die Dauer misst, wie lange der Anbieter wirklich gebraucht hat (Zeitüberschreitung, Kosten, Fehlersuche); die Uhr der Firma kann in der Simulation stehen oder springen und gäbe dort eine falsche Dauer. `performance.now()` liefert nur einen Abstand, keinen Zeitpunkt, und landet nie in einem Zeitstempel.
- **Ereignistabelle `events`:** Schlüssel (`tenant_id`, `seq`), `seq` lückenlos je Firma. Felder: Name, Urheber (`actor_kind` human/agent/system, `actor_id`), Objekt (`subject_type`, `subject_id`), `caused_by` (auslösendes Ereignis derselben Firma), `data_class` (public, internal, confidential, strictly_confidential; Standard `confidential`), `payload` (gehasht), `details` (nicht gehasht, für Personenbezogenes), `occurred_at` (echte Zeit), `simulated_at` (Simulationszeit, bis Task_17 leer), `prev_hash`, `hash`. Indizes auf Firma und Zeit, Urheber, Objekt und Name.
- **Nur anfügen, in der Datenbank erzwungen:** Die Anwendungsrolle hat nur `select` und `insert`; Trigger lehnen `update`, `delete` und `truncate` für alle Rollen ab. Zeilenschutz wie bei allen Firmentabellen.
- **Eine Schreibfunktion:** `appendEvent(scope, clock, event)` in `events/event-store.ts` läuft in der Transaktion der auslösenden Änderung, sperrt die Kette der Firma (`pg_advisory_xact_lock`), liest den Vorgänger und schreibt Nummer und Hash. Nutzdaten dürfen nur Verweise und Codes enthalten (keine Namen, Adressen, freien Texte; keine Schlüssel wie `password`, `token`, `session`); Personenbezogenes gehört in `details`.
- **Hash-Regel `i4-event-v1`:** SHA-256 über JSON mit sortierten Schlüsseln aus Version, Firma, Nummer (als Text), Kennung, Name, Urheberart, Urheber, Objektart, Objekt, Anlass, Datenklasse, Nutzdaten, `occurred_at` und `simulated_at` (ISO 8601 mit Millisekunden, UTC) und Vorgänger-Hash. Startwert des ersten Ereignisses: 64 Nullen. Einzelheiten und Begründung in `Roadmap/README.md`.
- **Prüfprogramm:** `npm run audit:verify [-- --tenant <id>] [-- --database-url <url>]` liest seit Task_06 als eigene Rolle `industryfour_audit` (`AUDIT_DATABASE_URL`, nur lesend: `default_transaction_read_only`, nur `select` auf `tenants` und `events` über die Richtlinien `audit_read`, kein `BYPASSRLS`, kein Rückgriff auf `DATABASE_URL`) in einer Momentaufnahme, rechnet die Kette jeder Firma mit eigener Umsetzung der Hash-Regel nach (`tools/audit/`, darf per ESLint-Regel `auditBoundary` keinen Code aus `apps/` oder `packages/` verwenden) und meldet je Firma die erste Bruchstelle (Nummer, Ereignis, erwarteter und gefundener Hash). Rückgabe 0 = alle Ketten in Ordnung, 1 = Bruch, 2 = Prüfung nicht möglich. Grenze: Ein gelöschtes letztes Ereignis fällt ohne externe Verankerung nicht auf.
- **Aktionskatalog (`actions/catalog.ts`):** Eine Aktion hat Name (Muster wie Ereignisse, Verb im Präsens: `tenant.create`), Beschreibung, Eingabeschema, benötigtes Einzelrecht (`permission`, seit Task_06 Pflicht: `register()` lehnt eine Aktion ohne gültiges Recht ab), optional `locate(scope, input)` (die Orte, die die Aktion berührt; ohne Angabe die ganze Firma), die Ereignisse, die sie schreiben darf, Wirkung (`read`, `write`, `irreversible`), Außenwirkung (`external`) und Freigabe (`none`, `possible`, `for_agents`, seit Task_08 mit `approvalClass`, Abschnitt Freigaben). Ausführen: Eingabe prüfen (`invalid`), Rechteprüfung über den Einhängepunkt `authorize` (`denied`), Freigabe-Schreibtisch (`pending_approval`, HTTP 202, Abschnitt Freigaben), dann Handler und Ereignisse in derselben Transaktion. Schreibt eine Aktion kein Ereignis, wird alles zurückgerollt (`ActionWithoutEventError`). Jedes Ereignis trägt `action: <name>` in den Nutzdaten; Folgeereignisse derselben Aktion hängen über `caused_by` am ersten. Werte von Feldern mit `sensitive: true` dürfen in keinem Ereignis stehen (Prüfung beim Schreiben). `describe()` liefert je Aktion das JSON-Schema der Eingabe (sensible Felder `writeOnly`) für Task_12.
- **Einziger Schreibweg, automatisch geprüft:** `tests/unit/architecture/write-paths.test.ts` sucht alle schreibenden Zugriffe (Drizzle `insert/update/delete` auf eine Tabelle und SQL-Text) in `apps/server/src`. Erlaubt sind Fachdaten nur in `<bereich>/actions/*.ts`, Ereignisse nur in `events/event-store.ts` und Sitzungen in `auth/sessions.ts` (technischer Zustand, keine Fachdaten). Anmelden, Abmelden und fehlgeschlagene Anmeldung schreiben Ereignisse direkt über `appendEvent()`, sind aber keine Aktionen (sie ändern keine Fachdaten).
- **Master-User:** `tenants.master_actor_id` zeigt auf den Gründer. Seit Task_06 entscheidet das nichts mehr; der Gründer bekommt beim Anlegen der Firma die Vorlage `ceo` (alle Rechte, ganze Firma).

### Akteure und Organigramm (Task_05)

- **Ein Datentyp für Mensch und Agent:** Tabelle `actors` mit `kind`, `supervisor_id` (genau ein Vorgesetzter, nur die Spitze hat keinen), `org_unit_id` (optional; leer heißt „Firma als Ganzes“), `status` (`active`, `deactivated`), `deactivated_at` und `created_seq` (Reihenfolge der Geschwister im Baum, unabhängig von der Uhr). Jeder Akteur ist eine Stelle im Organigramm; eine eigene Tabelle für Stellen gibt es nicht. Migration `0003_org_chart.sql`.
- **Organisationseinheiten:** Tabelle `org_units` (`name` je Firma eindeutig ohne Groß-/Kleinschreibung, `parent_id` für den eigenen Baum), Zeilenschutz wie alle Firmentabellen.
- **In der Datenbank erzwungen:** Adresse, Art und Firma eines Akteurs sind unveränderlich (Trigger `actors_keep_identity`; eine Adresse wird darum nie neu vergeben, auch nicht nach Deaktivierung); Zugangsdaten nur für Menschen (Trigger `credentials_only_for_humans`); `auth_find_login` liefert nur aktive Menschen, `auth_find_session` beendet Sitzungen deaktivierter Akteure.
- **Regeln im Fachkern** (`packages/core/src/actors/org-chart.ts`, reine Funktionen): Vorgesetzter muss existieren und aktiv sein; kein Kreis (`creates_cycle`); die Spitze ist der Master-User, ein Mensch, und bleibt fest (`top_fixed`: weder verschieben noch deaktivieren, nur ihren Bereich ändern). Deaktivieren hängt die Untergebenen an den Vorgesetzten des Deaktivierten (je Untergebenem ein Ereignis `actor.moved` mit `reason: 'supervisor_deactivated'`). `buildOrgTree()` baut den Baum bis zu einer Tiefe.
- **Adressen** (`packages/core/src/actors/address.ts`): aus dem Namen gebildet (Umlaute ausgeschrieben, Akzente entfernt, Wörter mit Punkt verbunden), bei Gleichheit mit Zähler `.2`, `.3`; optional ein eigener Anmeldename.
- **Regelverstöße im Handler:** Ein Handler wirft `InvalidInputError(fields)`; der Katalog führt jeden Handler in einem Savepoint aus, rollt ihn zurück und meldet `invalid` mit Feldcodes, wie bei Fehlern im Eingabeschema.
- **Rechteprüfung:** `Authorizer = (request, { scope })`: Der zweite Parameter gibt Datenbankzugriff in der Firma. Seit Task_06 ist der Standard `rightsAuthorizer` (Abschnitt Rechtemodell); der zweite Parameter liefert zusätzlich `locations()`. `allowAll` ist nur für Tests. `catalog.check(scope, invocation, name)` fragt die Rechteprüfung ohne Ausführung (Eingabe `null`), z. B. für die Schaltflächen der Oberfläche.

### Rechtemodell (Task_06)

Herleitung, Varianten, Formeln und Entscheidungstabelle: [`research/Task_06-rechtemodell.md`](research/Task_06-rechtemodell.md).

- **Einzelrechte** in `packages/core/src/permissions/permissions.ts` (`PERMISSIONS`, Name `<objekt>.<verb>` wie Aktionen): `actor.create`, `actor.move`, `actor.deactivate`, `org_unit.create`, `permission.grant`, `permission.revoke`, `permission.read`, `audit.read`, `tenant.update` (noch ohne Aktion). `tenant.create` ist ein Gründungsrecht (`BOOTSTRAP_PERMISSIONS`): erlaubt nur, solange die Firma noch nicht existiert.
- **Geltungsbereich** (`scope.ts`): `tenant` (ganze Firma) oder `org_unit` (Einheit samt allem darunter, über den aktuellen Baum ausgewertet, also auch nach Umhängen richtig); `machine` und `project` sind vorgesehen und decken nur sich selbst. Ein Akteur ohne Einheit steht auf Firmenebene; die decken nur firmenweite Rechte.
- **Speicherung:** Tabelle `actor_permissions` (Akteur, Recht, Bereich, `granted_by`, `granted_at`; eindeutig je Akteur, Recht und Bereich), Zeilenschutz wie alle Firmentabellen; `actors.role_template` hält nur fest, mit welcher Vorlage ein Akteur begann. Es gibt keine Verbote, nur Rechte; Standard ist „verboten“.
- **Rollenvorlagen** (`role-templates.ts`, `ROLE_TEMPLATES`, eine je Rolle aus `ROLE_TITLE_SUGGESTIONS`) werden beim Anlegen kopiert (`roleTemplate` in `actor.create`). Vorlagen mit Bereich `own_unit` brauchen eine Einheit. Die kopierten Rechte stehen im Ereignis `actor.created` (`permissions`), nicht als eigene Ereignisse.
- **Prüfung** (`check.ts`, reine Funktionen für Mensch und Agent gleich): `checkPermission(holder, permission, locations, units)` erlaubt, wenn der Akteur aktiv ist und für jeden berührten Ort ein Recht mit deckendem Bereich hat; ohne Orte: ob er das Recht irgendwo hat (Schaltflächen). Gründe der Ablehnung: `inactive_actor`, `missing_permission`, `out_of_scope`, `exceeds_own_permissions`, `own_permissions`, `top_fixed`.
- **Delegation** (`checkDelegation`): geben oder nehmen nur mit `permission.grant` bzw. `permission.revoke` für den Ort des Ziels und nur Rechte, die man selbst im selben oder größeren Bereich hat; nie sich selbst; der Spitze wird nichts genommen. Ein Handler meldet einen Verstoß mit `ActionDeniedError(reason)`; der Katalog rollt zurück und antwortet `denied` (HTTP 403).
- **Im Server:** `rightsAuthorizer` lädt die Rechte (`loadHolder`), die Einheiten und die Orte der Aktion (`locate`). Listen werden in SQL gefiltert: Der Prüfpfad zeigt mit `audit.read` für Einheiten nur Ereignisse, deren Urheber oder Objekt (Akteur oder Einheit) in diesen Einheiten liegt (`EventVisibility`).
- **Lücken-Test** (`tests/integration/permissions/access-gaps.test.ts`): `findAccessGaps(app.routeCatalog, catalog.describe())` muss leer sein; eine Route ohne `access`, mit unbekanntem Recht oder unbekannter Aktion und eine Aktion ohne Recht werden gemeldet.
- **Oberfläche:** Schaltflächen kommen weiter aus `permissions` des Organigramms (Recht irgendwo); die Schaltfläche „Rechte“ zeigt `mayOpenRights()` (`apps/web/src/lib/rights.ts`, eigene Rechte immer, fremde mit `permission.read`). Der Server prüft immer erneut.

### Aufgaben (Task_07)

- **Ein Aufgabenobjekt** (Migration `0005_tasks.sql`): Tabelle `tasks` mit Typ, Titel, Beschreibung, Ersteller, Zuständigem (`assignee_id`, immer genau einer: exklusive Übernahme), Bereich (`org_unit_id`, Ort für Rechte und Sichtbarkeit), Bezug `goal_id` (Pflicht, solange Projekte fehlen), Fälligkeit `due_on`, Annahmefrist `accept_deadline`, Zustand, Kandidatenreihenfolge `candidate_ids` und bereits Gefragte `asked_ids`, Dokumentation. Checks in der Datenbank: Annahmefrist nur im Zustand `assigned`; `documented` und `completed` nur mit Dokumentation von mindestens 10 Zeichen. Dazu `goals` (Unternehmensziele, Titel je Firma eindeutig) und `task_types` (Schlüssel Firma + Code; Typ `general` ist in `packages/core` fest eingebaut und nicht in der Tabelle). Zeilenschutz wie alle Firmentabellen.
- **Zustandsautomat als Tabelle** (`packages/core/src/tasks/task-states.ts`): erstellt, zugewiesen, angenommen, abgelehnt, in Arbeit, dokumentiert, abgeschlossen, abgebrochen; je Übergang Schritt und Rolle (System, Zuständiger, Abbrechender). Jede Aktion fragt `nextState()`; ein nicht erlaubter Schritt wird mit `not_allowed` (422) abgelehnt.
- **Zuweisung** (`assignment.ts`, reine Funktionen): Regeln `human_first` (Standard), `agent_first`, `by_workload` (Zahl der offenen angenommenen oder laufenden Aufgaben, nur für die Reihenfolge, keine Rangliste), jeweils innerhalb einer Einheit (samt Unterbau) und optional eines Rollentitels. Kandidaten werden beim Anlegen festgehalten (aktive Akteure mit `task.work` für ihren eigenen Ort, ohne den Ersteller). `nextRecipient()` nimmt den nächsten nicht gefragten Kandidaten, danach die Vorgesetztenkette ab dem zuletzt Gefragten bis zur Spitze; niemand wird zweimal gefragt. Annahmefrist je Typ (`accept_hours`, Standard 24 Stunden) aus der Uhr.
- **Aktionen** (`apps/server/src/tasks/actions/`): `task.create`, `task.assign` (System), `task.accept`, `task.reject` (Begründung Pflicht), `task.start`, `task.document`, `task.complete`, `task.expire` (System), `task.cancel`; dazu `goal.create` und `task_type.create`. Jeder Übergang sperrt die Zeile (`select … for update`) und prüft danach Zustand und Zuständigen: Von zwei gleichzeitigen Annahmen gewinnt genau eine. Ereignisse mit Objekt `task` und `{ from, to }` in den Nutzdaten; Texte (Begründung, Dokumentation) stehen in `details`.
- **Folgeaktionen:** Ein Handler kann mit `ctx.followUp(name, input)` eine weitere Aktion anstoßen; sie läuft danach in derselben Transaktion mit dem System als Urheber, ihre Ereignisse hängen über `caused_by` am ersten Ereignis. Scheitert sie, rollt alles zurück (`FollowUpFailedError`). So weisen `task.create` und `task.reject` über `task.assign` zu.
- **Systemrechte:** `SYSTEM_PERMISSIONS` (`task.dispatch`) hat nur der Urheber „System“ (Ablehnung sonst `system_only`); umgekehrt hat das System kein anderes Recht (`unknown_actor`). Damit kann niemand über die Schnittstelle zuweisen oder Fristen auslösen.
- **Fristlauf** (`tasks/deadline-sweep.ts`): `sweepTaskDeadlines(db, catalog, clock)` findet über `tasks_expired_tenants` die betroffenen Firmen und ruft je abgelaufener Aufgabe `task.expire` auf. Wiederholbar: `task.expire` prüft unter der Zeilensperre, ob die Frist noch abgelaufen ist; ein zweiter Lauf findet nichts mehr. Ist niemand mehr übrig, bleibt die Aufgabe beim letzten Zuständigen und die Frist entfällt. `main.ts` startet den Lauf alle 60 Sekunden (`deadlineSweep: true`), Tests rufen ihn direkt mit einer Test-Uhr.
- **Lesen:** `GET /api/tasks` (eigene offene Aufgaben und weitere sichtbare), `/api/tasks/summary` (Zähler der Navigation), `/api/tasks/setup` (Ziele, Typen, Rechte fürs Formular), `/api/tasks/:id` (mit Verlauf aus den Ereignissen und den erlaubten Schritten). Sichtbar ist eine Aufgabe für Ersteller und Zuständigen sowie mit `task.read` für ihren Bereich; der Filter steht in SQL. Der Prüfpfad zeigt Aufgaben-Ereignisse nach demselben Bereich.
- **Oberfläche:** `/tasks` und `/tasks/:taskId` (`pages/tasks-page.tsx`), Zähler offener Aufgaben in der Seitenleiste (`useOpenTasks`, aktualisiert über `announceTasksChanged()`).

### Freigaben, Eskalation und Dauerfreigaben (Task_08)

- **Wann eine Aktion wartet** (Aktionsdefinition): `approval: 'possible'` mit `approvalClass` (`money`, `personnel`, `permissions`, …) wartet immer, `for_agents` nur, wenn ein Agent sie aufruft; dazu ein Recht mit Stufe `with_approval` (`actor_permissions.level`, Grund `permission_level`, Klasse `restricted_permission`) und eine Firmenregel (`approval_rules`, Aktion `approval_rule.create`, Grund `tenant_rule`). Der Antrag der Spitze selbst gilt als entschieden (Nutzdaten `approval: 'top'`); eine passende Dauerfreigabe deckt die Klasse `money` (`approval: 'standing'` mit `standingApprovalId`). Andere Ausnahmen gibt es nicht, auch nicht für Tests oder die Simulation.
- **Ablauf im Katalog** (`ApprovalDesk`, `approvals/actions/approval-desk.ts`): Eingabe prüfen, Rechte prüfen, dann `rule` (braucht es eine Freigabe?), `lift` (Spitze oder Dauerfreigabe), sonst ein Probelauf des Handlers in einem Savepoint (Daten- und Rechteregeln wie beim echten Lauf, danach zurückgerollt), `seal` (geheime Felder wie das Passwort werden versiegelt, z. B. zum Hash; im Antrag steht nie ein Klartext) und `file`: Zeile in `approvals` mit den eingefrorenen Werten (`input`, `sealed`), Prüfwert und Ereignis `approval.requested`. `run` antwortet `pending_approval`; die Schnittstelle antwortet 202 `{ approval }`.
- **Prüfwert:** SHA-256 über Aktion, eingefrorene Eingabe und versiegelte Werte (`approvalChecksum`). Die Entscheidung schickt den angezeigten Prüfwert mit; weicht er ab (anderer Stand: `stale`, 422) oder passen die gespeicherten Werte nicht mehr zum gespeicherten Prüfwert (`checksum_mismatch`, 403), läuft nichts.
- **Entscheiden** (`approval.approve`, `approval.reject`, `approval.request_revision`, Recht `approval.decide` für den Ort des Antragstellers): Entscheider ist der eingeloggte Mensch (nie ein Wert aus der Anfrage), der zugewiesene Entscheider, aktiv, mit vollem `approval.decide` und nie der Antragsteller. Ablehnen und Überarbeitung verlangen brauchen eine Begründung (in `details`). Genehmigen führt die eingefrorene Aktion über `ctx.followUp(name, null, { actor: Antragsteller, approvalId })` aus: `claim` sperrt die Zeile, prüft Zustand, Aktion, Antragsteller und Prüfwert und markiert `executed_at`; die Ereignisse der Aktion hängen über `caused_by` an `approval.approved` und tragen `approval: 'single'`. Wiedereinreichen nach Überarbeitung (`POST /api/approvals/:id/resubmit`, nur der Antragsteller) läuft als neuer Aufruf mit `revises`; geheime Felder gibt der Antragsteller neu ein (`secretFields` der Ansicht).
- **In der Datenbank erzwungen** (Migration `0006_approvals.sql`): Entscheider und Entscheidender sind Menschen (Fremdschlüssel auf `(tenant_id, id, kind)` mit `kind = 'human'`), nie der Antragsteller (`check`), ausgeführt nur genehmigt, Frist nur offen; Trigger `actor_permissions_humans_only` lehnt `approval.decide` und `standing_approval.create` für Agenten ab (`HUMAN_ONLY_PERMISSIONS`).
- **Entscheider und Eskalation** (`packages/core/src/approvals/escalation.ts`): der nächste Mensch in der Vorgesetztenkette über dem Antragsteller, der `approval.decide` voll für dessen Ort hat; Agenten werden übersprungen, am Ende die Spitze. Frist aus der Uhr (`DEFAULT_DECISION_HOURS` = 48). `sweepApprovalDeadlines(db, catalog, clock)` läuft mit dem Fristlauf der Aufgaben und ruft je überfälligem Antrag die Systemaktion `approval.escalate` (Recht `approval.dispatch`, nur System) auf: eine Ebene höher, Ereignis `approval.escalated`; ein deaktivierter Entscheider gibt seine Anträge ebenso weiter. Bei der Spitze bleibt der Antrag ohne Frist liegen.
- **Dauerfreigaben** (`standing_approvals`, `standing_approval_uses`): fester Rahmen aus Zweck, Gegenpartei, Währung, Höchstbetrag je Nutzung und je Zeitraum (`day`, `week`, `month`, ganze Cent als `bigint`), Begünstigtem und Enddatum; erteilen nur ein Mensch mit vollem `approval.decide` für den Ort des Begünstigten, nie für sich selbst. Abgelaufen zählt über die Uhr. Eine Nutzung sperrt die Rahmen (`for update`, nach Kennung geordnet), rechnet die Summe des Zeitraums unter der Sperre und schreibt `standing_approval.used` mit Verweis auf den Rahmen; die Meldung an den Erteilenden ist dieses Ereignis. Liegt ein Betrag außerhalb, steht der Grund im Antrag (`standingMiss`: `over_use_limit`, `over_period_limit`, `other_purpose`, …).
- **Testkauf** (`test_purchase.place`, Klasse `money`, Tabelle `test_purchases`): Platzhalter für „Geld ausgeben“, bis Buchhaltung und Einkauf kommen; es fließt kein Geld.
- **Lesen:** `GET /api/approvals` (zu entscheiden, eigene Anträge), `/api/approvals/summary` (Zähler), `/api/approvals/:id` (eingefrorene Werte, Namen, Prüfwert, Verlauf aus den Ereignissen, erlaubte Schritte), `GET /api/standing-approvals`. Sichtbar ist ein Antrag für Antragsteller und Entscheider sowie mit `approval.decide` für den Ort des Antragstellers.
- **Oberfläche:** `/approvals`, `/approvals/:approvalId` (`pages/approvals-page.tsx`) und `/approvals/standing` (`pages/standing-approvals-page.tsx`); Zähler offener Freigaben in Seitenleiste, Smartphone-Leiste und Kachel der Übersicht (`useOpenApprovals`, `announceApprovalsChanged()`); die Fakten der Entscheidungskarte baut `lib/approval-facts.ts`.

### Modell-Schicht mit Datenklassen (Task_09)

- **Ein Weg zu jedem Modell:** `app.models` (`apps/server/src/models/model-layer.ts`, `createModelLayer`) mit `call(tenantId, request, { signal })`. Kein anderer Teil der Anwendung spricht mit einem Modellanbieter; `tests/unit/architecture/model-boundary.test.ts` schlägt bei Anbieter-Adressen, -Endpunkten (`/v1/messages`, `/chat/completions`), Port 11434, Anbieter-Bibliotheken (auch in `package.json`), Schlüssel-Lesen aus der Umgebung, `fetch` im Server und Importen der Anschlüsse außerhalb von `apps/server/src/models/connectors/` fehl (mit Gegenprobe). Nur `models/` und `app.ts` importieren die Anschlüsse.
- **Gemeinsames Format** (`packages/core/src/models/model-call.ts`): `ModelRequest` mit `purpose` (`decision`: Entscheidungs-KI, `work`: Arbeitsmodell), `caller`, `reason` (`code` wie `chat.answer`, optional `taskId`), `instructions`, `messages` (Teile `text`, `tool_call`, `tool_result`, `provider` für Blöcke nur eines Anbieters, z. B. Denkblöcke von Claude, die unverändert zurückgehen), `tools` (Name der Aktion, Beschreibung, JSON-Schema), `maxOutputTokens`. Ergebnis `ModelResult`: `completed` (Text, Inhalt für die nächste Runde, Werkzeugaufrufe, Stoppgrund, Tokens), `refused` (`no_model_for_class`, `no_model_available`, `guard`) oder `failed` (`timeout`, `overloaded`, `rate_limited`, `server_error`, `unavailable`, `auth_failed`, `bad_request`, `not_found`, `too_large`, `cancelled`, `bad_response`). Fehler sind Ergebnisse, keine Ausnahmen.
- **Datenklasse entscheidet** (`packages/core/src/models/routing.ts`): Jeder Text und jedes Werkzeugergebnis trägt eine Klasse; ohne Kennzeichnung zählt `confidential`. Die höchste Klasse aller Eingaben gilt. Je Anschluss (`claude`, `local`, `test`) legt die Firma eine Obergrenze fest (`none` oder höchste erlaubte Klasse) und Modellnamen je Zweck; gewählt wird der erste erlaubte, eingerichtete Anschluss mit Modellnamen in der Reihenfolge Claude, lokal, Test. Darf keiner die Klasse sehen, wird abgelehnt, ohne irgendwen zu kontaktieren. Nie wird auf ein Modell unterhalb der Klasse ausgewichen. Vorgabe ohne Eintrag (Konzept 5.7): Claude bis `internal`, lokal bis `confidential`, Test aus, keine Modellnamen.
- **Einstellungen je Firma:** Tabelle `model_settings` (Migration `0007_model_layer.sql`, Zeilenschutz), geschrieben nur von der Aktion `model_settings.update` (eigenes Recht `model_settings.update`, in der Vorlage `ceo`; `approval: 'for_agents'`, Klasse `permissions`). Modellnamen stehen nur hier, nie im Code (Muster `MODEL_NAME_PATTERN`).
- **Schlüssel und Adressen nur aus der Umgebung** (`connectors/connector-config.ts`, `connectorsFromEnv`): `ANTHROPIC_API_KEY`, `CLAUDE_API_URL` (öffentliche Adresse steht in `.env.example`; leer: kein Claude), `LOCAL_MODEL_URL` (OpenAI-kompatibel, z. B. Ollama `http://127.0.0.1:11434/v1`), `LOCAL_MODEL_API_KEY`. Fehlt ein Wert, meldet der Anschluss `missing_key`/`missing_url`; die Anwendung läuft weiter (Testmodell oder ohne KI), die Seite „KI-Modelle“ sagt es. Anbieter-Fehlertexte werden nie weitergegeben (sie könnten den Schlüssel wiederholen), nur Status und Fehlercode.
- **Anschlüsse:** Claude über die Messages API per HTTP ohne SDK (`connectors/claude.ts`, `anthropic-version: 2026-10-21`, keine Sampling-Parameter); lokales Modell über die OpenAI-kompatible Schnittstelle `chat/completions` (`connectors/local.ts`), die Ollama, llama.cpp, vLLM und LM Studio anbieten. Werkzeugnamen gehen als `task-accept` hinaus und kommen als `task.accept` zurück. Das Testmodell (`models/test-model.ts`) spielt Antworten, Werkzeugaufrufe, Tokenzahlen und Fehler nach Drehbuch und merkt sich jede Eingabe. **Die echten Anbindungen sind gegen die Dokumentation gebaut und gegen einen nachgestellten Server getestet, aber noch nie gegen den echten Anbieter gelaufen; der erste echte Lauf geschieht mit dem Nutzer.**
- **Wiederholen, Zeitlimit, Abbruch:** je Versuch ein Zeitlimit (Standard 120 s); `timeout`, `overloaded`, `rate_limited`, `server_error`, `unavailable` werden bis zu dreimal versucht, Pause 1 s, 2 s, … bis 30 s oder `retry-after`; Abbruch des Aufrufers beendet sofort ohne neuen Versuch.
- **Protokoll:** genau ein Ereignis je Aufruf über die Systemaktion `model_call.record` (Recht `model_call.record` in `SYSTEM_PERMISSIONS`): `model_call.completed`, `.failed` oder `.refused` mit Aufrufer, Zweck, Grundcode, Aufgabe, Anschluss, Datenklasse der Eingaben, Tokens (`usage.input`, `usage.output`, seit Task_10 die Summe über alle Versuche, fehlgeschlagene eingeschlossen; `null` nur, solange kein Versuch eine Zahl gemeldet hat), Versuche, Dauer und Verweis auf das Protokoll; der Modellname steht in `details`. Der Wortlaut steht in `model_transcripts` mit der Datenklasse der Eingaben, nicht im Ereignis; abgelehnte Aufrufe haben keinen Wortlaut.
- **Andockstellen:** `filters` (Task_10: Platzhalter hinaus, echte Namen zurück, nach der Wahl des Modells), `guard.before/after` (Task_11: Budget vor dem Aufruf reservieren oder ablehnen ohne Kontakt, danach mit den echten Tokens abrechnen), Werkzeuge und Werkzeugteile im Format (Task_12).
- **Oberfläche:** `/settings/models` (`pages/model-settings-page.tsx`), erreichbar über das Kontomenü mit `model_settings.update`; Schnittstelle `GET`/`POST /api/model-settings`.

Regeln, die aus dem Konzept folgen:

- **Der Fachkern kennt keine Außenwelt.** `packages/core` enthält keinen Zugriff auf Datenbank, Netz, Dateien, Systemzeit oder Systemzufall. Zeit und Zufall kommen über Schnittstellen herein. Nur so läuft derselbe Kern im Echtbetrieb und in der Simulation, und nur so sind Läufe wiederholbar.
- **Außenwelt als austauschbare Anbindung.** Bank, Nachrichten, Lieferanten, Maschinen, Markt und die Modell-Schicht sind Schnittstellen im Kern mit Umsetzungen im Server. Eine Simulationsfirma kann nur simulierte Umsetzungen laden.
- **Grenzen werden automatisch geprüft.** Verbotene Importe je Ordner stehen als ESLint-Regeln in `eslint.config.mjs`. Jeder Task, der eine Grenze einführt, trägt die Regel dort ein und belegt sie mit einer Gegenprobe.
- **Die Oberfläche spricht nur mit der Schnittstelle des Servers**, nie direkt mit der Datenbank oder einem Modellanbieter.
- **Ein Schreibweg: der Aktionskatalog.** Fachliche Änderungen laufen nur über benannte Aktionen mit festem Eingabeschema, Rechteprüfung und Ereignis im selben Datenbankschritt (Grundregel 15 in [`../Roadmap/README.md`](../Roadmap/README.md), seit Task_04, Einzelheiten oben). Oberfläche und Agenten-Werkzeuge rufen dieselben Aktionen auf.
- **Mandantentrennung zweifach:** im Anwendungscode und zusätzlich durch den Zeilenschutz von PostgreSQL (Row Level Security). Seit Task_03 eingeschaltet (Einzelheiten unten); seit Task_06 findet `tests/integration/db/row-level-security.test.ts` jede Tabelle mit `tenant_id` ohne Zeilenschutz oder ohne Richtlinie.

## Umgebung

- **Alles mit einem Schritt starten (Windows):** Doppelklick auf `start.bat` im Hauptverzeichnis (ruft `start.ps1` auf). Das Skript prüft Node.js, startet Docker Desktop, falls es nicht läuft, legt `.env` aus `.env.example` an oder ergänzt fehlende Einträge, installiert bei Bedarf die Abhängigkeiten, startet die Datenbank, dann `npm run dev`, und öffnet den Browser, sobald Oberfläche und Server antworten. Läuft die Anwendung schon, öffnet es nur den Browser. Beenden mit Strg+C; die Datenbank läuft weiter (`npm run db:down`). Ohne Browser: `start.bat -NoBrowser`. Das Skript nutzt nur die npm-Befehle des Projekts und ändert nichts an ihnen.
- **Anwendung von Hand starten:** `npm run db:up`, einmalig `.env` aus `.env.example` anlegen, dann `npm run dev`. Das wendet die Migrationen an und startet den Server (Port 3000, startet bei Änderungen neu) und die Oberfläche (http://127.0.0.1:5173, leitet `/api` an den Server weiter). Beenden mit Strg+C.
- Ausschließlich `npm` verwenden, keinen anderen Paketmanager. Abhängigkeiten immer mit `npm install` aus dem Hauptverzeichnis; das Lockfile wird eingecheckt.
- Die Datenbank läuft lokal in Docker: `npm run db:up` startet sie, `npm run db:down` stoppt sie. Docker Desktop muss dafür laufen.
- Lokale Einstellungen stehen in `.env` (Vorlage: `.env.example`). `.env` wird nie eingecheckt.
- **KI-Modelle (Task_09):** `ANTHROPIC_API_KEY`, `CLAUDE_API_URL`, `LOCAL_MODEL_URL` und `LOCAL_MODEL_API_KEY` in `.env` dürfen leer bleiben; die Anwendung startet dann ohne Cloud-Modell (Hinweis auf der Seite „KI-Modelle“). `start.ps1` ergänzt die leeren Einträge in einer bestehenden `.env`. Welche Datenklasse an welches Modell geht und die Modellnamen stellt jede Firma auf der Seite „KI-Modelle“ ein.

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
| Rechteprüfung des Prüfpfads | Master-User über `tenants.master_actor_id` (seit Task_06: `audit.read` mit Bereich) | bis Task_06 die einfachste sichere Regel |

Entschieden in Task_05 (08.12.2026, in Vertretung des Nutzers):

| Punkt | Entscheidung | Grund |
|---|---|---|
| Stelle | keine eigene Tabelle: jeder Akteur ist eine Stelle | Konzept 5.1 kennt Stellen nur als Platz eines Akteurs; eine zweite Tabelle müsste jede Funktion doppelt verknüpfen |
| Spitze | genau eine, der Master-User; fest | Eskalation in Task_08 braucht immer einen aktiven Menschen oben; einfacher als eine wählbare Spitze |
| Organisationseinheit | optional | das Anlegen der Firma bleibt bei zwei Ereignissen; eine kleine Firma braucht keine Bereiche |
| Vorläufige Rechte | `masterUserOnly` als Standard-Authorizer (seit Task_06 ersetzt durch `rightsAuthorizer`) | die neuen Schreibrouten waren bis Task_06 sicher |
| Deaktivieren | endgültig, keine Reaktivierung in Version 1 | einfachste Regel; Adressen und alte Ereignisse bleiben gültig |
| Nachladen | `?root=<id>`; der Server liest dafür alle Akteure der Firma | bei den erwarteten Größen (hunderte Akteure) ausreichend; bei Bedarf rekursive SQL-Abfrage |

Entschieden in Task_06 (08.12.2026, in Vertretung des Nutzers):

| Punkt | Entscheidung | Grund |
|---|---|---|
| Grundmodell | rollenbasiert mit kopierten Vorlagen, Einzelrechte mit Bereich, keine Verbote; selbst gebaut | überschaubar, prüfbar als reine Funktion; Verbote machen die Delegationsregel mehrdeutig (Research, Abschnitt Varianten) |
| Vorlagenänderung | wirkt nur auf neu angelegte Akteure | keine stille Rechteausweitung bei bestehenden Akteuren |
| Rechteverlust des Vergebenden | vergebene Rechte bleiben | ein Entzug soll nicht unbemerkt Rechte anderer verändern; wer aufräumen will, nimmt sie ausdrücklich |
| Eigene Rechte, Spitze | niemand ändert seine eigenen; der Spitze wird nichts genommen | verhindert Selbstermächtigung und eine Firma ohne Berechtigten |
| Organigramm lesen | jeder Angemeldete | Konzept: jeder sieht, wer zuständig ist; Rechte der anderen sieht nur, wer `permission.read` hat |
| Prüfprogramm | eigene Datenbankrolle `industryfour_audit`, nur lesend | das Prüfprogramm braucht keine Schreibrechte und keine Eigentümerrolle |

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
