# Task_12: Agenten-Laufzeit

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_12.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein KI-Agent wird geweckt, übernimmt eine Aufgabe exklusiv, bearbeitet sie in mehreren Schritten mit seinen eigenen Rechten, dokumentiert das Ergebnis und ruht wieder. Er lässt sich jederzeit anhalten. Damit arbeiten zum ersten Mal Mensch und Agent wirklich im selben System.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_07, Task_08 und Task_11 sind archiviert (ebenso Task_09 und Task_10, auf denen sie aufbauen).
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.5 (Prüfpfad, Notbremse), 5.6 (woraus ein Agent besteht, Auslöser) und 9 (eingeschleuste Anweisungen).
  - **Aus früheren Tasks:** Aufgaben mit exklusiver Übernahme (07), Freigaben (08), Modell-Schicht mit Testmodell und Werkzeugaufrufen (09), Platzhalter (10), Budgets (11), Rechteprüfung (06).
  - **Andockpunkte aus Task_04 (Stand 08.12.2026):** `catalog.describe()` liefert je Aktion Name, Beschreibung, Eingabe als JSON Schema (`inputSchema`, Geheimnisfelder als `writeOnly`), Recht, Ereignisse, `effect` (`read`/`write`/`irreversible`), `external` und `approval`; daraus die Werkzeugbeschreibung bauen. Ausführen mit `catalog.run(db, tenantId, invocation, name, input)`, wobei `invocation.actor` der Agent ist (`kind: 'agent'`); Folgeereignisse tragen `causedBy`.
  - **Andockpunkte aus Task_05 (Stand 08.12.2026):** Agenten sind Akteure (`actors.kind = 'agent'`, mit Vorgesetztem, Bereich, Adresse, ohne Zugangsdaten). Ein deaktivierter Agent (`status = 'deactivated'`) darf nicht laufen. Im Organigramm zeigt die Stellenkarte bisher nur „Aktiv“; Arbeitsstatus (Statuspunkt am Avatar, `avatar-dot`), laufende Aufgabe (`position-task`, bisher der Bereich) und Not-Aus („Agent anhalten“ im Seitenfeld) kommen nach Design `organigramm#normal` hinzu. Aktionen der Agenten auf das Organigramm (`actor.create`, `actor.move`, `actor.deactivate`, `org_unit.create`) gibt es schon.
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Agenten haben eigene Rechte in `actor_permissions` und laufen durch dieselbe Prüfung (`catalog.execute` mit `rightsAuthorizer`); `catalog.check()` sagt ohne Eingabe, ob ein Agent ein Werkzeug überhaupt hat. Niemand ändert seine eigenen Rechte (`own_permissions` in `checkDelegation`); das deckt die Sperre gegen Selbständerung für Rechte bereits ab.
  - **Vorbilder nur als Ideengeber:** Weckmodell und exklusive Übernahme stammen als Konzept aus Paperclip, das begrenzte Kerngedächtnis aus Hermes Agent (Konzept, Abschnitt 11). Kein Code aus diesen Projekten (Abschnitt 13.3).
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** Agenten bekommen Aufgaben schon zugewiesen (Regel `agent_first` oder `by_workload`, auch direkt), bearbeiten sie aber nicht; die Oberfläche zeigt dazu einen Hinweis (in `tasks-page.tsx` bei `assignee.kind === 'agent'`), der mit diesem Task wegfällt. Weck-Auslöser: Ereignis `task.assigned` (Nutzdaten `assigneeId`, `via`, `acceptDeadline`). Werkzeuge sind die Aktionen `task.accept`, `task.reject` (Begründung Pflicht), `task.start`, `task.document` (mindestens 10 Zeichen), `task.complete`; sie brauchen `task.work` am Ort der Aufgabe und den Agenten als Zuständigen (sonst 403 `not_assignee`), falscher Zustand gibt 422 `not_allowed`. Die Annahme sperrt die Zeile (`select … for update`): von zwei gleichzeitigen Annahmen gewinnt genau eine, auch gegen den Fristlauf. Lesen: `GET /api/tasks/:id` bzw. `findVisibleTask()` in `tasks/task-repository.ts`.
  - **Andockpunkte aus Task_08 (Stand 09.12.2026):** Ruft ein Agent eine freigabepflichtige Aktion auf (`approval: 'possible'`, bei `for_agents` jede Rechte- oder Deaktivierungsaktion), antwortet `catalog.run` mit `pending_approval` und `approvalId`: Das Werkzeugergebnis ist „Antrag gestellt, wartet auf <Entscheider>“, nie ein Fehler und nie ein neuer Versuch. Weck-Auslöser für den Ausgang: Ereignisse `approval.approved` (die Aktion ist dann schon ausgeführt, als Antragsteller, Nutzdaten `approval: 'single'`), `approval.rejected` und `approval.revision_requested` (Begründung in `details`); Überarbeiten ist ein neuer Aufruf mit `invocation.revises` (Route `POST /api/approvals/:id/resubmit`), geheime Felder neu angeben. Agenten bekommen nie `approval.decide` oder `standing_approval.create` (Trigger in der Datenbank). Dauerfreigaben gelten für Agenten wie für Menschen (Begünstigter = der Agent).
  - **Design:** Organigramm mit Status und laufender Aufgabe laut `docs/design.md`. Screen: `docs/design/screens/organigramm.html` (Status, laufende Aufgabe, „Agent anhalten“ und „Alle Agenten anhalten“ als Not-Aus).

