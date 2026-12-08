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

Weitere Ordner außerhalb der Workspaces: `tools/` (Lizenzprüfung, Abgleich mit dem Design, Farbprüfung), `scripts/` (Startskripte für Entwicklung und Browser-Tests).

### Aufbau Server (`apps/server/src`)

| Ort | Inhalt |
|---|---|
| `app.ts` | `buildApp()`: Fastify mit allen Routen, zentraler Anmeldeprüfung und `routeCatalog` (Liste aller Routen für den Test auf ungeschützte Schnittstellen) |
| `main.ts` | Start des Servers (`npm run start:server`, Teil von `npm run dev`) |
| `db/migrations/*.sql` | Datenbankschema, nach Dateinamen geordnet; maßgeblich für Tabellen, Zeilenschutz, Trigger und Funktionen |
| `db/schema.ts` | TypeScript-Sicht von Drizzle auf dieselben Tabellen (von Hand im Gleichschritt halten) |
| `db/database.ts` | Verbindung als Anwendungsrolle, `withTenant()` (einziger Zugang zu Firmendaten) |
| `db/migrate.ts` | Migrationen anwenden (`npm run db:migrate`), Anwendungsrolle anlegen, Testdatenbanken neu anlegen |
| `auth/`, `tenants/`, `actors/` | Anmeldung und Sitzungen, Firma anlegen, Akteure lesen |

### Schnittstelle zwischen Oberfläche und Server

- HTTP mit JSON unter `/api`. Gemeinsame Typen (`SessionView`, `ActorView`, `TenantView`, `ApiError`) und die Eingabeprüfung (`validateCreateTenantInput`, `validateLoginInput`) liegen in `packages/core`; Oberfläche und Server prüfen mit derselben Funktion.
- Fehler: `{ error: <code> }`, bei Eingabefehlern zusätzlich `fields: { <feld>: <code> }` mit den Codes `required`, `too_short`, `too_long`, `invalid_format`, `not_selectable`, `taken`. Die Oberfläche übersetzt Codes über Textschlüssel; der Server liefert nie Text für Nutzer.
- Jede Route ist geschützt, außer sie trägt `config: { public: true }` (bisher nur `GET /api/health`, `POST /api/session`, `POST /api/tenants`). Ein Integrationstest zählt alle Routen auf.
- Routen bisher: `POST /api/tenants` (Firma mit Master-User anlegen, meldet an), `POST/GET/DELETE /api/session` (anmelden, Sitzung lesen, abmelden), `GET /api/tenant`, `GET /api/actors`, `GET /api/actors/:id`. Eine fremde oder unbekannte Kennung ergibt beide `404 not_found`.

### Mandantentrennung, Anmeldung und Sitzungen (Task_03)

- **Zeilenschutz ist eingeschaltet** (Row Level Security auf allen Firmentabellen, Richtlinie `tenant_isolation`). Die Anwendung verbindet sich als Rolle `industryfour_app` (`APP_DATABASE_URL`, ohne `BYPASSRLS`, nicht Eigentümer der Tabellen). Migrationen laufen als Eigentümerrolle (`DATABASE_URL`).
- `withTenant(db, tenantId, fn)` öffnet eine Transaktion und setzt `app.tenant_id`; die Datenbank liefert dann nur Zeilen dieser Firma, ohne gesetzte Firma gar keine. Zusätzlich filtern die Abfragen im Code nach `tenant_id` (erste Sicherung). Routen erhalten die Firma nur aus der Sitzung (`inTenant(db, request, fn)`), nie aus der Anfrage.
- Zwei eng begrenzte Funktionen mit Eigentümerrechten (`security definer`) gibt es für die Schritte, bevor die Firma bekannt ist: `auth_find_login(email)` und `auth_find_session(token_hash)`. Jede weitere solche Funktion ist eine Sicherheitsentscheidung und gehört in diese Datei.
- Fremdschlüssel innerhalb einer Firma sind zusammengesetzt (`tenant_id`, `id`), damit kein Datensatz auf einen anderen Mandanten zeigen kann.
- Die Betriebsart ist per Trigger unveränderlich; `live` existiert im Schema, ist aber nicht wählbar (`SELECTABLE_OPERATING_MODES` in `packages/core`).
- Passwörter: Argon2id mit den Standardwerten der Bibliothek (19 MiB, 2 Durchläufe), Parameter stehen im Hash. Unbekannte Adresse und falsches Passwort ergeben dieselbe Antwort und etwa dieselbe Laufzeit (Prüfung gegen einen Platzhalter-Hash).
- Sitzungen: 32 Zufallsbytes als Cookie `i4_session` (`HttpOnly`, `SameSite=Lax`, `Secure` bei `NODE_ENV=production`), in der Datenbank nur der SHA-256-Wert; feste Laufzeit 12 Stunden, gerechnet mit der Datenbankzeit. Abmelden löscht die Sitzung. Schutz gegen fremde Seiten: `SameSite=Lax` und JSON-Pflicht für Schreibzugriffe.
- Die Mail-Domain einer Simulationsfirma ist `<bezeichnung>.sim` und systemweit eindeutig; daraus ergibt sich die systemweit eindeutige Anmeldeadresse `<name>@<bezeichnung>.sim`.

