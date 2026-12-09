# Task_10: Platzhalter-Verfahren

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_10.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Bevor ein Text an ein Cloud-Modell geht, werden sensible Angaben wie Namen, Kunden, Lieferanten, Preise, Teilenummern und Standorte durch Platzhalter ersetzt und in der Antwort zurückübersetzt. Die Zuordnung bleibt bei der Firma. Das ist die Anonymisierung, die das Diktat zwingend verlangt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_09 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.7 (Platzhalter-Verfahren und seine ehrliche Grenze) und Abschnitt 9 (Grenzen der Anonymisierung).
  - **Aus Task_09:** Modell-Schicht, Datenklassen, nachgestelltes Testmodell mit Eingabeprotokoll.
  - **Abgrenzung:** Das Verfahren ergänzt die Datenklassen, es ersetzt sie nicht. Was nach Klasse gar nicht an ein Modell darf, bleibt gesperrt.

## Umfang

**Gehört dazu:**

- Erkennung sensibler Angaben in Texten in den Kategorien Person, Firma, Kunde, Lieferant, Betrag oder Preis, Teile- und Artikelnummer, Standort, Kontaktdaten.
- Ersetzen durch typisierte, innerhalb eines Vorgangs stabile Platzhalter.
- Zuordnungstabelle je Vorgang, gespeichert bei der Firma, nie Teil eines Aufrufs.
- Rückübersetzung in Antworttext und in Werkzeugaufrufen des Modells.
- Einhängen in die Modell-Schicht: je Modell einstellbar, ob das Verfahren greift (Standard: bei Cloud-Modellen ja, beim lokalen Modell nein).
- Messung der Trefferquote an einem Testkorpus mit bekannten sensiblen Angaben.

**Gehört nicht dazu:**

- Schutz von Inhalten, deren Geheimnis im Inhalt selbst liegt (Zeichnungen, Steuerungsprogramme, Fotos). Dafür ist die Datenklasse zuständig.
- Bilder und andere Nicht-Text-Eingaben.
- Dauerhafte Pseudonymisierung der Datenbank. Ersetzt wird nur auf dem Weg zum Modell.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:**
  - Welche Erkennungsverfahren kommen ohne fremden Dienst aus (Abgleich mit Stammdaten der Firma, Muster für Nummern, Beträge und Kontaktdaten, lokal laufende Erkennung von Eigennamen) und welche Trefferquote ist jeweils zu erwarten?
  - Welche lokal nutzbaren Bausteine gibt es dafür, unter welcher Lizenz (Konzept, Abschnitt 13.1)?
  - Wie geht man mit deutschen Beugungen, Schreibvarianten, Abkürzungen und Tippfehlern um („Müller GmbH“, „der Fa. Müller“, „Müllers Angebot“)?
  - Wie bleiben Platzhalter stabil und eindeutig, sodass das Modell sinnvoll damit arbeiten kann?
  - Was tun, wenn das Modell einen Platzhalter verändert, verdoppelt, weglässt oder neue erfindet?
  - Wie misst man das Restrisiko und welche Kennzahl taugt als Testschwelle?
  - Welche bekannten Angriffe und Schwächen gibt es bei Platzhalter-Verfahren (Rückschluss aus dem Zusammenhang)?
- **Vorgegebene Quellen / Normen / Referenzwerte:** nur als Lesetipp, keine Abhängigkeit: Microsoft Presidio als Vorbild für das Erkennen und Ersetzen personenbezogener Daten (Aufbau aus Erkennern, Regeln und Glossar). Gebaut wird selbst in TypeScript.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_10-platzhalter-verfahren.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Hinweise und Tipps

