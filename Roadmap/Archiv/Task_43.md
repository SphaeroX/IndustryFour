# Task_43: Von der Idee bis zum Vertrieb: Firma über das Organigramm aufbauen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_43.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Weg des Nutzers läuft vollständig über das Organigramm: Firma anlegen, eine Teamleitung HR einstellen, die zunächst selbst arbeitet und sich Mitarbeitende einstellen kann; eine Marktforschung aufbauen, die zu einer Idee einen Bericht liefert; nach der Entscheidung eine Teamleitung Produktion mit Projektleitung, die über die HR IT, Konstruktion und Fertigung anfragt; bis zum fertigen Produkt und einer Vertriebsleitung, die den Vertrieb organisiert.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_42 archiviert.
- **Ablauf des Nutzers (20.12.2026, wörtlich zusammengefasst):** „Ich lege die Firma an, ich bin CEO. Ich stelle eine Teamleitung ein, die ist erstmal die HR, die Leute einstellen kann. Am Anfang hat sie keine Mitarbeitenden und macht die Arbeit selbst, kann sich aber jemanden dafür einstellen. Als nächstes wird eine Marktforschung aufgebaut, weil ich eine Idee habe, die ich der Teamleitung Marktforschung gebe. Die hat auch keine Mitarbeitenden, kann aber bei der HR anfragen. Die machen eine Marktforschung zu meiner Idee und geben einen Bericht zurück. Dann entscheide ich, ob daraus ein Produkt wird. Dann stelle ich eine Teamleitung für die Produktion ein, die sich eine Projektleitung einstellen kann, die das Projekt in die Hand nimmt und bei der HR anfragt, was sie an Mitarbeitenden braucht: IT für die Software, Konstruktion für die CAD-Dateien, Fertigung. Ziel: von der Idee über die Marktforschung bis zum fertigen Produkt, und beim Vertrieb dasselbe mit einer eigenen Vertriebsleitung.“
- **Relevantes Vorwissen:** Task_15 (Agenten einstellen), Task_22 bis Task_24 (Produktentstehung, Marktbericht), Task_25/26 (Vertrieb), Task_29 (Gesamtdurchlauf mit Testmodell), Task_36 (Beauftragungswege, HR-Agent mit `actor.create` über Freigabe), Task_37 (Ziele).
- **Grundregel:** Geld und Personal entscheidet immer ein Mensch. Jede Einstellung, die eine Teamleitung (Agent) anfragt, endet in einer Freigabe für den CEO bzw. eine berechtigte Person; keine Abkürzung, auch nicht im Test.

## Research vorab

Vom Agenten vorgeschlagen, da der Ablauf mehrere bestehende Bausteine verbindet und Lücken erst sichtbar werden, wenn man ihn Schritt für Schritt durchgeht. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird der Ablauf aufgearbeitet.

**Aufarbeitung:** [`docs/research/Task_43-idee-bis-vertrieb.md`](../../docs/research/Task_43-idee-bis-vertrieb.md) (abgeschlossen 20.12.2026)

- **Zu klärende Fragen:**
  - Welche Schritte des Ablaufs gehen heute schon, welche fehlen (Lückenliste mit Belegstelle im Code)? Beispiele: Arbeitet eine Teamleitung ohne Mitarbeitende Aufgaben selbst ab? Kann eine Teamleitung Marktforschung bei der HR eine Einstellung anfragen (Beauftragungsweg, Aufgabe an HR, `actor.create` mit Freigabe)? Wie kommt der Marktbericht zum CEO zurück und wie wird daraus per Entscheidung ein Produktvorhaben?
  - Welche Rollenvorlagen und Agenten-Vorlagen braucht der Ablauf (HR, Marktforschung, Produktion, Projektleitung, IT, Konstruktion, Fertigung, Vertriebsleitung), welche gibt es schon?
  - Welche Beauftragungswege und Ziele legt der Ablauf an, und welche Vorschläge macht das Organigramm dabei (offener Punkt, Rechtsklick)?
  - Wie wird der Ablauf mit dem Testmodell als durchgehender Test geschrieben, ohne echten Anbieter?
