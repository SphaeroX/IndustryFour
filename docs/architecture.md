# Tech-Stack und Architektur

> Wann lesen: vor Strukturänderungen, neuen Komponenten, neuen Abhängigkeiten.

Fachliche Grundlage ist [`Konzept.md`](Konzept.md). Die Grundregeln, die für jeden Task gelten (Mandantentrennung, Ereignisse, Uhr, Rechte, Geld, Modell-Schicht), stehen in [`../Roadmap/README.md`](../Roadmap/README.md) und werden hier nicht wiederholt.

## Tech-Stack

| Bereich | Wahl | Stand |
|---|---|---|
| Sprache | TypeScript, strenge Typprüfung (`tsconfig.json`) | installiert |
| Laufzeit | Node.js ab Version 26 (`engines` in `package.json`) | installiert |
| Paketverwaltung | npm mit Workspaces | eingerichtet |
| Oberfläche | React mit Vite | kommt mit Task_03 |
| Server | Fastify | kommt mit Task_03 |
| Datenbank | PostgreSQL 19 in Docker (`compose.yaml`) | Datei angelegt |
| Datenbankzugriff | Drizzle ORM (Vorschlag) | Task_03 bestätigt oder ersetzt |
| Tests | Vitest, Playwright | installiert, siehe [`testing.md`](testing.md) |
| Prüfwerkzeuge | ESLint mit typescript-eslint, Prettier, `tsc` | installiert, siehe [`code-style.md`](code-style.md) |

Genaue Versionen stehen in `package.json` und `package-lock.json`.

**TypeScript bleibt vorerst auf 6.0.** typescript-eslint 8.74 lässt nur TypeScript unter 6.1 zu. Ein Wechsel auf TypeScript 7 ist erst sinnvoll, wenn typescript-eslint es unterstützt.

## Architektur

Ein Repository, ein auslieferbares System (modularer Monolith), drei Workspaces:

| Workspace | Inhalt | Darf abhängen von |
|---|---|---|
| `packages/core` | Fachlogik: Akteure, Rechte, Aufgaben, Freigaben, Budgets, Hauptbuch, Simulation | nichts außer der Sprache selbst |
| `apps/server` | Schnittstelle nach außen, Datenbank, Agenten-Laufzeit, Modell-Schicht, Anbindungen | `packages/core` |
| `apps/web` | Oberfläche im Browser | Schnittstelle des Servers, gemeinsame Typen aus `packages/core` |

Die Ordner entstehen mit Task_03; bis dahin ist `workspaces` in `package.json` nur vorbereitet.

Regeln, die aus dem Konzept folgen:

- **Der Fachkern kennt keine Außenwelt.** `packages/core` enthält keinen Zugriff auf Datenbank, Netz, Dateien, Systemzeit oder Systemzufall. Zeit und Zufall kommen über Schnittstellen herein. Nur so läuft derselbe Kern im Echtbetrieb und in der Simulation, und nur so sind Läufe wiederholbar.
- **Außenwelt als austauschbare Anbindung.** Bank, Nachrichten, Lieferanten, Maschinen, Markt und die Modell-Schicht sind Schnittstellen im Kern mit Umsetzungen im Server. Eine Simulationsfirma kann nur simulierte Umsetzungen laden.
- **Grenzen werden automatisch geprüft.** Verbotene Importe je Ordner stehen als ESLint-Regeln in `eslint.config.mjs`. Jeder Task, der eine Grenze einführt, trägt die Regel dort ein und belegt sie mit einer Gegenprobe.
- **Die Oberfläche spricht nur mit der Schnittstelle des Servers**, nie direkt mit der Datenbank oder einem Modellanbieter.
- **Ein Schreibweg: der Aktionskatalog.** Fachliche Änderungen laufen nur über benannte Aktionen mit festem Eingabeschema, Rechteprüfung und Ereignis im selben Datenbankschritt (Grundregel 15 in [`../Roadmap/README.md`](../Roadmap/README.md), entsteht mit Task_04). Oberfläche und Agenten-Werkzeuge rufen dieselben Aktionen auf.
- **Mandantentrennung zweifach:** im Anwendungscode und zusätzlich durch den Zeilenschutz von PostgreSQL (Row Level Security). Entschieden in Task_03, spätestens geprüft in Task_06.

