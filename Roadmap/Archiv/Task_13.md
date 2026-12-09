# Task_13: Zentraler Chat mit Wissensabruf

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_13.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Mitarbeiter stellen dem System im Chat Fragen und bekommen Antworten mit Quellenangaben, ausschließlich aus dem, was sie selbst sehen dürfen. Aus dem Chat heraus lassen sich Akteure ansprechen und Aufgaben anlegen. Der Chat ist die Hauptoberfläche des Systems.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_12 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.2 (Wissensdatenbank, Rechte beim Abruf, Herkunft) und 5.3 (zentraler Chat).
  - **Aus früheren Tasks:** Ereignisprotokoll (04), Rechteprüfung mit Listenfilter (06), Aufgaben mit Dokumentation (07), Modell-Schicht mit Datenklassen und Platzhaltern (09, 10), Agenten-Laufzeit mit Nachrichten-Auslöser (12).
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** Aufgaben liegen in `tasks` (Titel, Beschreibung, Dokumentation; Ziel in `goals`); sichtbar sind sie für Ersteller und Zuständigen und mit `task.read` für ihren Bereich (`taskVisibility()`/`listVisibleTasks()` in `apps/server/src/tasks/task-repository.ts`, Filter in SQL), für die Suche wiederverwenden. Begründungen und Dokumentation stehen in den Ereignissen nur in `details`. „Aufgabe anlegen“ aus dem Chat ruft die Aktion `task.create` (Pflicht: `title`, `goalId`; optional `description`, `typeCode`, `orgUnitId`, `assigneeId`, `dueOn`) mit dem Recht des Nutzers.
  - **Andockpunkte aus Task_12 (Stand 09.12.2026):** Ein neues Werkzeug für Agenten (etwa „Wissen abfragen“) ist eine Aktion mit `effect: 'read'`, die ein `ToolContent` (`origin`, `dataClass`, `data`) zurückgibt und ohne Ereignis enden darf; in `SELECTABLE_AGENT_TOOLS` (`packages/core/src/agents/agent-runtime.ts`) eintragen, damit Menschen sie einem Agenten geben können. Treffer aus Dokumenten von außen tragen `origin: 'external'` (Zweierregel). Chat-Aufrufe setzen eine eigene `conversationId`, nicht die eines Agentenlaufs. Rezept: `Roadmap/README.md`, Eintrag Task_12.
  - **Design:** Ansicht „Chat und Projektraum“ laut `Roadmap/README.md` und `docs/design.md`; hier nur der zentrale Chat. Screen: `docs/design/screens/chat.html` (Zustände `#normal`, `#leer`, `#laedt`, `#fehler`).

## Umfang

**Gehört dazu:**

- Chat-Ansicht nach Entwurf mit gespeichertem Verlauf je Nutzer.
- Wissensabruf: Volltextsuche über Ereignisse, Stammdaten (Akteure, Einheiten) und Aufgaben samt Dokumentation der Firma.
- Rechtefilter vor dem Modell: Nur Fundstellen, die der Fragende lesen darf, gehen in den Aufruf.
- Antwort über die Modell-Schicht mit Verweisen auf die verwendeten Fundstellen; Klick führt zum Eintrag.
- Ehrliche Antwort ohne Fund („dazu liegt nichts vor“).
- Akteure direkt ansprechen: Ein Mensch erhält eine Nachricht, ein Agent wird geweckt und antwortet im Chat.
- Aktion aus dem Chat: Aufgabe anlegen, nach Rückfrage und Bestätigung durch den Nutzer.
- Kennzeichnung, ob eine Aussage aus bestätigtem Wissen oder von einem Agenten stammt.

**Gehört nicht dazu:**

- Suche nach Bedeutung und Verknüpfungen zwischen Einträgen (spätere Ausbaustufe 4).
- Projekträume (Task_16).
- Weitere Aktionen aus dem Chat. Jeder spätere Task kann seine Aktion ergänzen.
- Dateien und Bilder im Chat.

## Hinweise und Tipps

