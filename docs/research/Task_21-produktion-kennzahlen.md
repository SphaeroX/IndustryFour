# Task_21: Produktion, Störungen und Gesamtanlageneffektivität (Aufarbeitung)

Aufarbeitung vor der Umsetzung (Research vorab). Ziel: ein kleines, nachvollziehbares Regelwerk für die simulierten Maschinen (Fertigung, Materialverbrauch, Verschleiß, Ausfall, Reparatur, Wartung, Ausschuss) und eine schriftlich festgelegte Definition der Gesamtanlageneffektivität (OEE), die das System aus Rohdaten berechnet. Alle Stellgrößen stehen im Szenario, nicht im Code.

## 1. Quellen

- ISO 22400-2:2014, *Automation systems and integration – Key performance indicators (KPIs) for manufacturing operations management – Part 2: Definitions and descriptions*. Der Normtext ist nicht frei; die Definitionen sind in frei lesbaren Spezifikationen wiedergegeben, die sich ausdrücklich auf ISO 22400-2 berufen:
  - OPC 40501-1 (OPC UA for Machine Tools), Anhang „KPI Calculation“: OEE = Verfügbarkeit × Effektivität × Qualitätsrate, Verfügbarkeit = APT / PBT, Effektivität = PRI · PQ / APT, Qualitätsrate = GQ / PQ. <https://reference.opcfoundation.org/specs/OPC-40501-1/19>, <https://reference.opcfoundation.org/specs/OPC-40501-1/c-2-4>
  - Infor MES, Begriffe nach ISO 22400 (geplante Belegungszeit = geplante Betriebszeit − geplante Stillstände; Betriebszeit = Gesamtzeit − ausgeschlossene Zeit). <https://docs.infor.com/mes/2026.x/en-us/mesuaal/production_overview/beg1725387088865.html> (Herstellerdokumentation, nur zur Begriffsklärung)
- Nakajima, S.: *Introduction to TPM* (Productivity Press, 1988) – Ursprung von OEE als Produkt aus Verfügbarkeit, Leistung und Qualität; die „sechs großen Verluste“. Gängige Lesart z. B. bei IBM: <https://www.ibm.com/topics/oee>
- Weibull-Verteilung und Formparameter (Formparameter > 1: steigende Ausfallrate, Verschleiß; = 1: konstant; vorbeugender Austausch lohnt nur bei steigender Rate): PolyU, *Reliability* <https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/airworthiness-reliability/reliability.html>; PTC, *Understanding Weibull Analysis* <https://support.ptc.com/help/wrr/r13.0.2.0/en/wrr/PractitionersGuide/UnderstandingWeibullAnalysis.html>
- Barlow, R. E.; Hunter, L. C. (1960): *Optimum Preventive Maintenance Policies*. Operations Research 8(1), 90–100 – Minimalreparatur (die Maschine läuft nach der Reparatur mit unverändertem Alter weiter), periodische vorbeugende Wartung setzt zurück. <https://ideas.repec.org/a/inm/oropre/v8y1960i1p90-100.html>
- Jiang, R.; Murthy, D. N. P. (2011): Einfluss des Weibull-Formparameters auf das Austauschalter. Reliability Engineering & System Safety 96(12). <https://ideas.repec.org/a/eee/reensy/v96y2011i12p1619-1626.html>
- OPC 40001-1 (OPC UA for Machinery, Basic Building Blocks): Bausteine *Machinery Item State* (Zustand der Maschine) und *Operation Counter* (Betriebsdauer, Einschaltdauer, Zyklenzähler, gedacht für vorbeugende Wartung). <https://reference.opcfoundation.org/specs/OPC-40001-1/14>, <https://reference.opcfoundation.org/specs/OPC-40001-1/14.2>

## 2. Definition der Gesamtanlageneffektivität (gewählt)

Nach ISO 22400-2 in der Wiedergabe von OPC 40501-1. Alle Zeiten in Minuten, je Maschine und Zeitraum aus den Stundensätzen summiert.

