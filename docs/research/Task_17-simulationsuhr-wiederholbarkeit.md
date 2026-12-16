# Task_17: Simulationsuhr, Zeitschritt und Wiederholbarkeit

> Aufarbeitung vor der Umsetzung (Abschnitt „Research vorab“ in `Roadmap/Archiv/Task_17.md`). Stand 16.12.2026.
> Wer die Simulationsuhr, den Zeitschritt, die Zufallsfolgen oder das Zurücksetzen ändert, liest diese Datei zuerst.

## 1. Fragestellung

Eine Simulationsfirma soll aus einem Szenario starten, ihre Zeit beschleunigt laufen, anhalten und schrittweise weiterschalten lassen, und ein Lauf soll mit gleichem Startwert wiederholbar sein. Zu klären waren sechs Fragen:

1. Zeitmodell: feste Zeitschritte, ereignisgesteuert oder gemischt?
2. Wartet ein Zeitschritt auf die geweckten Agenten?
3. Wie wird der regelbasierte Teil exakt wiederholbar?
4. Wie geht man mit schwankenden KI-Antworten um (Aufzeichnen und Wiedergeben)?
5. Wie speichert und setzt man einen Lauf zurück?
6. Wie koppelt man Tempo und Budget, damit ein unbeaufsichtigter Lauf keine unbegrenzten Kosten erzeugt?

Rahmen aus dem Bestand: Ereignisse und Firmendaten werden nie gelöscht (Task_04, Grundregel 2), Zeit kommt nur aus der Uhr (Grundregel 3), Zahlen rechnet das System (Grundregel 9), jede Änderung läuft über den Aktionskatalog (Grundregel 15).

## 2. Quellen

| Kürzel | Quelle | Wofür |
|---|---|---|
| Q1 | Wikipedia, „Discrete-event simulation“, https://en.wikipedia.org/wiki/Discrete-event_simulation | Ereignisgesteuerte Simulation, Ereignisliste, Zeitsprung zum nächsten Ereignis |
| Q2 | R. M. Fujimoto, *Parallel and Distributed Simulation Systems*, Wiley 2000, Kap. 2–3 (zeitgesteuerte gegen ereignisgesteuerte Ausführung, konservative Synchronisation) | Zeitschritt-Verfahren, „lookahead“, Gleichschritt mehrerer Beteiligter |
| Q3 | G. Fiedler, „Fix Your Timestep!“, https://gafferongames.com/post/fix_your_timestep/ | Fester Simulationsschritt, entkoppelt von der Echtzeit: das Tempo ändert nur, wie oft gerechnet wird, nicht das Ergebnis |
| Q4 | G. L. Steele, D. Lea, C. H. Flood, „Fast splittable pseudorandom number generators“, OOPSLA 2014, doi:10.1145/2714064.2660195 | SplitMix64 (Generator, Mischfunktion, Konstanten) |
| Q5 | Rosetta Code, „Pseudo-random numbers/Splitmix64“, https://rosettacode.org/wiki/Pseudo-random_numbers/Splitmix64 | Testwerte für SplitMix64 (Startwert 1234567; Verteilung für Startwert 987654321) |
| Q6 | J. K. Salmon, M. A. Moraes, R. O. Dror, D. E. Shaw, „Parallel Random Numbers: As Easy as 1, 2, 3“, SC'11, doi:10.1145/2063384.2063405, https://users.cs.utah.edu/~hari/teaching/bigdata/random123sc11.pdf; Überblick https://en.wikipedia.org/wiki/Counter-based_random_number_generator | Zählerbasierte Zufallszahlen: die n-te Zahl ist eine Funktion von (Schlüssel, n), ohne Zustand |
| Q7 | IETF-Entwurf „The FNV Non-Cryptographic Hash Algorithm“ (draft-eastlake-fnv), https://datatracker.ietf.org/doc/draft-eastlake-fnv/15; Testwert „foobar“ auch im Testsatz von Boost.Hash2 (`libs/hash2/test/fnv1a.cpp`) | FNV-1a 64 Bit (Startwert, Primzahl, Testwerte) |
| Q8 | M. Fowler, „Event Sourcing“, https://martinfowler.com/eaaDev/EventSourcing.html | Zustand aus dem Ereignisprotokoll neu aufbauen, Schnappschüsse, Zurückspielen |
| Q9 | Anthropic, Messages-API, Parameter `temperature`: „even with temperature of 0.0, the results will not be fully deterministic“, https://docs.anthropic.com/en/api/messages | Modellantworten sind auch bei Temperatur 0 nicht exakt wiederholbar |
| Q10 | Andon Labs, „Vending-Bench: A Benchmark for Long-Term Coherence of Autonomous Agents“, arXiv:2502.15840 | Agenten in langen simulierten Geschäftsläufen: Kosten wachsen mit der Laufzeit, Aussetzer nach vielen Tagen |