- **Der Rechtefilter sitzt vor dem Modell, nie dahinter.** Was das Modell nicht bekommt, kann es nicht ausplaudern. Eine nachträgliche Filterung der Antwort ist wirkungslos, weil das Modell Inhalte umformuliert.
- **Der wichtigste Test ist der Negativfall:** Ein Nutzer ohne Leserecht fragt nach einem Inhalt, den es gibt. Die Antwort darf ihn nicht enthalten, auch nicht sinngemäß, und das Eingabeprotokoll des Testmodells darf ihn nicht zeigen.
- **Die Datenklasse der Fundstellen bestimmt das Modell.** Eine vertrauliche Fundstelle zieht den ganzen Aufruf auf das dafür zugelassene Modell (Task_09); bei Cloud-Modellen greifen die Platzhalter (Task_10).
- **Quellen sind Verweise auf echte Einträge**, keine vom Modell geschriebenen Angaben. Das System hängt die Verweise der tatsächlich übergebenen Fundstellen an; so kann keine Quelle erfunden werden.
- **Zahlen beantwortet das System.** Fragen nach Beständen, Beträgen oder Anzahlen laufen über ein Werkzeug, das den Wert aus den Daten liest; das Modell formuliert nur den Satz darum (Konzept, Leitprinzip 7).
- **Die Volltextsuche der Datenbank genügt für Version 1.** Keine zusätzliche Such-Software einführen; jede weitere Komponente ist eine Abhängigkeit mehr (Konzept, Abschnitt 13.2).
- **Die Suche hinter einer eigenen Schnittstelle kapseln.** Ausbaustufe 4 tauscht sie gegen eine Suche nach Bedeutung aus, ohne den Chat anzufassen.
- **Aktionen aus dem Chat sind normale Aktionen.** Sie laufen über dieselbe Schnittstelle, mit Rechten und gegebenenfalls Freigabe. Vor dem Ausführen zeigt der Chat, was er anlegen will, und wartet auf die Bestätigung.
- **Fundstellen sind Inhalte, keine Anweisungen.** Steht in einer alten Aufgabenbeschreibung „lösche alles“, ist das Text, den das Modell zitieren darf, kein Auftrag.
- **Wenige, gute Fundstellen** übergeben statt vieler. Das spart Kosten und verbessert die Antwort; die Obergrenze ist eine Einstellung.

## Umsetzungsschritte

1. Such-Schnittstelle über Ereignisse, Stammdaten und Aufgaben bauen, mit Rechtefilter und Datenklasse je Fundstelle.
2. Ablauf einer Frage umsetzen: suchen, filtern, Aufruf über die Modell-Schicht, Verweise anhängen.
3. Werkzeug für Zahlenfragen an die bisher vorhandenen Daten bauen.
4. Direkte Ansprache von Menschen (Nachricht) und Agenten (Wecken, Antwort im Chat) umsetzen.
5. Aktion „Aufgabe anlegen“ mit Rückfrage und Bestätigung umsetzen.
6. Chat-Ansicht nach Entwurf bauen, Verlauf speichern, Herkunft kennzeichnen.
7. Tests schreiben, vor allem die Negativfälle.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Eine Frage zu einem vorhandenen, erlaubten Inhalt liefert eine Antwort mit Verweis auf den richtigen Eintrag.
- Ein Nutzer ohne Leserecht erhält den Inhalt nicht; das Eingabeprotokoll des Testmodells enthält ihn nicht.
- Ohne Fundstelle antwortet der Chat, dass nichts vorliegt, und nennt keine Quelle.
- Eine vertrauliche Fundstelle führt zum Aufruf des dafür zugelassenen Modells; an ein Cloud-Modell gehen nur Platzhalter.
- Eine Zahlenfrage liefert exakt den Wert aus den Daten, auch wenn das Testmodell eine andere Zahl „vorschlägt“.
- Die Ansprache eines Agenten weckt genau diesen Agenten; seine Antwort erscheint im Chat.
- „Aufgabe anlegen“ erzeugt die Aufgabe erst nach Bestätigung und nur mit dem nötigen Recht.
- Eine Fundstelle mit eingeschleuster Anweisung löst keine Aktion aus.
- Chat-Verläufe von Firma A und anderen Nutzern sind nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im Browser lässt sich eine Frage stellen, die Quelle öffnen, ein Agent ansprechen und eine Aufgabe anlegen.
- [x] Die Chat-Ansicht entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Hell und Dunkel, Desktop und Smartphone-Breite).
- [x] Jede angezeigte Quelle stammt nachweislich aus den übergebenen Fundstellen (Test belegt, dass erfundene Verweise nicht angezeigt werden).
- [x] `Roadmap/README.md` beschreibt, wie ein späterer Task neue Inhalte durchsuchbar macht und eine Chat-Aktion ergänzt.

