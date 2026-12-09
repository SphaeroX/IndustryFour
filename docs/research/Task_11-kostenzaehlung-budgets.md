# Task_11: Kostenzählung und Betriebsbudgets – Aufarbeitung

Stand: 09.12.2026. Grundlage: `docs/Konzept.md`, Abschnitte 5.6 (Betriebsbudget, Kosten ehrlich ausweisen) und 5.7 (Kostenzählung); Task_11; Andockstelle `guard` der Modell-Schicht (Task_09) mit der Tokensumme über alle Versuche (Task_10). Diese Aufarbeitung entstand vor dem Code und legt Einheit, Formeln, Kennzeichen, das Verfahren gegen Überziehen, die Zeiträume und die Testorakel fest.

**Kurzfassung.** Kosten eines Aufrufs = gemeldete Tokens mal Preis der Preisliste, gerechnet als ganze Zahl in **Mikro-Einheiten der Währung** (1 µ$ = 0,000001 US-Dollar), je Aufruf einmal **aufgerundet**. Die Preisliste ist Daten: mitgelieferte Startwerte (Stand der Dokumentation vom 09.12.2026, vom Nutzer zu prüfen) und je Firma gepflegte Einträge mit „gültig ab“ und „zuletzt geprüft“; eine Buchung hält ihren Preis fest und wird nie umbewertet. Jede Buchung trägt das Kennzeichen **gemessen**, **geschätzt** oder **unbekannt**. Gegen Überziehen bei Gleichzeitigkeit wird **vor** dem Aufruf eine **obere Schranke** der Kosten reserviert (Zeilensperre auf dem Verbrauchsstand), danach mit dem echten Verbrauch abgerechnet. Unter der dokumentierten Annahme „höchstens ein Token je Byte“ überschreiten Abgerechnetes und Reserviertes das Budget nie; die Restüberziehung ist dann 0. Zeitraum ist der Kalendermonat in der Zeitzone der Firma nach der Firmen-Uhr.

## 1. Was die Anbindungen melden

### 1.1 Claude (Anthropic Messages API)