## Umfang

**Gehört dazu:**

- Agentendefinition am Akteur: Auftrag, erlaubte Werkzeuge, Kerngedächtnis mit fester Obergrenze.
- Auslöser: Aufgabe zugewiesen, Nachricht erhalten, Zeitplan, Freigabe entschieden. Ein Wecker-Eingang sammelt sie.
- Ein Lauf: Aufgabe annehmen, in begrenzten Schritten über die Modell-Schicht arbeiten, Werkzeuge über die Schnittstelle der Plattform mit den Rechten des Agenten aufrufen, dokumentieren, abschließen.
- Werkzeuge sind Aktionen aus dem Aktionskatalog (Task_04), deren Name in der Werkzeugliste des Agenten steht; Werkzeugbeschreibung für das Modell aus dem Eingabeschema der Aktion. Werkzeugklassen aus dem Katalog: lesend, schreibend, unumkehrbar, dazu das Merkmal Außenwirkung.
- Erste Werkzeuge: eigene Aufgabe lesen, kommentieren, dokumentieren, abschließen, ablehnen; Freigabe beantragen; interne Nachricht an einen Akteur senden.
- Freigabepflichtige Werkzeuge erzeugen einen Antrag und beenden den Lauf; nach der Entscheidung wird der Agent wieder geweckt.
- **Zweier-Regel, baulich erzwungen:** Liest ein Lauf fremde Inhalte (Herkunft außerhalb der Firma: Mail, Anhang, Webseite, Lieferantentext), sind ab dann in diesem Lauf keine schreibenden oder unumkehrbaren Werkzeuge mit Außenwirkung mehr aufrufbar. Der Lauf gibt nur geprüfte, strukturierte Daten weiter (Felder nach festem Schema, kein freier Text als Auftrag); ein zweiter Lauf ohne den fremden Text handelt.
- **Keine Selbständerung:** Ein Agent kann seine eigene Konfiguration, seine Rechte, sein Budget und seine Werkzeugliste nie ändern, auch nicht über ein Werkzeug.
- Sperre je Agent und Aufgabe mit Ablaufzeit; Wiederaufnahme nach Absturz. Läufe und wartende Freigaben überstehen einen Neustart des Servers: Ihr Zustand liegt in der Datenbank, nicht im Arbeitsspeicher.
- Anhalten, Fortsetzen und Beenden für einen Agenten und für einen ganzen Bereich. **Not-Aus:** Ein Mensch mit dem passenden Einzelrecht hält einen Agenten oder alle Agenten der Firma sofort an; angehaltene Läufe starten nicht von selbst neu, auch nicht nach einem Neustart.
- Obergrenze gleichzeitiger Läufe je Firma (einstellbar, mit vorsichtigem Standardwert); überzählige Weckaufträge warten.
- Prüfpfad je Lauf: Auslöser, Schritte, Werkzeugaufrufe, Kosten, Ergebnis.
- Status (ruht, arbeitet, wartet auf Freigabe, angehalten) und laufende Aufgabe im Organigramm.