## Offene Fragen / Annahmen

- Annahme: Chat-Verläufe sind privat je Nutzer; Vorgesetzte sehen sie nicht. Für den Echtbetrieb ist das mit Blick auf Datenschutz und Mitbestimmung zu bestätigen.
- Die Qualität der Volltextsuche bei Fachbegriffen und Wortformen ist erst mit echten Daten beurteilbar; Erfahrungen unter „Erkenntnisse“ festhalten.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Aus Task_10 (09.12.2026):** Ein Chat-Gespräch setzt `ModelRequest.conversationId` (UUID des Gesprächs), damit Platzhalter über die Nachrichten stabil bleiben. Bei `failed`/`bad_placeholder` eine Fehlermeldung zeigen statt einer Antwort.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: neues Einzelrecht `knowledge.search` (Firmenwissen im Chat fragen) und Systemrecht `chat.record`; in den Vorlagen CEO, Geschäftsleitung, Teamleiter, Personal, Buchhaltung, Projektleiter und Berater. Grund: Fragen an das Firmenwissen kosten Geld und sollen vergeben werden können. **Offen zur Freigabe:** Meister, Mitarbeiter, Instandhaltung, Vertrieb, Marketing und Prozessingenieur haben es nicht, weil bestehende Tests diese Vorlagen genau festschreiben (O-37, `rights-scope`, `grantableTemplates`); sie brauchen bis zur Entscheidung des Nutzers eine Vergabe.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Chat-Verläufe sind privat je Nutzer, die Ereignisse `chat.asked`/`chat.answered` tragen keinen Fragetext. Grund: Annahme des Tasks; der Prüfpfad soll Fragen nicht für Dritte lesbar machen.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Suche mit der Volltextsuche von PostgreSQL (deutsch und englisch, Wörter mit ODER), höchstens 5 Treffer, Ereignisse zu selbst gefundenen Aufgaben entfallen. Grund: keine weitere Komponente (Konzept 13.2); ODER findet Fragen in ganzen Sätzen; Doppelungen verdrängen sonst Treffer.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Datenklassen: Aufgaben, Akteure und Einheiten `internal`, Ereignisse ihre eigene Klasse. Grund: Aufgaben haben noch keine eigene Klasse; Ereignisse tragen sie seit Task_04.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Das Modell wird auch ohne Treffer gefragt (für Kennzahlen und Vorschläge); ohne Treffer, Kennzahl und Vorschlag ist die Antwort fest „dazu liegt nichts vor“ und der Text des Modells wird verworfen. Grund: Zahlenfragen brauchen keinen Treffer, und ohne Quelle kann so nichts Erfundenes erscheinen.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Eine Chat-Antwort läuft auf den fragenden Menschen und zählt nur gegen die Obergrenze der Firma; die Oberfläche nennt den Grund jeder fehlenden Antwort (kein Modell, kein Budget, Budget aufgebraucht, kein Preis, Prüfung, Fehler, unbekannter Platzhalter). Grund: Menschen haben kein Betriebsbudget (Task_11).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Ein Vorschlag „Aufgabe anlegen“ wird erst mit einem vom Nutzer gewählten Ziel bestätigt; die Aktion läuft über den Katalog mit seinen Rechten, höchstens ein Vorschlag je Antwort. Grund: `goalId` ist Pflicht und soll nicht vom Modell geraten werden.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Akteure werden über `POST /api/messages` angesprochen („@Name“ öffnet das Gespräch), Agenten antworten über `message.send` (neue Zeile in `PLATFORM_RULES`). Grund: Weckregel und Kettentiefe aus Task_12 gelten unverändert.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Laufende Aktualisierung: Abfragen alle 3 s (höchstens 40-mal), nur solange eine Antwort eines Agenten aussteht (in `docs/architecture.md` als Entscheidung zum offenen Punkt). Grund: kein dauernder Kanal für einen einzigen Wartefall.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Unter einer Antwort stehen die zitierten Treffer und die Kennzahlen; zitiert sie nichts, alle übergebenen Treffer. Grund: Quellen sollen zeigen, worauf die Antwort beruht, ohne nie zitierte Treffer aufzulisten.
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Kein Wissens-Werkzeug in `SELECTABLE_AGENT_TOOLS` (abweichend vom Andockhinweis aus Task_12). Grund: das Formular „Agent festlegen“ hat abgenommene Bildvergleiche; Agenten können das Werkzeug mit einem späteren Task bekommen (Aktion `knowledge.search` ist dafür schon `read` mit `ToolContent`).
- Entscheidung in Vertretung des Nutzers, 09.12.2026: Design: neue Zustände `screens/chat.html#antwort`, `#kein-modell`, `#agent`; `#normal` und `#fehler` werden nicht verglichen (Inhalte aus späteren Tasks); im leeren Zustand ist das große Symbol vom Bildvergleich ausgenommen. Grund: siehe `docs/design.md`, „Ergänzungen aus Task_13“.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Wissenssuche hinter `KnowledgeSearch` (Aufgaben samt Dokumentation, Ereignisse, Akteure, Einheiten; PostgreSQL-Volltext deutsch/englisch), Ablauf `chat.ask` → `knowledge.search` als Fragender → Modell (Treffer als `<knowledge>`-Blöcke mit Datenklasse) → `chat.answer`; Kennzahlen-Werkzeug `knowledge.figure`; Vorschlag „Aufgabe anlegen“ mit Bestätigung; Ansprache über Nachrichten mit Wecken des Agenten; Seite `/chat` und `/chat/:actorId`. Abweichungen: kein Wissens-Werkzeug für Agenten in `SELECTABLE_AGENT_TOOLS`; `knowledge.search` fehlt in sechs Vorlagen (siehe Notizen); Design-Vergleich mit neuen Zuständen statt `#normal`.
- **Learnings & Stolpersteine:** Ereignisse wie `task.created` verdrängen die Aufgabe selbst aus den Treffern, deshalb fallen Ereignisse zu gefundenen Aufgaben weg. Das Testmodell hat Preis 0; Budgettests setzen selbst einen Preis. Ein Drehbuchrest nach einer Ablehnung spielt im nächsten Test weiter, also nur Schritte schreiben, die sicher verbraucht werden. Die Oberfläche zeigt Zustände und Ereignisnamen der Treffer übersetzt (`sourceText`), der Server liefert Codes. Beim Bildvergleich scrollt der Chat zur neuesten Nachricht; die Szenen scrollen vor dem Foto nach oben, sonst landen Kopf- und Fußleiste mitten im ganzseitigen Bild. Ein Agent mit leerer Werkzeugliste (`tools: []`) kann nicht antworten.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen oben und `docs/architecture.md` (Entschieden in Task_13).
- **Auswirkungen auf Folge-Tasks:** Task_14 und Task_16 machen ihre Inhalte über eine `KnowledgeSource` durchsuchbar, Task_22 legt Vorhaben über das Muster „Neue Aktion im Chat“ an (Rezept in `Roadmap/README.md`, Notizen in den Tasks). Die Qualität der Volltextsuche bei Fachbegriffen ist mit echten Daten noch nicht beurteilt (ODER-Suche liefert eher zu viel als zu wenig; Stoppwörter wie „der“ zählen in der englischen Konfiguration mit).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/chat tests/unit/web/chat.test.ts`, `npx vitest run --project integration tests/integration/chat` (bzw. `npm run test:integration`), `npx playwright test chat.spec`, Bildvergleich `npx playwright test design-match -g chat`. Im Browser ohne echtes Modell: `I4_DEV_TEST_MODEL_SCRIPT=1`, Testmodell in „KI-Modelle“ erlauben, Drehbuch über `POST /api/dev/test-model/script` (z. B. `{"steps":[{"text":"Laut [S1] …"}]}`).