| Größe | Kurzform | Bedeutung im System |
|---|---|---|
| Geplante Betriebszeit | POT | Minuten in einer Schicht des Szenarios (`production.shiftsPerDay`, `shiftHours`, `firstShiftStartHour`), in denen die Maschine einen offenen Fertigungsauftrag hat. Schichtfreie Zeit und Zeit ohne Auftrag ist **ausgeschlossene Zeit** (keine Last). |
| Geplanter Stillstand | PDT | Wartung (Aufgabe „Wartung“) innerhalb der geplanten Betriebszeit. |
| Geplante Belegungszeit | PBT | PBT = POT − PDT |
| Ungeplanter Stillstand | UDT | Störung (vom Ausfall bis zur Wiederinbetriebnahme) und Materialmangel innerhalb der geplanten Belegungszeit. |
| Tatsächliche Produktionszeit | APT | APT = PBT − UDT (Minuten, in denen die Maschine gefertigt hat) |
| Geplante Zeit je Stück | PRI | 60 / `capacityPerHour` Minuten (Nennleistung der Maschine) |
| Gefertigte Menge | PQ | Gutteile + Ausschuss |
| Gutmenge | GQ | Gutteile |

- **Verfügbarkeit** A = APT / PBT
- **Leistung** (ISO: Effektivität) E = PRI · PQ / APT
- **Qualität** Q = GQ / PQ
- **Gesamtanlageneffektivität** OEE = A · E · Q = PRI · GQ / PBT

**Auslegung (schriftlich festgelegt):**

1. **Wartung ist geplanter Stillstand** und senkt die Verfügbarkeit nicht; sie kostet Ausbringung (weniger Stück im Zeitraum). Ausfälle und das Warten auf den Instandhalter sind ungeplanter Stillstand und senken die Verfügbarkeit. So wird die Abwägung „warten oder riskieren“ in Stück und in Verfügbarkeit sichtbar.
2. **Ohne Auftrag keine Belegung:** Stunden ohne offenen Fertigungsauftrag zählen nicht (sonst würde die Kennzahl die Auftragslage statt der Anlage messen; die Auslastung wäre eine eigene Kennzahl).
3. **Materialmangel ist ungeplanter Stillstand** (Task: „ohne Material steht die Maschine und der Stillstand geht in die Verfügbarkeit ein“).
4. **Rüsten** gibt es in Version 1 nicht (ein Produkt je Maschine und Auftrag, kein Rüstwechsel); in ISO 22400 wäre Rüstzeit Teil der Belegungszeit, nicht der Produktionszeit.
5. **Leistung kann knapp unter 1 liegen,** weil in einer Stunde nur ganze Stück entstehen und angebrochene Minuten aufgerundet werden; Verschleiß senkt die Leistung zusätzlich (Abschnitt 3.4).
6. Ist PBT = 0 (kein Auftrag, nur Wartung), gibt es keine Kennzahl (Anzeige „–“), nicht 0 % und nicht 100 %. Ebenso Leistung ohne APT und Qualität ohne PQ.
7. Die Kennzahl wird nie gespeichert und nie von einem Modell geschätzt; sie wird bei jeder Anfrage aus den Stundensätzen berechnet.

**Abweichungen gängiger Definitionen:** Viele Werkzeuge rechnen die Verfügbarkeit gegen die Schichtzeit (also einschließlich geplanter Wartung, „TEEP“-nah) oder zählen Rüsten als Verfügbarkeitsverlust (Nakajima). ISO 22400-2 zieht geplante Stillstände vorher ab. Wir folgen ISO 22400-2.

## 3. Regelwerk der simulierten Maschinen

Ein Takt ist eine Stunde. Je Maschine und Takt rechnet das Regelwerk in fester Reihenfolge; Zufallszahlen kommen aus der Folge des Teilsystems `production` (`ctx.random`) in der Reihenfolge der Maschinen im Szenario.

### 3.1 Alter und Verschleiß

Das **Alter** `a` einer Maschine sind ihre Produktionsstunden seit der letzten Wartung (anteilig: Produktionsminuten / 60). Es wächst nur, wenn die Maschine fertigt. Eine Reparatur setzt es **nicht** zurück (Minimalreparatur nach Barlow und Hunter), eine Wartung setzt es auf 0.

### 3.2 Ausfall: Weibull mit Formparameter 2

Ausfallrate (Stunde⁻¹) `h(a) = 2a / λ²`, kumuliert `H(a) = (a/λ)²` (Weibull, Form `k = 2`, Rayleigh). Der Skalenparameter folgt aus der mittleren Betriebszeit bis zum ersten Ausfall laut Szenario (`mtbfHours`): `MTBF = λ · Γ(1 + 1/2) = λ · √π / 2`, also

`λ = 2 · MTBF / √π` (eigene Herleitung; `Γ(3/2) = √π/2`).

