# Task_11: Kostenzählung und Betriebsbudgets

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_11.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Für jeden Modellaufruf steht fest, was er gekostet hat und wem er zuzurechnen ist: Agent, Aufgabe und Projekt. Jeder Agent hat ein monatliches Betriebsbudget; bei 80 % kommt eine Warnung, bei 100 % wird er gestoppt. So bleiben die KI-Kosten auch bei vielen Agenten unter Kontrolle.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_09 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.6 (Budget mit zwei getrennten Töpfen, Kosten ehrlich ausweisen) und Abschnitt 5.7 (Kostenzählung).
  - **Aus früheren Tasks:** Ereignis je Modellaufruf mit Tokenverbrauch (09), Geldbeträge als ganze Zahl in kleinster Einheit (08), Uhr-Schnittstelle (04).
  - **Abgrenzung:** Dieser Task betrifft nur das Betriebsbudget (KI-Kosten). Der Ausgabenrahmen für Einkäufe läuft über Freigaben und Dauerfreigaben (Task_08) und das Hauptbuch (Task_18).
  - **Design:** Baustein „Budgetbalken“ und Organigramm laut `docs/design.md`. Screen: `docs/design/screens/organigramm.html` (Budgetbalken an den Agenten-Stellen, Warnung bei 85 %).
  - **Andockpunkte aus Task_05 (Stand 08.12.2026):** Das Organigramm (`apps/web/src/pages/organization-page.tsx`) zeigt bisher keinen Budgetbalken; die Stellenkarte (`PositionCard`) hat dafür Platz unter dem Kennzeichen „Aktiv“ (Design `organigramm#normal`, `.meter` in `.position`). Agenten sind Akteure mit `kind = 'agent'` in der Tabelle `actors`.

## Umfang

**Gehört dazu:**

- Preisliste je Modell als Einstellung mit Gültigkeitsdatum (Preis je Eingabe- und Ausgabe-Token).
- Kostenbuchung je Aufruf, zugeordnet zu Agent, Aufgabe und Projekt, mit Kennzeichen gemessen, geschätzt oder unbekannt.
- Monatliches Betriebsbudget je Agent; Verbrauchsstand je Zeitraum.
- Warnung bei 80 %, Stopp bei 100 %: Der Agent erhält keine neuen Modellaufrufe mehr, bis ein Mensch das Budget erhöht oder der neue Zeitraum beginnt.
- Budget erhöhen ist eine freigabepflichtige Aktion (Klasse „Rechte und Budgets ändern“).
- Budgetbalken im Organigramm; Kostenübersicht je Agent, Aufgabe und Zeitraum.

**Gehört nicht dazu:**

- Ausgabenrahmen für Einkäufe der Firma.
- Buchung der Kosten ins Hauptbuch (Task_18 übernimmt die Kostenereignisse).
- Koppelung des Simulationstempos an Budgets (Task_17).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** `docs/research/Task_11-kostenzaehlung-budgets.md`

- **Zu klärende Fragen:**
  - Wie werden Kosten je Aufruf zuverlässig bestimmt: vom Anbieter gemeldete Tokenzahlen mal Preisliste? Was melden die beiden Anbindungen tatsächlich zurück?
  - Wie bewertet man Aufrufe ohne Preis (lokales Modell) und Aufrufe mit unvollständiger Verbrauchsmeldung (abgebrochen, Zeitüberschreitung)?
  - Wie verhindert man bei gleichzeitigen Läufen, dass ein Budget überzogen wird: Reservierung vor dem Aufruf mit späterer Abrechnung oder Prüfung danach? Vor- und Nachteile.
  - Wie schätzt man die Kosten eines Aufrufs vorab, um reservieren zu können?
  - Wie behandelt man Zeitraumgrenzen (Monatswechsel, Zeitzone, simulierte Zeit) sauber?
  - Welche Vergünstigungen und Sonderpreise der Anbieter (etwa für zwischengespeicherte Eingaben) müssen in der Preisliste abbildbar sein?
