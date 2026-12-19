# Task_31: DeepSeek als zweiter Cloud-Anbieter

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_31.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine Firma kann statt Claude (oder neben Claude) DeepSeek als Cloud-Modell verwenden, zum Beispiel das günstige Modell `deepseek-flash`. Eigentümer und Geschäftsführung legen in den Modell-Einstellungen selbst fest, welcher Anbieter welche Datenklasse sieht und welche Modelle Decision-KI und Arbeitsmodell sind. DeepSeek kann Claude damit vollständig ersetzen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Version 1 ist abgeschlossen (Task_30 archiviert). Auftrag des Nutzers vom 19.12.2026: „Kann ich auch DeepSeek API verwenden mit flash model? Wenn nein implementiere es.“
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.7 (Modell-Schicht, Datenklassen); Task_09 (Modell-Schicht, Anbindungen), Task_10 (Platzhalter), Task_11 (Kosten, Preisliste).
- **Entscheidungen des Nutzers (19.12.2026):**
  - Bestehende Tests, die die Liste aller Anschlüsse exakt vergleichen, dürfen um `deepseek` ergänzt werden; abgeschwächt wird nichts.
  - DeepSeek soll Claude komplett ersetzen können; Eigentümer und Geschäftsführung legen selbst fest, womit sie arbeiten. Neue Firmen starten unverändert mit Claude; DeepSeek sieht nichts (`none`), bis die Firma es einstellt. Platzhalter für DeepSeek sind wie bei Claude standardmäßig an.
- **API-Stand (Dokumentation api-docs.deepseek.com, gelesen am 19.12.2026):** OpenAI-kompatibel, `POST https://api.deepseek.com/chat/completions`, `Authorization: Bearer`. Modelle `deepseek-flash` (V4.1-Flash) und `deepseek-v4-pro`. Denkmodus ist standardmäßig an; die Antwort trägt `reasoning_content`, das bei Werkzeugaufrufen in jedem weiteren Zug mit der Assistenten-Nachricht zurückgeschickt werden muss (sonst 400). `usage.prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`. Fehler 402 = Guthaben aufgebraucht. Preise je 1 Mio. Tokens (Spitzenzeit, außerhalb halb so teuer): flash 0,30 $ Eingabe, 0,006 $ Cache-Treffer, 1,20 $ Ausgabe; v4-pro 1,32 $ / 0,044 $ / 3,96 $. Daten werden laut Datenschutzerklärung in China verarbeitet.

## Umfang

**Gehört dazu:**

- Neuer Anschluss `deepseek` in der Modell-Schicht (eigene Datei unter `apps/server/src/models/connectors/`), Schlüssel und Adresse nur aus `.env` (`DEEPSEEK_API_KEY`, `DEEPSEEK_API_URL`).
- Übersetzung von Werkzeugaufrufen, Denkinhalt (`reasoning_content` als Anbieter-Teil, im nächsten Zug zurück), Verbrauch inkl. Cache-Treffern, Abbruchgründen und Fehlercodes.
- Routing: Datenklassen-Obergrenze, Decision- und Arbeitsmodell, Platzhalter je Firma für DeepSeek; Reihenfolge bei mehreren erlaubten Anschlüssen Claude, DeepSeek, lokal, Test.
- Speicherung der Einstellungen (Migration), Aktion `model_settings.update` mit optionalen DeepSeek-Feldern, Einstellungsansicht mit DeepSeek-Spalte.
- Startpreise für `deepseek-flash` und `deepseek-v4-pro` (Spitzenpreis, der vorsichtige Wert).
- Doku (`docs/architecture.md`, `.env.example`, `docs/simulation-starten.md`), gekennzeichneter Live-Test.

**Gehört nicht dazu:**

- Ein echter Aufruf bei DeepSeek ohne Absprache mit dem Nutzer (kostet Geld).
- Zeitabhängige Preise (Spitzen-/Nebenzeit); es gilt der Spitzenpreis.
- Streaming, Bildeingaben, Anthropic-kompatibler Endpunkt.

## Hinweise und Tipps

- Die OpenAI-kompatible Übersetzung des lokalen Anschlusses ist das Vorbild; gemeinsame Teile nicht kopieren, sondern teilen.
- Ein vergessenes Etikett darf nie dazu führen, dass etwas in die Cloud geht: DeepSeek ist ein Cloud-Anschluss wie Claude, nie ein Ersatz für den lokalen.
- Der Schlüssel taucht in keinem Ereignis, keiner Fehlermeldung und keinem Protokoll auf (bestehender Test als Vorbild).

