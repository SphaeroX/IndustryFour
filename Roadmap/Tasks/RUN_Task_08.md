# Task_08: Freigaben, Eskalation und Dauerfreigaben

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_08.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Weitreichende Aktionen brauchen die Entscheidung eines Menschen: Ein Antrag geht an den nächsten menschlichen Vorgesetzten, der genehmigt, ablehnt oder eine Überarbeitung verlangt. Dauerfreigaben erlauben wiederkehrende Aktionen innerhalb eines einmal genehmigten Rahmens. Damit ist der Grundsatz „Geld und Personal entscheidet ein Mensch“ technisch durchgesetzt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_07 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 4) und 5.5 (Freigabe als Objekt, freigabepflichtige Klassen, Eskalationskette, Beschluss Dauerfreigaben).
  - **Aus früheren Tasks:** Hierarchie mit menschlicher Spitze (05), Rechteprüfung (06), Aufgaben-Eingang (07), Uhr-Schnittstelle (04).
  - **Andockpunkte aus Task_04 (Stand 08.12.2026):** Aktionen tragen `approval: 'none' | 'possible'`. Der Katalog (`apps/server/src/actions/catalog.ts`) hat den Einhängepunkt `approvalGate`; ohne ihn liefert eine Aktion mit `approval: 'possible'` immer `approval_required` und schreibt nichts. Hier den Gate bauen, der den Antrag mit der eingefrorenen, geprüften Eingabe anlegt; der Antrag selbst ist eine Aktion mit Ereignis, Anlass über `causedBy`.
  - **Andockpunkte aus Task_05 (Stand 08.12.2026):** Einstellen ist die Aktion `actor.create` (`apps/server/src/actors/actions/create-actor.ts`, `approval: 'none'`); für die Freigabepflicht beim Einstellen auf `'possible'` umstellen. Die Eskalationskette folgt `supervisorId` bis zur Spitze; die Spitze ist immer der Master-User (Mensch, aktiv, weder verschiebbar noch deaktivierbar). Deaktivierte Akteure (`status = 'deactivated'`) dürfen keine Freigaben mehr bekommen.
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Rechte liegen in `actor_permissions` (Akteur, Recht, Bereich, `granted_by`); vergeben und entzogen über die Aktionen `permission.grant` und `permission.revoke` (Ereignisse `permission.granted`/`permission.revoked` mit `before`/`after`), Delegationsregel in `checkDelegation()` (`packages/core/src/permissions/check.ts`). Eine Stufe „nur mit Freigabe“ gibt es noch nicht; sie kommt als Eigenschaft des Rechts (z. B. Spalte in `actor_permissions`) dazu. Rollenvorlagen werden beim Anlegen kopiert (`roleTemplate` in `actor.create`, Rechte stehen im Ereignis `actor.created`).
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** Der Eingang (`apps/web/src/pages/tasks-page.tsx`, Routen `/tasks` und `/tasks/:taskId`) zeigt nur Aufgaben; `/approvals` ist noch „kommt bald“, der Freigaben-Zähler in der Navigation fehlt (Muster: `useOpenTasks` in `components/app-shell.tsx` mit `GET /api/tasks/summary`). Design-Zustände nur mit Aufgaben: `eingang.html#aufgabe-annehmen`, `#aufgaben-leer`, `#aufgabe-anlegen`; die Entscheidungskarte (Fakten, Begründung, Verlauf, „Im Prüfpfad ansehen“) lässt sich für Freigaben übernehmen. Eine Aktion kann mit `ctx.followUp(name, input)` eine Folgeaktion als System in derselben Transaktion anstoßen (`causedBy` am ersten Ereignis); Systemaktionen nennen ein Recht aus `SYSTEM_PERMISSIONS` (bisher `task.dispatch`), das nur der Urheber „System“ hat. Muster für Fristen und Eskalation per Hintergrundlauf: `tasks/deadline-sweep.ts` mit der Funktion `tasks_expired_tenants(now)` (Firmen ohne Inhalte), danach je Firma eine Systemaktion unter Zeilensperre, wiederholbar. Kette nach oben: `nextRecipient()` in `packages/core/src/tasks/assignment.ts`.
  - **Design:** Ansicht „Aufgaben und Freigaben“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/eingang.html` (Zustände `#normal`, `#liste`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`); hier der Freigaben-Teil.