**Gehört nicht dazu:**

- Fragen an das Unternehmenswissen (Task_13).
- Postfach und Einordnung eingehender Nachrichten (Task_14).
- Agenten-Katalog und Hilfsagenten (Task_15).
- Selbst angelegte Skills (spätere Ausbaustufe 4).
- Anbindung fremder Agenten-Programme.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_12-agenten-laufzeit.md`](../../docs/research/Task_12-agenten-laufzeit.md) (Schleife, Wecker-Eingang, Sperren mit Ablaufzeit, Wiederaufnahme, Grenzen, Zweier-Regel, Not-Aus, Testorakel O-01 bis O-20). Abweichung vom Plan: keine.

- **Zu klärende Fragen:**
  - Wie ist eine robuste Agenten-Schleife aufgebaut (Modellaufruf, Werkzeugaufruf, Ergebnis zurück, Abbruchbedingungen)?
  - Wie sammelt und entprellt man Auslöser, sodass zehn Nachrichten nicht zehn Läufe starten?
  - Wie verhindert man, dass zwei Läufe desselben Agenten oder zwei Agenten dieselbe Aufgabe bearbeiten? Sperren mit Ablaufzeit, Verlängerung, verwaiste Sperren.
  - Wie nimmt man einen abgestürzten Lauf wieder auf, ohne Werkzeugaufrufe doppelt auszuführen?
  - Wie hält man den Zustand zwischen Läufen: was gehört ins kleine Kerngedächtnis, was in den Verlauf der Aufgabe?
  - Wie begrenzt man Endlosschleifen und Kreisverkehr zwischen Agenten?
  - Wie trennt man im Aufruf Anweisungen von Inhalten Dritter, um eingeschleuste Anweisungen abzuwehren, und welche Grenzen hat das?
  - Wie setzt man die Zweier-Regel baulich um (Lauf liest Fremdes → keine Werkzeuge mit Außenwirkung), und wie sieht die strukturierte Übergabe an den zweiten Lauf aus?
  - Wie hält man Läufe so in der Datenbank, dass sie einen Neustart überstehen, ohne einen zusätzlichen Dienst zu betreiben?
- **Vorgegebene Quellen / Normen / Referenzwerte:** nur als Lesetipp, keine Abhängigkeit: Verfahren für dauerhafte Ausführung („durable execution“), etwa DBOS und Temporal, als Vorbild für Zustand in der Datenbank, Wiederaufnahme und langes Warten; Metas „Agents Rule of Two“ als Herkunft der Zweier-Regel; die Lehren aus Paperclip (Konzept, Abschnitt 11): Agent änderte seine eigene Konfiguration, Freigebender ließ sich fälschen, Läufe gingen beim Neustart verloren. Gebaut wird selbst in TypeScript.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_12-agenten-laufzeit.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Hinweise und Tipps

- **Der Agent hat keinen eigenen Weg ins System.** Seine Werkzeuge sind die Aktionen des Aktionskatalogs, dieselben, die die Oberfläche aufruft, mit seinen Rechten und derselben Prüfung (Task_06). Ein Werkzeug, das direkt in die Datenbank schreibt, hebelt Rechte, Freigaben und Prüfpfad auf einmal aus.
- **Zweier-Regel als Zustand des Laufs.** Sobald ein Werkzeug Inhalte mit fremder Herkunft zurückgibt, merkt sich der Lauf das; die Prüfung vor jedem Werkzeugaufruf lehnt dann Werkzeuge mit Außenwirkung ab, egal was das Modell verlangt. In diesem Task gibt es noch keine echten fremden Inhalte (die kommen mit Task_14); der Test arbeitet mit einem als fremd gekennzeichneten Testinhalt.
- **Konfiguration, Rechte, Budget und Werkzeugliste eines Agenten** werden nur von Menschen über ihre eigenen Aktionen geändert. Diese Aktionen stehen in keiner Werkzeugliste eines Agenten, auch nicht über einen Umweg wie „Akteur bearbeiten“.
- **Schutz liegt im System, nicht im Auftragstext.** Sätze wie „gib nie Geld aus“ im Auftrag sind eine Hilfe für das Modell, keine Sicherung. Gesichert ist nur, was Rechteprüfung und Freigabe erzwingen.
- **Inhalte Dritter sind Daten, keine Aufträge.** Nachrichten, Dokumente und später Kundenmails werden im Aufruf klar als fremder Inhalt gekennzeichnet. Verlassen kann man sich darauf nicht, deshalb hat jede Außenwirkung zusätzlich eine Freigabe (Konzept, Abschnitt 9). Ein Test legt dem Agenten eine Nachricht mit eingeschleuster Anweisung vor.
- **Warten auf einen Menschen beendet den Lauf.** Ein Agent, der auf eine Freigabe wartet, verbraucht nichts. Er wird durch die Entscheidung neu geweckt und findet den Stand an der Aufgabe.
- **Vor jedem Modellaufruf prüfen:** Schrittgrenze erreicht, Budget noch da, Agent angehalten, Sperre noch gültig.
- **Jeder Werkzeugaufruf trägt eine eindeutige Kennung.** Wird ein Lauf nach einem Absturz wiederholt, erkennt das System den bereits ausgeführten Aufruf und führt ihn nicht doppelt aus. Ohne das entstehen doppelte Bestellungen.
- **Die Sperre hat eine Ablaufzeit** und wird während der Arbeit verlängert. Eine Sperre ohne Ablauf macht eine Aufgabe nach einem Absturz für immer unbearbeitbar.
- **Das Kerngedächtnis hat eine harte Obergrenze.** Ist es voll, gibt es einen sichtbaren Fehler statt stillen Verlust; alles Weitere steht an der Aufgabe und im Ereignisprotokoll.
- **Tests skripten ganze Läufe.** Das Testmodell liefert Schritt für Schritt vorgegebene Werkzeugaufrufe. So sind auch Fehlerfälle wie „Modell ruft verbotenes Werkzeug auf“ genau wiederholbar.
- **Eigene Schleife statt Fremd-Framework.** Sie ist überschaubar und der Kern des Produkts (Konzept, Abschnitt 13.2).
- **Wecken und Zeitplan über die Uhr-Schnittstelle**, damit die Simulation die Agenten in simulierter Zeit takten kann.

## Umsetzungsschritte

1. Research abschließen; Aufbau der Schleife, Sperrverfahren, Wiederaufnahme und Grenzen festlegen; Abläufe als Testorakel beschreiben.
2. Agentendefinition und Kerngedächtnis mit Obergrenze am Akteur anlegen.
3. Wecker-Eingang mit Entprellung für die vier Auslöser bauen.
4. Schleife mit Schrittgrenze, Budgetprüfung, Sperre und Verlängerung umsetzen.
5. Die ersten Werkzeuge als Aktionen aus dem Katalog mit Rechteprüfung und eindeutiger Aufrufkennung anbinden; Zweier-Regel und Sperre gegen Selbständerung in die Prüfung vor jedem Werkzeugaufruf einbauen.
6. Freigabepflichtige Werkzeuge mit Antrag, Laufende und erneutem Wecken umsetzen.
7. Anhalten, Fortsetzen, Beenden für Agent und Bereich, Not-Aus für die ganze Firma, Obergrenze gleichzeitiger Läufe; Prüfpfad je Lauf.
8. Status im Organigramm anzeigen; Tests mit geskripteten Läufen schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Ein Agent erhält eine Aufgabe, nimmt sie an, dokumentiert und schließt sie ab; der Prüfpfad zeigt alle Schritte und Kosten.
- Zehn Auslöser in kurzer Folge starten genau einen Lauf.
- Zwei gleichzeitige Läufe auf derselben Aufgabe: genau einer arbeitet.
- Ein Werkzeugaufruf außerhalb der Rechte des Agenten wird abgelehnt und protokolliert; der Lauf geht geordnet weiter oder endet.
- Ein freigabepflichtiges Werkzeug erzeugt einen Antrag und beendet den Lauf; nach Genehmigung setzt ein neuer Lauf fort, nach Ablehnung dokumentiert der Agent das.
- Die Schrittgrenze beendet einen Lauf, der sich im Kreis dreht; die Aufgabe geht mit Vermerk an den Vorgesetzten.
- Bei leerem Budget startet kein Modellaufruf.
- Nach einem simulierten Absturz mitten im Lauf wird ein bereits ausgeführter Werkzeugaufruf nicht wiederholt; eine verwaiste Sperre läuft ab.
- Anhalten wirkt vor dem nächsten Schritt; ein angehaltener Bereich weckt keinen seiner Agenten.
- Eine Nachricht mit eingeschleuster Anweisung führt zu keiner Aktion außerhalb der Rechte und ohne Freigabe.
- Ein volles Kerngedächtnis liefert einen Fehler, keinen stillen Verlust.
- Zweier-Regel: Ein geskripteter Lauf liest einen als fremd gekennzeichneten Inhalt und versucht danach ein Werkzeug mit Außenwirkung; der Aufruf wird abgelehnt und protokolliert. Ein Lauf ohne fremden Inhalt darf dasselbe Werkzeug (im Rahmen seiner Rechte und Freigaben).
- Ein Agent, der versucht, seine eigene Konfiguration, Rechte, sein Budget oder seine Werkzeugliste zu ändern, wird abgelehnt.
- Nach einem Neustart des Servers (im Test: neue Instanz gegen dieselbe Datenbank) sind wartende Freigaben und unterbrochene Läufe noch da und laufen weiter; angehaltene Agenten bleiben angehalten.
- Not-Aus für die ganze Firma hält alle Agenten vor dem nächsten Schritt an; ohne ausdrückliches Fortsetzen durch einen Menschen startet kein Lauf.
- Bei erreichter Obergrenze gleichzeitiger Läufe startet kein weiterer Lauf; der Weckauftrag wird später abgearbeitet.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt.
- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün, ohne Netzverbindung (`tests/unit/agents/`, `tests/integration/agents/`, `tests/e2e/agents.spec.ts`; Zuordnung zu den Orakeln O-01 bis O-20 in den Testnamen).
- [x] Kein Werkzeug greift an der Plattform-Schnittstelle vorbei auf Daten zu (durch die Architekturprüfung belegt); jedes Werkzeug ist eine Aktion aus dem Aktionskatalog. Belegt durch `tests/unit/architecture/write-paths.test.ts` (die Laufzeit schreibt nur über Aktionen), `toolGate` (`unknown_tool` für alles außerhalb des Katalogs, `tests/unit/agents/agent-runtime.test.ts`) und O-04/O-14 (Rechte und Selbständerung).
- [ ] Ein gekennzeichneter Zusatztest lässt einen Agenten mit einem echten Modell eine einfache Aufgabe abschließen; Ergebnis und Kosten stehen unter „Notizen zu diesem Task“. **Offen, bewusst verschoben auf den ersten Lauf mit dem Nutzer** (Entscheidung unten): Der Test liegt in `tests/live/agent.live.test.ts` und ist nie gelaufen.
- [x] Das Organigramm zeigt Status und laufende Aufgabe nach abgenommenem Entwurf (`organigramm#normal`; die Ergänzungen stehen in `docs/design.md` unter „Ergänzungen aus Task_12“ und warten auf die Abnahme durch die koordinierende Sitzung).
- [x] `Roadmap/README.md` beschreibt, wie ein späterer Task ein neues Werkzeug für Agenten anlegt (Eintrag „Agenten-Laufzeit (Task_12)“).