## Umsetzungsschritte

1. Kern: Anschlussart, Standardeinstellungen, Reihenfolge, Eingabe der Einstellungen, Platzhalter, Startpreise.
2. Anschluss `deepseek` gegen einen nachgestellten Server.
3. Speicherung, Aktion und Ansicht der Einstellungen.
4. Doku, Live-Test, `.env.example`.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/models && npx vitest run --project integration tests/integration/models tests/integration/placeholders/placeholder-filter.test.ts tests/integration/demo/demo-tenant.test.ts && npx playwright test tests/e2e/model-settings.spec.ts` (von Hand, kostet Geld: `LIVE_MODEL_TESTS=1 DEEPSEEK_LIVE_TEST_MODEL=deepseek-flash npx vitest run --project live tests/live/models.live.test.ts`)

- Der Anschluss übersetzt Anfrage, Werkzeugaufrufe, Denkinhalt, Verbrauch und Fehler (nachgestellter Server).
- Ohne Schlüssel oder Adresse meldet er sich als nicht eingerichtet.
- Eine Firma, die Claude auf `none` und DeepSeek auf `internal` stellt, arbeitet nur noch mit DeepSeek; eine neue Firma bleibt bei Claude.
- Vertrauliche Eingaben gehen nie an DeepSeek, solange seine Obergrenze darunter liegt.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Die Modell-Einstellungen zeigen und speichern DeepSeek (Obergrenze, Modelle, Platzhalter).
- [x] `.env.example` und `docs/` beschreiben die Einrichtung von DeepSeek.

## Offene Fragen / Annahmen

- Ob DeepSeek API-Eingaben zum Training nutzt, ließ sich nicht belegen; deshalb sieht DeepSeek standardmäßig nichts.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Anschluss `deepseek` (OpenAI-kompatibel, Denkinhalt als Anbieter-Teil hin und zurück, 402 → `quota_exceeded`), Routing und Einstellungen (Migration `0029_deepseek.sql`, Aktion mit optionalen DeepSeek-Feldern), Seite „KI-Modelle“ mit DeepSeek, Startpreise `deepseek-flash`/`deepseek-v4-pro`, Live-Test, Doku. Abweichung: Cache-Treffer werden als volle Eingabe gezählt, weil die Tokenzählung der Modell-Schicht kein Cache-Feld hat (vorsichtiger Preis).
- **Learnings & Stolpersteine:** `ModelConnectors` als festes `Record` hätte rund 40 Test-Aufbauten gebrochen; DeepSeek ist dort optional. Der Bildvergleich `model-settings` braucht den ergänzten Entwurf in `docs/design/screens/geruest.html` und neue Referenzbilder (`-g "design reference: model-settings" --update-snapshots`, danach die App ohne Aktualisierung prüfen). Den Denkinhalt muss DeepSeek bei Werkzeugen im nächsten Zug zurückbekommen, sonst 400.
- **Wichtige Entscheidungen und ihre Gründe:** Nutzer (19.12.2026): DeepSeek kann Claude vollständig ersetzen, die Firma entscheidet selbst; neue Firmen starten mit Claude, DeepSeek sieht nichts (Daten in China, Training mit API-Eingaben nicht ausgeschlossen). Platzhalter an wie bei Claude. Preise zum Spitzenpreis (vorsichtig).
- **Auswirkungen auf Folge-Tasks:** Weitere Cloud-Anbieter folgen demselben Muster (Eintrag in `Roadmap/README.md`). Der erste echte DeepSeek-Aufruf steht aus und braucht die Zustimmung des Nutzers.
- **Hinweise zu Tests und Befehlen:** Task-Testbefehl siehe oben; Live-Test von Hand mit `LIVE_MODEL_TESTS=1 DEEPSEEK_API_KEY=… DEEPSEEK_API_URL=https://api.deepseek.com DEEPSEEK_LIVE_TEST_MODEL=deepseek-flash npx vitest run --project live tests/live/models.live.test.ts`. Bestehende Tests mit Freigabe des Nutzers ergänzt: `routing.test.ts`, `placeholder-filter.test.ts`, `demo-tenant.test.ts`, `model-settings.spec.ts` (Claude-Zeile), `cost-calculation.test.ts` (Prüfdatum DeepSeek), `model-boundary.test.ts` (Adresse von DeepSeek).