Die Wahrscheinlichkeit, dass eine Maschine im Alter `a` in einer vollen Produktionsstunde ausfällt (bedingte Wahrscheinlichkeit, aus `H`):

`p(a) = 1 − exp(−(H(a+1) − H(a))) = 1 − exp(−(2a + 1) / λ²)`

Bei angebrochener Stunde mit Produktionszeit `t` (Stunden) gilt `1 − exp(−(H(a+t) − H(a)))`. Der Ausfall tritt am Ende der Stunde ein; die Stunde zählt ihre Stück noch.

**Warum k = 2:** ein Parameter weniger im Szenario, geschlossene Formeln, deutlich steigende Rate (Verschleiß). Mit `k = 1` (Exponentialverteilung) wäre Wartung wirkungslos (Quellen: PolyU, PTC).

**Erwartete Ausfälle** über `T` Produktionsstunden mit Minimalreparatur (Ausfälle bilden einen nicht-homogenen Poisson-Prozess mit Intensität `h`):

- ohne Wartung: `E[N] = H(T) = (T/λ)² = π · (T / (2·MTBF))²`
- mit Wartung alle `M` Produktionsstunden: `E[N] = (T/M) · (M/λ)² = T · M / λ²`

### 3.3 Reparatur und Wiederinbetriebnahme

- Ein Ausfall erzeugt genau eine Störung mit einer **Störungsart** (gewichtete Auswahl aus `production.faultModes` der Maschinenart) und genau eine Aufgabe vom Typ „Störmeldung“ (Zuweisung nach Regel, Task_07).
- **Reparaturdauer** `d = max(1, ⌈−MTTR · ln(1 − u)⌉)` Stunden (Exponentialverteilung mit Mittel `mttrHours`, Inversionsmethode; eigene Herleitung). Gezogen beim Ausfall.
- Die Reparatur beginnt, wenn die Aufgabe angenommen ist. Die Maschine läuft wieder, sobald **beides** gilt: `d` Stunden seit der Annahme vergangen **und** die Aufgabe dokumentiert (Logbuch). Bis dahin ist sie gestört (ungeplanter Stillstand, soweit in der Belegungszeit). Wartet die Störmeldung auf einen Instandhalter (Ablehnung, Frist), steht die Maschine weiter: gewollt.
- Eine **manuelle Störmeldung** (Formular) stoppt die Maschine ebenso; ihre Reparaturdauer ist `mttrHours` (kein Zufall außerhalb des Zeitschritts).

### 3.4 Leistung und Ausschuss

- **Leistung je Stunde:** `r(a) = capacityPerHour · (1 − speedLoss · min(1, a/λ))` mit `speedLossPermille` je Maschine.
- **Ausschussquote:** `q(a, Lieferant) = min(1, base · f_Lieferant · (1 + wearScrap · a/λ))` mit `scrapRatePermille` (base), `wearScrapPermille` je Maschine und dem Faktor `scrapFactorPermille` aus `production.materialEffects` für den Lieferanten des **letzten Wareneingangs** des Hauptmaterials (Regel im Szenario, nicht als „Ursache“ etikettiert; ohne Regel 1000 ‰).
- **Ausschuss in Stück:** stochastische Rundung `⌊n · q + u⌋` (erwartungstreu, nie mehr als `n`).

### 3.5 Fertigungsauftrag und Material

- Ein Fertigungsauftrag nennt Produktart, Gutmenge und Maschine. Die Stückliste der Produktart (`production.billOfMaterials`: Artikel, Menge je `per` Stück) bestimmt den Materialbedarf; Aufträge einer Maschine laufen in Reihenfolge ihres Anlegens.
- **Materialabgang** ganzzahlig und vorab: Für bisher `P` gefertigte Stück gilt der Gesamtverbrauch `⌈P · m / per⌉`. Mit Bestand `S` sind höchstens `n_max = ⌊(⌈P·m/per⌉ + S) · per / m⌋ − P` weitere Stück möglich (je Artikel, das Minimum zählt).
- In einer verfügbaren Stunde entstehen `n = min(⌊r(a)⌋, n_max, Bedarf)` Stück, wobei der Bedarf die noch fehlende Gutmenge ist. Produktionsminuten `⌈n · 60 / r(a)⌉`. Ist `n` durch Material begrenzt, sind die übrigen Minuten ungeplanter Stillstand (Materialmangel); ist `n` durch den Auftrag begrenzt, sind sie ausgeschlossene Zeit (keine Last).
- Der Abgang geht über `stock_movements` (Task_19) und prüft danach den Mindestbestand.