## 3. Zeitmodell (Frage 1)

### Varianten

| Variante | Beschreibung | Vorteile | Nachteile |
|---|---|---|---|
| A: ereignisgesteuert (Q1) | Eine Ereignisliste nach Zeit sortiert; die Uhr springt zum nächsten Ereignis | Keine leeren Schritte, beliebig feine Zeiten | Agenten erzeugen ihre Ereignisse erst, wenn sie gearbeitet haben; ihre Dauer ist unbekannt. Es gibt keinen festen Punkt, an dem Fristen, Wecker und Budgetmonate geprüft werden; Zeitsprünge über Tage hinweg ließen Agenten „zu spät“ reagieren. Tempo ist schwer zu erklären („1 Tag = 2 min“ gilt nicht mehr). |
| B: fester Zeitschritt (Q2, Q3) | Die Uhr schaltet in gleichen Schritten; in jedem Schritt rechnet die Außenwelt in fester Reihenfolge, dann werden die Agenten geweckt | Einfach, wiederholbar, ein fester Prüfpunkt für alle zeitabhängigen Teile, Tempo ist eine einfache Zahl | Leere Schritte kosten Rechenzeit (aber kein Geld, solange kein Agent geweckt wird); Vorgänge kürzer als ein Schritt werden gerundet |
| C: gemischt | Fester Schritt, innerhalb des Schritts eine Ereignisliste für die Außenwelt | Feinere Abläufe in der Produktion | Doppelte Mechanik; für Version 1 ohne Nutzen, weil Agenten ohnehin nur zu Schrittgrenzen handeln |

### Entscheidung: fester Zeitschritt von einer simulierten Stunde

- **Schrittweite `Δt = 60 min` simulierter Zeit**, durchgehender Kalender (24 Schritte je Tag, auch nachts und am Wochenende). Die Annahme des Tasks („eine Stunde eines Arbeitstags“) wird damit präzisiert: Schichten und Arbeitszeiten sind Sache der Bausteine (Task_21 Produktion rechnet nur in Schichtstunden), die Uhr selbst kennt keine Arbeitszeit. Grund: Fristen (24 h, 48 h), Dauerfreigaben (Tag, Woche, Monat) und Budgetmonate sind Kalenderzeiten; eine Uhr, die Nächte überspringt, würde sie verfälschen.
- **Zeit im Schritt steht still.** Alle Ereignisse eines Schritts tragen dieselbe simulierte Zeit `t_n = t_0 + n · Δt` (exakt in Millisekunden, UTC). Zwischen zwei Schritten bewegt sich die Simulationszeit nicht, auch wenn Menschen in der Oberfläche arbeiten. Folge: Eine Sperre (Lease, 10 min) eines Agentenlaufs kann innerhalb eines Schritts nie ablaufen; nach einem Absturz läuft sie mit dem nächsten Schritt ab und der Lauf wird übernommen (Task_12, Übernahme). Damit ist der Andockpunkt aus Task_12 (Lease in großen Zeitsprüngen) gelöst, ohne die Lease-Dauer zu ändern.
- **Ereignisse tragen beide Zeiten:** `occurred_at` ist die echte Zeit (Systemuhr), `simulated_at` die Simulationszeit `t_n`. Was fachlich „jetzt“ ist (Fristen, Zeiträume, Zeitstempel in Tabellen), kommt aus der Simulationszeit.
- **Tag-Zählung:** „Tag k“ ist die Zahl der Kalendertage in der Zeitzone der Firma zwischen dem Starttag und dem Tag von `t_n` (Starttag = Tag 0).
- **Gültigkeitsgrenzen:** Vorgänge kürzer als eine Stunde gibt es in der Simulation nicht; eine Lieferzeit oder Reparaturdauer wird von ihrem Baustein auf ganze Schritte gerundet (Task_19, Task_21 legen die Rundung fest, Vorschlag: aufrunden). Die Uhr läuft in UTC; die Anzeige in Firmenzeit springt bei der Sommerzeit um eine Stunde (Testorakel O-6).

