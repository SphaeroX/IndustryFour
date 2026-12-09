# Task_10: Platzhalter-Verfahren – Aufarbeitung

Stand: 09.12.2026. Grundlage: `docs/Konzept.md`, Abschnitte 5.7 und 9; Task_10. Diese Aufarbeitung legt das Verfahren, die Bausteine, die Testschwelle und die bekannten Grenzen fest. Sie entstand vor dem Code; die gemessenen Zahlen am Ende wurden nach der Umsetzung nachgetragen.

**Kurzfassung.** Vor jedem Aufruf eines Cloud-Modells ersetzt der Server schützenswerte Angaben durch typisierte Platzhalter wie `[KUNDE_1]` und setzt sie in der Antwort (Text und Werkzeugaufrufe) wieder ein. Erkannt wird ohne fremden Dienst und ohne Netz, in drei Stufen: (1) Abgleich mit den Stammdaten der Firma (Glossar), (2) Muster mit Prüfziffern und Schlüsselwörtern für Kontaktdaten, Bankdaten, Beträge und Kennnummern, (3) einfache Regeln für unbekannte Personen und Firmen (Anrede, Rechtsform, Grußformel). Eine lokale Erkennung von Eigennamen mit einem Sprachmodell (NER) wird in Version 1 **nicht** eingebaut (Gründe unten). Das Verfahren senkt das Risiko, es beseitigt es nicht: Was nicht in den Stammdaten steht und keinem Muster folgt, kann durchrutschen, und aus dem Zusammenhang lässt sich manches erraten.

## 1. Begriffe und Kennzahlen

- **Angabe:** eine zusammenhängende Textstelle, die geschützt werden soll (ein Name, eine IBAN, ein Betrag).
- **Platzhalter:** `[TYP_n]`, z. B. `[KUNDE_1]`, `[BETRAG_2]`. Typ in Großbuchstaben, laufende Nummer je Typ und Vorgang ab 1.
- **Vorgang:** ein Gespräch oder Agentenlauf (`ModelRequest.conversationId`); ohne Angabe der einzelne Aufruf.
- **Zuordnung:** Tabelle Platzhalter → Klartext je Firma und Vorgang.

Kennzahlen (Einheiten: Anteile ohne Einheit, angegeben in Prozent):

- **Trefferquote** (Recall) `R = TP / (TP + FN)`: Anteil der markierten Angaben, deren Wortlaut nicht mehr in dem steht, was das Modell erhält. Gemessen wird am Ausgang, nicht an der Erkennung: Eine Angabe gilt als geschützt, wenn ihr Wortlaut im ausgehenden Text fehlt (Test zählt, „was unersetzt beim Testmodell ankommt“).
- **Leckquote** `L = 1 − R`: Anteil der markierten Angaben, die im Klartext beim Modell ankommen. Das ist die Testschwelle.
- **Fehlalarmquote** `F = veränderte Gegenbeispiele / alle Gegenbeispiele`: Anteil der Sätze ohne schützenswerte Angabe, die trotzdem verändert hinausgehen. Fehlalarme sind für den Datenschutz unschädlich, kosten aber Qualität der Antwort (das Modell sieht `[ORT_1]` statt „Halle B“).
- **Statistische Grenze kleiner Stichproben:** Bei `n` geprüften Angaben ohne Leck liegt die obere Grenze des 95-%-Vertrauensbereichs der wahren Leckquote nach der „Dreierregel“ bei etwa `3 / n` (Hanley und Lippman-Hand 1983). Bei 150 Angaben also etwa 2 %. Eine gemessene Leckquote von 0 heißt deshalb nie „kein Leck“, sondern „unter etwa 3/n bei diesem Korpus“.

## 2. Vorbild Presidio (nur Lesequelle)

Microsoft Presidio (Analyzer und Anonymizer, MIT) gliedert die Erkennung in **Erkenner** (Recognizer): Muster mit regulären Ausdrücken samt Prüflogik (z. B. Prüfziffern), Listen fester Begriffe (Deny-List) und Eigennamenerkennung über ein NLP-Modell (spaCy, Stanza, Transformers). Kontextwörter in der Nähe eines Treffers erhöhen dessen Sicherheit; jeder Treffer hat Typ, Stelle und Wert. Ein getrennter Anonymizer ersetzt die Treffer mit wählbaren Operatoren; umkehrbare Operatoren erlauben die Rückübersetzung. Quelle: https://presidio.dataprivacystack.org/analyzer/ (abgerufen 09.12.2026). Übernommen wird nur die Idee: Erkenner als einzelne, getrennt testbare Bausteine, Kontextwörter, Prüfziffern, Überlappungsauflösung nach Länge und Quelle, getrennte Ersetzung. Kein Code, keine Abhängigkeit.