Die Antwort trägt `usage` mit getrennten Zählern (Quelle: Anthropic, Pricing und Prompt Caching, https://platform.claude.com/docs/en/about-claude/pricing, abgerufen 09.12.2026; Skill `claude-api`, Stand 03.11.2026):

| Feld | Bedeutung | Preis |
|---|---|---|
| `input_tokens` | Eingabe, die nicht aus dem Zwischenspeicher kam | Grundpreis Eingabe |
| `cache_creation_input_tokens` | in den Zwischenspeicher geschrieben (aufgeteilt in `ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`) | 1,25 × Eingabe (5 Min.), 2 × Eingabe (1 Std.) |
| `cache_read_input_tokens` | aus dem Zwischenspeicher gelesen | 0,1 × Eingabe (meist), 0,05 × bei Opus 5.5 und Sonnet 5.5, 0,025 × bei Fable/Mythos 5.1 und 5.2 |
| `output_tokens` | erzeugte Ausgabe, Denken eingeschlossen | Grundpreis Ausgabe |

Die drei Eingabezähler sind getrennt; die gesamte Eingabe ist ihre Summe. Die Anbindung `connectors/claude.ts` setzt heute **kein** `cache_control`, es entstehen also keine Zwischenspeicher-Tokens; sie liest nur `input_tokens` und `output_tokens`. Die Preisliste bildet Schreiben und Lesen trotzdem ab (Spalten), damit ein späterer Task Zwischenspeicher nutzen kann, ohne die Preisliste umzubauen.

Weitere Preisregeln laut Anbieter, die Version 1 **nicht** braucht und deshalb nicht abbildet (die Anbindung nutzt sie nicht): Stapelverarbeitung (Batch API) −50 % auf alle Tokenarten; Datenhaltung in den USA (`inference_geo: "us"`) × 1,1; schneller Modus (`speed: "fast"`) mit eigenem Preis (Opus 5.5: 8 $ / 40 $); Werkzeug-Systemprompt (bei Opus 5.5 286 Tokens) steckt bereits in `input_tokens`; Websuche 10 $ je 1.000 Suchen (keine Server-Werkzeuge in Version 1). **Haiku 5.5** hat zwei Preisstufen je nach Länge der Eingabe (bis 100.000 Tokens 0,10 $ / 0,50 $, darüber 0,50 $ / 2,50 $). Eine Stufe je Eingabelänge bildet die Preisliste in Version 1 nicht ab; Haiku 5.5 liegt deshalb **nicht** in den Startwerten (Folge: siehe Abschnitt 3, „kein Preis“).

**Fehler und Abbrüche.** Eine Fehlerantwort (HTTP 4xx/5xx, Überlastung 529) trägt kein `usage`; die Anbindung meldet dann `null`. Eine Ablehnung durch die Sicherheitsprüfung kommt als HTTP 200 mit `stop_reason: "refusal"` und mit `usage` (gemessen). Bricht der Server selbst ab (Zeitlimit, Abbruch durch den Aufrufer), weiß niemand, wie weit der Anbieter gerechnet hat: Die Anbindung arbeitet ohne Streaming, also gibt es keine Teilmeldung. Ob der Anbieter einen solchen Aufruf berechnet, ist nicht dokumentiert; vorsichtig ist anzunehmen, dass er ihn berechnet.

### 1.2 Lokales Modell (OpenAI-kompatibel)

`connectors/local.ts` liest `usage.prompt_tokens` und `usage.completion_tokens` (Format der OpenAI-kompatiblen Schnittstelle, wie sie Ollama, llama.cpp-Server und vLLM anbieten). Manche Server lassen `usage` weg; dann `null`. Ein lokales Modell hat **keinen Preis je Aufruf** (Strom und Rechner sind Fixkosten des Betriebs). Es bekommt deshalb nur einen Preis, wenn ihn jemand ausdrücklich einträgt (auch 0).

### 1.3 Testmodell

Meldet feste Zähler (Standard 10 / 5), auf Wunsch je Schritt andere oder `null`. Es kostet nichts; der mitgelieferte Startwert ist 0 (gemessen, ehrlich). Tests, die Budgets prüfen, tragen für das Testmodell einen eigenen Preis in die Preisliste der Firma ein.

## 2. Einheit und Formeln

### 2.1 Einheit

Kosten einzelner Aufrufe liegen weit unter einem Cent (1.000 Eingabe-Tokens bei Opus 5.5: 0,4 Cent; bei Haiku 4.5: 0,1 Cent). Cent genügt also nicht. Gewählt: **Mikro-Einheit** `µ` = 10⁻⁶ der Währung, als ganze Zahl (`bigint` in der Datenbank, sichere Ganzzahl in TypeScript). Spaltennamen enden auf `_micros`.

- Preis `P` in **µ je Million Tokens** (µ/MTok) = Preis in $/MTok × 10⁶. Beispiel: 4 $/MTok → `P = 4.000.000`; 0,10 $/MTok → `P = 100.000`. Damit ist jeder veröffentlichte Preis bis auf 10⁻⁶ $/MTok exakt als ganze Zahl darstellbar (kleinster veröffentlichter Wert 0,01 $/MTok = 10.000).
- Kosten eines Aufrufs in µ:

  `K = ⌈ (n_in·P_in + n_out·P_out + n_w5·P_w5 + n_w1·P_w1 + n_r·P_r) / 10⁶ ⌉`

  mit `n` = Tokens je Art. Der Zähler wird **exakt** mit `BigInt` gerechnet (ein Produkt kann 10¹⁶ erreichen, über `Number.MAX_SAFE_INTEGER ≈ 9·10¹⁵`), gerundet wird **einmal je Aufruf, nach oben**.
- **Rundungsfehler**: je Aufruf `0 ≤ K − K_exakt < 1 µ`. Über `N` Aufrufe höchstens `N` µ, und immer zu Lasten des Budgets (nie zu wenig gezählt). Bei einer Million Aufrufen höchstens 1 $.
- Ein Budget in Cent (Eingabe der Menschen) wird mit `× 10.000` zu µ.

**Warum keine Kommazahlen:** `0,1 + 0,2 ≠ 0,3` in IEEE 754; 10.000 Additionen von 0,0004 $ ergeben in Gleitkomma `3.9999999999995`-artige Werte, die bei der Grenzprüfung „≥ 100 %“ kippen. Ganzzahlen summieren exakt.

### 2.2 Anzeige

- Beträge in Cent-Genauigkeit: `formatMicros(K)` rundet **halb auf** auf zwei Nachkommastellen (`5.000 µ = 0,005 $ → 0,01 $`; `4.999 µ → 0,00 $`, angezeigt als „< 0,01 $“, damit ein Verbrauch nie als 0 erscheint).
- Einzelne Aufrufe mit vier Nachkommastellen (`14.000 µ → 0,0140 $`), ebenfalls halb auf, mit „< 0,0001 $“ für Werte unter 50 µ, die nicht 0 sind.
- Prozent eines Budgets: `⌊100 · verbraucht / Budget⌋` (abgerundet, damit „100 %“ erst bei voller Erschöpfung erscheint); die Schwellen prüft das System auf den µ-Werten, nicht auf der Anzeige.

### 2.3 Währung

Der Anbieter rechnet in US-Dollar. Ein Umrechnungskurs wäre eine Annahme mit Geldwirkung, die schwankt. **Entscheidung:** Die KI-Kosten und Betriebsbudgets einer Firma laufen in der Abrechnungswährung des Anbieters, in Version 1 fest `USD`. Jede Preis-, Budget- und Kostenzeile trägt ihre Währung; ein späterer Task (Hauptbuch, Task_18) rechnet beim Buchen in die Firmenwährung um. Abweichung vom Design: Die Entwürfe zeigen Budgets in Euro; die Oberfläche zeigt US-Dollar.

## 3. Preisliste und Kennzeichen

### 3.1 Preisliste

Ein Eintrag: Anschluss (`claude`, `local`, `test`), Modellname, gültig ab (Zeitpunkt nach der Firmen-Uhr), Währung, Preise in µ/MTok für Eingabe, Ausgabe, Schreiben in den Zwischenspeicher (5 Min., 1 Std.), Lesen aus dem Zwischenspeicher, „zuletzt geprüft“ (Datum), Anmerkung. Einträge werden nur hinzugefügt, nie geändert („ändert ein Anbieter seine Preise, kommt ein neuer Eintrag hinzu“).

**Welcher Preis gilt:** Zum Zeitpunkt `t` des Aufrufs der Firmen-Eintrag mit dem spätesten „gültig ab ≤ t“; gibt es keinen, der mitgelieferte Startwert. Die Buchung speichert die verwendeten Preise und die Herkunft (Firmen-Eintrag mit Kennung oder Startwert). Eine Buchung wird **nie** nachträglich umbewertet, auch nicht durch einen Eintrag mit rückwirkendem „gültig ab“.

**Startwerte** (Daten in `packages/core/src/costs/default-model-prices.ts`, jeder Wert mit „Stand der Dokumentation vom 09.12.2026, vom Nutzer zu prüfen“; Quelle: Pricing-Seite, abgerufen 09.12.2026):

| Modell | Eingabe | Ausgabe | Schreiben 5 Min. | Schreiben 1 Std. | Lesen |
|---|---|---|---|---|---|
| `claude-fable-5-2` | 8 | 40 | 10 | 16 | 0,20 |
| `claude-opus-5-5` | 4 | 20 | 5 | 8 | 0,20 |
| `claude-opus-5` | 5 | 25 | 6,25 | 10 | 0,50 |
| `claude-opus-4-8` | 5 | 25 | 6,25 | 10 | 0,50 |
| `claude-sonnet-5-5` | 2 | 10 | 2,50 | 4 | 0,10 |
| `claude-sonnet-5` | 2 | 10 | 2,50 | 4 | 0,20 |
| `claude-sonnet-4-6` | 3 | 15 | 3,75 | 6 | 0,30 |
| `claude-haiku-4-5` | 1 | 5 | 1,25 | 2 | 0,10 |
| Testmodell `test` | 0 | 0 | 0 | 0 | 0 |

(alle Werte in $/MTok; kein Startwert für `local` und Haiku 5.5.)

### 3.2 Kennzeichen

| Kennzeichen | Wann | Betrag |
|---|---|---|
| **gemessen** | Preis bekannt und beide Zähler gemeldet | `K` aus Formel 2.1 |
| **geschätzt** | Preis bekannt, aber mindestens ein Zähler fehlt | fehlende Zähler aus der Schätzung (3.3); Zeitlimit und Abbruch ohne Meldung: die ganze Reservierung (vorsichtig, der Anbieter könnte gerechnet haben); Fehler ohne Meldung, bei denen der Anbieter nichts gerechnet hat (`auth_failed`, `bad_request`, `not_found`, `too_large`, `rate_limited`, `overloaded`, `unavailable`): 0 |
| **unbekannt** | kein Preis für das Modell | kein Betrag (`null`), zählt nicht gegen ein Budget; Tokens werden trotzdem gezeigt |

**Modell ohne Preis (Entscheidung):** Ein Cloud-Modell (`claude`) ohne Preis wird bei jedem Aufruf, für den ein Budget gilt (Agent, oder Firmen-Obergrenze gesetzt), **vor** dem Kontakt abgelehnt (`price_missing`): kein stilles „kostet nichts“. Für Aufrufe ohne Budget (Mensch, System ohne Firmen-Obergrenze) läuft der Aufruf und wird „unbekannt“ gebucht. Ein lokales Modell ohne Preis läuft immer und wird „unbekannt“ gebucht; mit ausdrücklich eingetragenem Preis 0 wird es „gemessen“ mit 0 gebucht.

### 3.3 Schätzung vor dem Aufruf (obere Schranke)

Reservieren braucht eine Zahl, bevor der Anbieter antwortet. Varianten:

| Variante | Vorteil | Nachteil |
|---|---|---|
| Tokenzählung beim Anbieter (`count_tokens`) | genau | zusätzlicher Netzaufruf je Aufruf, Kontakt vor der Prüfung, nur Claude |
| Faustregel 4 Zeichen je Token | nah am Mittel | **keine** Schranke: Code, Zahlen, Umlaute und Platzhalter brauchen mehr Tokens; Unterschätzung bricht die Erhaltungsgröße |
| **Bytes als Schranke** | sicher und lokal | überschätzt etwa vierfach; die Reservierung blockiert kurz einen Teil des Restbudgets |

**Gewählt: Bytes als Schranke.** Alle betrachteten Tokenizer arbeiten byteweise (Byte-Pair-Encoding auf UTF-8-Bytes, Radford et al. 2019, „Language Models are Unsupervised Multitask Learners“, Abschnitt 2.2; SentencePiece mit Byte-Rückfall, Kudo und Richardson 2018). Jedes Token deckt mindestens ein Byte; also gilt `Tokens ≤ Bytes`. Dazu kommt ein fester Aufschlag für Rahmen und Werkzeug-Systemprompt.

- `n_in_max = B + 2.000` mit `B` = UTF-8-Bytes von Anweisung, Nachrichten (als JSON) und Werkzeugbeschreibungen, und zwar **nach** dem Platzhalter-Filter (Platzhalter wie `[PERSON_1]` sind länger als kurze Namen). Die 2.000 decken Rahmen-Tokens und den Werkzeug-Systemprompt (laut Anbieter höchstens 804 bei den gelisteten Modellen) ab.
- `n_out_max = maxOutputTokens` des Aufrufs (Standard 4.096; der Anbieter erzeugt nie mehr).
- Reservierung `R = A · ⌈(n_in_max·P_in + n_out_max·P_out) / 10⁶⌉` mit `A` = höchste Zahl der Versuche (Standard 3), weil jeder Versuch Tokens kosten kann (Task_10: Summe über alle Versuche).
- Zwischenspeicher-Preise gehen nicht ein: Die Anbindung erzeugt keine Zwischenspeicher-Tokens (1.1). Nutzt ein späterer Task Zwischenspeicher, muss die Schranke `P_in` durch `max(P_in, P_w1)` ersetzen.

**Annahme und Grenze:** `Tokens ≤ Bytes + 2.000` je Versuch. Bricht ein Anbieter sie (anderer Tokenizer, Bilder, Server-Werkzeuge), wird der echte Verbrauch trotzdem voll gebucht, und das Budget kann um den Unterschied überzogen werden. Das System weist das aus (Ereignis „erschöpft“ mit dem überzogenen Betrag), es versteckt es nicht.

## 4. Gegen Überziehen bei Gleichzeitigkeit

| Variante | Vorteil | Nachteil |
|---|---|---|
| Prüfung nach dem Aufruf | einfach | N gleichzeitige Aufrufe sehen alle denselben Rest; Überziehung bis N × Aufrufkosten |
| Prüfung vor dem Aufruf ohne Reservierung | einfach | dasselbe Rennen zwischen Prüfen und Buchen |
| Optimistische Sperre (Versionszähler, Wiederholen) | keine Wartezeit | Wiederholungen unter Last, komplizierter |
| **Reservierung unter Zeilensperre** | sicher, verständlich, eine Datenbank genügt | Reservierungen serialisieren sich je Budget (kurz, nur Datenbank) |

**Gewählt: Reservierung unter Zeilensperre** (PostgreSQL `SELECT … FOR UPDATE`, https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS). Ablauf je Aufruf, für jedes Budget, das gilt (Agent und, falls gesetzt, Firmen-Obergrenze; gesperrt in fester Reihenfolge nach Kennung, damit keine Verklemmung entsteht):

1. **Reservieren** (eigene kurze Transaktion, vor jedem Kontakt): Verbrauchszeile des Zeitraums sperren (anlegen, falls neu). Ist `abgerechnet + reserviert + R > Budget`, ablehnen (`budget_exhausted`, ohne Kontakt). Sonst `reserviert += R` und Reservierung mit Zeitraum festhalten.
2. **Aufruf** beim Anbieter.
3. **Abrechnen** (eigene Transaktion, auch bei Fehler, Zeitlimit, Abbruch und bei einer Ausnahme in der Schicht): Zeile sperren, `reserviert −= R`, `abgerechnet += K`, Kostenbuchung mit Kennzeichen anlegen; Schwellen prüfen.

**Erhaltungsgröße** (Testorakel): Nach jedem Schritt gilt `abgerechnet + reserviert ≤ Budget`, solange `K ≤ R` (Annahme 3.3), und nach dem Ende aller Aufrufe ist `reserviert = 0`. Damit ist die **Restüberziehung 0**. Der Preis dafür: Der Stopp greift schon, wenn der Rest nicht mehr für die Schranke eines Aufrufs reicht, also etwas vor 100 % (bei Opus 5.5 mit 4.096 Ausgabe-Tokens und drei Versuchen etwa 0,25 $ plus Eingabe).

**Verwaiste Reservierungen** (Server stürzt zwischen 1 und 3 ab): Beim Start des Servers gelten alle offenen Reservierungen als verwaist und werden wie ein Abbruch ohne Meldung abgerechnet (geschätzt, Betrag = Reservierung). Version 1 läuft in einem einzigen Serverprozess; mehrere Prozesse bräuchten eine Ablaufzeit je Reservierung (Hinweis für Task_12).

**Senken eines Budgets** unter `abgerechnet + reserviert` ist erlaubt; laufende Aufrufe werden fertig abgerechnet, neue abgelehnt.

## 5. Zeiträume

- Zeitraum = **Kalendermonat** in der Zeitzone der Firma (neue Spalte `tenants.time_zone`, Standard `Europe/Berlin`, IANA-Name), gerechnet aus `clock.now()` der Firmen-Uhr (in der Simulation die simulierte Zeit). Schlüssel `YYYY-MM`, bestimmt mit `Intl.DateTimeFormat` (IANA-Zeitzonendatenbank, Sommerzeit inbegriffen).
- Ein neuer Zeitraum beginnt mit einer neuen, leeren Verbrauchszeile; nichts muss „zurückgesetzt“ werden, also gibt es kein Rennen am Monatswechsel.
- Ein Aufruf zählt zu dem Zeitraum, in dem er **reserviert** wurde (Beginn), auch wenn er erst im nächsten endet. So verlässt keine Reservierung „ihren“ Zeitraum.

Testorakel Zeitraum (Zeitzone `Europe/Berlin`):

| Zeitpunkt (UTC) | Ortszeit | Zeitraum |
|---|---|---|
| `2026-03-31T21:59:59Z` | 31.03. 23:59:59 MESZ | `2026-03` |
| `2026-03-31T22:00:00Z` | 01.04. 00:00:00 MESZ | `2026-04` |
| `2026-12-31T22:59:59Z` | 31.12. 23:59:59 MEZ | `2026-12` |
| `2026-12-31T23:00:00Z` | 01.01.2027 00:00 MEZ | `2027-01` |
| `2026-03-29T00:59:59Z` / `01:00:00Z` | Umstellung auf Sommerzeit (02:00 → 03:00) | beide `2026-03` |
| `2026-10-31T22:59:59Z` / `23:00:00Z` | nach Umstellung (25.10.) MEZ: 31.10. 23:59:59 / 01.11. 00:00 | `2026-10` / `2026-11` |
| `2026-04-30T23:59:59Z` in `UTC` | – | `2026-04` |

## 6. Schwellen, Stopp und Freigabe

- **Warnung bei 80 %**, **Stopp bei 100 %** (Konzept 5.6) auf dem **abgerechneten** Betrag. Je Schwelle und Zeitraum genau ein Ereignis (`operating_budget.warning_reached`, `operating_budget.exhausted`), festgehalten an der Verbrauchszeile. Springt eine Abrechnung über beide Schwellen, entstehen beide Ereignisse, jedes einmal.
- **Stopp:** Ein Aufruf, dessen Reservierung nicht mehr passt, wird abgelehnt. Die erste Ablehnung eines Zeitraums erzeugt das Ereignis „erschöpft“, wenn es noch nicht da ist.
- **Was nicht blockiert wird:** Budget ändern, Freigaben entscheiden, Anhalten und Deaktivieren rufen kein Modell auf und laufen auch bei leerem Budget.
- **Budget ändern** ist eine Aktion (`operating_budget.set`) mit Einzelrecht. Freigabepflichtig (`approval: 'possible'`, Klasse Geld): Jeder außer der Spitze braucht eine Freigabe; ein Agent stellt immer einen Antrag. Ein Agent kann nie sein eigenes Budget ändern (auch nicht beantragen). Nach der Genehmigung gilt das neue Budget sofort, auch im laufenden Zeitraum.
- **Helfer zählen beim Erzeuger** (Konzept 5.6): Die Zuordnung „wessen Budget“ ist eine eigene Funktion; bis Task_15 Helfer bringt, ist es der Agent selbst.

## 7. Testorakel (Rechenbeispiele)

Liegen als Daten in `tests/fixtures/costs/cost-examples.ts`; die Tests prüfen gegen diese Werte, nicht gegen die Implementierung.

| Nr. | Preise ($/MTok) | Tokens | Erwartet (µ) |
|---|---|---|---|
| 1 | Opus 5.5: 4 / 20 | 1.000 ein, 500 aus | 4.000 + 10.000 = **14.000** |
| 2 | Sonnet 5.5: 2 / 10 | 12.345 ein, 678 aus | 24.690 + 6.780 = **31.470** |
| 3 | Haiku 4.5: 1 / 5 | 1 ein, 1 aus | 1 + 5 = **6** |
| 4 | 0,10 / 0,50 | 7 ein, 0 aus | 0,7 → **1** (aufgerundet) |
| 5 | Opus 5.5 mit Zwischenspeicher: Lesen 0,20, Schreiben 5 Min. 5 | 10.000 gelesen, 2.000 geschrieben, 100 ein, 50 aus | 2.000 + 10.000 + 400 + 1.000 = **13.400** |
| 6 | Fable 5.2: 8 / 40 | 1.000.000 ein, 128.000 aus | 8.000.000 + 5.120.000 = **13.120.000** |
| 7 | 1.000.000 Aufrufe wie Nr. 4, summiert | – | **1.000.000** µ (exakt wäre 700.000; Fehler ≤ 1 µ je Aufruf) |
| 8 | 0 / 0 (Testmodell) | 10 ein, 5 aus | **0**, gemessen |

Schranke (3.3), Beispiel: Anweisung „Antworte kurz.“ (14 Bytes), eine Nachricht, `maxOutputTokens` 100, drei Versuche, Preise 4 / 20: `B` = Bytes des JSON (im Test aus dem Text berechnet), `R = 3 · ⌈((B + 2.000)·4.000.000 + 100·20.000.000)/10⁶⌉ = 3 · (4·(B+2.000) + 2.000)`.

Anzeige: `14.000 µ → "0,01 $"` (de) / `"$0.01"` (en); `4.999 µ → "< 0,01 $"`; `1.234.565.000 µ → "1.234,57 $"`; `0 → "0,00 $"`; Einzelaufruf `14.000 µ → "0,0140 $"`.

Gleichzeitigkeit: Budget 1.000.000 µ, Schranke je Aufruf 100.000 µ (Preis so gewählt), echter Verbrauch je Aufruf 60.000 µ, 25 gleichzeitige Aufrufe gegen die Test-Datenbank: Höchstens 10 dürfen gleichzeitig reserviert sein; nach dem Ende `reserviert = 0`, `abgerechnet ≤ 1.000.000`, `abgerechnet = 60.000 × (Zahl der ausgeführten Aufrufe)`, und zu keinem beobachteten Zeitpunkt `abgerechnet + reserviert > 1.000.000`.

## 8. Gültigkeitsgrenzen und Annahmen

- Tokenizer byteweise (3.3); keine Bilder, keine Server-Werkzeuge, kein Zwischenspeicher in Version 1.
- Ein Serverprozess (verwaiste Reservierungen beim Start).
- Preise aus der Dokumentation des Anbieters, nicht aus seinen Rechnungen; ein Abgleich mit der echten Rechnung (Usage and Cost API) ist nicht Teil von Version 1. „Gemessen“ heißt: gemeldete Tokens mal eingetragener Preis.
- Abrechnungswährung USD, keine Umrechnung.
- Kein Preis für Haiku 5.5 (Preisstufen nach Eingabelänge nicht abgebildet).