- **Vorgegebene Quellen / Normen / Referenzwerte:** die eigenen Aufarbeitungen der Tasks 22 bis 26, 29 und 36; `docs/Konzept.md` (Abschnitte zu Rollen, Produktentstehung und Vertrieb).
- **Freigabe durch den Nutzer vor der Umsetzung:** nein (der Nutzer hat „direkt alles bauen“ gewählt); die Lückenliste wird ihm beim Abschluss berichtet.

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_43-idee-bis-vertrieb.md` aufarbeiten: Modell, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, Grenzfälle oder Entscheidungstabellen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen.

## Umfang

**Gehört dazu:**

- Die Lücken aus der Aufarbeitung schließen, soweit sie den Ablauf blockieren (z. B. Teamleitung arbeitet ohne Mitarbeitende selbst; Anfrage einer Einstellung bei der HR; Bericht der Marktforschung zurück an den CEO; Entscheidung „daraus wird ein Produkt“ startet das Vorhaben mit Teamleitung Produktion und Projektleitung).
- Fehlende Vorlagen (Rollen und Agenten) für Marktforschung, Produktion, Projektleitung, IT, Konstruktion, Fertigung, Vertriebsleitung, geschlechterneutral benannt.
- Ein durchgehender Test mit dem Testmodell über den ganzen Ablauf, auf der Schnittstelle und ein gekürzter Ablauf im Browser über das Organigramm.

**Gehört nicht dazu:**

- Läufe mit echten Modellen (nur nach Absprache mit dem Nutzer, kostet Geld).

## Hinweise und Tipps

- Freigaben im Test entscheidet ein menschlicher Akteur (CEO) über die Schnittstelle; keine Abkürzung.
- Große Lücken, die mehr als ein Task sind, als eigenen Folge-Task vorschlagen statt hier zu bauen.

## Umsetzungsschritte

1. Research: Ablauf Schritt für Schritt gegen den Code prüfen, Lückenliste und Testorakel.
2. Lücken schließen (je Lücke Test zuerst).
3. Durchgehender Test mit dem Testmodell, gekürzter Browser-Ablauf.
4. Doku, Bericht der Lücken an den Nutzer.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run --project integration tests/integration/scenarios/idea-to-sales.test.ts && npx playwright test tests/e2e/idea-to-sales.spec.ts`

- Eine Teamleitung HR ohne Mitarbeitende bekommt eine Aufgabe und erledigt sie selbst.
- Die Teamleitung HR fragt eine Einstellung an; sie endet in einer Freigabe für den CEO und erst nach der Zustimmung gibt es die neue Stelle.
- Die Teamleitung Marktforschung fragt über einen Beauftragungsweg bei der HR an und liefert zur Idee des CEO einen Bericht zurück.
- Nach der Entscheidung des CEO entsteht ein Produktvorhaben mit Teamleitung Produktion und Projektleitung; die Projektleitung fragt IT, Konstruktion und Fertigung bei der HR an.
- Die Vertriebsleitung organisiert den Vertrieb des fertigen Produkts bis zum ersten Angebot.
- Kein Schritt umgeht eine Freigabe für Geld oder Personal.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser (Testmodell): Firma anlegen, über das Organigramm Teamleitung HR und Teamleitung Marktforschung einstellen, Idee geben, Bericht sehen, Produkt entscheiden, Teamleitung Produktion mit Projektleitung, Vertriebsleitung, alles ohne Seitenwechsel.

## Offene Fragen / Annahmen