## 3. Erkennungsverfahren ohne fremden Dienst

### 3.1 Abgleich mit den Stammdaten (Glossar)

Die Firma kennt ihre Mitarbeiter, Kunden, Lieferanten, Artikel und Standorte. Ein Abgleich mit diesen Listen ist das treffsicherste Verfahren, weil es nicht raten muss. Erwartete Trefferquote für Angaben, die im Glossar stehen und so geschrieben sind wie dort oder in einer der erzeugten Varianten: nahe 100 %. Schwachstelle: Schreibweisen, die keine Variante abdeckt, und alles, was nicht im Glossar steht.

**Varianten** (die Zuordnung zeigt immer auf denselben Eintrag, also denselben Platzhalter):

- **Faltung** für den Vergleich: Kleinbuchstaben, `ä→ae`, `ö→oe`, `ü→ue`, `ß→ss`, Akzente entfernt (Unicode-Zerlegung NFD und Entfernen der kombinierenden Zeichen), Bindestriche und Leerraum zu einem Leerzeichen. „Müller“, „MÜLLER“, „Mueller“ werden gleich.
- **Firmen** (Kunde, Lieferant, Firma): voller Name; Name ohne Rechtsform (GmbH, AG, KG, GmbH & Co. KG, e.K., UG (haftungsbeschränkt), OHG, GbR, SE, mbH, Ltd., Inc., LLC, Corp., B.V., S.A.); vom Stamm gepflegte Kurznamen (`aliases`, im ERP „Kurzname“ oder „Matchcode“). Vorangestelltes „Fa.“, „Firma“, „der Firma“ bleibt Text („der Fa. [KUNDE_1]“).
- **Personen:** „Vorname Nachname“, „Nachname“, „V. Nachname“, „Nachname, Vorname“; der Vorname allein nur, wenn er im Glossar eindeutig ist und mindestens drei Buchstaben hat.
- **Deutsche Beugung:** Eigennamen werden im Deutschen nur im Genitiv gebeugt, mit angehängtem `-s` („Müllers Angebot“, „Weber Fahrzeugtechniks Anfrage“) oder Apostroph nach s, x, z („Kessler' Lieferung“, Duden: Apostroph bei Namen auf s-Laut). Dazu kommt umgangssprachlich `'s` („Müller's“). Erkannt wird deshalb jede Variante mit optionalem `s`, `'s` oder `'` am Ende. Die Rückübersetzung setzt den Grundnamen ein; das angehängte `s` bleibt als Text stehen, wenn das Modell es selbst schreibt („[KUNDE_1]s Angebot“ → „Müller GmbHs Angebot“ wäre unschön; deshalb wird das Genitiv-s mit ersetzt und das Modell sieht „[KUNDE_1] Angebot“ bzw. schreibt selbst „das Angebot von [KUNDE_1]“).
- **Kennnummern aus dem Stamm** (Artikel, Zeichnungen): Vergleich ohne Rücksicht auf Groß-/Kleinschreibung und mit Bindestrich, Leerzeichen oder Punkt als gleichwertigen Trennern („SR-M8-40“ = „SR M8 40“ = „sr-m8-40“).
- **Tippfehler:** Damerau-Levenshtein-Abstand (Einfügen, Löschen, Ersetzen, Vertauschen benachbarter Zeichen kosten je 1; Damerau 1964) zwischen gefaltetem Wort und gefaltetem Stammbegriff. Ein Tippfehler-Treffer ordnet die Stelle einem Eintrag zu, und die Rückübersetzung schreibt dann dessen echten Namen. Trifft das versehentlich einen anderen echten Namen („Schmitt“ statt „Schmidt“), entsteht **falscher Klartext** in der Antwort. Deshalb nur eng: Abstand höchstens 1, Wortlänge nach Faltung mindestens 8, nur für Firmennamen und Kurznamen (Personennamen haben zu viele echte Nachbarn: Meier, Meyer, Maier, Mayer), nie wenn das Wort selbst ein anderer Stammbegriff ist.

### 3.2 Muster

Muster mit Prüfziffer oder festem Aufbau erreichen auf ihrem Format sehr hohe Trefferquoten; ihre Schwäche sind Schreibweisen außerhalb des Musters.

| Typ | Muster | Prüfung, Fallstricke |
|---|---|---|
| E-Mail | `lokal@domain.tld` (vereinfacht nach RFC 5322: Buchstaben, Ziffern, `._%+-`; Domain mit Punkt, Endung ≥ 2 Buchstaben) | Aus dem lokalen Teil `vorname.nachname` werden die Namen gewonnen und im übrigen Text als Person gesucht. |
| Telefon | `+49`, `0049` oder `0` mit Vorwahl, Trennzeichen Leerzeichen, `/`, `-`, Klammern; DIN 5008 (`0711 123456-0`, `+49 711 123456-0`); international `+` und Ländervorwahl | Mindestens 7 Ziffern insgesamt; ohne `+`/`00` nur mit führender `0` **und** Schlüsselwort (Tel., Telefon, Fon, Mobil, Handy, Fax, phone, call) oder Trennzeichen nach Vorwahl. Datum, Uhrzeit, Maße und Mengen (`10000`) fallen so heraus. |
| IBAN | Ländercode, zwei Prüfziffern, Kontokennung, wahlweise in Vierergruppen (ISO 13616) | Prüfziffer modulo 97: Ländercode und Prüfziffern ans Ende, Buchstaben als Zahlen (A=10 … Z=35), Rest bei Division durch 97 muss 1 sein. Länge je Land (DE 22, AT 20, CH 21, …). **Entscheidung:** Ersetzt wird auch bei falscher Prüfziffer, wenn Land und Länge passen; eine vertippte IBAN verrät fast alle Ziffern. |
| BIC | 4 Buchstaben Bank, 2 Buchstaben Land, 2 Zeichen Ort, optional 3 Zeichen Filiale (ISO 9362) | Nur nach Schlüsselwort (BIC, SWIFT): Ohne Kontext passen gewöhnliche Wörter in Großbuchstaben („PRODUKTE“). |
| Betrag | Zahl mit Währung davor oder danach (€, EUR, Euro, USD, $, CHF, £, GBP); deutsch `1.234,56` und englisch `1,234.56`; `,-` und `/Stück` | Ohne Währung nur nach Preis-Schlüsselwort (Preis, Stückpreis, Einzelpreis, Gesamtpreis, Angebotspreis, Nettopreis, Rabatt in Euro; price, unit price, total). Prozente werden nicht ersetzt (Lücke). |
| Kennnummer | Schlüsselwort + Kennung mit mindestens einer Ziffer: Art.-Nr., Artikelnummer, Teilenummer, Sachnummer, Material-Nr. → `ARTIKEL`; Zeichnungsnummer, Zeichnungs-Nr., Zeichn.-Nr. → `ARTIKEL`; Kundennummer, Kd.-Nr., Kunden-Nr., Lieferantennummer, Lief.-Nr., Bestellnummer, Auftragsnummer, Angebotsnummer, Rechnungsnummer, USt-IdNr. → `NUMMER`; englisch part no., item no., drawing no., customer no., order no., invoice no. | Ohne Schlüsselwort nur über das Glossar. Firmenspezifische Nummernmuster (z. B. `Z-\d{4}-\d{4}`) sind als Erweiterung vorgesehen, aber nicht Teil von Version 1. |
| Adresse | Straßenname mit Endung (straße, strasse, str., weg, allee, platz, gasse, ring, damm, ufer, chaussee, pfad, steig) oder „Am/An der/Im/Zum/Zur …“ + Hausnummer; Postleitzahl (5 Ziffern, optional `D-`) + Ortsname | Die Postleitzahl mit Ort nur am Zeilenanfang, nach Komma, nach `D-` oder direkt nach einer erkannten Straße; sonst wird „10000 Schrauben“ zur Adresse (deutsche Substantive sind großgeschrieben). |

### 3.3 Einfache Regeln für Unbekanntes

- **Personen** nach Anrede oder Titel: Herr, Herrn, Frau, Hr., Fr., Dr., Prof., Dipl.-Ing., Mr, Mrs, Ms, Dear, Sehr geehrte/r + ein bis zwei großgeschriebene Wörter. Nicht „Sehr geehrte Damen und Herren“: Folgewörter aus einer Stoppliste (Damen, Herren, Kollegen, Kunden, Team …) beenden die Regel.
- **Personen** nach Grußformel: die nächste Zeile nach „Mit freundlichen Grüßen“, „Viele Grüße“, „Beste Grüße“, „Best regards“, „Kind regards“, „Sincerely“, wenn sie aus zwei oder drei großgeschriebenen Wörtern besteht und keines in der Stoppliste steht („Ihr Einkauf“ bleibt).
- **Personen** nach Rollenwort: Ansprechpartner, Kontakt, Sachbearbeiter, contact, attn. + Name.
- **Firmen** nach Rechtsform: ein bis vier vorangehende großgeschriebene Wörter (oder `&`, `und`, `-`) vor GmbH, AG, KG usw.; nach „Fa.“/„Firma“ das folgende großgeschriebene Wort.

Diese Regeln finden nur Angaben mit sichtbarem Hinweis. Ein Vorname ohne Anrede („Ich habe mit Thomas gesprochen“) oder ein Ortsname ohne Postleitzahl bleibt unerkannt, wenn er nicht im Glossar steht.

### 3.4 Lokale Eigennamenerkennung (NER) – geprüft, nicht eingebaut

| Baustein | Lizenz | Bewertung |
|---|---|---|
| spaCy mit `de_core_news_*` | MIT (Bibliothek und Modelle) | Python; bräuchte einen eigenen Dienst neben dem Node-Server. |
| GLiNER (`urchade/gliner_multi_pii-v1`) | Apache 2.0, Trainingsdaten teils CC BY 4.0 (Namensnennung) | Gemessene Werte Dritter: auf englischen synthetischen Daten Präzision 0,48–0,52 bei Trefferquote nur 0,31 (GLiNER2-PII, arXiv 2605.09973); auf einem synthetischen deutsch-englisch-niederländischen Satz F1 0,83 mit 6,6 % Leckquote (Modellkarte `naeyn/nobody-pii-de`, eigene Angabe des Anbieters). Keine unabhängigen deutschen Zahlen. |
| transformers.js + ONNX Runtime | Apache 2.0 / MIT | Lauffähig in Node, aber Modelldateien von mehreren hundert MB, die heruntergeladen werden müssten; Lizenz jedes Modells einzeln prüfen (verbreitete deutsche NER-Modelle stehen teils unter AFL-3.0 oder ohne Angabe). |

**Entscheidung (Version 1):** keine NER. Gründe: (a) Die gemessenen Trefferquoten veröffentlichter Modelle sind für einen allein tragenden Schutz zu niedrig und für Deutsch nicht unabhängig belegt; (b) große Modelldateien und eine native Laufzeit widersprechen „klein selbst bauen“; (c) der Stammdatenabgleich deckt die für eine Firma wichtigsten Angaben (eigene Kunden, Lieferanten, Mitarbeiter, Artikel) besser ab. Die Erkenner-Schnittstelle erlaubt, später einen lokalen NER-Erkenner hinzuzufügen (Ausbau nach Version 1, mit Lizenzprüfung des Modells).

## 4. Ersetzen

- **Überlappungen:** Treffer werden nach Länge (länger gewinnt), dann Quelle (Glossar vor Muster vor Regel) aufgelöst. „Müller Maschinenbau GmbH“ schlägt „Müller“.
- **Typisierte Platzhalter** `[PERSON_1]`, `[FIRMA_1]`, `[KUNDE_1]`, `[LIEFERANT_1]`, `[BETRAG_1]`, `[ARTIKEL_1]`, `[NUMMER_1]`, `[ORT_1]`, `[ADRESSE_1]`, `[EMAIL_1]`, `[TELEFON_1]`, `[IBAN_1]`, `[BIC_1]`. Deutsche Typnamen, weil Inhalte in Version 1 deutsch sind (Konzept, Sprachentscheidung) und der Task sie so vorgibt; das Modell versteht sie auch in englischem Text. Eckige Klammern grenzen eindeutig ab, kommen in Geschäftstext selten vor und werden von Sprachmodellen erfahrungsgemäß unverändert übernommen.
- **Stabilität:** Ein Eintrag hat einen **Schlüssel**: beim Glossar dessen Kennung; bei Mustern der normalisierte Wert (E-Mail klein, IBAN ohne Leerzeichen groß, Telefon nur Ziffern mit `+49` statt führender `0`, Betrag als normalisierte Dezimalzahl mit Währung, z. B. `BETRAG:EUR:1250.00`; ohne Währung, nur mit Preiswort, `BETRAG:?:…`, Namen gefaltet). Derselbe Schlüssel bekommt im selben Vorgang immer denselben Platzhalter, auch über Aufrufe hinweg. Die Zuordnung je Vorgang liegt in der Datenbank; ein neuer Eintrag wird unter Sperre des Vorgangs angelegt, sodass zwei gleichzeitige Aufrufe nie zwei Platzhalter für dasselbe oder denselben Platzhalter für zweierlei vergeben.
- **Mandantentrennung:** Schlüssel der Zuordnung ist (Firma, Vorgang). Zwei Firmen teilen nie eine Zuordnung, auch nicht bei gleicher Vorgangskennung.
- **Was ersetzt wird:** Anweisung, Texte, Werkzeugergebnisse, frühere Antworten des Modells (Text und Argumente von Werkzeugaufrufen). Nicht ersetzt: Werkzeugbeschreibungen (aus dem Code), Anbieter-Blöcke (`provider`, z. B. Denkblöcke von Claude): Sie müssen unverändert zurück und enthalten ohnehin nur, was das Modell schon als Platzhalter sah.
- **Fremde Platzhalter entschärfen:** Steht im Eingang schon etwas, das wie ein Platzhalter aussieht (eine Mail mit `[KUNDE_1]`), würde die Rückübersetzung daraus einen echten Kunden machen: ein Weg, mit dem ein Fremder das System auf einen Kunden seiner Wahl lenken könnte. Solche Stellen werden vor dem Ersetzen entschärft (`[KUNDE_1]` → `(KUNDE_1)`).
- **Datenklasse:** Das Ersetzen senkt die Datenklasse nicht. Die Klasse wird vorher aus den Original-Eingaben berechnet (Task_09); das Platzhalter-Verfahren ist eine zusätzliche Schutzschicht für Daten, die nach Klasse in die Cloud dürfen.

## 5. Rückübersetzen und Fehlerfälle

- **Genau** `[TYP_n]` mit bekanntem Eintrag wird durch den Klartext ersetzt (Glossar: kanonischer Name; Muster: die zuerst gesehene Schreibweise). Mehrfach vorkommende Platzhalter werden jedes Mal ersetzt; weggelassene sind kein Fehler.
- **Erfunden** (`[KUNDE_9]` ohne Eintrag) oder **verändert** (`[Kunde_1]`, `[KUNDE 1]`, `KUNDE_1` ohne Klammern, `[KUNDE_1` ohne schließende Klammer, `[KUNDE_01]`) führt zum **Fehlerergebnis** `failed` mit Code `bad_placeholder`. Begründung: Bei einer verstümmelten Stelle ist nicht sicher, welcher Eintrag gemeint ist; eine Vermutung könnte falschen Klartext erzeugen (eine Bestellung beim falschen Lieferanten). Der Aufruf wird nicht wiederholt (dieselbe Eingabe würde wahrscheinlich denselben Fehler bringen; der Aufrufer entscheidet).
- **Erkennung verdächtiger Stellen:** jeder Typname aus der Liste mit Unterstrich und Ziffern (`KUNDE_1`, ohne Rücksicht auf Groß-/Kleinschreibung) und jede eckige Klammer mit Typname und Zahl. „Kunde 1“ als gewöhnlicher Text ist kein Fehler.
- **Werkzeugaufrufe:** Rückübersetzung in allen Zeichenketten der Argumente, rekursiv in Objekten und Listen, bevor das System handelt. Name und Kennung des Aufrufs bleiben.
- **Tokens:** Auch ein Aufruf mit `bad_placeholder` hat Tokens verbraucht; sie werden im Ereignis gemeldet.

## 6. Wo die Zuordnung liegt

- Tabelle je Firma und Vorgang mit Datenklasse **streng vertraulich** (Spalte mit Prüfung, nur dieser Wert), Zeilenschutz wie jede Firmentabelle. Keine Schnittstelle liest sie, kein Modell sieht sie.
- Das Ereignis zum Anlegen neuer Einträge (`placeholder_map.extended`) nennt nur Vorgang, Anzahl und Typen, nie Klartext oder Platzhalter-Paare.
- Der gespeicherte Wortlaut eines Aufrufs (`model_transcripts`) enthält, was hinausging, also die Platzhalter-Fassung, und die Antwort des Modells wie sie kam. Die Zuordnung steht dort nicht.
- Löschen (DSGVO): Personenbezogene Einträge der Zuordnung müssen löschbar sein. In Version 1 gibt es dafür noch keine Aktion; vorgesehen für den Ausbau „Löschen trotz Kette“ (Konzept 5.5). Bis dahin: kleiner Bestand, nur Server.

## 7. Bekannte Angriffe und Schwächen

1. **Rückschluss aus dem Zusammenhang.** „Der einzige Schraubenhersteller in Musterstadt“ oder „unser größter Kunde aus der Windkraft“ verrät den Namen ohne den Namen. Staab, Vero, Balunović und Vechev (ETH Zürich, ICLR 2024) zeigen, dass große Sprachmodelle aus gewöhnlichem Text persönliche Merkmale (Ort, Einkommen, Geschlecht) mit bis zu 85 % Treffern ableiten und dass Textanonymisierung dagegen wenig hilft (https://arxiv.org/abs/2310.07298). Sweeney (2000) zeigte, dass Postleitzahl, Geburtsdatum und Geschlecht zusammen rund 87 % der US-Bevölkerung eindeutig bestimmen (Quasi-Identifikatoren). Gegenmittel: Datenklasse und Modellzuordnung, nicht Platzhalter.
2. **Inhalt ist das Geheimnis** (Zeichnungen, Programme, Rezepturen, Fotos): Platzhalter helfen nicht (Konzept 5.7). Zuständig ist die Datenklasse.
3. **Unbekannte Namen ohne Hinweis:** Vornamen ohne Anrede, Ortsnamen ohne Postleitzahl, Firmen ohne Rechtsform und außerhalb des Glossars.
4. **Ungewöhnliche Schreibweisen:** Telefonnummern in Worten, IBAN mit anderen Trennern, Beträge in Worten („zwölftausend Euro“), Prozente.
5. **Eingeschleuste Platzhalter** (siehe 4): entschärft.
6. **Häufigkeitsanalyse:** Wer viele Vorgänge sieht, könnte `[KUNDE_1]` über Muster (Bestellmengen, Termine) einem echten Kunden zuordnen. Nummern sind je Vorgang neu, ein Platzhalter bedeutet in zwei Vorgängen nicht denselben Kunden.
7. **Fehlalarme kosten Qualität:** Wird zu viel ersetzt, versteht das Modell den Text schlechter. Deshalb Kontext statt breiter Muster.

## 8. Gewählter Ansatz und Gültigkeitsgrenzen

- Eigenbau in TypeScript: Fachkern `packages/core/src/placeholders/` (reine Funktionen: Faltung, Glossar-Varianten, Erkenner, Ersetzen, Rückübersetzen), Server `apps/server/src/placeholders/` (Filter in der Modell-Schicht, Stammdaten-Quellen, Speicherung). Keine neue Abhängigkeit; die Erkennung arbeitet ohne Netz.
- Je Anschluss einstellbar (Firmeneinstellung „KI-Modelle“), Standard: Claude an, lokales Modell aus, Testmodell aus.
- Gültig für deutsch und englisch geschriebenen Geschäftstext; andere Sprachen nur über Glossar und Muster.
- Stammdaten-Quellen in Version 1: die Namen der Menschen im Organigramm (Agenten tragen keine Personennamen) und der Firmenname. Kunden, Lieferanten, Artikel und Standorte kommen mit Task_19 und Task_20 als weitere Quellen dazu (Schnittstelle `GlossarySource`); bis dahin decken Muster und Regeln sie ab.

## 9. Testorakel und Schwelle

**Korpus:** `tests/fixtures/placeholders/corpus.ts`, geschrieben vor der Umsetzung, aus dem Schraubenhersteller-Szenario (Schraubenwerk Lindner GmbH, Konzept Abschnitt 12): ein Glossar mit Mitarbeitern, Kunden, Lieferanten, Artikeln und Standorten; Sätze auf Deutsch und Englisch mit markierten Angaben (Typ und Quelle: Glossar, Muster, Regel) und Gegenbeispiele ohne schützenswerte Angabe (Normen, Maße, Mengen, Uhrzeiten, Daten, Versionsnummern, Prozente, „Sehr geehrte Damen und Herren“). Bekannte Lücken (Abschnitt 7, Punkt 3 und 4) sind als eigene Fälle mit `expectedLeak: true` enthalten; sie zählen in der Leckquote mit, damit die Zahl ehrlich bleibt.

**Weitere Orakel (feste Erwartungen, nicht aus der Umsetzung abgeleitet):**

- IBAN `DE89 3704 0044 0532 0130 00` hat gültige Prüfziffer (Beispiel der Europäischen Bankenvereinigung), `DE89 3704 0044 0532 0130 01` nicht.
- „Müller Maschinenbau GmbH“, „Müller Maschinenbau“, „Fa. Müller“, „Müllers Angebot“, „MÜLLER“, „Mueller“ → derselbe Platzhalter.
- Fremde Platzhalter in der Eingabe werden entschärft und nie zurückübersetzt.
- `[KUNDE_9]` (unbekannt), `[Kunde_1]`, `[KUNDE 1]`, `KUNDE_1`, `[KUNDE_1` → `bad_placeholder`.

**Schwelle (vor der Messung festgelegt):**

| Kennzahl | Schwelle | Begründung |
|---|---|---|
| Leckquote aller markierten Angaben aus Glossar und Mustern | ≤ 2 % | Diese Angaben sind dem System bekannt oder haben ein festes Format; ein Leck dort ist ein Fehler der Umsetzung. |
| Leckquote aller markierten Angaben einschließlich Regeln und bekannter Lücken | ≤ 15 % | Unbekannte Namen ohne Hinweis sind ohne NER nicht zu finden; die Zahl soll zeigen, wie groß die Lücke ist, nicht sie verstecken. |
| Fehlalarmquote der Gegenbeispiele | ≤ 5 % | Qualität der Antworten; Fehlalarme gefährden den Datenschutz nicht. |

## 10. Gemessene Werte

Der Test `tests/unit/placeholders/corpus.test.ts` gibt die Werte bei jedem Lauf aus (Stand 09.12.2026). Eine Angabe gilt als durchgerutscht, wenn ihr markierter Text nach dem Ersetzen noch im Text steht.

**Eigenes Korpus** (`tests/fixtures/placeholders/corpus.ts`, 48 Fälle, 94 markierte Angaben, 28 Gegenbeispiele; vom selben Autor wie die Erkennung, daher geschönt):

| Kennzahl | Gemessen | Schwelle |
|---|---:|---:|
| Leckquote Glossar und Muster | 0/76 = 0,0 % | ≤ 2 % |
| Leckquote Regeln | 0/12 | – |
| Bekannte Lücken (`expectedLeak`) | 5/6 durchgerutscht | – |
| Leckquote aller Angaben | 5/94 = 5,3 % | ≤ 15 % |
| Fehlalarme | 0/28 = 0,0 % | ≤ 5 % |

**Zurückgehaltenes Korpus** (`tests/fixtures/placeholders/holdout-corpus.ts`, 40 Fälle, 165 markierte Angaben, 26 Gegenbeispiele). Geschrieben von einem getrennten Agenten, der den Code der Erkennung nicht kannte, nur das Format und die Liste der Arten; realistischer Stil (Chat ohne Satzzeichen, weitergeleitete Mails, Signaturen, Rechnungstabellen, englische Rechnungen). Es hat **keine Schwelle im Test**, nur die Ausgabe der Zahlen:

| Kennzahl | Erster, blinder Lauf | Nach Nachbesserung |
|---|---:|---:|
| Glossar | 12/61 = 19,7 % | 6/61 = 9,8 % |
| Muster | 23/70 = 32,9 % | 4/70 = 5,7 % |
| Regeln | 16/34 = 47,1 % | 12/34 = 35,3 % |
| Alle Angaben | 51/165 = 30,9 % | 22/165 = 13,3 % |
| Fehlalarme | 1/26 | 0/26 |

**Ehrliche Lesart:** Die Zahl des ersten Laufs (31 % durchgerutscht) ist die einzige wirklich blinde. Danach wurden allgemeine Lücken geschlossen, die der Lauf zeigte (Telefonnummern mit Leerzeichen um `/` und `-`, `k€`, `Euro`/`euros`/`Cent`, Belegnummern nach Wörtern wie Rechnung, Auftrag, PO, Invoice, lange Ziffernfolgen, zweiteilige und englische Straßen, Schweizer und österreichische Postleitzahlen, Chat-Stil in Kleinschreibung beim Glossar, ein einmal gefundener Name wird im ganzen Text ersetzt, Grußformel mit Leerzeile davor). Damit ist auch das zweite Korpus nicht mehr unabhängig; die 13 % sind eine untere Schätzung für unbekannte Texte. Für die Einstellungsansicht heißt das: „etwa jede achte Angabe, in unbekannten Texten eher mehr“.

**Was weiter durchrutscht** (Lauf nach Nachbesserung):

- Vornamen allein ohne Anrede (`Tobias ist krank`, `durch Andrzej`), Personen in Klammern oder Aufzählungen (`Nordwind (Anja Petersen, Jens Holm)`), fremde Firmen ohne Rechtsform und ohne `Fa.` (`Hartwig Maschinenservice`, `Rexford Hydraulics`).
- Orte ohne Postleitzahl (`Duisburg`, `Wolfsburg`, `Sheffield`, `Poznań`, `Třinec`).
- Glossar-Einträge in Kurzform, wenn der Satz nicht klein geschrieben ist und das Kurzwort kein Alias ist (`Weber` für Weber Fahrzeugtechnik AG, `Vogt` für Härterei Vogt, `HN-Süd` für Lager Heilbronn-Süd). Das ist eine Lücke der Stammdaten (fehlender Alias), nicht des Verfahrens: Mit Task_19 und Task_20 kommen Kurznamen und Matchcodes als Alias mit.
- Beträge ohne Währung und ohne Preiswort in Tabellen (`0,031`, `310,00`), ein Preis `0,10` im Chat; kurze Nummern nach seltenen Wörtern (`RFQ 7731`).

**Was das Verfahren grundsätzlich nicht erkennt** (unabhängig von den Zahlen): Beschreibungen statt Namen („der einzige Schraubenhersteller in Talheim“, „die Kollegin aus dem Einkauf, die krank ist“), Mengen, Termine und Zusammenhänge, Gesundheits- und andere besondere Daten im Wortlaut, Inhalte, deren Geheimnis im Inhalt selbst liegt (Zeichnungen, Programme). Dafür bleibt die Datenklasse zuständig.

## Quellen

- Microsoft Presidio, Analyzer-Dokumentation: https://presidio.dataprivacystack.org/analyzer/ (Lesequelle, MIT).
- R. Staab, M. Vero, M. Balunović, M. Vechev: Beyond Memorization: Violating Privacy via Inference with Large Language Models. ICLR 2024. https://arxiv.org/abs/2310.07298
- L. Sweeney: Simple Demographics Often Identify People Uniquely. Carnegie Mellon University, Data Privacy Working Paper 3, 2000. https://dataprivacylab.org/projects/identifiability/paper1.pdf
- J. A. Hanley, A. Lippman-Hand: If nothing goes wrong, is everything all right? JAMA 249 (1983), 1743–1745 (Dreierregel).
- F. J. Damerau: A technique for computer detection and correction of spelling errors. Communications of the ACM 7 (1964), 171–176.
- ISO 13616 (IBAN) und ISO 7064 (Prüfziffer MOD 97-10); Beispiel-IBAN des European Committee for Banking Standards; Überblick: https://de.wikipedia.org/wiki/Internationale_Bankkontonummer
- ISO 9362 (BIC). DIN 5008 (Schreibweise von Telefonnummern und Beträgen).
- GLiNER-PII: https://huggingface.co/knowledgator/gliner-pii-base-v1.0; GLiNER2-PII (Auswertung): https://arxiv.org/pdf/2605.09973; deutsche Feinabstimmung mit Vergleichswerten: https://huggingface.co/naeyn/nobody-pii-de
