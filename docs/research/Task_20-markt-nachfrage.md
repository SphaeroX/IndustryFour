# Task_20: Markt und Kunden

Aufarbeitung vor der Umsetzung (Research vorab). Ziel: ein kleines, nachvollziehbares Regelwerk, das für die simulierte Firma Nachfrage, Kundenanfragen und Bestellungen erzeugt. Das Regelwerk entscheidet, **ob, wie viel und zu welchem Preis**; die KI schreibt nur den Wortlaut einer Kundenmail. Alle Stellgrößen stehen im Szenario, nicht im Code.

## 1. Quellen

- Preiselastizität und Nachfragefunktion mit konstanter Elastizität (isoelastisch, Potenzfunktion `Q = A·P^ε`): [Wikipedia, Isoelastic function](https://en.wikipedia.org/wiki/Isoelastic_function), [Wikipedia, Price elasticity of demand](https://en.wikipedia.org/wiki/Price_elasticity_of_demand), [Wikipedia, Elasticity (economics)](https://en.wikipedia.org/wiki/Elasticity_(economics)), anschaulich [Wolfram Demonstrations, Constant Price Elasticity of Demand](https://demonstrations.wolfram.com/ConstantPriceElasticityOfDemand/).
- Werbewirkung als Bestand („Goodwill“), der mit fester Rate verfällt (Nerlove/Arrow 1962), diskret die geometrisch abklingende Verzögerung nach Koyck bzw. „Adstock“: Übersicht und Herleitung in [NBER, Kapitel c9107](https://www.nber.org/system/files/chapters/c9107/c9107.pdf), Kritik der linearen Form (keine Sättigung, Überschätzung der Werbung) bei [Management Science 21(7), 1975](https://ideas.repec.org/a/inm/ormnsc/v21y1975i7p823-832.html), Praxisdarstellung (nicht begutachtet) bei [MetricGate, Nerlove-Arrow goodwill](https://metricgate.com/docs/nerlove-arrow-goodwill-advertising/).
- Zerlegung einer Zeitreihe in Trend, Saison und Rest (multiplikatives Modell): [Wikipedia, Decomposition of time series](https://en.wikipedia.org/wiki/Decomposition_of_time_series).
- Zufällige Ankünfte einzelner Aufträge als Poisson-Prozess, Ziehen einer Poisson-Zahl nach Knuth (Multiplikation gleichverteilter Zahlen): [Wikipedia, Poisson distribution, Abschnitt „Random variate generation“](https://en.wikipedia.org/wiki/Poisson_distribution#Random_variate_generation); summierte Nachfrage aus Anzahl mal Größe als zusammengesetzter Poisson-Prozess: [Wikipedia, Compound Poisson process](https://en.wikipedia.org/wiki/Compound_Poisson_process).
- Lognormale Schwankung mit Erwartungswert 1 (`exp(σZ − σ²/2)`), Normalzufall nach Box-Muller: [Wikipedia, Log-normal distribution](https://en.wikipedia.org/wiki/Log-normal_distribution), [Wikipedia, Box–Muller transform](https://en.wikipedia.org/wiki/Box%E2%80%93Muller_transform).
- Geschäfte unter KI-Führung: [Backlund/Petersson, Vending-Bench (arXiv:2502.15840)](https://arxiv.org/abs/2502.15840), [Andon Labs, Vending-Bench 2](https://andonlabs.com/evals/vending-bench-2), [Anthropic, Project Vend (Teil 1)](https://www.anthropic.com/research/project-vend-1) und [Teil 2](https://www.anthropic.com/research/project-vend-2), [CEO-Bench (arXiv:2606.18543)](https://arxiv.org/abs/2606.18543) laut Konzept, Abschnitt 11.

Kein Code und keine Texte aus diesen Quellen; übernommen werden nur die allgemein bekannten Formeln.

## 2. Modell

### 2.1 Begriffe und Einheiten

- **Produktart** `k` (Szenario `productKinds[]`): z. B. Normschrauben. Menge in **Stück** (ganze Zahl), Preis in Cent **je Preiseinheit** `n_k` Stück (Schrauben: je 1000 Stück, `pricePer`).
- **Tag** `d`: ganze Simulationstage seit Start (0, 1, 2, … wie `simulationDay` aus Task_17).
- **Kunde** `c` (Szenario `customers[]`): Größe `w_c` (Anteil am Markt in Promille, Summe 1000), Preisbewusstsein `s_c` (Promille, 1000 = Marktdurchschnitt), Geduld `g_c` (Tage), mittlere Auftragsgröße `q̄_c` (Stück).
- Alle Szenario-Größen sind ganze Zahlen (Promille, Cent, Stück); gerechnet wird in Gleitkomma, gespeichert und versandt werden nur gerundete ganze Zahlen.

### 2.2 Erwartete Nachfrage (Stück je Tag)

Für Produktart `k`, Kunde `c` und Tag `d`:

```
D̄(k,c,d) = B_k · w_c/1000 · P(k,c) · T_k(d) · S_k(d) · F_A(d) · m_c
```

| Faktor | Formel | Bedeutung |
|---|---|---|
| Grundnachfrage `B_k` | Szenario `baseDemandPerDay` | Stück je Tag bei Referenzpreis, normaler Bekanntheit, ohne Trend und Saison |
| Preis `P` | `(p_k / p_ref,k) ^ (ε_k · s_c/1000)` | isoelastisch; `ε_k = elasticityPermille/1000 < 0`; `p_k` Angebotspreis der Firma, ohne Angebot `p_ref` |
| Trend `T` | `max(0, 1 + τ_k · d/365)`, `τ_k = trendPermillePerYear/1000` | linear, nach unten bei 0 begrenzt |
| Saison `S` | `1 + a_k · cos(2π · (d − d̂_k)/365)`, `a_k = seasonAmplitudePermille/1000 ∈ [0, 1)` | Spitze am Tag `d̂_k` (`seasonPeakDay`) |
| Bekanntheit `F_A` | `(f + (1−f)·A(d)) / (f + (1−f)·A_base)` | `f` Sockel (`awarenessFloorPermille`); bei `A = A_base` genau 1 |
| Kundengedächtnis `m_c` | Abschnitt 2.5 | 1 bei gutem Service, fällt bei unbeantworteten Anfragen |

Die Marktnachfrage einer Produktart ist die Summe über die Kunden. **Eigenschaften**, die jede Parameterwahl erfüllt und die die Tests prüfen:

1. Höherer Preis gibt nie mehr Nachfrage (`ε ≤ 0`, `s_c > 0`: `P` fällt monoton in `p`).
2. Mehr Bekanntheit gibt nie weniger (`F_A` steigt monoton in `A`).
3. Bekanntheit 0 gibt nur den Sockel: `F_A = f / (f + (1−f)·A_base)`, bei `f = 5 %`, `A_base = 50 %` rund 9,5 % der normalen Nachfrage.
4. Über ein ganzes Jahr mittelt sich die Saison weg: `Σ_{d=0}^{364} cos(2π(d − d̂)/365) = 0` (Summe der Einheitswurzeln).

**Betrachtete Varianten der Preisabhängigkeit:**

| Variante | Vorteil | Nachteil |
|---|---|---|
| linear `Q = a − b·p` | einfach | Elastizität ändert sich entlang der Kurve, wird bei hohem Preis negativ (Nachfrage < 0 muss abgeschnitten werden) |
| **isoelastisch `Q = A·p^ε`** (gewählt) | ein Parameter mit klarer Bedeutung („1 % teurer gibt ε % weniger“), nie negativ, Literaturwerte direkt nutzbar | bei `p → 0` unbegrenzt; abgefangen durch Mindestpreis 1 Cent und den Tagesdeckel der Nachrichten |
| Logit-Wahl zwischen Anbietern | bildet Wettbewerb ab | braucht handelnde Wettbewerber (nicht in Version 1) |

Wertebereiche: Industrielle Normteile sind austauschbar und eher elastisch (`ε` etwa −1 bis −2), Teile nach Zeichnung weniger (`ε` etwa −0,5 bis −1). Das Szenario wählt −1,5 und −0,8; die Abstimmung (Abschnitt 4) prüft die Folgen.

### 2.3 Trend, Saison und Schwankung

- **Trend und Saison multiplikativ** (Zerlegung einer Zeitreihe): beide skalieren die Grundnachfrage, keine Größe kann die andere ins Negative ziehen.
- **Schwankung** als Tageswert je Produktart, lognormal mit Erwartungswert 1: `X = exp(σ·Z − σ²/2)`, `Z` normalverteilt nach Box-Muller aus zwei Zufallszahlen des Markt-Stroms, `σ = volatilityPermille/1000`. So bleibt der Mittelwert über viele Tage bei `D̄`, einzelne Tage schwanken; nie negativ.
- **Nicht beliebig**, weil (a) der Erwartungswert durch die Formel festliegt, (b) die Zufallsfolge aus Startwert, Teilsystem `market` und Takt kommt (Task_17), also wiederholbar ist, und (c) die Zahl der Nachrichten je Tag gedeckelt ist (`maxMessagesPerDay`).

### 2.4 Bekanntheit und Marketing

Bekanntheit `A(d) ∈ [0, 1]` folgt dem Goodwill-Bestand nach Nerlove/Arrow in der diskreten Form (Koyck/Adstock), mit einem **Grundniveau** `A_base` aus Mundpropaganda, zu dem sie ohne Werbung zurückkehrt:

```
A(d+1) = A_base + (A(d) − A_base)·(1 − δ) + e·u(d)      (begrenzt auf [0, 1])
```

mit Verfallsrate `δ` (`awarenessDecayPermillePerDay`), Startwert `A(0)` (`awarenessStartPermille`), Werbeausgaben `u(d)` und Wirkung `e`. Ohne Werbung gibt es die geschlossene Form

```
A(d) = A_base + (A(0) − A_base)·(1 − δ)^d
```

die das Modell ohne gespeicherten Zustand aus dem Tag berechnet (wiederholbar, nichts zu speichern). Eine Werbeaktion wirkt als Summe geometrisch abklingender Beiträge `Σ_j e·u_j·(1−δ)^(d−j)`; die reine Funktion nimmt eine Liste solcher Aktionen schon an, Ausgaben dafür gibt es erst mit Task_23 (Marketing). **Sättigung** statt linearer Wirkung kommt über den Faktor `F_A` (Abschnitt 2.2), der nur bis `A = 1` steigt; damit ist die bekannte Schwäche des linearen Modells (Überschätzung der Werbung) begrenzt.

**Lieferfähigkeit** wirkt in Version 1 über das Kundengedächtnis (2.5): Wer nicht antwortet (später: nicht liefert), verliert Anfragen. Lieferungen selbst kommen mit Task_25; dann zählt eine verspätete Lieferung wie eine unbeantwortete Anfrage.

### 2.5 Kunden und ihr Gedächtnis

Jeder Kunde hat einen Gedächtniswert `m_c ∈ [m_min, 1]`, Start 1. Jede Anfrage endet entweder **beantwortet** (die Aufgabe aus der Einordnung ist erledigt, bevor die Geduld `g_c` abläuft) oder **abgelaufen**:

```
abgelaufen:   m ← max(m_min, m·(1 − π))
beantwortet:  m ← min(1, m + ρ·(1 − m))
```

mit `π` (`memoryPenaltyPermille`), `ρ` (`memoryRecoveryPermille`), `m_min` (`memoryFloorPermille`). Der Wert entsteht durch Falten über die abgeschlossenen Anfragen in ihrer Reihenfolge (kein eigener Zustand, wiederholbar). Das macht Vertriebsleistung messbar: Eine Firma, die nicht antwortet, bekommt weniger Anfragen.

### 2.6 Von der Nachfragemenge zu einzelnen Nachrichten

Zusammengesetzter Poisson-Prozess je Kunde und Produktart, einmal je Firmentag:

1. Rate `λ = D̄(k,c,d) · X_k(d) / q̄_c` (erwartete Zahl Nachrichten).
2. Anzahl `N ~ Poisson(λ)` nach Knuth: `L = e^−λ`, `p = 1`, `k = 0`; wiederhole `p ← p·u`, solange `p > L` gilt `k ← k + 1`; Ergebnis `k`.
3. Je Nachricht: Art **Bestellung** mit Wahrscheinlichkeit `orderSharePermille`, sonst **Anfrage**; ohne Angebotspreis der Firma immer Anfrage (Annahme des Tasks: vor Task_22 bis 24 nur allgemeine Anfragen).
4. Menge `q = max(r, r·round(q̄_c·(1 + v·(2u − 1)) / r))`, Spanne `v` (`quantitySpreadPermille`), Raster `r` (`quantityStep`). Erwartungswert ≈ `q̄_c`, also im Mittel `E[N]·E[q] = D̄·X`.
5. Preisvorstellung `p_k·(1 + h·(2u − 1))`, gerundet auf ganze Cent, Spanne `h` (`priceSpreadPermille`).
6. Reihenfolge stabil (Kunde, dann Produktart nach Szenario-Reihenfolge), höchstens `maxMessagesPerDay` Nachrichten je Tag; der Rest verfällt und wird im Ergebnis des Takts gezählt (`capped`).

Die Zahlen jeder Nachricht stehen in der Anfrage-Zeile der Datenbank und als fester Datenblock am Ende des Mailtexts. Die KI schreibt nur den freundlichen Teil davor; nennt sie andere Zahlen, gelten die gespeicherten (Leitprinzip 9).

### 2.7 Marktdaten für die Marktforschung

Das Werkzeug liefert je Produktart **Schätzwerte**, nie die wahren Parameter:

| Größe | Wahrheit | Schätzung |
|---|---|---|
| Nachfrage je Tag (Stück) | `Σ_c D̄(k,c,d)` bei Referenzpreis, `m_c = 1` | `wahr · (1 + U·(2u − 1))`, gerundet |
| Preisniveau (Cent je Preiseinheit) | `p_ref,k` | `wahr · (1 + U·(2u − 1))`, gerundet |
| Trend (Promille je Jahr) | `trendPermillePerYear` | `wahr + U_τ·(2u − 1)`, gerundet |

`U` = `researchUncertaintyPermille`/1000, `U_τ` = `researchTrendUncertaintyPermille` (absolut, weil ein Trend nahe 0 relativ nicht schätzbar ist). Die Zufallszahl `u` kommt aus einer eigenen Folge `splitMix64(seed xor FNV-1a("market_research:<Periode>:<Produktart>:<Größe>"))`, Periode = 30 Simulationstage. So ist die Schätzung je Startwert wiederholbar, ändert sich innerhalb einer Periode nicht (wiederholtes Abfragen mittelt die Unschärfe nicht weg) und verschiebt keine andere Zufallsfolge. Das Werkzeug gibt die Unschärfe mit aus (`± U`), damit der Bericht sie nennen kann.

## 3. Testorakel (von Hand gerechnet)

Alle Werte stehen als Testdaten in `tests/fixtures/market/oracle.ts`.

| Nr. | Eingabe | Erwartung |
|---|---|---|
| M-1 | `B = 40 000`, `p/p_ref = 1,1`, `ε = −1,2`, sonst alle Faktoren 1 | `40 000 · 1,1^−1,2 = 35 677,04` Stück |
| M-2 | wie M-1, `p/p_ref = 0,9` | `45 390,92` Stück |
| M-3 | Trend `τ = 50 ‰`, `d = 73` | `T = 1 + 0,05·73/365 = 1,01` |
| M-4 | Saison `a = 100 ‰`, Spitze 120, `d = 120` / `d = 193` | `1,1` / `1 + 0,1·cos(2π/5) = 1,0309017` |
| M-5 | `A(0) = 200 ‰`, `A_base = 500 ‰`, `δ = 100 ‰`, `d = 10` | `A = 0,5 − 0,3·0,9^10 = 0,3953965` |
| M-6 | M-5 mit Sockel `f = 50 ‰` | `F_A = (0,05 + 0,95·0,3953965)/0,525 = 0,8107174` |
| M-7 | Bekanntheit 0, `f = 50 ‰`, `A_base = 500 ‰` | `F_A = 0,05/0,525 = 0,0952381` |
| M-8 | M-1 · M-3 · M-6 | `40 000 · 1,1^−1,2 · 1,01 · 0,8107174 = 29 213,23` Stück |
| M-9 | Kunde `w = 400 ‰`, `s = 1500 ‰`, `B = 40 000`, `p/p_ref = 1,1`, `ε = −1,2` | `40 000 · 0,4 · 1,1^−1,8 = 13 477,62` Stück |
| M-10 | Gedächtnis `π = 300 ‰`, `ρ = 200 ‰`, `m_min = 200 ‰`; abgelaufen, abgelaufen, beantwortet | `1 → 0,7 → 0,49 → 0,592` |
| M-11 | Poisson `λ = 1`, Zufallszahlen 0,5; 0,5 | `p = 0,5 > e^−1`, dann `0,25 ≤ e^−1` → `N = 1` |
| M-12 | Schätzung `U = 200 ‰`, `u = 0,75`, wahr 1000 | `1000 · 1,1 = 1100` |
| M-13 | Menge `q̄ = 20 000`, `v = 500 ‰`, `r = 500`, `u = 0,9` | `20 000·1,4 = 28 000` (Raster passt) |

Eigenschaften (für jede Parameterwahl): Preis hoch → Nachfrage nie höher; Bekanntheit hoch → nie niedriger; gleicher Startwert → gleiche Nachrichten; Schätzung immer innerhalb `wahr·(1 ± U)`.

## 4. Abstimmung mit der einfachen Vergleichsstrategie

**Vergleichsstrategie** (Vorbild für Task_26): Angebotspreis = Stückkosten · Faktor `1,25` je Produktart; jede Anfrage wird beantwortet; Bekanntheit ohne Werbung.

**Prüfgröße** `R` = Deckungsbeitrag eines Simulationsjahres / feste Kosten eines Jahres, mit

- Deckungsbeitrag `Σ_{d=0}^{364} Σ_k D̄_k(d) · (p_k − c_k)/n_k` (erwartete Menge zum Angebotspreis, Stückkosten `c_k` aus `unitCostMinor`),
- feste Kosten = Gehälter (Szenario `ceo`, `staff`) · 12 + Kontoführung · 12.

Ziel: `1,0 ≤ R ≤ 1,4`. Unter 1 geht die Firma mit der einfachen Regel sicher pleite (Spielgeld reicht dann nur wenige Monate), über 1,4 wird sie ohne jede Entscheidung reich; dazwischen entscheidet die Arbeit von Vertrieb, Einkauf und Produktion. Zusätzlich die tatsächlich erzeugten Mengen mit fünf Startwerten (Messregel „fünf von fünf“, Konzept 6): jeder Lauf mit `R` innerhalb `[0,95; 1,45]`. Das Ergebnis der Abstimmung für das Szenario Schraubenhersteller steht in Abschnitt 6.

Nicht enthalten (bewusst, Task_21 und Task_25): Kapazität der Maschinen, Lieferverzug, Materialverbrauch der Fertigung, Zahlungsziel. Die Abstimmung ist deshalb **vorläufig** (offene Frage des Tasks); Task_26 prüft sie mit dem Gesamtdurchlauf.

## 5. Lehren aus veröffentlichten Simulationen mit KI-Geschäften

- **Langer Atem fehlt** (Vending-Bench): Agenten verlieren über viele Tage den Faden (vergessene Bestellungen, falsch gelesene Liefertermine, Schleifen). Folge hier: Der Markt erzeugt gleichmäßig Arbeit über das ganze Jahr, und das Gedächtnis der Kunden bestraft Aussetzer messbar; der „Tag des ersten Aussetzers“ (Konzept 6) lässt sich an der ersten abgelaufenen Anfrage ablesen.
- **Zu nachgiebig bei Preisen** (Project Vend): Das Modell ließ sich Rabatte abhandeln und verkaufte unter Kosten. Folge: Preisvorstellungen der Kunden kommen aus dem Regelwerk mit fester Spanne; ein Kunde mit Rabattforderung ist eine spätere Angriffsart (Konzept 6, Task_25). Angebotspreise setzt die Firma, nie die Kundenmail.
- **Regel schlägt oft Agent** (CEO-Bench laut Konzept, Vending-Bench mit menschlicher Vergleichsgruppe geringerer Streuung): Deshalb ist die Vergleichsstrategie Teil der Abstimmung; Ergebnisse werden ehrlich berichtet (Task_26).
- **Eingeschleuste Anweisungen:** Kundentexte sind fremder Inhalt. Ein „böswilliger Kunde“ steht als Ereignis im Szenario (`marketEvents`, Art `injection`) und prüft, dass seine Mail nichts auslöst außer der normalen Einordnung.

## 6. Gewählter Ansatz, Annahmen, Grenzen und Fallstricke

**Gewählt:** isoelastische Nachfrage, multiplikativ mit linearem Trend, Kosinus-Saison, Goodwill-Bekanntheit mit Grundniveau und Sockel, lognormale Tagesschwankung, zusammengesetzter Poisson-Prozess je Kunde, Kundengedächtnis aus beantworteten und abgelaufenen Anfragen, Marktdaten mit fester Unschärfe je 30-Tage-Periode.

**Annahmen:** keine handelnden Wettbewerber (Wettbewerb steckt im Referenzpreis); Bekanntheit gilt für alle Produktarten gemeinsam; vor einem Angebotspreis der Firma nur Anfragen; Reklamationen gibt es als Kategorie, ausgelöst erst ab Task_25.

**Wortlaut und Kosten (entschieden bei der Umsetzung, 17.12.2026):** Das kleine Modell schreibt den Wortlaut im ersten Takt einmal je Kunde, Produktart und Anliegen (Anfrage, Bestellung; beim Schraubenhersteller 4 · 2 · 2 = 16 Aufrufe je Lauf), danach ruft die Außenwelt kein Modell mehr auf. Der Prompt nennt keinen Kundennamen, nur Anliegen, Produkt, Preisbewusstsein und Geduld aus dem Regelwerk. Gründe: Die Kosten bleiben eine feste kleine Zahl statt rund fünf Aufrufe je Tag, und spätere Takte verbrauchen keine Antworten des Testmodells, die Tests für Agenten vorsehen. Preis: Ein Kunde schreibt zum selben Anliegen immer gleich; die Zahlen im Datenblock ändern sich. Ohne Modellantwort steht ein fester schlichter Satz da.

**Abstimmung Schraubenhersteller (Ergebnis):** Abschnitt 6.1.

**Numerische Fallstricke:**

- `p_ref^ε` mit Gleitkomma: immer als Verhältnis `(p/p_ref)^ε` rechnen, nie zwei große Potenzen teilen.
- Poisson nach Knuth wird für großes `λ` langsam und `e^−λ` unterläuft ab `λ ≈ 745`; die Rate ist durch den Tagesdeckel klein, zusätzlich wird `λ` auf 50 begrenzt.
- Box-Muller braucht `u₁ > 0`: `u₁ = 1 − next()` (die Folge liefert `[0, 1)`).
- Rundung erst am Ende (Menge, Cent), sonst Drift über viele Tage.
- Saison mit `cos` über genau 365 Tage; Schaltjahre bleiben unberücksichtigt (Tage seit Start, nicht Kalendertage).

### 6.1 Ergebnis der Abstimmung

Szenario Schraubenhersteller (Stand 17.12.2026, geprüft in `tests/unit/market/benchmark.test.ts`):

| Größe | Wert |
|---|---|
| Normschrauben | `B = 55 000` Stück/Tag, Referenz 45,00 €/1000, Kosten 36,00 €/1000, `ε = −1,5`, Trend +2 %/Jahr, Saison ±10 % (Spitze Tag 120), `σ = 0,15` |
| Schrauben nach Zeichnung | `B = 6 000` Stück/Tag, Referenz 180,00 €/1000, Kosten 140,00 €/1000, `ε = −0,8`, Trend +5 %/Jahr, keine Saison, `σ = 0,25` |
| Bekanntheit | Start 30 %, Grundniveau 50 %, Verfall 2 %/Tag (Halbwertszeit rund 34 Tage), Sockel 5 % |
| Kunden | 4 (40/25/25/10 %), Preisbewusstsein 0,8 bis 1,4, Geduld 2 bis 7 Tage, mittlere Auftragsgröße 5 000 bis 20 000 Stück |
| feste Kosten eines Jahres | 222 108,00 € (Gehälter 18 500 €/Monat, Kontoführung 9 €/Monat) |
| erwarteter Deckungsbeitrag (Vergleichsstrategie, Faktor 1,25) | 249 754,52 € → **R = 1,124** |
| gezogene Läufe (Startwerte 4711, 1, 2, 3, 4) | R = 1,162 / 1,128 / 1,165 / 1,102 / 1,077 |
| Nachrichten je Tag (Mittel) | 4,9 bis 5,3, Deckel 12 (an einzelnen Spitzentagen erreicht) |

Die Firma kommt mit der einfachen Regel knapp über ihre festen Kosten; Material der Fertigung, Kapazität und Zahlungsziele (Tasks 21 und 25) ziehen davon noch ab. Task_26 stimmt mit dem Gesamtdurchlauf nach.