## Umgebung

- Ausschließlich `npm` verwenden, keinen anderen Paketmanager. Abhängigkeiten immer mit `npm install` aus dem Hauptverzeichnis; das Lockfile wird eingecheckt.
- Die Datenbank läuft lokal in Docker: `npm run db:up` startet sie, `npm run db:down` stoppt sie. Docker Desktop muss dafür laufen.
- Lokale Einstellungen stehen in `.env` (Vorlage: `.env.example`). `.env` wird nie eingecheckt.

## Abhängigkeiten und Lizenzen

Verbindlich ist [`Konzept.md`](Konzept.md), Abschnitt 13. Kurzfassung für die tägliche Arbeit:

- Vor jeder neuen Abhängigkeit Lizenz prüfen (`npm view <paket> license`) und die aktuelle Dokumentation lesen.
- Frei erlaubt: MIT, BSD, Apache 2.0, ISC. Alles andere nur nach Rückfrage beim Nutzer; ohne Lizenz oder mit Nutzungsbeschränkung gar nicht.
- Ausnahme für Schriften: Schriften dürfen zusätzlich unter SIL OFL 1.1 stehen (entschieden am 08.12.2026 in Vertretung des Nutzers; der Nutzer wird im Abschlussbericht informiert). Die Ausnahme gilt nur für Schriftdateien, nicht für Code; der Lizenztext liegt neben der Schriftdatei. Betrifft derzeit Inter (`docs/design.md`).
- Kleine und mittlere Funktionen selbst bauen statt eine Abhängigkeit aufzunehmen. Ausnahme: Kryptografie (zum Beispiel Passwort-Hash) kommt immer aus einer etablierten Bibliothek.
- Das Projekt selbst steht unter `AGPL-3.0-or-later` (Feld `license` in `package.json`). Eine Datei `LICENSE` mit dem vollen Text fehlt noch.
- **Bekannte Lizenzfallen** (laut älterem Konzept des Nutzers, Stand 02.12.2026, nicht nachgeprüft; vor jeder Nutzung selbst prüfen): TimescaleDB (wichtige Teile unter einer eigenen Lizenz des Herstellers, nicht nur Apache 2.0), immudb (Business Source License), Restate (Business Source License), Stalwart (AGPL). Keiner dieser Bausteine ist für Version 1 vorgesehen.
- **Fremde Projekte als Lesequelle, nicht als Baustein.** Für Rechte (OpenFGA, Cedar), Erkennen personenbezogener Daten (Presidio) und dauerhafte Ausführung von Agentenläufen (DBOS, Temporal) dienen bekannte Projekte nur als Vorbild in den Research-Blöcken; gebaut wird selbst in TypeScript.

## Erster Implementierungsschritt

Task_03 legt die drei Workspaces an und installiert React, Vite, Fastify und den Datenbankzugriff. Davor die aktuelle Dokumentation dieser Bausteine lesen, nicht aus dem Gedächtnis arbeiten. Kein Generator wurde bisher ausgeführt.

## Offene Entscheidungen

| Punkt | Wird entschieden in |
|---|---|
| Datenbankzugriff: Drizzle ORM bestätigen oder ersetzen | Task_03 |
| Form der Schnittstelle zwischen Oberfläche und Server (gemeinsame Schemata) | Task_03 |
| Bibliothek für Passwort-Hash und Sitzungen | Task_03 |
| Laufende Aktualisierung der Oberfläche (Ereignisstrom, Chat) | Task_04 oder Task_13 |
| Testumgebung für React-Bausteine in Vitest | Task_03 |
| Zeilenschutz in PostgreSQL (Row Level Security) sofort oder erst mit den Rechten einschalten | Task_03, spätestens Task_06 |
| Feste Darstellung der Ereignisfelder für die Hash-Kette, Befehl des Prüfprogramms | Task_04 |
| Hosting und automatische Prüfung bei jedem Commit (CI) | noch offen, nicht Teil von Version 1 |

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