## 4. Uhr und Agenten (Frage 2)

### Varianten

| Variante | Beschreibung | Kosten | Fairness | Wiederholbarkeit |
|---|---|---|---|---|
| A: Zeit läuft weiter | Schritte folgen im Takt der Echtzeit; Agenten arbeiten nebenher | Unbegrenzt: Bei hohem Tempo laufen mehr Weckrufe auf, als abgearbeitet werden | Schnelle Modelle sehen eine andere Welt als langsame; ein Agent, der 30 s braucht, verpasst bei Tempo „1 Tag = 30 s“ ganze Stunden | Nein: Was ein Agent bewirkt, landet je nach Laufzeit in einem anderen Schritt |
| B: Gleichschritt (konservativ, Q2) | Ein Schritt endet erst, wenn alle in ihm geweckten Agenten fertig sind; dann beginnt der nächste | Begrenzt je Schritt (Läufe je Agent, Schritte je Lauf, gleichzeitige Läufe aus Task_12) | Jeder Agent sieht dieselbe Welt zum selben Zeitpunkt, unabhängig von seiner Rechendauer | Ja, mit Testmodell (die Reihenfolge der Wirkung im Verhältnis zur Außenwelt ist fest) |

### Entscheidung: Gleichschritt

Ein Zeitschritt wartet auf die Agenten. Ablauf: Außenwelt rechnen → zeitabhängige Teile der Firma → Agenten wecken und auf das Ende ihrer Läufe warten. Weckt ein Lauf weitere Agenten (Nachricht, Aufgabe), arbeiten diese im selben Schritt nach, höchstens drei Runden je Schritt (entspricht der Kettentiefe 3 aus Task_12); was danach noch wartet, kommt im nächsten Schritt dran. Agenten einer Simulationsfirma mit laufender Uhr arbeiten nur innerhalb eines Schritts; der Hintergrundtakt der Agenten (alle 5 s Echtzeit) lässt diese Firmen aus. Bei angehaltener Uhr warten Weckrufe bis zum nächsten Schritt.

**Folge für das Tempo:** Das Tempo ist die *kürzeste* Echtzeit je Schritt. Arbeiten die Agenten länger, verlangsamt sich die Uhr sichtbar, statt Arbeit liegen zu lassen. Das weicht von der Erwartung „die Zeit läuft sichtbar weiter“ nur insoweit ab, als die Zeit bei viel Agentenarbeit langsamer läuft; der Leitstand zeigt das Tempo als Ziel. (Nutzer informiert; Abschnitt 9.)

**Not-Aus:** Ein Not-Aus für die ganze Firma hält auch die Uhr an (Grund `emergency_stop`); die Außenwelt läuft nicht ohne handelnde Belegschaft weiter. Ein Not-Aus für einzelne Agenten oder Bereiche hält die Uhr nicht an. Fortsetzen der Uhr ist erst möglich, wenn der Not-Aus der Firma aufgehoben ist.

## 5. Wiederholbarkeit des regelbasierten Teils (Frage 3)

### Anforderungen

1. Ein Startwert `S` (64 Bit) je Lauf, aus dem Szenario oder beim Zurücksetzen gewählt.
2. Je Teilsystem der Außenwelt (`bank`, `market`, `suppliers`, `production`) eine eigene Folge; zieht ein Teilsystem mehr Zahlen, ändern sich die anderen nicht.
3. Feste Reihenfolge aller Arbeitsschritte, keine versteckten Quellen (Systemzeit, `Math.random`, Reihenfolge von Datenbankzeilen ohne `order by`, Reihenfolge paralleler Versprechen).

### Varianten für die Folgen