### Oberfläche (`apps/web/src`)

- Gestaltung kommt ausschließlich aus `styles/tokens.css`, `styles/components.css` und `styles/layout.css`. Diese drei Dateien werden mit `npm run design:sync` aus `docs/design/screens/screens.css` erzeugt und nie von Hand geändert; ein Test schlägt fehl, wenn sie veraltet sind. Nur `tokens.css` darf Farbwerte enthalten (automatische Prüfung).
- Schrift Inter 4.1 liegt als `public/fonts/inter/InterVariable.woff2` mit `LICENSE.txt` im Projekt (Quelle: github.com/rsms/inter, Release v4.1).
- Texte über `useI18n().t(key)`; Sprachdateien `i18n/messages.de.ts` und `messages.en.ts`. Sprache und Farbschema werden im Browser gespeichert (`i4-language`, `i4-theme`), sonst Browsersprache bzw. Systemeinstellung.
- Kein Zustands-Paket: Sitzung als React-Kontext (`session/session.tsx`), Serverzugriffe nur über `api/client.ts`.

Regeln, die aus dem Konzept folgen:

- **Der Fachkern kennt keine Außenwelt.** `packages/core` enthält keinen Zugriff auf Datenbank, Netz, Dateien, Systemzeit oder Systemzufall. Zeit und Zufall kommen über Schnittstellen herein. Nur so läuft derselbe Kern im Echtbetrieb und in der Simulation, und nur so sind Läufe wiederholbar.
- **Außenwelt als austauschbare Anbindung.** Bank, Nachrichten, Lieferanten, Maschinen, Markt und die Modell-Schicht sind Schnittstellen im Kern mit Umsetzungen im Server. Eine Simulationsfirma kann nur simulierte Umsetzungen laden.
- **Grenzen werden automatisch geprüft.** Verbotene Importe je Ordner stehen als ESLint-Regeln in `eslint.config.mjs`. Jeder Task, der eine Grenze einführt, trägt die Regel dort ein und belegt sie mit einer Gegenprobe.
- **Die Oberfläche spricht nur mit der Schnittstelle des Servers**, nie direkt mit der Datenbank oder einem Modellanbieter.
- **Ein Schreibweg: der Aktionskatalog.** Fachliche Änderungen laufen nur über benannte Aktionen mit festem Eingabeschema, Rechteprüfung und Ereignis im selben Datenbankschritt (Grundregel 15 in [`../Roadmap/README.md`](../Roadmap/README.md), entsteht mit Task_04). Oberfläche und Agenten-Werkzeuge rufen dieselben Aktionen auf.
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
| Laufende Aktualisierung der Oberfläche (Ereignisstrom, Chat) | Task_04 oder Task_13 |
| Schema-Bibliothek für Aktionen (maschinenlesbares Eingabeschema, daraus Werkzeugbeschreibung) | Task_04 |
| Feste Darstellung der Ereignisfelder für die Hash-Kette, Befehl des Prüfprogramms | Task_04 |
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

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
