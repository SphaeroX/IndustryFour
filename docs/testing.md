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

# Echte Modell-Tests (kosten Geld, nur mit dem Nutzer; ohne LIVE_MODEL_TESTS=1 übersprungen)
LIVE_MODEL_TESTS=1 npm run test:live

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

```bash
# Bildvergleich: Referenzbilder aus den abgenommenen Design-Dateien neu aufnehmen
# (nur nach abgenommener Design-Änderung; vorher npm run design:sync)
npx playwright test design-match --update-snapshots -g "design reference"

# Lizenzliste neu schreiben / Gestaltung aus dem Design übernehmen
npm run licenses
npm run design:sync

# Hash-Kette des Ereignisprotokolls nachrechnen (ohne die Anwendung zu starten)
npm run audit:verify                                   # alle Firmen der Entwicklungsdatenbank
npm run audit:verify -- --tenant <firmen-id>           # eine Firma
npm run audit:verify -- --database-url <url>           # andere Datenbank, Adresse der Rolle industryfour_audit
```

Das Prüfprogramm meldet je Firma `OK` mit der Zahl der Ereignisse oder `BROKEN` mit der ersten Bruchstelle (Nummer, Ereignis, erwarteter und gefundener Hash); Rückgabewert 0, 1 (Bruch) oder 2 (Prüfung nicht möglich). Es verbindet sich seit Task_06 als nur lesende Rolle `industryfour_audit` (`AUDIT_DATABASE_URL` in `.env`, angelegt von `npm run db:migrate`); ohne diese Angabe endet es mit 2, auf `DATABASE_URL` fällt es nicht zurück. Nach einem Testlauf ist auch `industryfour_test` ohne Befund: Tests, die die Kette absichtlich brechen, stellen sie danach wieder her (`whileTampered()`).

### Testumgebung

