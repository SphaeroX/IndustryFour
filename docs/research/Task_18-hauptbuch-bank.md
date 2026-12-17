# Task_18: Hauptbuch und Paper-Bank

Aufarbeitung vor der Umsetzung (Research vorab). Ziel: ein kleines, aber richtiges Hauptbuch mit doppelter Buchführung für die simulierte Firma und eine simulierte Bank daneben, deren Abgleich Fehler sichtbar macht. **Keine echte Buchhaltung:** keine Steuern, keine Abgaben, kein Jahresabschluss (Abschnitt 7).

## 1. Quellen

- Doppelte Buchführung, Grundregel „jede Buchung berührt mindestens zwei Konten, Summe Soll gleich Summe Haben“: [Wikipedia, Double-entry bookkeeping](https://en.wikipedia.org/wiki/Double-entry_bookkeeping).
- Unveränderbarkeit und Korrektur durch Gegenbuchung (Storno) statt Überschreiben: § 146 Abs. 4 AO, § 239 Abs. 3 HGB; GoBD, Rz. 58 ff. (Unveränderbarkeit), zusammengefasst bei [Bayerisches Landesamt für Steuern, GoBD 2019](https://www.lfst.bayern.de/fileadmin/RESSOURCEN/INFORMATIONEN/Steuerinfos/Weitere_Themen/Aussenpruefung/2019-11-28-GoBD-1.pdf) und [Lexware, GoBD](https://www.lexware.de/wissen/buchhaltung-finanzen/gobd).
- Hauptbuch als nur anhängendes Protokoll, Salden daraus abgeleitet, Ausgleich je Buchung in der Anwendung prüfen, laufender Abgleich: [Square, Books – an immutable double-entry accounting database service](https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/), [Modern Treasury, How to scale a ledger](https://www.moderntreasury.com/journal/how-to-scale-a-ledger-part-v), [Formance, How not to build a ledger](https://dev.to/formance/how-not-to-build-a-ledger-cfg).
- Offene Posten, Ausgleich über die Rechnungsnummer, Teilzahlung lässt den Rest offen: [DATEV, OPOS-Nutzung (Lernmaterial)](https://www.datev.de/students/pluginfile.php/21657/mod_resource/content/6/5.3.2_OPOS-Nutzung.pdf), [Lexware-Hilfe, Offene Posten](https://help.lexware.de/de-form/articles/864342-offene-posten-was-ist-die-opos-liste), [WEKA, Offene Posten vs. Kreditoren und Debitoren](https://www.weka.ch/themen/finanzen-controlling/rechnungswesen/buchfuehrung/article/buchhaltungssysteme-offene-posten-vs-kreditoren-und-debitoren/).
- Gliederung eines Kontenrahmens nach Bilanz (Vermögen, Kapital) und Gewinn- und Verlustrechnung (Erträge, Aufwand): [DATEV, Kontenplan mit SKR03/SKR04](https://www.datev.de/web/de/berufsgruppenuebergreifend/ratgeber/rechnungswesen/kontenplan-buchhaltung-mit-skr03-skr04). Die Kontennummern unten sind eigene, kein fremder Kontenrahmen wird übernommen.

## 2. Modell

### 2.1 Begriffe und Einheiten

- **Betrag:** ganze Zahl in der kleinsten Einheit der Firmenwährung (Cent), Typ `bigint` in der Datenbank, nie negativ in einer Zeile. Währung aus dem Szenario (`capital.currency`, Schraubenhersteller: EUR). Eine Firma bucht in genau einer Währung.
- **Buchungssatz** (`journal_entries`): Datum (Simulationszeit), Art des Vorfalls, Text, Idempotenzschlüssel, optional Verweis auf den aufgehobenen Satz. **Zeilen** (`journal_lines`): Konto, Soll oder Haben (genau eine Seite größer null), optional offener Posten.
- **Saldo eines Kontos** `S(k) = Σ Soll(k) − Σ Haben(k)` (Cent). Aktiv- und Aufwandskonten haben normal positiven, Passiv-, Kapital- und Ertragskonten normal negativen Saldo.

### 2.2 Kontenplan (eigene Nummern, Version 1)

| Konto | Name | Art |
|---|---|---|
| 1000 | Bank | Aktiv |
| 1100 | Forderungen aus Lieferungen und Leistungen | Aktiv |
| 2000 | Eigenkapital | Kapital |
| 3000 | Verbindlichkeiten aus Lieferungen und Leistungen | Passiv |
| 3100 | Verbindlichkeiten aus Löhnen und Gehältern | Passiv |
| 4000 | Umsatzerlöse | Ertrag |
| 5000 | Materialaufwand | Aufwand |
| 6000 | Löhne und Gehälter | Aufwand |
| 6300 | Bankgebühren | Aufwand |
| 6400 | KI-Agentenkosten | Aufwand |

Mindestbedarf eines kleinen Fertigungsbetriebs ohne Steuern: Geld (Bank), Forderungen, Verbindlichkeiten, Eigenkapital, Erlöse und die Aufwandsarten Material, Personal, Bank und (eigen für dieses Projekt) KI-Agenten. Einkauf wird aufwandsorientiert gebucht (Material direkt als Aufwand); ein Lagerkonto mit Bestandsführung bringt Task_19, falls er es braucht.

### 2.3 Buchungssätze je Geschäftsvorfall (Testorakel)

`Soll an Haben`, Betrag `B` in Cent.

| Vorfall | Art (`kind`) | Soll | Haben | Offener Posten |
|---|---|---|---|---|
| Eröffnung mit Startkapital | `opening` | 1000 Bank | 2000 Eigenkapital | – |
| Einkauf auf Rechnung | `purchase_invoice` | 5000 Material | 3000 Verbindl. L+L | neu: Verbindlichkeit `B` |
| Zahlung an Lieferant | `payment_out` | 3000 Verbindl. L+L | 1000 Bank | Ausgleich `B` (auch teilweise) |
| Verkauf auf Rechnung | `sales_invoice` | 1100 Forderungen | 4000 Umsatzerlöse | neu: Forderung `B` |
| Zahlungseingang | `payment_in` | 1000 Bank | 1100 Forderungen | Ausgleich `B` (auch teilweise) |
| Gehaltslauf (Monat) | `payroll` | 6000 Löhne | 3100 Verbindl. Löhne | neu: Verbindlichkeit „Belegschaft“ |
| Gehaltsüberweisung | `payroll_payment` | 3100 Verbindl. Löhne | 1000 Bank | Ausgleich |
| Bankgebühr (Kontoführung, Überweisung) | `bank_fee` | 6300 Bankgebühren | 1000 Bank | – |
| KI-Agentenkosten (Lastschrift des Anbieters) | `agent_costs` | 6400 KI-Agentenkosten | 1000 Bank | – |
| Gegenbuchung | `reversal` | Haben-Zeilen des Originals | Soll-Zeilen des Originals | hebt dessen Ausgleich bzw. Posten auf |

Zahlungen nach außen kosten eine Überweisungsgebühr (Szenario); sie ist ein eigener Satz `bank_fee` neben der Zahlung, nicht Teil der Zahlung.

### 2.4 Offene Posten

Ein offener Posten entsteht mit einer Rechnung (Forderung oder Verbindlichkeit) und hat einen festen Betrag. Ausgeglichen wird er durch Zeilen späterer Sätze, die auf ihn verweisen. Offener Rest `R = B − Σ Ausgleich`; der Posten ist erledigt bei `R = 0`. Eine Zahlung darf `R` nicht übersteigen (keine Überzahlung in Version 1). Teilzahlung lässt `R > 0` stehen. Der Rest wird nie gespeichert, sondern aus den Zeilen abgeleitet (gleiche Regel wie Salden).

### 2.5 Gegenbuchung

Ein Satz wird nie geändert oder gelöscht (Trigger in der Datenbank, wie bei `events`). Ein Fehler wird durch einen neuen Satz `reversal` mit vertauschten Seiten korrigiert, der auf das Original verweist; jedes Original höchstens einmal (eindeutiger Index). Danach ist die Summe beider Sätze auf jedem Konto null. Aufgehoben werden nur Sätze ohne Wirkung bei der Bank (Rechnungen, Gehaltslauf ohne Überweisung): eine ausgeführte Überweisung lässt sich im Buch nicht ungeschehen machen, weil die Bank sie ausgeführt hat (sonst stimmt Bank im Buch nicht mehr mit der Bank).

## 3. Bank und Buch

Die simulierte Bank gehört zur Außenwelt (Anbindung `bank`, Task_17): Konto mit Kontoauszug (`sim_bank_transactions`, nur anhängend), Kontostand als Summe der ausgeführten Umsätze. Sie führt aus: Eröffnung mit Startkapital, Überweisung (mit Idempotenzschlüssel; derselbe Schlüssel ein zweites Mal liefert den ersten Ausgang und bucht nichts), Geldeingang, Gebühr, Lastschrift. **Keine Zahlung ohne Deckung:** übersteigt ein Ausgang den Kontostand, lehnt die Bank ab; der Auszug zeigt die Ablehnung ohne Betragswirkung, es entsteht ein Ereignis und im Buch nichts. Das Hauptbuch bucht erst nach der Ausführung, im selben Datenbankschritt.

Varianten:

| Variante | Vorteil | Nachteil |
|---|---|---|
| Bank = Konto 1000 (eine Quelle) | einfach | kein Abgleich möglich, Fehler bleiben unsichtbar |
| Bank und Buch getrennt, Abgleich als Prüfsumme (gewählt) | Fehler im Buchungscode fallen auf; entspricht der Wirklichkeit (Kontoauszug gegen Buch) | zwei Tabellen, eine Prüfung mehr |
| Buchen zuerst, Bank später (asynchron) | wie echte Banken | offene Zwischenzustände, Abgleich nur zu Stichtagen |

## 4. Prüfsummen (Erhaltungsgrößen)

Nach jedem Vorgang und am Ende jedes Simulationstests gelten:

1. **Je Satz:** Σ Soll = Σ Haben (in der Anwendung beim Buchen geprüft und in der Datenbank durch einen verzögerten Constraint-Trigger zum Ende der Transaktion).
2. **Gesamt:** Σ Soll aller Zeilen = Σ Haben aller Zeilen; die Salden aller Konten summieren sich zu null.
3. **Bank im Buch = Bank:** `S(1000)` = Kontostand der simulierten Bank.
4. **Offene Posten:** jeder Rest `0 ≤ R ≤ B`; Summe der offenen Forderungen = `S(1100)`, Summe der offenen Verbindlichkeiten (L+L) = `−S(3000)`, (Löhne) = `−S(3100)`.
5. **Bank nie im Minus:** jeder Zwischenstand des Kontoauszugs ≥ 0.
6. **Agentenkosten:** `S(6400)` = umgerechnete Summe der gebuchten Modellkosten (Abschnitt 5) bis zum letzten Einzug. Da die Agenten im Takt nach der Bank arbeiten, gilt zu jedem Zeitpunkt nur `S(6400) ≤ C(t)`; Gleichheit direkt nach einem Einzug (so in `ledgerChecks` als `agent_costs_not_ahead` umgesetzt, Gleichheit im Integrationstest geprüft).

Diese Prüfungen liefert der Server als `ledgerChecks(scope)` (auch in der Buchungsansicht als „Bücher stimmen“) und die Testhilfe `expectBooksBalanced(app, tenantId)` in `tests/support/ledger.ts`.

## 5. Agentenkosten in Spielgeld

Modellkosten sind echte Ausgaben des Betreibers in Mikro-US-Dollar (Task_11). Im Hauptbuch der simulierten Firma erscheinen sie als Kostenart 6400, umgerechnet zum festen Kurs des Szenarios `bank.usdRatePpm` (Millionstel der Firmenwährung je US-Dollar; 920 000 heißt 1 USD = 0,92 EUR).

Herleitung ohne Rundungsdrift: Sei `M(t)` die Summe aller gebuchten Modellkosten bis zum Takt `t` (Mikro-USD, `measured` und `estimated`; `unknown` hat keinen Betrag und fehlt). Gesamtbetrag in Cent bis `t`: `C(t) = ⌊ M(t) · r / 10¹⁰ ⌋` mit `r = usdRatePpm` (`10⁶` für Mikro, `10⁶` für ppm, `10⁻²` für Cent: `10⁶·10⁶/10² = 10¹⁰`). Eingezogen wird je Takt die Differenz `C(t) − C(t−1)` (abgerundet, der Bruchteil wartet auf den nächsten Takt). So stimmt die Summe aller Einzüge immer mit `⌊ M · r / 10¹⁰ ⌋` überein; der Fehler ist kleiner als ein Cent, egal wie viele Takte. Beispiel (Testorakel): `M = 12 345 678` Mikro-USD (12,35 USD), `r = 920 000` → `C = ⌊12 345 678 · 920 000 / 10¹⁰⌋ = ⌊1 135,80…⌋ = 1 135` Cent (11,35 EUR).

Die Kosten werden wie eine Lastschrift des KI-Anbieters vom Konto eingezogen (Konto 1000). Reicht das Geld nicht, lehnt die Bank ab; der Betrag wird im nächsten Takt erneut versucht (der Rückstand ist `C(t)` minus Summe der eingezogenen Beträge). Echte Kosten getrennt zeigt weiter die Kachel „Agentenkosten (echtes Geld)“.

## 6. Gehaltslauf und Gebühren

- **Zeitpunkt:** im Zeitschritt in der Phase `bank` (letzte der Außenwelt), im ersten Takt eines Kalendermonats der Firma (Zeitzone des Szenarios), für den laufenden Monat (vorschüssig). Der erste Takt eines Laufs zählt als Monatsanfang des Startmonats.
- **Betrag:** Summe `salaryMinor` aller Stellen für Menschen im Szenario (Spitze und `staff` mit `kind: human`), voller Monatsbetrag ohne Abzüge, auch im angebrochenen Startmonat. Die Stellen laut Szenario gelten als besetzt (die Belegschaft der Produktion arbeitet in der simulierten Welt), auch wenn im Organigramm niemand angemeldet ist.
- **Einmaligkeit:** Idempotenzschlüssel `payroll:<JJJJ-MM>` im Buch (eindeutig je Firma) und `payroll:<JJJJ-MM>` bei der Bank. Ein doppelt ausgelöster Lauf findet den Satz und bucht nichts.
- **Ohne Deckung:** der Gehaltslauf wird gebucht (Aufwand und Verbindlichkeit), die Überweisung abgelehnt; die Verbindlichkeit bleibt offen und wird in jedem folgenden Takt der Bank erneut überwiesen, bis Geld da ist.
- **Kontoführungsgebühr:** `bank.accountFeeMinor` im selben Takt wie der Gehaltslauf, Schlüssel `account_fee:<JJJJ-MM>`; ohne Deckung abgelehnt und nicht nachgeholt (Vereinfachung).
- **Überweisungsgebühr:** `bank.transferFeeMinor` je ausgeführter Überweisung an Lieferanten; die Deckung muss Betrag plus Gebühr umfassen.

Teilen mit Rest kommt in Version 1 nicht vor (Gehälter sind Monatsbeträge je Stelle). Wird später ein Betrag aufgeteilt (zum Beispiel Jahresgehalt auf zwölf Monate), gilt die Regel des größten Rests: `⌊B/n⌋` je Teil, die übrigen `B mod n` Cent gehen der Reihe nach an die ersten Teile (`allocateMinor` in `packages/core/src/money/money.ts`); Summe der Teile = `B`.

## 7. Zahlung als Aktion der Klasse „Geld ausgeben“

`payment.execute` (Menschen und Agenten, Recht `payment.execute`): bezahlt einen offenen Posten (Verbindlichkeit L+L) ganz oder teilweise. Klasse `money` mit `spending()` (Task_08): ohne passende Dauerfreigabe entsteht ein Antrag, den ein Mensch entscheidet; ausgeführt wird die eingefrorene Eingabe genau einmal. Bei der Bank trägt die Überweisung den Schlüssel der Ausführung (Antrag oder Aufrufkennung), sodass ein wiederholter Lauf nicht doppelt zahlt. Ohne Deckung: Ereignis `payment.rejected`, nichts gebucht, der Posten bleibt offen. Ein Agent kann so eine Zahlung vorschlagen; gebucht wird sie vom System.

## 8. Vereinfachungen (in der Oberfläche benannt)

Keine Umsatzsteuer, keine Lohnsteuer und Sozialabgaben (Bruttogehalt = Auszahlung), keine Abschreibungen, kein Lager im Buch (Einkauf ist Aufwand), keine Zinsen, kein Kredit, ein Konto je Firma, eine Währung, kein Jahresabschluss, keine Überzahlung. Agentenkosten zum festen Kurs. Das Ergebnis ist ein Maßstab für die Simulation, keine Buchhaltung im Sinne von HGB oder GoBD.

## 9. Gültigkeitsgrenzen und Fallstricke

- `bigint` bis in die Anwendung: Beträge über 2⁵³ Cent kommen nicht vor; die Anwendung rechnet mit `number` für Beträge bis `Number.MAX_SAFE_INTEGER` und prüft das (Kosten in Mikro-USD werden in der Datenbank summiert).
- Gleichzeitige Zahlungen: die Bank sperrt ihr Konto (`for update`) für Deckungsprüfung und Ausführung, sonst könnten zwei Zahlungen dieselbe Deckung verbrauchen.
- Monatsgrenze in der Zeitzone der Firma, nicht in UTC (Januar beginnt am 31.12. 23:00 UTC).
- Die Umrechnung der Agentenkosten nutzt die Summe der Kosten der Firma, nicht einzelne Aufrufe (keine Rundung je Aufruf, vgl. Abschnitt 5).

## 10. Testorakel (Kurzfassung)

Die Fälle stehen als Daten in `tests/fixtures/ledger/bookings.ts`:

- T-01 Eröffnung 5 000 000 Cent: 1000 Soll 5 000 000 / 2000 Haben 5 000 000.
- T-02 Einkauf 120 000: 5000/3000, Posten 120 000 offen.
- T-03 Teilzahlung 50 000 auf T-02: 3000/1000 50 000, Rest 70 000; Gebühr 30: 6300/1000 30.
- T-04 Verkauf 300 000: 1100/4000, Forderung 300 000; Eingang 100 000: 1000/1100, Rest 200 000.
- T-05 Gehaltslauf Schraubenhersteller (Summe des Szenarios) 6000/3100 und 3100/1000 je Summe.
- T-06 Gegenbuchung von T-02 vor Zahlung: Salden 5000 und 3000 wieder null, Posten erledigt.
- T-07 Überweisung über Kontostand: abgelehnt, kein Satz, Ereignis `payment.rejected`.
- T-08 Agentenkosten 12 345 678 Mikro-USD bei 920 000 ppm → 1 135 Cent; in zwei Teilen 6 000 000 + 6 345 678 → 552 + 583 = 1 135.
- Nach jedem Fall: Prüfsummen 1 bis 6.