### 3.6 Wartung

- Aufgabe vom Typ „Wartung“ zu einer Maschine; die Wartung beginnt mit der Annahme, wenn die Maschine nicht gestört ist, und dauert `maintenanceHours` Stunden (geplanter Stillstand). Danach und mit Logbucheintrag: Alter 0, Maschine läuft wieder.

## 4. Maschinendaten und Verdichtung

- Struktur angelehnt an OPC 40001-1: **Zustand** (`running`, `idle`, `fault`, `maintenance`, `no_material`; entspricht *Executing*/*NotExecuting*/*OutOfService*) und **Zähler** (Produktionsminuten ≈ *OperationDuration*, gefertigte Stück ≈ *OperationCycleCounter*). Ein späterer echter Anschluss liefert dieselben Felder je Stunde.
- **Verdichtung:** genau ein Datensatz und höchstens ein Ereignis `machine.data_recorded` je Maschine und Takt mit {geplante, Produktions-, ungeplante und geplante Stillstandsminuten, gefertigt, gut, Ausschuss, Zustand}. Alle Größen sind additiv; die Kennzahl über einen Zeitraum aus den **Summen** ist exakt dieselbe wie aus Einzeltakten. Ein Mittelwert der Stunden-OEE wäre falsch (Orakel P-5).
- Stunden ohne Belegung und ohne Zustandswechsel erzeugen keinen Satz (Datenmenge).

## 5. Testorakel (von Hand gerechnet)

| Nr. | Eingabe | Erwartet |
|---|---|---|
| P-1 | PBT 480 min, APT 450 min, Nennleistung 1800/h (PRI 1/30 min), PQ 12 150, GQ 11 907 | A = 0,9375; E = 0,9; Q = 0,98; OEE = 0,826875 (= 11 907 / 30 / 480) |
| P-2 | POT 480, Wartung 60 → PBT 420, APT 420, PQ 12 600, GQ 12 600 | A = 1; E = 1; Q = 1; OEE = 1 (Wartung senkt die Kennzahl nicht) |
| P-3 | PBT 0 | OEE, A, E, Q: keine Kennzahl (null) |
| P-4 | 8 Stunden mit Auftrag, davon 1 Stunde Materialmangel ganz, 1 Stunde halb (30 min), sonst voll bei 1800/h, kein Ausschuss | PBT 480, APT 390, PQ 11 700 (6,5 · 1800), A = 0,8125, E = 1, OEE = 0,8125 |
| P-5 | Stunde 1: PBT 60, APT 60, PQ 1800, GQ 1800; Stunde 2: PBT 60, APT 6, PQ 180, GQ 90 | aus Summen: OEE = 1890/30/120 = 0,525; Mittel der Stunden-OEE wäre (1 + 0,05)/2 = 0,525 – gleich, weil PBT gleich; mit Stunde 2 PBT 30 (halbe Schicht): Summen 1890/30/90 = 0,7; Mittel (1 + 0,1)/2 = 0,55 ≠ 0,7 |
| W-1 | MTBF 160 h | λ = 2·160/√π = 180,5407 h; λ² = 102 400/π = 32 594,93 |
| W-2 | MTBF 160, Alter 0 | p(0) = 1 − e^(−1/λ²) = 3,0679 · 10⁻⁵ |
| W-3 | MTBF 160, Alter 160 | p(160) = 1 − e^(−321/λ²) = 0,0097998 (höher als W-2: Verschleiß) |
| W-4 | MTBF 160, T = 1600 Produktionsstunden, ohne Wartung | E[N] = 25π = 78,54 |
| W-5 | wie W-4, Wartung alle 160 h | E[N] = 2,5π = 7,854; alle 80 h: 1,25π = 3,927 |
| W-7 | wie W-4/W-5, aber in Stundenschritten (höchstens ein Ausfall je Stunde): E[N] = Σ p(a) über die Stunden | ohne Wartung 76,031; Wartung alle 160 h: 7,828 (etwas unter W-4/W-5, weil 1 − e^(−x) < x) |
| W-6 | Wartung bei Alter 160 | danach p(0) = W-2 < p(160) = W-3 |
| S-1 | base 12 ‰, Lieferant 1500 ‰, wearScrap 1000 ‰, a = λ/2 | q = 12 · 1,5 · 1,5 = 27 ‰ |
| S-2 | wie S-1, Lieferant 1000 ‰, a = 0 | q = 12 ‰; Lieferantenwechsel zu 1500 ‰ → 18 ‰ |
| S-3 | n = 1000, q = 27 ‰, u = 0 / u = 0,999 | Ausschuss 27 / 27 (27,0 + u < 28) ; n = 1000, q = 27,5 ‰: u = 0,4 → 27, u = 0,6 → 28 |
| L-1 | Nennleistung 1800, speedLoss 100 ‰, a = λ/2 | r = 1710 Stück/h |
| M-1 | Stückliste 45 kg je 10 000 Stück, P = 0, Bestand 10 kg | n_max = ⌊(0 + 10) · 10 000 / 45⌋ − 0 = 2222; Abgang für 2222 Stück: ⌈2222 · 45 / 10 000⌉ = ⌈9,999⌉ = 10 kg |
| M-2 | wie M-1, P = 2222 (10 kg verbraucht), Bestand 0 | n_max = ⌊10 · 10 000 / 45⌋ − 2222 = 0 → Stillstand Materialmangel |
| R-1 | MTTR 4, u = 0 | d = max(1, ⌈0⌉) = 1 h; u = 0,5 → ⌈4 · ln 2⌉ = ⌈2,77⌉ = 3 h |