- **Datenbanken:** Die Integrationstests legen vor jedem Lauf die Datenbank `industryfour_test` neu an und wenden alle Migrationen an (`tests/integration/global-setup.ts`). Die Browser-Tests machen dasselbe mit `industryfour_e2e`. Die Entwicklungsdatenbank `industryfour` bleibt unberührt. Voraussetzung: `npm run db:up`.
- **Hilfen:** `tests/support/database.ts` (Verbindung als Eigentümer und als Anwendungsrolle), `tests/support/app.ts` (`createTestApp({ clock, authorize })`, `signUp()` mit eindeutiger Mail-Domain je Test), `tests/support/events.ts` (`eventsOf()` liest die Kette einer Firma als Eigentümer; `tamperWithEvents()` und `whileTampered()` ändern das Protokoll an der Schutzschicht vorbei, nur in dieser Transaktion, und stellen es wieder her). Jeder Test arbeitet in einer eigenen Firma; die Dateien laufen parallel.
- **Zeit in Tests:** nie die Systemzeit. `createTestApp({ clock: manualClock('2026-12-08T08:00:00.000Z') })` und `clock.set()`/`clock.advance()` aus `packages/core`; Ereignisse tragen dann genau diese Zeit.
- **Aktionen in Tests:** `buildActionCatalog({ clock, authorize })` mit `rightsAuthorizer` (wie die Anwendung), `allowAll` (nur Tests) oder einer verweigernden Prüfung; `catalog.run(db, tenantId, { actor }, name, input)`.
- **Rechte in Tests (seit Task_06):** Der Gründer einer Testfirma hat die Vorlage `ceo`; weitere Akteure ohne `roleTemplate` haben keine Rechte. Rechte gibt man über `POST /api/actors/:id/permissions` oder beim Anlegen mit `roleTemplate`. Das Testorakel ist die Entscheidungstabelle `tests/fixtures/permissions/decision-table.ts` (Fälle O-01 bis O-38 aus `docs/research/Task_06-rechtemodell.md`), geprüft in `tests/unit/permissions/decision-table.test.ts`.
- **Prüfprogramm in Tests:** `tests/support/database.ts` setzt `AUDIT_DATABASE_URL` auf die Testdatenbank (`testAuditUrl()`); die Migration in `global-setup.ts` legt die Rolle mit Passwort an.
- **Lücken und Zeilenschutz:** `tests/integration/permissions/access-gaps.test.ts` (jede Route und Aktion nennt ihre Rechteprüfung) und `tests/integration/db/row-level-security.test.ts` (jede Tabelle mit `tenant_id` hat Zeilenschutz und Richtlinie; Anwendungsrolle ohne Firma sieht nichts; Rolle des Prüfprogramms nur lesend). Beide mit Gegenprobe.
- **Playwright startet seine Server selbst** (`playwright.config.ts`): API auf Port 3101 (`scripts/e2e-server.ts`), Oberfläche auf 5174 (Vite, leitet `/api` an 3101), abgenommene Design-Dateien auf 5175 (`scripts/serve-design.ts`). Die Ports von `npm run dev` (3000, 5173) und dessen Vite-Sperre stören nicht (siehe unten).
- **Formate:** Projekt `desktop` (1366 × 900) und `mobile` (375 × 812, Pixel 5 mit Pixeldichte 1); Sprache `de-DE`, Zeitzone `Europe/Berlin`.
- **Bildvergleich (`tests/e2e/design-match.spec.ts`):** Ein Test fotografiert den Zustand aus `docs/design/screens/` und speichert ihn als Referenz; ein zweiter fotografiert denselben Zustand der Anwendung und vergleicht ihn mit genau diesem Bild (gemeinsame Datei über `snapshotPathTemplate`, Ordner `tests/e2e/__screenshots__/`). Bewegliche Inhalte werden abgedeckt (`.event-time`) oder je Screen über `hide` unsichtbar gemacht (Datum, Kennungen, Hashes im Prüfpfad); die Kästen behalten ihre Größe, die Anordnung bleibt vergleichbar. **Regel (seit den Nacharbeiten zum Agentenkern):** Verborgener Text behält seine Breite und kann umbrechen; Text, dessen Länge vom Tag des Laufs abhängt (Wochentag, Monatsname, ausgeschriebenes Datum, Monatsauswahl), wird deshalb vor der Aufnahme über `freeze` (Selektor → Text des Designs, z. B. `DESIGN_DAY`) durch den Text des abgenommenen Designs ersetzt und erst dann verborgen. Ein `freeze`-Selektor, der nichts trifft, lässt den Test scheitern. Zeiten und Daten mit fester Stellenzahl (`HH:MM`, `TT.MM., HH:MM`) brauchen kein `freeze`; neue Datumsformate in einer Szene entweder mit fester Stellenzahl oder mit `freeze`. Firmen für den Vergleich haben deshalb gleich lange Mail-Domains wie das Design. Erlaubt sind 400 abweichende Bildpunkte (Kantenglättung der Symbole); Anmelden und Firma anlegen liegen bei 0, die Startseite bei etwa 150 bis 250. Ein Screen kann mit `act` nach dem Laden noch Schritte ausführen (z. B. ein Formular öffnen). Das Organigramm (Task_05) baut die Beispielfirma des Designs über die Schnittstelle auf (`lindnerOrgChart()`), jede Vergleichsfirma eigenständig; die gemeinsame Lindner-Firma der Startseite bleibt unverändert, sonst ändert sich deren Bild.
- **Aufgaben (seit Task_07):** `tests/unit/tasks/` (Zustandsautomat vollständig aus der Tabelle erzeugt, Zuweisungsregeln, Eingabeschemas), `tests/integration/tasks/tasks.test.ts` (Regeln, Kette bis zum Vorgesetzten, gleichzeitige Annahme mit `Promise.all`, Fristlauf doppelt, Dokumentationspflicht, Sichtbarkeit, zweite Firma, 401), `tests/integration/actions/follow-up.test.ts` und `tests/e2e/tasks.spec.ts`. Den Fristlauf ruft ein Test direkt auf (`sweepTaskDeadlines(db, catalog, clock)`) nach `clock.advance()`. Sitzungen laufen nach 12 Stunden ab: Wer die Test-Uhr weiter stellt, meldet die Beteiligten danach neu an (`relogin()` im Test).
- **Freigaben (seit Task_08):** `tests/unit/approvals/` (Zustände, Entscheiderkette, Dauerfreigabe-Rahmen, Geld in Cent), `tests/integration/approvals/approvals.test.ts` (eingefrorene Werte, Spitze, Agentenkette, einmal ausgeführt auch bei gleichzeitigen Entscheidungen, Prüfwert alt oder manipuliert, gefälschter Entscheider, Umgehung über den Katalog, Selbstfreigabe und Agent als Entscheider an der Datenbank vorbei, Überarbeitung, Stufe „nur mit Freigabe“, Firmenregel, Eskalation, Sichtbarkeit, zweite Firma, 401), `tests/integration/approvals/standing-approvals.test.ts` (Rahmen, Grenzen je Nutzung und Zeitraum, abgelaufen und widerrufen über die Uhr, gleichzeitige Nutzungen), `tests/unit/web/approval-facts.test.ts` und `tests/e2e/approvals.spec.ts`. Jede Umgehungsregel hat einen Test, der die Ablehnung erwartet. Den Fristlauf ruft ein Test direkt auf (`sweepApprovalDeadlines(db, catalog, clock)`).
- **Stellen unterhalb der Spitze entstehen in Tests über eine Freigabe** (seit Task_08): `POST /api/actors` antwortet einem Nicht-Spitzen-Akteur 202 mit dem Antrag; die Spitze genehmigt ihn (`hiredThroughApproval()` in `tests/integration/permissions/rights-model.test.ts`). Eine Abkürzung ohne Freigabe gibt es auch in Tests nicht. Die Spitze legt direkt an (ihr Antrag gilt als entschieden). Die Bildvergleiche der Freigaben bauen ihre Firmen in `tests/e2e/support/approval-scenes.ts`.
- **Modell-Schicht (seit Task_09):** Kein Test spricht einen echten Anbieter an. `createTestApp()` und der API-Server der Browser-Tests (`scripts/e2e-server.ts`) bekommen Anschlüsse ohne Schlüssel und Adresse, egal was in `.env` steht; nur das Testmodell ist da. Das Testmodell (`createTestModel()` aus `apps/server/src/models/test-model.ts`) spielt mit `script(...)` Antworten, Werkzeugaufrufe, Tokenzahlen, Fehler (`{ error: 'overloaded', retryAfterMs }`) und Hängen bis zum Abbruch (`{ hang: true }`) ab und merkt sich jede Eingabe (`calls`, `receivedText()`); mit `createTestModel({ kind: 'claude' })` steht es im Platz eines echten Anschlusses. Die echten Anschlüsse laufen in `tests/unit/models/` gegen einen nachgestellten Anbieter-Server (`startFakeServer()` aus `tests/support/fake-http.ts`, Port frei auf 127.0.0.1, zeichnet jede Anfrage auf). `tests/integration/models/model-layer.test.ts` prüft Wahl nach Datenklasse, Ablehnung ohne Kontakt (der nachgestellte Server sah keine Anfrage), Wiederholen mit eingespeister Pause (`sleep`), Zeitlimit, Abbruch, ein Ereignis je Aufruf, Schlüssel nie in Ereignissen, Protokollen oder Wortlaut, zweite Firma und die Andockstellen für Task_10 und Task_11. `tests/unit/architecture/model-boundary.test.ts` hält die Grenze (mit Gegenprobe). Seit Task_10 kennt ein Fehler-Schritt Tokens (`{ error: 'timeout', usage: [100, 40] }`); die Schicht meldet die Summe über alle Versuche (`tests/integration/models/model-usage.test.ts`).
- **Platzhalter (seit Task_10):** Testorakel sind zwei Korpora: `tests/fixtures/placeholders/corpus.ts` (Glossar der Schraubenwerk Lindner GmbH, Fälle mit markierten Angaben, Gegenbeispiele, bekannte Lücken mit `expectedLeak`) mit festen Schwellen in `tests/unit/placeholders/corpus.test.ts` (Leckquote Glossar und Muster ≤ 2 %, alle Angaben ≤ 15 %, Fehlalarme ≤ 5 %), und das zurückgehaltene `holdout-corpus.ts`, das ohne Kenntnis des Codes geschrieben wurde und nur gemessen wird (keine Schwelle; nicht daran nachbessern, sonst ist es keine Schätzung mehr). Jeder Lauf gibt die Zahlen aus (`--reporter=verbose` zeigt sie). `offline.test.ts` belegt, dass die Erkennung ohne Netz läuft. Der Filter wird in `tests/integration/placeholders/placeholder-filter.test.ts` mit dem Testmodell im Claude-Platz und eigener Stammdaten-Quelle (`glossary: [...defaultGlossarySources, async () => GLOSSARY]`) geprüft.
- **Kosten und Budgets (seit Task_11):** Testorakel in `tests/fixtures/costs/cost-examples.ts` (Kosten je Aufruf von Hand gerechnet, Rundung je Aufruf, Anzeige, Monatsgrenzen in Europe/Berlin), geprüft in `tests/unit/costs/cost-calculation.test.ts`. `tests/integration/costs/budgets.test.ts` läuft gegen die echte Testdatenbank mit dem Testmodell im Claude-Platz und eingestellter Uhr (`manualClock`): Buchung gemessen, geschätzt und unbekannt, Warnung und Erschöpfung je einmal, Ablehnung ohne Kontakt, 25 gleichzeitige Aufrufe gegen ein knappes Budget (beobachtete Summe nie über dem Budget, danach nichts mehr reserviert), Filter-Ausnahme und verwaiste Reservierung, Monatswechsel, Freigabe einer Budgeterhöhung und Mandantentrennung. Browser: `tests/e2e/costs.spec.ts` und Bildvergleich `ai-costs`.
- **Agenten-Laufzeit (seit Task_12):** Testorakel O-01 bis O-20 aus `docs/research/Task_12-agenten-laufzeit.md`. `tests/unit/agents/agent-runtime.test.ts` (Werkzeug-Sperre, Grenzen, Gedächtnis, Zustände), `tests/integration/agents/agent-loop.test.ts` (Schleife, Freigabe, Grenzen, Budget, Kettentiefe, Platzhalter, eingeschleuste Anweisungen, Zweierregel, keine Selbständerung) und `agent-recovery.test.ts` (zwei gleichzeitige Starts, Absturz nach Modell- oder Werkzeugschritt ohne doppelte Wirkung, Neustart mit wartender Freigabe und gehaltenem Agenten, Halt je Agent, Bereich und Firma, Not-Aus bricht einen hängenden Aufruf ab, Mandantentrennung). Tests rufen den Takt selbst auf: `app.agents.tick(tenantId)` beschränkt ihn auf eine Firma, weil die Dateien parallel gegen dieselbe Datenbank laufen. Abstürze spielt `createTestApp({ agentRuntime: { crashAfter: 'model_step' | 'tool_step', leaseOwner } })` nach (`SimulatedCrash`). Jedes Drehbuch des Testmodells enthält genau die Schritte, die der Lauf verbraucht; Reste würden im nächsten Test weiterspielen. Browser: `tests/e2e/agents.spec.ts` (Aufgabe erledigt, Antrag von einem Menschen genehmigt, Not-Aus und Fortsetzen) mit dem Takt des e2e-Servers alle 5 s; das Drehbuch ist eines für den ganzen Server, deshalb nehmen sich die Tests, die es schreiben, eine Sperre (`test-results/.agent-script-lock`), und Firmen der übrigen Tests erlauben kein Modell. **Seit den Nacharbeiten zum Agentenkern** liegt die Sperre in `tests/e2e/support/script-lock.ts` (`withScriptLock(page, run)`, eine Fassung für alle Dateien): Sie wird erst freigegeben, wenn jeder geschriebene Schritt verbraucht ist (`GET /api/dev/test-model/script` liefert `{ remaining }`); vorher gab ein Test sie frei, sobald die Wirkung zu sehen war, und der übrig gebliebene letzte Schritt ("Erledigt.") landete vor dem Drehbuch des nächsten Tests (Ursache der wackelnden `project-rooms.spec.ts` und `chat.spec.ts`). Die Zeit, die ein Test auf die Sperre wartet, zählt nicht gegen seine Zeitgrenze. Ein Test, der Schritte schreibt, die nicht sicher verbraucht werden, scheitert deshalb nach 60 s mit „every scripted step of the test model is used“. Schaltflächen, die ein Formular öffnen und schließen (z. B. „Teilnehmer“ im Projektraum), erst wieder drücken, wenn die vorige Speicherung sichtbar ist.
- **Chat mit Wissensabruf (seit Task_13):** `tests/unit/chat/chat-answer.test.ts` (Verweise nur auf übergebene Treffer, Kennzahlen, ersetzte Zahlen, markierte Blöcke), `tests/unit/web/chat.test.ts` (@-Ansprache, Quellen-Links, Texte der Ablehnungen), `tests/integration/chat/chat.test.ts` (Quelle mit Verweis, erfundene Quelle fällt weg, ehrlich ohne Fund, Negativfälle je Bereich nach der Entscheidungstabelle `tests/fixtures/permissions/decision-table.ts` mit Blick in das Eingabeprotokoll des Testmodells, Zeilenschutz auf Datenbankebene, Firma B, private Verläufe, Kennzahl schlägt die Zahl des Modells, vertraulich → lokales Modell, Platzhalter an Claude mit fester `conversationId`, `bad_placeholder`, kein Modell, kein Preis, Budget aufgebraucht, Vorschlag erst nach Bestätigung und nur mit Recht, eingeschleuste Anweisung, Agent geweckt und Antwort im Chat). Browser: `tests/e2e/chat.spec.ts` (fragen, Quelle öffnen, Aufgabe anlegen, Agent mit @ ansprechen, kein Modell auf Deutsch und Englisch) und die Szenen `chat-empty`, `chat-answer`, `chat-no-model`, `chat-agent` im Bildvergleich. Die Szenen mit Drehbuch nehmen dieselbe Sperre wie `agents.spec.ts` (`tests/e2e/support/chat-scenes.ts`, `withScriptLock`).
- **Postfach und Decision-KI (seit Task_14):** `tests/unit/inbox/` (Antwortformat der Einordnung und der Risikoeinstufung mit leer, zu lang, Zusatzschlüssel, unbekannte Kategorie, unsicher, unzulässige Felder; Auffälligkeitsregeln gegen Handrechnungen) und `tests/unit/web/mail.test.ts`. Integration: `tests/integration/inbox/inbox.test.ts` (Einordnung → Aufgabe nach Typ-Regel, Aufruf ohne Werkzeuge mit markiertem Fremdtext, jeder Ausweichgrund, unzulässiges Feld, eingeschleuste Anweisung, kein Modell und aufgebrauchtes Budget (Preis für das Testmodell über `/api/model-prices`, Obergrenze 1 Cent, ein erster Aufruf mit großer `usage` verbraucht sie), Kostenzeile `systems`, interne Nachrichten ohne Modellaufruf, Eingang von außen weckt einen Agenten, Systemrechte nicht vergebbar, Sichtbarkeit, zweite Firma, 401), `decision-risk.test.ts` (riskant → Freigabe mit Grund `decision_ai`, harmlos → läuft, ungültig/leer/Zusatzschlüssel/Fehler → Freigabe, feste Freigabe bleibt bei „low“, Dauerfreigabe hebt „high“ nicht auf, nur gelistete Aktionen, Menschen nie) und `anomalies.test.ts` (Schleife, Schwelle als Einstellung, Budgetverbrauch mit von Hand gerechneten Buchungen über die Eigentümer-Verbindung, Weiterreichen, nur der Empfänger sieht sie, kein Modellaufruf). Die Tests rufen den Hintergrundlauf selbst auf: `app.inbox.sweepAnomalies(tenantId)`, `app.inbox.classifyPending(tenantId)`. Browser: `tests/e2e/inbox.spec.ts` (Sammeladresse eingeordnet → Aufgabe, Nachricht von außen über `POST /api/dev/inbound-messages`, Auffälligkeit beim Vorgesetzten; die Drehbuch-Sperre wie in Task_13) und die Szenen `mail` (`eingang#postfach`) und `anomalies` (`eingang#auffaelligkeiten`) im Bildvergleich. Der e2e-Server rechnet Auffälligkeiten alle 2 s (`inboxSweep: { intervalMs: 2000 }`).
- **Agenten-Katalog und Helfer (seit Task_15):** `tests/unit/agents/agent-catalog.test.ts` (alle Vorlagendateien gültig, Werkzeuge ⊆ `SELECTABLE_AGENT_TOOLS`, Rollenvorlage bekannt, kein Recht nur für Menschen, kein Auftrag mit Versprechen, Berater ohne Schreibrecht, zusätzliche Datei, verständliche Meldungen für fehlerhafte Dateien) und `tests/unit/agents/helpers.test.ts` (Schnittmenge nach der Entscheidungstabelle `tests/fixtures/agents/helper-decision-table.ts`, auch nach Entzug beim Erzeuger; Weitergabe und Werkzeuge). Integration: `tests/integration/agents/agent-catalog.test.ts` (Katalog aus einem eigenen Ordner über `createTestApp({ agentTemplatesDir })`, Spitze stellt in einem Schritt ein und der Agent arbeitet, Bereichsleitung beantragt: vorher kein Agent, dann Personal- und Budgetantrag, Ablehnung, fehlende Rechte → 403 ohne Antrag, unbekannte Vorlage, Berater kann keine ändernde Aktion des Katalogs ausführen) und `agent-helpers.test.ts` (Helfer per Werkzeug bis zum Ende als deaktiviert im Prüfpfad, nichts über die Rechte des Erzeugers, Höchstzahl, kein Helfer eines Helfers, Entzug wirkt sofort, keine Änderung an sich oder dem Erzeuger, Freigabepflicht bleibt und nennt den Erzeuger, Kosten beim Erzeuger, nie über sein Budget mit drei Helfern, Halt des Erzeugers und der Firma, Aufgabe, Ablaufzeit, Erzeuger deaktiviert). Browser: `tests/e2e/agent-catalog.spec.ts` (Spitze stellt aus dem Katalog ein, der Agent erzeugt einen Helfer, der endet und deaktiviert angezeigt wird; Bereichsleitung beantragt fünf Agenten, die Spitze genehmigt Personal und Budget, fünf arbeitsfähige Agenten; Drehbuch-Sperre wie `agents.spec.ts`).
- **Drehbuch des Testmodells in der Entwicklung (seit Task_12):** Mit `I4_DEV_TEST_MODEL_SCRIPT=1` in `.env` (nie mit `NODE_ENV=production`) nimmt der Server angemeldet `POST /api/dev/test-model/script` mit `{ "steps": [ { "toolCalls": [ { "name": "task.accept", "input": { "taskId": "…" } } ] }, { "text": "Erledigt." } ] }` an (auch `{ "hang": true }`, `{ "error": "overloaded" }`; höchstens 50 Schritte). Dazu in „KI-Modelle“ das Testmodell erlauben (Obergrenze und Modellnamen) und dem Agenten ein Betriebsbudget geben. Kein Anbieter wird angesprochen, nichts kostet Geld. Der e2e-Server hat die Route immer an.
- **Echte Modell-Tests (Projekt `live`, `tests/live/`):** Laufen nur mit `LIVE_MODEL_TESTS=1` und Schlüssel bzw. Adresse und Modellname (`CLAUDE_LIVE_TEST_MODEL`, `LOCAL_LIVE_TEST_MODEL`), sonst übersprungen (in `npm test` als „skipped“ gezählt). Sie kosten Geld und laufen nur mit dem Nutzer: `npm run test:live`. Bis zum Abschluss von Task_09 sind sie nie gelaufen. Seit Task_12 gehört `tests/live/agent.live.test.ts` dazu (ein Agent erledigt eine einfache Aufgabe mit Claude; braucht zusätzlich `CLAUDE_LIVE_TEST_PRICE_INPUT`, `CLAUDE_LIVE_TEST_PRICE_OUTPUT` und die Testdatenbank nach `npm run test:integration`); auch er ist noch nie gelaufen.
- **Laden und Fehler im Browser prüfen:** `page.route('**/api/<pfad>*', …)` hält eine Antwort zurück (Ladezustand) oder bricht sie ab (Fehlerzustand); Beispiel in `tests/e2e/org-chart.spec.ts`.
- **Navigation in Browser-Tests unabhängig von der Breite:** Auf dem Smartphone heißen Ziele der Seitenleiste anders („Mehr“); per Ziel klicken, z. B. `page.locator('a[href="/organization"]:visible').first()`.
- **Browser-Tests und `npm run dev` gleichzeitig (seit den Nacharbeiten zum Agentenkern):** Vite 8 lässt je Zwischenspeicher nur einen Entwicklungsserver zu (`vite:command-lock`, Sperrdatei in `<cacheDir>/lock`). Der Vite-Server der Browser-Tests bekommt deshalb über `WEB_CACHE_DIR` (in `playwright.config.ts`, gelesen in `apps/web/vite.config.ts`) den eigenen Zwischenspeicher `node_modules/.vite-e2e`; beide laufen nebeneinander, in beliebiger Reihenfolge gestartet, und die Sperre bleibt für beide an. Geprüft in `tests/unit/architecture/dev-and-e2e-side-by-side.test.ts` (mit Gegenprobe).
- **Firmen in Browser-Tests** über `tests/e2e/support/tenants.ts` mit der Fixture `request` anlegen, wenn die Seite abgemeldet bleiben soll. Mit `page.request` meldet das Anlegen die Seite als Gründer an, ohne Anmelde-Ereignis (so hat eine neue Firma genau zwei Ereignisse; genutzt im Prüfpfad).
- **Projekträume und Übergabedokumente (seit Task_16):** Entscheidungstabelle `tests/fixtures/permissions/project-decision-table.ts` (Teilnehmer, Kollege derselben Einheit, Entfernter, Leitung, Agent, Helfer mit Schnittmenge, Bereichsleitung, Projektrecht, andere Firma; Fälle PR-01 bis PR-35) in `tests/unit/permissions/project-decision-table.test.ts`; Fachregeln in `tests/unit/projects/project-rules.test.ts`, Dokumenttypen in `tests/unit/documents/document-types.test.ts`, Formular und Raum in `tests/unit/web/documents.test.ts`, `project-room.test.ts`, `project-rights.test.ts`. Integration in `tests/integration/projects/`: `project-rooms.test.ts` (Lesewege, 404 für Nicht-Sichtbares, Zeilenschutz mit zweiter Firma, Brett, Aufgabe ohne Ziel), `documents.test.ts` (eigener Typenordner mit zusätzlichem und kaputtem Typ über `createTestApp({ documentTypesDir })`, Pflichtfeld mit Pfad, unveränderliche Versionen über `withOwnerConnection`, Freigabe und Ablehnung, `own_document`), `room-agents.test.ts` (Wecken nur bei Ansprache, zwei endlos antwortende Agenten bis zur Obergrenze mit Auffälligkeit `room_loop`, Agent legt Dokument an und vor, Datenklasse wählt das Modell, Suche ohne Treffer für Nicht-Teilnehmer mit Blick in `test.calls`, Kosten je Projekt). Browser: `tests/e2e/project-rooms.spec.ts` (vom Projekt bis zur freigegebenen zweiten Version mit Vergleich), `tests/e2e/org-chart-catalog.spec.ts` und die Szene `project-room-empty` (`projektraum#leer`) im Bildvergleich. Eine Szene kann mit `remove` Teile nur im Bild der Anwendung weglassen, die das abgenommene Design nicht hat (als Ergänzung in `docs/design.md` vermerkt).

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
- Bildvergleiche werden nur neu aufgenommen (Befehl oben), wenn das Design geändert und vom Nutzer abgenommen wurde.
- **Jede neue Route braucht einen Test, dass sie ohne Anmeldung `401` liefert,** oder sie steht bewusst in der Liste der öffentlichen Routen in `tests/integration/auth/protected-routes.test.ts`.
- **Rechte-Listen in Tests werden aus `PERMISSIONS` (und `ROLE_TEMPLATES`) aus `packages/core` abgeleitet, nicht abgeschrieben** (seit Task_08): Eine abgeschriebene Liste macht jedes neue Einzelrecht eines späteren Tasks zum roten Test.
- **Jede neue Route deklariert `config.access`, jede neue Aktion ihr Einzelrecht** (seit Task_06); der Lücken-Test prüft das. Neue Einzelrechte bekommen Fälle in der Entscheidungstabelle oder einen Integrationstest mit erlaubtem und verweigertem Fall.