| Variante | Beschreibung | Bewertung |
|---|---|---|
| A: ein Generator für alle | Ein Zustand, alle ziehen nacheinander | Verletzt Anforderung 2 |
| B: je Teilsystem ein Generator mit gespeichertem Zustand | Zustand nach jedem Schritt in der Datenbank | Erfüllt 2 innerhalb eines Teilsystems nicht über Schritte hinweg (mehr Züge in Schritt 5 verschieben Schritt 6); Zustand muss mit der Wirkung des Bausteins im selben Datenbankschritt gespeichert werden, sonst ist ein Absturz eine versteckte Quelle |
| C: zählerbasiert (Q6) | Die Folge eines Teilsystems in Schritt `n` ist eine reine Funktion von (`S`, Teilsystem, `n`) | Kein Zustand, nichts zu speichern, absturzfest; zusätzliche Züge wirken weder auf andere Teilsysteme noch auf andere Schritte |

### Entscheidung: zählerbasierte Ableitung mit SplitMix64

- **Generator SplitMix64 (Q4)**, 64-Bit-Zustand `x`; je Zug:
  `x ← x + 0x9E3779B97F4A7C15 (mod 2⁶⁴)`,
  `z ← (x ⊕ (x ≫ 30)) · 0xBF58476D1CE4E5B9`, `z ← (z ⊕ (z ≫ 27)) · 0x94D049BB133111EB`, Ausgabe `z ⊕ (z ≫ 31)` (alle Produkte mod 2⁶⁴).
  Kommazahl in [0, 1): `(Ausgabe ≫ 11) · 2⁻⁵³` (53 Bit, exakt als Double darstellbar). Ganze Zahl in [a, b]: `a + ⌊u · (b − a + 1)⌋` mit `u` aus der Kommazahl (Verzerrung höchstens `(b−a+1) / 2⁵³`, für Mengen und Stückzahlen bedeutungslos).
- **Ableitung der Folge:** Startzustand eines Teilsystems `s` in Schritt `n`:
  `x₀(S, s, n) = S ⊕ FNV-1a-64(„s:n“)`, wobei „s:n“ der UTF-8-Text aus Name, Doppelpunkt und Schrittnummer in Dezimalziffern ist (FNV-1a nach Q7: Startwert `0xCBF29CE484222325`, Primzahl `0x100000001B3`, je Byte erst `⊕`, dann `·` mod 2⁶⁴). Die Mischfunktion von SplitMix64 sorgt dafür, dass benachbarte Startzustände unkorrelierte Folgen ergeben.
- **Gerechnet mit `BigInt`**, nie mit Kommazahlen; der Startwert wird als Dezimaltext gespeichert (bis 2⁶⁴ − 1), nie als JavaScript-Zahl (verliert ab 2⁵³ Stellen).
- **Feste Reihenfolge im Schritt** (siehe Abschnitt 7) und innerhalb einer Phase in der Reihenfolge der Registrierung; Bausteine laufen nacheinander, nie parallel. Datenbankabfragen, deren Reihenfolge eine Rolle spielt, tragen `order by` mit eindeutigem Schlüssel.
- **Automatische Prüfung:** Eine ESLint-Regel verbietet in `packages/core/src/simulation/` und `apps/server/src/simulation/` `Math.random`, `crypto.getRandomValues`, `crypto.randomInt`, `randomBytes`, `performance.now` und (wie überall) die Systemzeit; ein Test lässt ESLint auf eine Datei mit einem solchen Aufruf laufen und erwartet den Fehler (Gegenprobe). `randomUUID` für Kennungen bleibt erlaubt: Kennungen sind keine Zahlen des Regelwerks, und Vergleiche zweier Läufe lassen sie aus.

## 6. Schwankende KI-Antworten (Frage 4)

- **Befund (Q9):** Auch mit Temperatur 0 sind Antworten eines Anbieters nicht exakt wiederholbar; Modellversionen ändern sich zudem.
- **Aufzeichnen und Wiedergeben** (Prinzip „Kassette“): Jede Modellantwort wird zu einem Schlüssel aus der vollständigen Eingabe gespeichert; ein Wiederholungslauf liefert bei gleicher Eingabe die gespeicherte Antwort.
  - *Aufwand:* eine Ablage je Lauf, Schlüssel = Hash über Anweisungen, Nachrichten, Werkzeuge; Anschluss als weiterer Modellanschluss hinter der Modell-Schicht.
  - *Grenzen:* Sobald eine Eingabe abweicht (anderer Zeitpunkt im Text, andere Kennung, ein Mensch entscheidet anders), gibt es keine Aufnahme mehr und der Lauf weicht ab. Kennungen (UUID) und Zeitstempel stehen in den Eingaben der Agenten; sie müssten für den Schlüssel normalisiert werden. Platzhalter (Task_10) machen die gespeicherte Antwort von der Zuordnung des alten Laufs abhängig.
  - *Speicherbedarf:* je Aufruf Antworttext und Werkzeugaufrufe, höchstens 1024 Ausgabe-Tokens (Task_12) ≈ 4 kB; bei 12 Schritten je Lauf und rund 100 Läufen je simuliertem Tag etwa 1 200 Aufrufe ≈ 5 MB je simuliertem Tag, ohne die Eingaben.