Eigenschaften (Tests): gleicher Startwert → gleiche Ausfälle und gleicher Ausschuss; über lange Zeit mit festem Startwert fällt eine regelmäßig gewartete Maschine seltener aus als eine ungewartete, und die mittleren Zählungen über viele Startwerte liegen nahe W-7 (die Formeln W-4/W-5 gelten für stetige Zeit; das Regelwerk rechnet in Stunden).

## 6. Gewählter Ansatz, Annahmen, Grenzen und Fallstricke

**Gewählt:** OEE nach ISO 22400-2 (Abschnitt 2); Weibull-Verschleiß mit Form 2 und Minimalreparatur; Wartung als Erneuerung; exponentielle Reparaturdauer; Ausschuss multiplikativ aus Grundquote, Lieferantenfaktor und Verschleiß; Leistungsverlust linear im Verschleiß; Stundensätze als Rohdaten.

**Betrachtete Varianten:**

- *Konstante Ausfallrate (Exponential):* einfach, aber Wartung hätte keinen Nutzen – für die Messung (Task_26) wertlos.
- *Weibull mit freiem Formparameter:* genauer anpassbar, braucht die Gammafunktion und einen Parameter mehr; ohne echte Daten nicht zu begründen.
- *Reparatur „so gut wie neu“:* dann ersetzt jede Störung die Wartung; Minimalreparatur ist die übliche Annahme für Maschinen mit vielen Teilen (Barlow und Hunter).
- *Lognormale Reparaturdauer:* in der Praxis oft besser passend, braucht aber eine zweite Größe; Exponential genügt für Version 1.

**Annahmen:** Maschinen fertigen nur in Schichten; Alterung nur in Produktionszeit; Reparatur und Wartung laufen in Uhrzeit (auch außerhalb der Schicht); eine Maschine fertigt einen Auftrag zur Zeit; Material ist für alle Maschinen gemeinsam im Lager; Störungen kosten in Version 1 kein Geld.

**Numerische Fallstricke:**

- `p(a)` immer über `exp(−ΔH)` mit `ΔH = (2a+1)/λ²` rechnen, nicht als Differenz zweier großer `exp`-Werte.
- Zeiten in ganzen Minuten speichern, Kennzahl erst bei der Ausgabe als Bruch berechnen; nie gerundete Teilfaktoren multiplizieren.
- Materialverbrauch kumulativ mit `⌈P·m/per⌉` rechnen, sonst Drift durch Rundung je Stunde.
- `ln(1 − u)` mit `u ∈ [0, 1)` ist endlich; nie `ln(u)` (u = 0 möglich).
- Die Zahl der Zufallsziehungen je Takt hängt vom Verlauf ab (Ausfall zieht zwei mehr); die Reihenfolge ist fest, also bleibt der Lauf mit gleichem Startwert gleich.

## 7. Abweichungen vom Plan des Tasks

- Keine. Präzisiert: Wartung zählt als geplanter Stillstand (senkt nicht die Verfügbarkeit, kostet Ausbringung); Zeit ohne Auftrag ist ausgeschlossene Zeit. Die Maschine läuft nach einer Störung erst mit Logbucheintrag wieder.