- **Vorgegebene Quellen / Normen / Referenzwerte:** keine vorgegeben
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_11-kostenzaehlung-budgets.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/Task_11-kostenzaehlung-budgets.md`

## Hinweise und Tipps

- **Geld ist eine ganze Zahl.** Preise je Token sind sehr klein; gerechnet wird in einer feinen festen Einheit, gerundet wird erst bei der Anzeige. Kommazahlen summieren sich über tausende Aufrufe zu sichtbaren Fehlern.
- **Der Stopp greift vor dem nächsten Aufruf, nicht mitten im laufenden.** Ein laufender Aufruf kann das Budget noch leicht überziehen. Das ist bekannt und wird ehrlich ausgewiesen (Konzept, Abschnitt 5.6), nicht versteckt.
- **Reservieren schlägt Hoffen.** Bei mehreren gleichzeitigen Läufen eines Agenten und seiner Helfer genügt eine Prüfung nach dem Aufruf nicht. Die Entscheidung aus dem Research gehört in `Roadmap/README.md`.
- **Die Preisliste ist Einstellung mit Datum.** Ändert ein Anbieter seine Preise, kommt ein neuer Eintrag hinzu; alte Buchungen behalten ihren Preis.
- **„Unbekannt“ ist ein zulässiges Kennzeichen.** Lieber ehrlich „unbekannt“ als eine erfundene Null. Das lokale Modell kostet kein Geld je Aufruf, aber Strom und Rechner; das Kennzeichen macht den Unterschied sichtbar.
- **Zeiträume über die Uhr-Schnittstelle.** In der Simulation vergehen Monate in Minuten; der Zeitraumwechsel muss dort genauso funktionieren.
- **Eine Warnung je Schwelle und Zeitraum**, nicht bei jedem weiteren Aufruf. Sonst wird sie überlesen.
- **Der Stopp darf nichts Wichtiges blockieren.** Anhalten, Freigaben entscheiden und Budget erhöhen funktionieren auch bei leerem Budget.
- **Kosten sind Ereignisse.** So kann Task_18 sie ohne Umbau als Kostenart ins Hauptbuch übernehmen.
- **Helfer zählen beim Erzeuger.** Das Modell sieht vor, dass Kosten eines befristeten Hilfsagenten das Budget seines Erzeugers belasten (Task_15).

## Umsetzungsschritte

1. Research abschließen; Verfahren für Buchung, Reservierung und Zeitraumwechsel festlegen und Rechenbeispiele als Testorakel notieren.
2. Preisliste mit Gültigkeitsdatum und Kostenbuchung je Aufruf anlegen.
3. Zuordnung zu Agent, Aufgabe und Projekt aus dem Aufrufkontext übernehmen.
4. Betriebsbudget und Verbrauchsstand je Agent und Zeitraum umsetzen, gegen Überziehen bei Gleichzeitigkeit gesichert.
5. Schwellen 80 % und 100 % mit einmaliger Warnung und Stopp umsetzen.
6. Budgetänderung als freigabepflichtige Aktion einhängen.
7. Budgetbalken und Kostenübersicht nach Design bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Die Rechenbeispiele aus dem Research: Verbrauch mal Preis ergibt exakt die erwarteten Beträge.
- Ein Aufruf nach einer Preisänderung nutzt den neuen Preis; alte Buchungen bleiben unverändert.
- Aufrufe des lokalen Modells tragen das Kennzeichen „unbekannt“ oder „geschätzt“, nie eine erfundene Null als „gemessen“.
- Bei 80 % entsteht genau eine Warnung; bei 100 % wird der nächste Aufruf abgelehnt.
- Mehrere gleichzeitige Aufrufe überziehen das Budget höchstens um den dokumentierten Betrag.
- Mit der Test-Uhr beginnt im neuen Zeitraum ein frischer Verbrauchsstand.
- Budget erhöhen erzeugt einen Freigabeantrag; nach Genehmigung laufen Aufrufe wieder.
- Trotz leerem Budget lässt sich der Agent anhalten und sein Budget ändern.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; die Rechenbeispiele liegen als Testdaten in `tests/`.
- [x] Alle unter „Tests“ genannten Fälle laufen grün, ohne Netzverbindung.
- [x] Im Organigramm zeigt jeder Agent seinen Budgetbalken nach abgenommenem Design.
- [x] Jede Kostenanzeige trägt das Kennzeichen gemessen, geschätzt oder unbekannt.
- [x] `Roadmap/README.md` beschreibt das gewählte Verfahren gegen Überziehen und die mögliche Restüberziehung.

## Offene Fragen / Annahmen

- Im Konzept steht nur ein Budget je Agent. Eine zusätzliche Obergrenze für die ganze Firma wäre ein sinnvoller Schutz; sie ist nicht beschlossen. Als Annahme wird sie im Datenmodell vorgesehen und in Task_17 genutzt, um die Simulation bei erschöpftem Gesamtbudget anzuhalten. Dem Nutzer im Abschlussbericht nennen.
- Annahme: Der Budgetzeitraum ist der Kalendermonat der jeweils gültigen Uhr.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Andockstelle aus Task_09 (Stand 09.12.2026):** `ModelLayerOptions.guard` in `apps/server/src/models/model-layer.ts`. `before(info)` läuft nach der Wahl des Modells und vor jedem Kontakt (`info`: Firma, Aufruf-Kennung, Anfrage mit `maxOutputTokens`, Anschluss, Modellname, Datenklasse) und antwortet `{ ok: true, reservation }` oder `{ ok: false, code }` (dann Ergebnis `refused` mit Grund `guard` und `detail = code`, Ereignis `model_call.refused` mit `guardCode`, kein Kontakt). `after(info)` bekommt `reservation`, `outcome` und die echten Tokens (`null`, wenn der Anbieter keine meldete; Fehlschläge mit `null`). Tokens stehen auch in jedem Ereignis `model_call.*` (`payload.usage.input/output`). Preise und Kosten gibt es noch nicht; Tokenzahlen pro Versuch werden nicht einzeln gemeldet (nur die des erfolgreichen Versuchs).
- **Aus Task_10 (09.12.2026):** `guard.after` bekommt `usage` als Summe über alle Versuche eines Aufrufs, fehlgeschlagene eingeschlossen (`addTokenUsage` in `packages/core/src/models/model-call.ts`); eine Zahl ist `null` nur, wenn kein Versuch sie gemeldet hat. Auch `failed` mit `bad_placeholder` hat Tokens verbraucht. Das Ereignis `model_call.*` trägt dieselbe Summe.

### Entscheidungen

- Entscheidung in Vertretung des Nutzers, 09.12.2026: Geld der KI-Kosten in Mikro-Einheiten (1 µ = 10⁻⁶ der Währung) als ganze Zahl, je Aufruf einmal aufgerundet (exakt mit `BigInt`), Anzeige halb auf. Grund: Aufrufe kosten Bruchteile eines Cents; Aufrunden zählt nie zu wenig, Fehler höchstens 1 µ je Aufruf (Aufarbeitung, Abschnitt 2).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Abrechnungswährung der KI-Kosten und Betriebsbudgets ist in Version 1 fest US-Dollar (Währung des Anbieters), jede Zeile trägt ihre Währung. Grund: Ein Umrechnungskurs wäre eine schwankende Annahme mit Geldwirkung; Task_18 rechnet beim Buchen um. Abweichung vom Design (Euro).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Preisliste = mitgelieferte Startwerte (Daten, „Stand der Dokumentation vom 09.12.2026, vom Nutzer zu prüfen“) plus Einträge je Firma mit „gültig ab“ und „zuletzt geprüft“, nur hinzufügen; die Buchung hält Preise und Herkunft fest. Kein Startwert für das lokale Modell und für Haiku 5.5 (Preisstufen nach Eingabelänge nicht abgebildet). Grund: Preise sind Daten; alte Aufrufe nie umbewerten.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein Cloud-Modell ohne Preis wird abgelehnt (`price_missing`), sobald ein Budget gilt (Agent oder Firmen-Obergrenze); sonst läuft es und wird „unbekannt“ gebucht. Ein lokales Modell ohne Preis läuft immer, „unbekannt“; mit eingetragenem Preis 0 „gemessen“. Grund: kein stilles „kostet nichts“ für die Cloud, ohne Menschen beim Chat zu blockieren.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Reservierung einer oberen Schranke (Bytes nach dem Platzhalter-Filter + 2.000 Eingabe-Tokens, `maxOutputTokens`, mal Zahl der Versuche) unter Zeilensperre vor dem Kontakt, danach Abrechnung. Grund: Erhaltungsgröße „abgerechnet + reserviert ≤ Budget“ ohne Anbieter-Kontakt; Restüberziehung 0 unter der Annahme „ein Token je Byte höchstens“. Dafür ruft die Modell-Schicht den Wächter jetzt **nach** den Ausgangsfiltern auf (Platzhalter sind länger als kurze Namen).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Zeitlimit und Abbruch ohne Tokenmeldung werden „geschätzt“ mit der ganzen Reservierung gebucht; Fehler, bei denen der Anbieter nichts rechnet, „geschätzt“ mit 0. Grund: vorsichtig, der Anbieter könnte gerechnet haben.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Zeitraum = Kalendermonat in der Zeitzone der Firma (neue Spalte `tenants.time_zone`, Standard `Europe/Berlin`, in Version 1 nicht über die Oberfläche änderbar) nach der Firmen-Uhr; ein Aufruf zählt zum Monat seiner Reservierung. Grund: Annahme des Tasks; ein über die Grenze laufender Aufruf verlässt so seinen Zeitraum nie.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Budget ändern ist die Aktion `operating_budget.set` mit `approval: 'possible'`, Klasse `money` (Vorgabe der koordinierenden Sitzung; das Konzept nennt die Klasse „Rechte und Budgets ändern“). Jeder außer der Spitze braucht eine Freigabe, Agenten immer; ein Agent kann sein eigenes Budget nie ändern oder beantragen. Grund: Budget ist eine Geldentscheidung; Senken mit Freigabe ist strenger als nötig, aber einfach.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein Agent ohne Budget bekommt keine Modellaufrufe (`no_budget`). Grund: Konzept 5.6 („jeder Agent hat ein festes Monatsbudget“), vorsichtiger Standard.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Die Firmen-Obergrenze (Annahme des Tasks) ist ein Budget ohne Akteur und wird schon jetzt durchgesetzt (alle Aufrufe der Firma). Grund: gleiche Mechanik, Task_17 braucht sie.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Warnschwelle 80 % (Konzept), nicht 85 % (Beispielwert im Design, das selbst die Marke bei 80 % zeigt).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Der Budgetbalken im Organigramm erscheint nur bei Agenten mit Budget und nur für Betrachter mit `cost.read`; Agenten ohne Budget nennt die Seite „KI-Kosten“ („Kein Budget“, Hinweis „Agenten ohne Budget“). Grund: Das Design zeigt keinen Zustand ohne Budget, und die abgenommenen Bildvergleiche des Organigramms (Agenten ohne Budget) bleiben so unverändert.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Eigene Seite „KI-Kosten“ (`/costs`, Kontomenü wie „KI-Modelle“) für Kostenübersicht, Budgets und Preisliste; Zustand `geruest.html#ki-kosten` aus der Anwendung übernommen. Grund: Das Design hat keine Kostenübersicht; das Muster aus Task_09 hält die Seite bei den vorhandenen Bausteinen.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Fachkern `packages/core/src/costs/` (Rechnen in Mikro-US-Dollar mit `BigInt`, Monat in der Zeitzone der Firma, Startpreise als Daten), Migration `0009_costs_budgets.sql` (Preisliste, Budgets, Monatsstände, Reservierungen, Buchungen), Budget-Wächter an der Modell-Schicht (`apps/server/src/costs/budget-guard.ts`), Aktionen `model_cost.reserve`, `model_cost.book` (System), `operating_budget.set` (freigabepflichtig, Klasse `money`), `model_price.set`, Routen `/api/costs`, `/api/operating-budgets`, `/api/model-prices`, Seite „KI-Kosten“ und Budgetbalken im Organigramm. Abweichungen: Beträge in US-Dollar statt Euro (Design); Zuordnung zum Projekt fehlt noch (gibt es erst mit Task_16, Notiz dort); der Balken erscheint nur bei Agenten mit Budget; Freigabeklasse `money` statt „Rechte und Budgets ändern“ (Vorgabe der koordinierenden Sitzung); die Firmenobergrenze ist schon durchgesetzt, nicht nur vorgesehen.
- **Learnings & Stolpersteine:** Der Wächter musste hinter die Platzhalter-Filter wandern (Platzhalter sind länger als Namen, die Schranke zählt Bytes nach dem Filter). `after` läuft jetzt über try/finally genau einmal, auch wenn ein Filter wirft. Postgres braucht bei Parametern in Rechenausdrücken Casts (`::bigint`, `::boolean`), sonst „operator is not unique“. Gleiche Zeitstempel ordnen nicht: Buchungen haben deshalb `created_seq`. Eine Folgeaktion (`followUp`) hat kein eigenes Ereignis; verwaiste Reservierungen rechnet deshalb `model_cost.book` direkt ab. Die abgenommenen Bildvergleiche des Organigramms dürfen sich nicht ändern; neue Anzeigen nur zeigen, wenn Daten da sind.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Entscheidungen“ oben (Mikro-Einheit, US-Dollar, Preisliste als Daten, `price_missing`, Reservierung mit oberer Schranke, Schätzung bei Abbruch, Kalendermonat in `tenants.time_zone`, Budget ändern als Geldentscheidung, `no_budget`, Firmenobergrenze, 80 %, Balken nur mit Budget).
- **Auswirkungen auf Folge-Tasks:** Task_12 (Wächter-Codes behandeln, Not-Aus und Laufbudget am Wächter, Reservierungs-Ablauf bei mehreren Prozessen), Task_15 (Budget beim Einstellen, Helfer über `budgetOwnerOf`), Task_16 (`project_id` an Buchungen), Task_17 (Firmenobergrenze hält die Uhr an), Task_18 (Ereignis `model_cost.booked` in US-Dollar umrechnen). Notizen stehen in den Task-Dateien.
- **Hinweise zu Tests und Befehlen:** Orakel in `tests/fixtures/costs/cost-examples.ts`; `npx vitest run tests/unit/costs`; `npm run test:integration -- tests/integration/costs` (echte Testdatenbank, 25 gleichzeitige Aufrufe, Uhr über `manualClock`); Browser `npx playwright test tests/e2e/costs.spec.ts` und `-g ai-costs` in `design-match.spec.ts`. Ein Budget in Tests legt die Spitze fest (sofort) oder ein anderer beantragt es und die Spitze genehmigt mit Prüfwert; keine Abkürzung.