- **Entscheidung für Version 1:** keine Aufzeichnung. Exakt wiederholbar sind Läufe mit dem Testmodell (Drehbuch) und der regelbasierte Teil immer. Mit echten Modellen schwanken die Entscheidungen der Agenten; der Leitstand sagt das in einem Hinweis („Wiederholbar sind die Zahlen der Außenwelt; Entscheidungen echter Modelle schwanken“). Aufzeichnen bleibt eine Option für Task_25 (Messregeln mit fünf Startwerten brauchen sie nicht, weil dort verschiedene Startwerte verglichen werden).

## 7. Ablauf eines Zeitschritts

Feste Reihenfolge (aus dem Task übernommen und ergänzt):

| Nr. | Phase | Inhalt | Wer hängt sich ein |
|---|---|---|---|
| 0 | Prüfen | Not-Aus der Firma → Uhr hält (`emergency_stop`); Firmenobergrenze erschöpft → Uhr hält (`budget_exhausted`) | Task_17 |
| 1 | Uhr | `t ← t + Δt`, Schrittnummer `n ← n + 1` (Aktion `simulation_clock.advance`) | Task_17 |
| 2 | `deliveries` | Lieferungen der Lieferanten | Task_19 |
| 3 | `production` | Maschinen, Stückzahlen, Störungen | Task_21 |
| 4 | `market` | Nachfrage, Anfragen, Bestellungen der Kunden | Task_20 |
| 5 | `bank` | Zahlungseingänge, Gebühren, Gehaltsläufe | Task_18 |
| 6 | Fristen | Annahmefristen der Aufgaben, Entscheidungsfristen der Freigaben (Systemaktionen mit der Simulationszeit) | Task_07/08 |
| 7 | Eingang | Nachrichten an Sammeladressen einordnen, Auffälligkeiten rechnen | Task_14 |
| 8 | Agenten | Helfer beenden, Zeitpläne, Weckrufe; warten, bis die Läufe enden (bis zu 3 Runden) | Task_12/15 |
| 9 | Abschluss | Ereignis `simulation_clock.ticked` mit den Kurzergebnissen der Bausteine; danach erneut Budget prüfen | Task_17 |

Ein Baustein der Außenwelt ist ein Objekt `{ subsystem, phase, run(ctx) }`; `ctx` gibt ihm Firma, Schrittnummer, Simulationszeit, Szenario-Parameter, seine Zufallsfolge für diesen Schritt und `act(name, input)` (Systemaktion des Katalogs, Grundregel 15). Er gibt ein kleines Kurzergebnis (Zahlen und Codes) zurück, das im Abschlussereignis steht. Das Kurzergebnis und die Ereignisse der Bausteine sind die „Ereignisfolge im regelbasierten Teil“, die zwei Läufe gleich haben müssen.

## 8. Speichern und Zurücksetzen (Frage 5)

### Varianten

| Variante | Beschreibung | Bewertung |
|---|---|---|
| A: vollständige Kopie des Zustands | Schnappschuss aller Tabellen der Firma; Zurücksetzen spielt ihn zurück | Unmöglich ohne Löschen: Ereignisse sind unveränderlich (Datenbank-Trigger, Hash-Kette), Akteure und Aufgaben werden nie gelöscht |
| B: Neuaufbau aus dem Protokoll (Q8) | Zustand bis Schritt k aus den Ereignissen neu berechnen | Verlangt, dass jede Tabelle aus Ereignissen rekonstruierbar ist (ist sie nicht: `details` und personenbezogene Teile liegen bewusst außerhalb); Zurück zu einem früheren Stand hieße wieder Löschen |
| C: neuer Lauf als neue Firma | Zurücksetzen baut aus demselben Szenario mit demselben (oder einem neuen) Startwert eine neue Simulationsfirma auf; der alte Lauf bleibt unverändert zum Nachlesen | Verträgt sich mit Hash-Kette und Mandantentrennung; berührt garantiert keine fremde Firma; derselbe Mechanismus trägt später die Vergleichsfirmen (Task_25) |