## Umfang

**Gehört dazu:**

- Freigabe als eigenes Objekt: Antragsteller, beantragte Aktion mit festgehaltenen Angaben, Klasse, Entscheider, Zustand, Begründung, Verlauf.
- Freigabepflicht als Merkmal einer Aktion im Aktionskatalog (Task_04): Der Katalog leitet eine freigabepflichtige Aktion vor der Ausführung in einen Antrag um, statt sie auszuführen. Es gibt keinen zweiten Weg, eine solche Aktion ohne Antrag auszuführen.
- Drei Ausgänge: genehmigen, ablehnen, Überarbeitung verlangen.
- Freigabepflichtige Klassen aus dem Konzept: Geld ausgeben; Akteure einstellen oder entlassen; Rechte und Budgets ändern; Nachrichten an Externe im Namen der Firma; Änderungen an freigegebenen Produktionsständen. Je Firma erweiterbar.
- Eskalationskette: Entscheider ist der nächste menschliche Vorgesetzte des Antragstellers in der Linie.
- Dauerfreigabe: Klasse, Zweck oder Warengruppe, Gegenpartei, Obergrenze je Zeitraum, Ablaufdatum, jederzeit widerrufbar; jede Nutzung wird protokolliert und dem Genehmiger gemeldet.
- Einhängen in Bestehendes: Akteur anlegen und deaktivieren (Task_05) sowie Rechte ändern (Task_06) laufen über eine Freigabe, wenn der Handelnde das Recht nur „mit Freigabe“ hat.
- Freigaben-Teil der Ansicht nach Entwurf, mit Begründungsfeld und Verlauf.

**Gehört nicht dazu:**

- Automatische Einstufung durch die Decision-KI (Task_14). Hier gelten feste Regeln je Klasse.
- Tatsächliche Zahlungen (Task_18) und Bestellungen (Task_19). Die Klasse „Geld ausgeben“ wird hier mit einer Test-Aktion belegt.
- Agenten als Antragsteller im laufenden Betrieb (Task_12); das Modell lässt sie bereits zu.

## Hinweise und Tipps

- **Die genehmigte Aktion einfrieren.** Mit dem Antrag werden alle Angaben der Aktion gespeichert (was, an wen, welcher Betrag). Nach der Genehmigung wird genau das ausgeführt, nichts neu Berechnetes. Sonst genehmigt ein Mensch 200 € und ausgeführt werden 2.000 €.
- **Die Freigabe gilt nur für genau die gezeigten Werte.** Die Ansicht zeigt die eingefrorenen Eingaben der Aktion selbst (Betrag, Empfänger, Bankverbindung, geänderte Felder), nicht eine Zusammenfassung des Antragstellers. Die Genehmigung bezieht sich auf einen Prüfwert über genau diese Werte; weichen die Werte bei der Ausführung ab, wird nicht ausgeführt.
- **Wer freigibt, bestimmt der Server.** Der Entscheider ergibt sich allein aus der Anmeldung der Sitzung, nie aus einem Feld der Anfrage. Eine Anfrage, die einen anderen Entscheider mitschickt, ändert daran nichts.
- **Niemand genehmigt den eigenen Antrag**, auch nicht der CEO über einen Umweg. Stellt die Spitze selbst einen Antrag, gilt er als entschieden und wird nur protokolliert; diese Ausnahme ausdrücklich bauen und testen.
- **Die Kette endet sicher**, weil an der Spitze immer ein Mensch steht (Task_05). Ein Test mit einer Linie aus lauter Agenten belegt, dass der Antrag beim CEO ankommt.
- **Ein Agent kann nie Entscheider einer Klasse sein, die Menschen vorbehalten ist.** Das erzwingt das Datenmodell, nicht eine Anweisung an das KI-Modell.
- **Der Verbrauch einer Dauerfreigabe wird unteilbar gezählt.** Zwei gleichzeitige Nutzungen dürfen den Rahmen nicht gemeinsam sprengen. Test mit echter Gleichzeitigkeit.
- **Geldbeträge als ganze Zahl in der kleinsten Einheit** (Cent) und mit Währung speichern, nie als Kommazahl. Das gilt ab hier im ganzen Projekt und gehört in `Roadmap/README.md`.
- **Zeitraum und Ablauf über die Uhr-Schnittstelle.** Eine Dauerfreigabe „je Monat“ muss in der Simulation mit simulierten Monaten rechnen.
- **„Überarbeitung verlangen“ ist keine Ablehnung.** Der Antrag geht mit Begründung zurück, der Antragsteller ändert ihn, der Verlauf bleibt vollständig erhalten.
- **Widerruf wirkt sofort**, auch für bereits beantragte, noch nicht ausgeführte Nutzungen.
- **Ausführung genau einmal.** Wird eine genehmigte Aktion nach einem Fehler wiederholt, darf sie nicht doppelt wirken.