- **Zuerst gegen die eigenen Stammdaten abgleichen.** Die Firma kennt ihre Kunden, Lieferanten, Mitarbeiter, Artikel und Standorte. Dieser Abgleich ist treffsicherer als jede allgemeine Erkennung und braucht keinen fremden Baustein.
- **Platzhalter mit Typ** (etwa „KUNDE_1“, „BETRAG_2“). Das Modell versteht dann, womit es arbeitet, und formuliert trotzdem sinnvoll.
- **Gleiche Angabe, gleicher Platzhalter** innerhalb eines Vorgangs, auch über mehrere Aufrufe und Schreibvarianten hinweg. Sonst hält das Modell „Müller GmbH“ und „Fa. Müller“ für zwei Firmen.
- **Ersetzte Beträge sind kein Verlust.** Das Modell soll ohnehin nicht rechnen (Konzept, Leitprinzip 7). Braucht ein Agent ein Rechenergebnis, holt er es über ein Werkzeug vom System.
- **Die Zuordnungstabelle ist das eigentliche Geheimnis.** Sie verlässt die Firma nie, steht in keinem Ereignis im Klartext und wird mit der Datenklasse „streng vertraulich“ gespeichert.
- **Rückübersetzung auch in Werkzeugaufrufen.** Ruft das Modell „Bestellung bei LIEFERANT_3“ auf, muss das System daraus den echten Lieferanten machen, bevor es handelt.
- **Unbekannte Platzhalter in der Antwort sind ein Fehler**, kein Text. Den Vorgang als fehlgeschlagen melden, statt Erfundenes durchzureichen.
- **Die Trefferquote wird gemessen, nicht geschätzt.** Der Testkorpus enthält Sätze mit markierten sensiblen Angaben; der Test zählt, was unersetzt beim Testmodell ankommt. Die Schwelle steht als Zahl im Test.
- **Die Grenze offen benennen.** Aus dem Zusammenhang lässt sich manches erraten („der einzige Schraubenhersteller in Musterstadt“). In der Einstellungsansicht steht ein ehrlicher Hinweis, dass das Verfahren das Risiko senkt, nicht beseitigt.
- **Kein Cloud-Dienst für die Erkennung.** Das würde genau die Daten verschicken, die geschützt werden sollen.

## Umsetzungsschritte

1. Research abschließen; Verfahren, Bausteine mit Lizenz und Testschwelle festlegen.
2. Testkorpus mit markierten sensiblen Angaben aus dem Schraubenhersteller-Szenario anlegen.
3. Erkennung umsetzen: Stammdaten-Abgleich, Muster, gegebenenfalls lokale Namenserkennung.
4. Ersetzung mit stabilen, typisierten Platzhaltern und Zuordnungstabelle je Vorgang umsetzen.
5. Rückübersetzung für Antworttext und Werkzeugaufrufe umsetzen, inklusive Fehlerfall bei unbekannten Platzhaltern.
6. In die Modell-Schicht einhängen, je Modell einstellbar.
7. Messung der Trefferquote als Test mit Schwelle einrichten; Hinweistext in die Einstellungsansicht aufnehmen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Bekannte Kunden, Lieferanten, Mitarbeiter, Artikelnummern und Standorte aus den Stammdaten kommen beim Testmodell nur als Platzhalter an.
- Schreibvarianten und gebeugte Formen derselben Angabe erhalten denselben Platzhalter.
- Die Antwort wird vollständig zurückübersetzt, auch innerhalb von Werkzeugaufrufen.
- Ein vom Modell erfundener oder veränderter Platzhalter führt zu einem Fehlerergebnis.
- Die Zuordnungstabelle erscheint in keinem Aufruf und in keinem Ereignis im Klartext.
- Die gemessene Quote übersehener Angaben im Testkorpus liegt unter der festgelegten Schwelle.
- Bei einem Modell mit abgeschaltetem Verfahren geht der Text unverändert durch.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; sie nennt Verfahren, verwendete Bausteine mit Lizenz, Schwelle und bekannte Grenzen.
- [ ] Alle unter „Tests“ genannten Fälle laufen grün; der Testkorpus liegt in `tests/`.
- [ ] Die Messung der Trefferquote ist Teil des Standard-Testlaufs und gibt die Quote aus.
- [ ] Die Erkennung arbeitet ohne Netzverbindung (Test ohne Netz belegt das).
- [ ] Die Einstellungsansicht enthält den Hinweis auf die Grenzen des Verfahrens.

## Offene Fragen / Annahmen

- Die Schwelle für die akzeptable Quote übersehener Angaben ergibt sich aus dem Research. Liegt die erreichbare Quote deutlich schlechter als erwartet, den Nutzer informieren, bevor weitergebaut wird.
- Annahme: Beim lokalen Modell ist das Verfahren abgeschaltet, weil die Daten die eigene Infrastruktur nicht verlassen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Andockstelle aus Task_09 (Stand 09.12.2026):** `ModelLayerOptions.filters` in `apps/server/src/models/model-layer.ts`. Ein Filter hat `outbound(call, info)` (nach der Wahl des Modells; `info.connector` sagt, ob es in die Cloud geht) und `inbound(content, info)` (Antwort zurück, in umgekehrter Reihenfolge). Die Datenklasse wird vorher aus den Original-Eingaben berechnet; ein Filter darf sie nicht senken. Der Wortlaut in `model_transcripts` ist das, was tatsächlich hinausging (nach dem Filter). Test-Muster: `tests/integration/models/model-layer.test.ts`, „lets a filter change what the model sees“. Der Filter wird in `buildApp` (`apps/server/src/app.ts`, `createModelLayer`) eingehängt.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