### Entscheidung: Variante C, „Speichern“ ist eingebaut

- **Speichern:** Jeder Schritt ist mit seinen Aktionen in der Datenbank festgeschrieben; ein Lauf steht nach einem Neustart des Servers dort, wo er war (angehalten, wenn er lief: Die Uhr startet nie von selbst). Ein eigenes „Speichern“ gibt es nicht.
- **Zurücksetzen:** legt den nächsten Lauf an, eine neue Firma mit der Kennung `<basis>-<nr>` (z. B. `schrauben-2.sim`), gleichem Namen mit Laufnummer, gleicher Spitze (Name, Anmeldename, das Passwort gibt die Spitze beim Zurücksetzen ein) und dem Szenario mit Startwert. Die Anmeldung wechselt in den neuen Lauf; der alte Lauf ist angehalten und bleibt mit seiner alten Adresse lesbar. Der Ausgangszustand des neuen Laufs ist exakt der eines frischen Starts (Schritt 0, Startzeit des Szenarios, Belegschaft des Szenarios).
- **Grenze:** Die Anmeldeadresse ändert sich mit jedem Lauf; die Oberfläche nennt die neue Adresse. Diese Abweichung vom Plan („zurücksetzen“ derselben Firma) ist dem Nutzer gemeldet (Abschnitt 9).

## 9. Tempo und Budget (Frage 6)

- **Tempostufen** wie im abgenommenen Entwurf: „1 Tag = 10 min“, „1 Tag = 2 min“ (Standard), „1 Tag = 30 s“. Bei 24 Schritten je Tag ist die Echtzeit je Schritt `T = Tageslänge / 24`: 25 000 ms, 5 000 ms, 1 250 ms. Schneller geht es nicht (Obergrenze gegen Kosten); „Ein Schritt“ von Hand geht immer.
- **Das Tempo ändert nur die Geschwindigkeit (Q3):** Ein Schritt ist dieselbe Funktion, gleich ob er nach 1,25 s, 25 s oder von Hand ausgelöst wird.
- **Kostenbremse:** Die Uhr startet nur, wenn die Firma eine Obergrenze für KI-Kosten hat (Budget ohne Agent, Task_11; beim Start eines Laufs aus dem Szenario vorbelegt, beim Start der Uhr Pflicht). Vor und nach jedem Schritt wird geprüft, ob die Obergrenze des laufenden Monats (Simulationszeit) erschöpft ist; dann hält die Uhr mit Grund `budget_exhausted` an. Weil die Modell-Schicht ohnehin vor jedem Aufruf reserviert und bei Erschöpfung ablehnt (Task_11), ist die Überziehung auf null begrenzt; die Uhr hält zusätzlich an, damit die Welt nicht ohne Belegschaft weiterläuft.
- **Leerlauf kostet nichts:** Ein Schritt ohne Weckruf ruft kein Modell auf. Q10 zeigt, dass Kosten mit der Laufdauer wachsen und Aussetzer oft erst spät kommen; deshalb zeigt der Leitstand die echten Kosten des Laufs neben der Obergrenze.
- **Neustart:** Eine laufende Uhr ist nach einem Neustart des Servers angehalten (kein Lauf startet ohne Mensch).

## 10. Testorakel

Die Tests in `tests/` prüfen gegen diese Werte, nicht gegen die eigene Umsetzung.