## Umsetzungsschritte

1. Datenmodell für Freigaben, Klassen und Dauerfreigaben anlegen; Beträge in kleinster Einheit.
2. Freigabepflicht als Merkmal im Aktionskatalog verankern; Antrag mit eingefrorener Aktion, Prüfwert über die Werte und Ermittlung des Entscheiders über die Linie umsetzen.
3. Die drei Ausgänge mit Begründung und Verlauf umsetzen; Ausführung der genehmigten Aktion genau einmal.
4. Dauerfreigaben mit Rahmen, Zeitraum, Ablauf, Widerruf und unteilbarer Verbrauchszählung umsetzen.
5. Rechte um die Stufe „nur mit Freigabe“ erweitern und Akteur- und Rechteänderungen einhängen.
6. Benachrichtigung des Genehmigers bei jeder Nutzung einer Dauerfreigabe.
7. Freigaben-Teil der Ansicht nach Entwurf bauen.
8. Tests schreiben; Regel für Geldbeträge in `Roadmap/README.md` festhalten.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Ein Antrag eines Akteurs mit Agenten als direkten Vorgesetzten landet beim nächsten Menschen in der Linie, notfalls bei der Spitze.
- Genehmigen führt die eingefrorene Aktion genau einmal aus; nachträgliche Änderung der Angaben ist nicht möglich.
- Eine Genehmigung, deren Prüfwert nicht zu den eingefrorenen Werten passt, führt nichts aus.
- Eine Genehmigungsanfrage, die im Inhalt einen anderen Entscheider angibt, wird dem angemeldeten Akteur zugerechnet; ist er nicht der zuständige Entscheider, wird sie abgelehnt.
- Eine freigabepflichtige Aktion lässt sich über keine Schnittstelle ohne Antrag ausführen (auch nicht direkt über den Aktionskatalog).
- Ablehnen führt nichts aus; „Überarbeitung“ gibt den Antrag mit Begründung zurück und erhält den Verlauf.
- Antragsteller und Entscheider sind nie dieselbe Person; ein Agent kann eine vorbehaltene Klasse nicht entscheiden.
- Innerhalb einer Dauerfreigabe läuft eine Aktion ohne Einzelfreigabe; über dem Rahmen, bei anderer Gegenpartei, nach Ablauf und nach Widerruf entsteht ein Einzelantrag.
- Zwei gleichzeitige Nutzungen, die zusammen den Rahmen überschreiten: genau eine läuft ohne Einzelantrag.
- Mit der Test-Uhr beginnt im neuen Zeitraum ein frischer Rahmen.
- Akteur anlegen durch jemanden mit Recht „nur mit Freigabe“ wird erst nach Genehmigung wirksam.
- Jeder Schritt erzeugt ein Ereignis; die Nutzung einer Dauerfreigabe erreicht den Genehmiger als Meldung.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [ ] Im Browser lässt sich ein Antrag stellen, zur Überarbeitung zurückgeben, erneut einreichen und genehmigen; der Verlauf zeigt alle Schritte.
- [ ] Die Ansicht entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Desktop und Smartphone-Breite).
- [ ] Im Code werden Geldbeträge ausschließlich als ganze Zahl in kleinster Einheit geführt (per Suche und Typen belegt).
- [ ] `Roadmap/README.md` beschreibt, wie ein späterer Task eine Aktion freigabepflichtig macht.
- [ ] Die Freigabe-Ansicht zeigt bei jedem Antrag die eingefrorenen Werte der Aktion, nicht nur einen Freitext des Antragstellers.