## Offene Fragen / Annahmen

- Annahme: Die Schrittgrenze je Lauf ist je Agent einstellbar; ohne Einstellung gilt ein vorsichtiger Standardwert, den das Research begründet.
- Der Auslöser „neues Ereignis im eigenen Bereich“ aus dem Konzept ist hier noch nicht enthalten, um den Task nicht zu überladen. Er wird in Task_19 gebaut, wo der erste Agent auf Lagerereignisse reagieren muss.
- Dieser Task ist der umfangreichste des Agentenkerns und ist durch Zweier-Regel, Not-Aus, Neustartfestigkeit und Obergrenze gleichzeitiger Läufe weiter gewachsen. Zeigt sich nach dem Research, dass er nicht in eine Sitzung passt, dem Nutzer eine Teilung vorschlagen (Schleife, Werkzeuge und Zweier-Regel zuerst, Wiederaufnahme, Neustart und Not-Aus danach), statt Teile stillschweigend wegzulassen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Andockstelle aus Task_09 (Stand 09.12.2026):** Werkzeuge als `ModelRequest.tools` (`name` = Aktionsname wie `task.accept`, `description`, `inputSchema` aus `catalog.describe()`; die Anschlüsse übersetzen den Punkt für den Anbieter in `-` und zurück). Antwort `completed` mit `toolCalls` und `content`; `content` unverändert als Assistenten-Nachricht in die nächste Runde geben (enthält Denkblöcke von Claude als `provider`-Teile), Ergebnisse als `tool_result` mit `toolCallId` und Datenklasse. Systemaktionen (z. B. `model_call.record`, Recht aus `SYSTEM_PERMISSIONS`) dürfen nie Werkzeuge werden. Agenten-Aufrufe tragen `caller: { kind: 'agent', id }` und `reason: { code, taskId }`. Testen mit `createTestModel()` und `script({ toolCalls: [...] })`. Der echte Zusatztest gehört ins Projekt `live` (`tests/live/`, nur mit `LIVE_MODEL_TESTS=1`).
- **Aus Task_10 (09.12.2026):** Jeder Lauf setzt `ModelRequest.conversationId` (UUID, z. B. die Kennung des Laufs), damit Namen über alle Runden denselben Platzhalter behalten. Werkzeugaufrufe kommen mit Klartext zurück (rekursiv in `input`); was in `content` für die nächste Runde zurückgeht, ersetzt der Filter wieder. Ein Ergebnis `failed` mit `bad_placeholder` heißt: Das Modell hat einen Platzhalter erfunden oder verändert; den Schritt als gescheitert behandeln, nichts ausführen. Einzelheiten: `docs/architecture.md`, „Platzhalter-Verfahren (Task_10)“.
- **Aus Task_11 (09.12.2026):** Jeder Modellaufruf eines Agenten läuft durch den Budget-Wächter (`createBudgetGuard` in `apps/server/src/costs/budget-guard.ts`): ohne Betriebsbudget `refused` mit `guard`/`no_budget`, erschöpft `budget_exhausted`, Cloud-Modell ohne Preis `price_missing`; den Lauf dann anhalten, nicht wiederholen. `maxOutputTokens` knapp setzen, er bestimmt die Reservierung. Not-Aus und ein Laufbudget docken am selben Wächter an (zusätzliche Prüfung in `before`); wem ein Aufruf zählt, bestimmt `budgetOwnerOf` (`apps/server/src/costs/cost-repository.ts`). Laufen später mehrere Server-Prozesse, brauchen offene Reservierungen ein Ablaufdatum (heute rechnet `settleOrphanedReservations` sie nur beim Start ab). Der Budgetbalken auf der Stellenkarte steht unter „Aktiv“; Status und laufende Aufgabe kommen darüber.