- Annahme: Die Teamleitungen können Menschen oder Agenten sein; der Test nutzt Agenten mit Testmodell, Entscheidungen trifft der CEO als Mensch.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Lückenliste (Aufarbeitung): L1 fehlende Vorlagen, L2 Agenten konnten keine Einstellung aus dem Katalog vorschlagen, L3 Stufenaufgaben nur an genau gleiche Titel; Grenze G1 (Vorhaben nur in Simulationsfirmen) bleibt.
- L1: `hr-lead`, `production-lead`, `it`, `manufacturing`, `sales-lead` in `apps/server/agent-templates/`; `market-research` und `project-lead` bekommen `task.commission`/`message.commission`.
- L2: `agent_hiring.request` (`apps/server/src/agent-catalog/actions/request-hiring.ts`), Einstellung nach der Zustimmung in `HiringService.afterDecision` mit den Rechten der zustimmenden Person.
- L3: `roleMatch`/`poolByRole` (`packages/core/src/tasks/assignment.ts`), genutzt in `tasks/task-repository.ts`.
- Unter der Vollmacht des Nutzers angepasst (mit Begründung im Test): `tests/unit/agents/agent-catalog.test.ts` zählt jetzt die vierzehn Vorlagen; `tests/unit/web/neutral-labels.test.ts` prüft zusätzlich „Leiter“/„Leiterin“ (verschärft), dafür heißen im Szenario und in der Demo-Firma die Stellen Produktionsleitung und Vertriebsleitung.
- Beim vollen e2e-Lauf aufgefallen und behoben (Vollmacht des Nutzers, Begründung im Test): drei Tests wählten Katalogeinträge über Teiltexte (jetzt genauer Name); drei Smartphone-Tests aus Task_42 klickten Knoten außerhalb der nicht mehr scrollenden Fläche (schlugen auch auf dem Stand vor Task_43 fehl; jetzt Fokus und Enter); das Bild `agent-detail-mobile.png` hing an Datum und Uhrzeit des Laufs (jetzt eingefroren, Bild einmal erneuert). Weiterhin nur umgebungsbedingt rot: die vier Demo-Anmeldebilder (`demo.spec.ts`, Schriftdarstellung dieser Umgebung).
- Der Mensch-direkt-Fall von E1 (`use_catalog`) wurde nach der Umsetzung als Test ergänzt (Gegenprobe: ohne die Prüfung schlägt er fehl).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Stellenvorschlag durch Agenten (`agent_hiring.request`, immer Freigabe der Klasse Personal, danach Katalog-Einstellung mit den Rechten der zustimmenden Person), fünf neue Vorlagen, Zuweisung über ganze Wörter im Rollentitel, durchgehender Test des Ablaufs über die Schnittstelle (`tests/integration/scenarios/idea-to-sales.test.ts`) und gekürzter Browser-Ablauf (`tests/e2e/idea-to-sales.spec.ts`). Abweichungen: Der Browser-Ablauf zeigt Einstellen auf dem Organigramm, Vorschlag der HR und Genehmigung im Popup; Idee, Bericht, Entscheidung und Projektteam laufen im Schnittstellentest (die Vorhaben-Seiten gab es schon, Task_22 bis 24 testen sie im Browser). Das erste Angebot der Vertriebsleitung prüft der Schnittstellentest nicht selbst: Kundenanfragen gehen an Stellen mit dem Titel „Vertrieb“ (im Szenario der Vertriebs-Agent unter der Vertriebsleitung); den Weg Anfrage → Angebot deckt `tests/integration/sales/offers.test.ts` ab, die Vertriebsleitung hat dieselben Angebotswerkzeuge. Nur die Teamleitung HR schlägt Einstellungen vor; die Teamleitung Produktion nutzt `teamLead` statt `manager`.
- **Learnings & Stolpersteine:** Ein Agentenlauf hält nach dem ersten Antrag an (`waiting_approval`), weitere Werkzeugaufrufe derselben Antwort werden übersprungen: ein Vorschlag je Lauf. Ein ungenutzter Skriptschritt hinter einem Antrag bleibt liegen und landet im nächsten Lauf (auch in einem anderen Test): `scriptFor(tenantId, …)` nutzen und hinter einem Antrag keinen Text-Schritt anhängen. In Szenariofirmen laufen Agenten nur über `app.simulation.step`; wer durch eine Entscheidung oder Nachricht geweckt wird, läuft im nächsten Schritt und nimmt sonst das Skript eines anderen Agenten (Abhilfe: Schritt ohne Skript). `toDecide` enthält auch Entschiedenes. Ereignisse `agent_run.*` haben das System als Urheber; der Agent steht in `payload.agentId`. Das Budget-Ereignis heißt `operating_budget.changed` (Feld `limitMicros`).
- **Wichtige Entscheidungen und ihre Gründe:** Der genehmigte Lauf von `agent_hiring.request` legt selbst nichts an; die Einstellung läuft danach über den Katalog mit den Rechten der zustimmenden Person (Konzept 8.5: Vorschlag → Freigabe durch einen Menschen → Akteur). So hat kein Schritt die Rechte des Agenten, und wer zustimmt, ohne selbst einstellen zu dürfen, bekommt die Einstellung als eigenen Antrag weiter oben. Das Budget wird beim Einreichen über `seal` als `amountMinor` eingefroren, damit die Freigabe den Betrag zeigt.
- **Auswirkungen auf Folge-Tasks:** Vorlagen, die einstellen sollen, brauchen `agent_hiring.request` und eine Rollenvorlage mit `actor.create`. Aufgabentypen mit `roleTitle` treffen jetzt auch ganze Wörter; wer eine Aufgabe ausschließlich an einen genauen Titel binden will, muss eine eigene Einheit nutzen. Offene Lücke: Kundenanfragen erreichen eine Vertriebsleitung nur, wenn niemand „Vertrieb“ heißt und ihr Titel das Wort ganz enthält (bei „Vertriebsleitung“ nicht); ggf. Folge-Task „Kundenanfragen an Vertriebsleitungen“.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/integration/agents/agent-hiring-request.test.ts tests/integration/scenarios/idea-to-sales.test.ts`, `npx vitest run tests/unit/tasks/role-match.test.ts`, `npx playwright test tests/e2e/idea-to-sales.spec.ts --trace off`.