## Offene Fragen / Annahmen

- Annahme: Entscheidet der zuständige Mensch nicht innerhalb einer einstellbaren Frist, wandert der Antrag eine Ebene höher.
- Annahme: Die Währung ist je Firma einheitlich (Euro im ersten Szenario).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

### Entscheidungen

- Entscheidung in Vertretung des Nutzers, 08.12.2026: Freigabepflicht hat drei Formen im Aktionskatalog: `approval: 'possible'` (jede Ausführung braucht eine Freigabe, z. B. `actor.create`, `test_purchase.place`), `'for_agents'` (nur Agenten fragen; `actor.deactivate`, `permission.grant`, `permission.revoke`) und `'none'`. Zusätzlich macht ein Recht der Stufe `with_approval` oder eine Firmenregel (`approval_rules`) jede Aktion freigabepflichtig. Grund: Konzept 5.5 (Klassen plus firmeneigene Erweiterung, Stufe „nur mit Freigabe“), ohne die Rechteänderungen von Menschen aus Task_06 umzustoßen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Beantragt die Spitze der Firma selbst, gilt das als entschieden (über ihr gibt es niemanden); das erste Ereignis der Aktion trägt `approval: 'top'`. Grund: Die Spitze darf nie blockiert sein, und der Prüfpfad zeigt trotzdem, dass keine zweite Person entschieden hat.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Vorlage `employee` bekommt `task.work` am eigenen Platz (Bereich oder, ohne Bereich, Firmenebene; neuer Geltungstyp `own_place`), damit Mitarbeiter ohne Bereich weiter angelegt werden können. Grund: Zustimmung der koordinierenden Sitzung zu `task.work`; ohne `own_place` hätte die Vorlage einen Bereich verlangt.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Agenten bekommen aus einer Rollenvorlage nie die Menschen vorbehaltenen Rechte (`approval.decide`, `standing_approval.create`); die Datenbank verweigert sie zusätzlich per Trigger. Grund: Agenten entscheiden keine Freigaben (Konzept 5.5).

### Geänderte bestehende Tests (mit Zustimmung)

- `tests/unit/permissions/model.test.ts`, `tests/integration/permissions/rights-model.test.ts`, `tests/fixtures/permissions/decision-table.ts`, `tests/unit/web/rights-scope.test.ts`: Vorlagen `foreman` und `employee` um genau `task.work` erweitert (Zustimmung der koordinierenden Sitzung). Folge in `rights-scope.test.ts`: Der Meister kann nun auch Vorlagen vergeben, die nur `task.work` im eigenen Bereich enthalten, und außerhalb seines Bereichs keine (auch `employee` nicht mehr, weil sie jetzt `task.work` trägt).
- Zustimmung der koordinierenden Sitzung in Vertretung des Nutzers, 09.12.2026: fest eingetragene Liste verhinderte jedes neue Einzelrecht. In `tests/unit/web/rights-scope.test.ts` („lists everything for the top of the company“) wird die Liste der 15 Rechte aus `PERMISSIONS` abgeleitet; die Aussage bleibt gleich. Regel dazu in `docs/testing.md`.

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