| Kürzel | Orakel | Wert | Quelle |
|---|---|---|---|
| O-1 | SplitMix64, Startwert 1234567, erste fünf Ausgaben | 6457827717110365317, 3203168211198807973, 9817491932198370423, 4593380528125082431, 16408922859458223821 | Q5 |
| O-2 | SplitMix64, Startwert 987654321, 100 000 Kommazahlen, Anzahl je `⌊5u⌋` | 0: 20027, 1: 19892, 2: 20073, 3: 19978, 4: 20030 | Q5 |
| O-3 | FNV-1a 64 Bit | "" → `cbf29ce484222325`, "a" → `af63dc4c8601ec8c`, "foobar" → `85944171f73967e8` | Q7 |
| O-4 | Unabhängigkeit | Zusätzliche Züge im Teilsystem `market` oder in Schritt n ändern die Folge von `production` und die Folge von Schritt n+1 nicht | Herleitung Abschnitt 5 (Konstruktion) |
| O-5 | Schrittzeit | Nach n Schritten ist `t = t₀ + n · 3 600 000 ms` exakt; `t₀ = 2027-01-04T07:00:00Z` (08:00 Firmenzeit): nach 16 Schritten 2027-01-05 00:00 Firmenzeit = Tag 1; nach 40 Schritten 2027-01-06 00:00 = Tag 2 | Herleitung Abschnitt 3 |
| O-6 | Sommerzeit | Start 2027-03-27 08:00 Europe/Berlin (07:00Z), nach 24 Schritten 2027-03-28 07:00Z = 09:00 Firmenzeit (Umstellung in der Nacht auf den 28.03.2027, Tag 1) | Herleitung Abschnitt 3 (24 Stunden UTC) |
| O-7 | Annahmefrist 24 h | Aufgabe in Schritt 0 zugewiesen; nach Schritt 23 noch offen, in Schritt 24 an den nächsten Kandidaten (`task.expired`) | Task_07 + Abschnitt 3 |
| O-8 | Dauerfreigabe | Enddatum Starttag + 1 Tag: in Schritt 0 nutzbar, nach Ablauf in Simulationszeit (Tag 2) nicht mehr (`standing_approval` greift nicht, Antrag statt Kauf) | Task_08 + Abschnitt 3 |
| O-9 | Budgetmonat | Start 2027-01-31 08:00 Firmenzeit; erschöpfte Obergrenze im Januar; nach dem Schritt über Mitternacht (Schritt 16) gilt der Februar mit frischem Verbrauch | Task_11 (`periodOf`) + Abschnitt 3 |
| O-10 | Tempo | 25 000 ms, 5 000 ms, 1 250 ms je Schritt; zwei Läufe mit verschiedenem Tempo haben nach gleich vielen Schritten dieselbe Ereignisfolge | Abschnitt 9 |
| O-11 | Kostenbremse | Obergrenze erschöpft → nächster Schritt wird nicht ausgeführt, Uhr `halted`, Grund `budget_exhausted`; ohne Obergrenze startet die Uhr nicht (`no_company_budget`) | Abschnitt 9 |
| O-12 | Not-Aus | Not-Aus der Firma → Schritt wird nicht ausgeführt, Uhr `halted`, Grund `emergency_stop`; Fortsetzen erst nach Aufheben | Abschnitt 4 |
| O-13 | Zurücksetzen | Neuer Lauf: Schritt 0, `t = t₀`, Startwert wie gewählt, Belegschaft wie im Szenario; alter Lauf und eine zweite Firma unverändert (Anzahl Ereignisse gleich) | Abschnitt 8 |

## 11. Numerische Fallstricke

- Startwert und Generatorzustand nie als `number` (über 2⁵³ ungenau); immer `BigInt` und Dezimaltext.
- Kommazahlen aus 53 Bit, nicht aus 64 (sonst Rundung auf 1,0 möglich).
- Simulationszeit als Millisekunden-Ganzzahl in UTC addieren, nie Wanduhrzeit (Sommerzeit).
- Geldbeträge der Außenwelt bleiben ganze Cent (Grundregel 6); Zufallszahlen bestimmen Mengen und Zeitpunkte, Beträge rechnet das Regelwerk daraus ganzzahlig.

## 12. Abweichungen vom Plan des Tasks (dem Nutzer gemeldet)

1. **Zurücksetzen legt einen neuen Lauf als neue Firma an** (Abschnitt 8), weil das Ereignisprotokoll nichts löschen darf; die Anmeldeadresse wechselt mit dem Lauf.
2. **Ein Zeitschritt wartet auf die Agenten** (Abschnitt 4); bei viel Agentenarbeit läuft die Uhr langsamer als das gewählte Tempo.
3. **Die Uhr kennt keine Arbeitszeit** (Abschnitt 3): 24 Schritte je Tag; Schichten regeln die Bausteine.
4. **Kein Aufzeichnen von Modellantworten in Version 1** (Abschnitt 6).