## Teststruktur

| Ordner | Inhalt | Dateiname |
|---|---|---|
| `tests/unit/<bereich>/` | Fachlogik ohne Datenbank und Netz; Testorakel aus den Research-Aufarbeitungen | `<thema>.test.ts` |
| `tests/integration/<bereich>/` | Server mit echter PostgreSQL-Datenbank | `<thema>.test.ts` |
| `tests/e2e/` | Abläufe im Browser, Bildvergleiche | `<ablauf>.spec.ts` |
| `tests/support/`, `tests/e2e/support/` | gemeinsame Hilfen für Tests | sprechend benannt |
| `tests/fixtures/` | Testdaten (Szenarien, Handrechnungen, vorgegebene Modellantworten) | sprechend benannt |

- Testnamen sind englisch und beschreiben das erwartete Verhalten.
- Tests mit Datenbank räumen hinter sich auf oder arbeiten in einer eigenen Firma je Test, damit sie in beliebiger Reihenfolge laufen.
- Simulationstests verwenden einen festen Startwert und die Uhr-Schnittstelle, nie Systemzeit oder Systemzufall.
- Eigenschaftstests (zum Beispiel „höherer Preis führt nie zu mehr Nachfrage“) sind ab Task_20 vorgesehen. Eine Bibliothek dafür ist noch nicht installiert; Auswahl mit Lizenzprüfung im betreffenden Task.

---
Pflege: Bei Änderungen an Testing-Suite oder -Strategie diese Datei sofort aktualisieren.