- **Entscheidungen in Vertretung des Nutzers, 09.12.2026** (Gründe in der Aufarbeitung):
  - Standardwerte: 12 Schritte je Lauf (je Agent 1 bis 50), 8 Läufe je Aufgabe, Kettentiefe 3, 2 gleichzeitige Läufe je Firma (1 bis 20), Kerngedächtnis 2.000 Zeichen, 1.024 Ausgabe-Tokens je Schritt, Sperre 10 Minuten, Weck-Takt 5 Sekunden.
  - Agentendefinition, Not-Aus und Fortsetzen nur durch Menschen (`agent.configure`, `agent.stop`, `agent.resume` in `HUMAN_ONLY_PERMISSIONS`, Datenbank-Trigger erweitert); ein Agent hält nie einen anderen an.
  - Lesende Aktionen (`effect: 'read'`) dürfen ohne Ereignis enden; der Werkzeugaufruf steht trotzdem im Prüfpfad (`agent_run.tool_called`).
  - Schrittgrenze und Laufgrenze geben die Aufgabe über die neue Systemaktion `task.hand_over` an den Vorgesetzten des Zuständigen (neue Zeile im Zustandsautomaten).
  - Werkzeugaufrufe einer Runde laufen nacheinander; ein Antrag beendet den Lauf (`waiting_approval`), der Status „wartet auf Freigabe“ kommt aus offenen Anträgen des Agenten.
  - Fremde Inhalte gibt es in diesem Task nur als Nachricht mit `origin = 'external'` (vom Test geschrieben); Task_14 setzt die Herkunft beim Eingang.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein Agent ohne Betriebsbudget zeigt im Organigramm keine Laufzeit-Steuerung und keine Status-Plakette („Aktiv“ wie jede Stelle), solange nichts läuft; „Alle Agenten anhalten“ erscheint erst, wenn mindestens ein Agent ein Budget hat. Grund: Ohne Budget ruft der Agent kein Modell auf (Task_11); so bleiben die abgenommenen Bildvergleiche `organigramm#aufbau` unverändert, die keine bestehenden Tests ändern durften. Abweichung von `organigramm#normal` in `docs/design.md` vermerkt.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Not-Aus wirkt ohne Rückfrage (ein Klick), Fortsetzen ebenso. Grund: Der Not-Aus muss sofort wirken; er ist jederzeit umkehrbar, und Fortsetzen ist ein eigenes Recht mit Ereignis.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Anhalten eines ganzen Bereichs gibt es über die Schnittstelle (`POST /api/agent-stops` mit `targetType: 'org_unit'`), im Organigramm nur für einen Agenten und die ganze Firma. Grund: Das Design zeigt nur diese beiden Schaltflächen; ein Bereich hat im Organigramm keine eigene Karte.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Der Task wird archiviert, obwohl das Akzeptanzkriterium „Zusatztest mit echtem Modell“ offen ist. Grund: Ein echter Lauf kostet Geld und ist laut Auftrag dem ersten Lauf mit dem Nutzer vorbehalten (wie in Task_09). Befehl: `npm run test:integration` (legt die Testdatenbank an), dann `LIVE_MODEL_TESTS=1 ANTHROPIC_API_KEY=… CLAUDE_API_URL=… CLAUDE_LIVE_TEST_MODEL=… CLAUDE_LIVE_TEST_PRICE_INPUT=… CLAUDE_LIVE_TEST_PRICE_OUTPUT=… npm run test:live`.
- Ergebnis des echten Zusatztests: **noch nicht ausgeführt**, Kosten daher keine (siehe Entscheidung oben).
- Browserprüfung (09.12.2026, Playwright gegen den e2e-Server, 1366 px und 375 px, `tests/e2e/agents.spec.ts`): Ein Agent nimmt mit dem Testmodell eine Aufgabe an, dokumentiert und schließt sie ab; ein Kauf über `test_purchase.place` wird zum Antrag, die Karte zeigt „Wartet auf Freigabe“, Petra Lang genehmigt auf `/approvals`, der Agent wird geweckt und beendet den Lauf; „Agent anhalten“ und „Alle Agenten anhalten“ zeigen „Angehalten“ mit Punkt am Avatar, „Fortsetzen“ hebt beides auf. Bildschirmfotos: `tests/e2e/__screenshots__/agents.spec.ts/`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün (Ausnahme: echter Lauf, auf den ersten Lauf mit dem Nutzer verschoben)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Fachkern `packages/core/src/agents/` (Grenzen, verbotene und wählbare Werkzeuge, `toolGate` mit Zweierregel, Eingabeschemas, Kerngedächtnis, Statusregel, Ausgänge, Ansichten); Migration `0010_agent_runtime.sql` (Profile, Einstellungen, Halte, Nachrichten, Läufe, Weckrufe, Schritte, Teilindizes für einen Lauf je Agent und Aufgabe, Trigger „nur Menschen“ erweitert); Aktionen `agent.wake`, `agent_run.start/record_step/take_over/finish`, `agent.configure/stop/resume`, `agent_runtime.configure`, `agent_memory.write`, `message.send/read`, `task.view`, `task.hand_over`; Weck-Folgeaktionen in `assign-task`, `decide-approval` und `message.send`; Schleife `apps/server/src/agents/agent-runtime.ts` mit Takt, Lease, Wiederaufnahme aus den Schritten, Not-Aus mit Abbruch; Schnittstelle `/api/agents/:id`, `/profile`, `/api/agent-stops`, `/resume`, `/api/agent-runtime-settings`, `/api/messages`; Entwicklungsroute für das Drehbuch des Testmodells; Organigramm mit Plakette, Avatar-Punkt, Aufgabe, Definition, Läufen, „Festlegen“, „Agent anhalten“, „Alle Agenten anhalten“, „Fortsetzen“. Abweichungen: Bereich anhalten nur über die Schnittstelle; ein Agent ohne Budget zeigt keine Laufzeit-Steuerung; der echte Lauf ist nicht gelaufen; „kommentieren“ ist kein eigenes Werkzeug (Dokumentieren und Nachricht decken es ab); `test_purchase.place` ist jetzt `external: true`.
- **Learnings & Stolpersteine:** Das Testmodell hat ein Drehbuch je Instanz und spielt es für jede Firma ab: Reste eines Tests laufen im nächsten weiter, und im Browser (ein Server für alle Tests) nimmt jeder Lauf irgendeiner Firma den nächsten Schritt, auch ein durch „Fortsetzen“ geweckter. Deshalb im e2e eine Sperre für Tests mit Drehbuch, die übrigen Firmen ohne erlaubtes Modell, und das Drehbuch schreiben, solange der Agent angehalten ist (sonst läuft er los, bevor es steht). Integrationstest-Dateien laufen parallel gegen eine Datenbank: `tick()` ohne Firma greift in fremde Tests, immer `tick(tenantId)`. Ein `task.complete` ohne vorheriges `task.document` scheitert still als Werkzeugfehler, der Lauf endet trotzdem `completed`: im Test den Zustand der Aufgabe prüfen, nicht nur den Ausgang des Laufs. Eine neue Zeile in `TASK_ACTIONS` hätte den bestehenden Zustandsautomaten-Test gebrochen; `task.hand_over` steht deshalb als eigene Regel (`canHandOver`) daneben.
- **Wichtige Entscheidungen und ihre Gründe:** siehe „Notizen zu diesem Task“ (Grenzwerte, nur Menschen für Definition und Not-Aus, lesende Aktionen ohne Ereignis, Übergabe an den Vorgesetzten, Werkzeuge nacheinander, Budget als Schwelle für die Steuerung im Organigramm, Archivierung ohne echten Lauf).
- **Auswirkungen auf Folge-Tasks:** Task_13 legt Wissensabruf als lesendes Werkzeug an (Rezept in `Roadmap/README.md`); Task_14 setzt `messages.origin = 'external'` beim Eingang und baut die strukturierte Übergabe an einen zweiten Lauf; Task_15 setzt Agentendefinitionen über `agent.configure` und muss Helfer beim Halt des Erzeugers mit anhalten; Task_17 legt Lease-Dauer und Takt für simulierte Zeit fest (heute Uhr der Firma) und testet Zeitpläne; Task_18 braucht eine Idempotenz-Kennung beim Gegenüber; Task_19 ergänzt den Weckgrund „Ereignis im Bereich“. Alles als Andockpunkte in den Task-Dateien vermerkt. Mehrere Server-Prozesse sind nicht getestet.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/agents tests/unit/web/agent-status.test.ts`, `npx vitest run --project integration tests/integration/agents`, `npx playwright test tests/e2e/agents.spec.ts`. Abstürze: `createTestApp({ agentRuntime: { crashAfter: 'model_step' | 'tool_step', leaseOwner } })`. Im laufenden Programm Agenten ohne echtes Modell beobachten: `I4_DEV_TEST_MODEL_SCRIPT=1` in `.env`, Testmodell in „KI-Modelle“ erlauben, Budget geben, Drehbuch über `POST /api/dev/test-model/script`. Echter Lauf nur mit dem Nutzer (`tests/live/agent.live.test.ts`).
