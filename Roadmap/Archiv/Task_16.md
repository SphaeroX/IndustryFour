# Task_16: Projekträume und Übergabedokumente

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_16.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Projekt hat ein Ziel, Teilnehmer aus Menschen und Agenten, einen eigenen Chat-Raum, ein Aufgabenbrett und versionierte Übergabedokumente mit festem Aufbau. Abteilungen übergeben damit festgelegte Dokumente statt loser Chatnachrichten, was die Zusammenarbeit von Agenten deutlich zuverlässiger macht.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_13 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.3 (Projekträume), 5.4 (Rückführbarkeit, strukturierte Übergaben) und 8.1 (Übergabedokumente der Produktentstehung).
  - **Aus früheren Tasks:** Rechtemodell mit vorgesehenem Geltungsbereich „Projekt“ (06), Aufgaben mit Bezug (07), Freigaben (08), Chat (13), Agenten-Wecken bei Ansprache (12).
  - **Andockpunkte aus Task_06 (Stand 08.12.2026):** Geltungsbereich `project` ist im Modell vorhanden (`Scope` in `packages/core/src/permissions/scope.ts`, deckt nur sich selbst), aber in `permissionChangeInputSchema` (`selectable` von `scopeType`) noch nicht wählbar und ohne Tabelle; zum Aktivieren `selectable` dort erweitern, `covers()` prüfen und die Oberfläche (`scopeText` in `apps/web/src/lib/rights.ts`) ergänzen.
  - **Andockpunkte aus Task_07 (Stand 08.12.2026):** `tasks.goal_id` ist `not null` (Migration `0005_tasks.sql`, Schema in `createTaskInputSchema`); für den Projektbezug eine neue Migration mit `project_id` und einer Prüfung „Ziel oder Projekt“. Zustände für das Brett aus `TASK_STATES` (`packages/core/src/tasks/task-states.ts`); die Sichtbarkeit in `taskVisibility()` um den Bereich `project` erweitern. Der Eingang zeigt nur offene Aufgaben; erledigte sind per Adresse `/tasks/:id` und im Prüfpfad erreichbar.
  - **Design:** Ansicht „Chat und Projektraum“ laut `Roadmap/README.md` und `docs/design.md`. Screen: `docs/design/screens/projektraum.html` (Zustände `#normal`, `#ohne-recht`, `#leer`, `#laedt`, `#fehler`).

## Umfang

**Gehört dazu:**

- Projekt mit Name, Ziel, Bezug zu einem Unternehmensziel, Projektleitung, Teilnehmern, Zustand.
- Geltungsbereich „Projekt“ im Rechtemodell: Teilnehmer sehen Raum, Aufgaben und Dokumente des Projekts.
- Projektraum: gemeinsamer Chat der Teilnehmer.
- Aufgabenbrett: Aufgaben mit Bezug zum Projekt, nach Zustand gruppiert.
- Übergabedokumente: Dokumenttyp mit festem Aufbau (Pflichtfelder), Versionen, Zustand (Entwurf, vorgelegt, freigegeben), Datenklasse, Verfasser.
- Dokumenttypen als Daten. Angelegt werden die Typen der Produktentstehung: Marktbericht, Projektauftrag, Lastenheft, Stückliste, Fertigungsablauf, Anforderungsliste, Kalkulation, Produkttexte.
- Werkzeuge für Agenten: Dokument anlegen, neue Version schreiben, vorlegen, lesen; Nachricht in den Raum.
- Ansicht nach Entwurf: Raum, Brett, Dokumentliste mit Versionsvergleich.

**Gehört nicht dazu:**

- Der Ablauf der Produktentstehung mit seinen Stufen (Tasks 22 und 23). Hier entstehen nur Raum, Brett und Dokumente.
- Dateianhänge, Baupläne, Zeichnungen.
- Änderungsverfolgung mit Prüfstrecke (spätere Ausbaustufe 7).

## Hinweise und Tipps

- **Dokumente haben Felder, nicht nur Text.** Ein Lastenheft hat Pflichtfelder, eine Stückliste hat Zeilen mit Artikel, Menge und Einheit. Das System prüft den Aufbau beim Speichern; ein Agent, der ein unvollständiges Dokument liefert, bekommt eine klare Fehlermeldung und bessert nach.
- **Zahlen getrennt vom Fließtext speichern.** Mengen, Preise und Zeiten sind eigene Felder, damit das System damit rechnen kann (Kalkulation in Task_23). Eine Zahl, die nur im Text steht, ist für das System verloren.
- **Versionen sind unveränderlich.** Eine Änderung erzeugt eine neue Version; freigegeben wird immer eine bestimmte Version. So ist später klar, was genau genehmigt wurde.
- **Die Freigabe eines Dokuments ist ein Freigabeobjekt** aus Task_08, kein eigenes Verfahren. Wer freigibt, legt der jeweilige Ablauf fest (Tasks 22 und 23).
- **Agenten lesen nicht jede Nachricht im Raum mit.** Geweckt wird ein Agent nur, wenn er angesprochen wird, eine Aufgabe erhält oder ein Dokument für ihn vorgelegt wird. Wecken bei jeder Nachricht lässt fünf Agenten endlos aufeinander antworten und leert die Budgets.
- **Gespräche zwischen Agenten begrenzen.** Eine Obergrenze für Antworten in Folge ohne menschliche Nachricht oder neues Dokument, danach Meldung an die Projektleitung. Die Auffälligkeitsregeln aus Task_14 lassen sich dafür nutzen.
- **Die Datenklasse eines Dokuments wirkt weiter.** Ein vertrauliches Lastenheft zwingt jeden Aufruf, der es verwendet, auf das zugelassene Modell.
- **Projektbezug an Aufgaben nachziehen.** Seit Task_07 ist der Bezug zu einem Unternehmensziel Pflicht; ab jetzt genügt wahlweise der Bezug zu einem Projekt, das selbst an einem Ziel hängt.
- **Dokumente durchsuchbar machen** über die Such-Schnittstelle aus Task_13, mit Rechtefilter.
- **Dokumenttypen als Daten**, damit spätere Ausbaustufen eigene Typen ergänzen (Störbericht, Prüfbericht) ohne Kernänderung.

## Umsetzungsschritte

1. Datenmodell für Projekte und Teilnahme anlegen; Geltungsbereich „Projekt“ im Rechtemodell aktivieren.
2. Projektraum als Chat der Teilnehmer bauen, mit Weckregel und Obergrenze für Agenten-Gespräche.
3. Aufgaben um den Projektbezug erweitern; Aufgabenbrett bauen.
4. Dokumenttypen als Daten mit Aufbauprüfung umsetzen; die acht Typen anlegen.
5. Versionen, Zustände, Vorlegen und Freigabe über Freigabeobjekte umsetzen.
6. Werkzeuge für Agenten und Anbindung an die Suche ergänzen.
7. Ansicht nach Entwurf bauen, inklusive Versionsvergleich.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Nur Teilnehmer sehen Raum, Aufgaben und Dokumente eines Projekts; die Suche im Chat liefert Nicht-Teilnehmern nichts daraus.
- Ein Dokument mit fehlendem Pflichtfeld wird beim Speichern mit Angabe des Felds abgelehnt.
- Jede Änderung erzeugt eine neue Version; eine alte Version ist nicht änderbar; freigegeben ist eine bestimmte Version.
- Die Freigabe eines Dokuments läuft über ein Freigabeobjekt und hinterlässt Verlauf und Ereignisse.
- Ein Agent wird bei Ansprache, Aufgabe oder vorgelegtem Dokument geweckt, nicht bei einer beliebigen Nachricht im Raum.
- Nach Erreichen der Obergrenze für Agenten-Antworten in Folge stoppt das Gespräch und die Projektleitung erhält eine Meldung.
- Eine Aufgabe mit Projektbezug erscheint auf dem Brett des Projekts und ist auf ein Unternehmensziel zurückführbar.
- Ein Agent legt über sein Werkzeug ein gültiges Dokument an und legt es vor.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im Browser lässt sich ein Projekt anlegen, mit Menschen und Agenten besetzen, ein Dokument in zwei Versionen schreiben und freigeben.
- [x] Die Ansicht entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto, Hell und Dunkel, Desktop und Smartphone-Breite).
- [x] Ein neuer Dokumenttyp lässt sich als Datei ergänzen und ist ohne Code-Änderung nutzbar.
- [x] `Roadmap/README.md` beschreibt das Format der Dokumenttypen.

## Offene Fragen / Annahmen

- Die genauen Pflichtfelder der acht Dokumenttypen sind ein erster Entwurf aus dem Konzept (Abschnitt 8.1). Die Agenten der Tasks 22 und 23 schärfen sie, sobald die Abläufe damit arbeiten.
- Annahme: Die Obergrenze für Agenten-Antworten in Folge ist je Projekt einstellbar.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Aus Task_13 (09.12.2026):** Suche: eine `KnowledgeSource` für Projektdokumente und Raum-Nachrichten, die nur Teilnehmern Treffer liefert (Rezept `Roadmap/README.md`, Eintrag Task_13); Negativtest mit Blick in `test.calls`. Der zentrale Chat hat private Verläufe (`chat_entries`) und spricht Akteure über `POST /api/messages` an; ein Projektraum braucht eigene, geteilte Nachrichten. Bausteine und Polling-Muster (3 s, nur solange auf einen Agenten gewartet wird) stehen in `apps/web/src/pages/chat-page.tsx`.

- **Aus Task_11 (09.12.2026):** Kostenbuchungen (`model_costs`) tragen Agent (`actor_id`), Aufrufer und Aufgabe (`task_id`), aber noch kein Projekt. Mit den Projekträumen eine Spalte `project_id` ergänzen (aus der Aufgabe oder `ModelRequest.reason`) und in `GET /api/costs` je Projekt summieren.

- Entscheidung in Vertretung des Nutzers, 08.12.2026: Neue Rechte `project.create`, `project.read`, `project.manage`, `project.post`, `document.write`. Die Vorlage „ceo“ hat alle, „manager“ hat `project.create` und `project.read` im eigenen Bereich, „projectManager“ hat `project.create` im eigenen Bereich. Grund: Projekte starten dort, wo heute schon Aufgaben entstehen; lesen ohne Teilnahme bleibt Führungskräften vorbehalten.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Teilnahme gibt die Rechte eines Teilnehmers (`project.read`, `project.post`, `document.write`, `task.create`; die Leitung zusätzlich `project.manage`) nur für das eine Projekt. Diese Rechte werden nicht in `actor_permissions` gespeichert, sondern bei jeder Prüfung aus der aktiven Teilnahme abgeleitet (`participationGrants`). Grund: Wer aus einem Projekt entfernt wird, verliert alles sofort, und Teilnahme lässt sich nicht als Recht weitergeben (Fall PR-35).
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Ein Bereichsrecht deckt die Projekte des Bereichs (Projekte hängen im Baum unter ihrem Bereich, `withProjects`); ein Projekt ohne Bereich deckt nur ein firmenweites Recht. Ein Projektrecht deckt nie Bereich oder Firma. Grund: Die Leitung eines Bereichs soll dessen Projekte sehen, ein Projektrecht darf nichts anderes öffnen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Row Level Security trennt auch bei den neuen Tabellen nur die Firmen; welche Projekte jemand innerhalb der Firma sieht, entscheidet die Anwendung mit dem Rechtemodell (Lesewege und Aktionen). Grund: Teilnahme auf Datenbankebene bräuchte eine Akteurs-Sitzungsvariable in jeder Verbindung; das wäre eine Architekturänderung über alle Tasks. Bekannte Grenze, in `docs/architecture.md` vermerkt.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Dokumenttypen liegen als JSON-Dateien (Format 1) in `apps/server/document-types/` und werden bei jeder Anfrage gelesen, wie der Agenten-Katalog. Feldarten: text, longtext, integer, quantity (Wert und Einheit), money (ganze Kleinsteinheiten und Währung), date, choice, rows (Tabelle). Grund: Ein neuer Typ ist eine Datei ohne Code-Änderung; Zahlen bleiben eigene Felder.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Vorlegen (`document.submit`) reicht als Folgeaktion desselben Akteurs den Antrag `document.approve` ein (Freigabeobjekt aus Task_08 mit Version und Prüfwert, Klasse `document`). Entscheider ist wie bei jedem Antrag der Mensch über dem Antragsteller. Die Aktion verweigert `own_document`, wenn der entscheidende Mensch die Version verfasst hat. Legt die Spitze ein eigenes Dokument vor, wird das verweigert (es gibt keinen Menschen über ihr). Grund: Kein eigenes Freigabeverfahren; „nie der Verfasser“ gilt auch für die Spitze. Bekannte Grenze: Die Spitze kann eigene Versionen nicht freigeben lassen; welcher Ablauf wen bestimmt, legen Tasks 22 und 23 fest.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Obergrenze für Agenten-Antworten in Folge: Standard 6, je Projekt einstellbar (1 bis 50). Eine menschliche Nachricht oder eine neue Dokumentversion setzt den Zähler auf 0. Beim Erreichen weckt die Nachricht niemanden mehr, die Auffälligkeit `room_loop` geht an die Projektleitung (bei einem Agenten als Leitung an den nächsten Menschen darüber), und weitere Agenten-Nachrichten werden mit `room_reply_limit` verweigert. Grund: Hinweis des Tasks; die Meldung nutzt die Auffälligkeiten aus Task_14.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die Datenklasse eines neuen Dokuments ist mindestens die seines Typs (Kalkulation `confidential`, Produkttexte `public`, sonst `internal`). Der Verfasser darf sie nur anheben. `document.read` und die Suche geben den Inhalt mit dieser Klasse an das Modell weiter. Grund: Eine Kalkulation darf nicht versehentlich an die Cloud gehen.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Neue Agenten-Werkzeuge `project.view`, `project.post`, `document.read`, `document.create`, `document.write_version`, `document.submit` (wählbar), `document.approve` gesperrt. Die Katalog-Vorlagen Projektleitung, Marktforschung, Konstruktion, Prozesstechnik, Marketing und Buchhaltung bekommen alle sechs, Vertrieb nur Ansehen, Schreiben in den Raum und Lesen. Berater bleibt unverändert, weil der bestehende Test genau dessen Lesewerkzeuge festschreibt. Die Rechte dazu kommen aus der Teilnahme, nicht aus der Vorlage.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Eine Aufgabe mit Projektbezug liegt im Bereich des Projekts (`org_unit_id` des Projekts) und braucht kein Unternehmensziel. Teilnehmer sehen sie über das Brett. Bearbeiten (annehmen, starten …) bleibt beim Zugewiesenen. Kosten eines Aufrufs zu einer Projektaufgabe werden auf das Projekt gebucht; ältere Buchungen bleiben ohne Projekt.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die API nennt bei 403 nur für `own_document` und `room_reply_limit` den Grund (`EXPLAINED_DENIALS`); alle anderen Verweigerungen bleiben bei `{ error: 'forbidden' }`. Grund: Beide sagen dem Nutzer, was er stattdessen tun kann; bestehende Antworten ändern sich nicht.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Der Bildvergleich deckt `projektraum#leer` ab (Hell, Dunkel, Desktop, Smartphone). Die Zustände `#normal`, `#ohne-recht`, `#laedt`, `#fehler` sind gebaut und im Browser geprüft, aber ohne Bildvergleich, weil `#normal` Inhalte der Produktentstehung zeigt (Leiste, „Schritt n von m“, Fristen), die erst Task_22 bringt. Eingabefeld und „Dokument anlegen“ fehlen im Design-Leerzustand; die Szene lässt sie mit der neuen Option `remove` nur im Bild der Anwendung weg. Grund: ohne Eingabefeld ließe sich die erste Nachricht nicht schreiben; Ergänzungen in `docs/design.md`.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die Schaltfläche „Agenten-Katalog ansehen“ steht im leeren Organigramm (wie `organigramm#leer`, ohne Symbol). Weil der Bildvergleich den Zustand `#aufbau-leer` nutzt, hat die Design-Datei dort dieselbe Schaltfläche bekommen und die Referenzbilder sind neu aufgenommen. Grund: Auftrag der koordinierenden Sitzung; der Vergleich mit `#leer` selbst weicht an anderen Stellen ab (älterer Entwurf).
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Der Raum fragt alle 3 s nach neuen Nachrichten, solange er offen ist (nicht nur während auf einen Agenten gewartet wird wie im Chat aus Task_13). Grund: Im Raum schreiben mehrere Menschen und Agenten; ein Wartezustand je Nachricht gibt es nicht.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Projekte mit Teilnahme (Menschen und Agenten), Geltungsbereich „Projekt“ (Teilnahme gibt Rechte nur für das Projekt, abgeleitet statt gespeichert), Raum-Chat mit Weckregel und Obergrenze (`room_loop`), Aufgabenbrett (Aufgaben mit `projectId` ohne Ziel), acht Dokumenttypen als JSON-Dateien mit Aufbauprüfung, unveränderliche Versionen (Trigger), Vorlegen → Antrag `document.approve` mit Prüfwert, Datenklasse des Dokuments in jedem Modellaufruf, Suche über Raum-Nachrichten und Dokumente, Kosten je Projekt, sechs Agenten-Werkzeuge, Oberfläche (Liste, Raum, Dokument mit Formular und Versionsvergleich), Katalog-Schaltfläche im leeren Organigramm. Abweichungen: Bildvergleich nur für `projektraum#leer`; Leiste „Produktentstehung“ fehlt bis Task_22; die Spitze kann eigene Versionen nicht freigeben lassen; Row Level Security trennt nur Firmen (Teilnahme prüft die Anwendung).
- **Learnings & Stolpersteine:** (1) Eine Folgeaktion, die selbst eine Freigabe einreicht, braucht `followUp(…, { asCaller: true })`; sonst läuft sie als System. (2) Bei `approval: 'possible'` läuft der Handler zuerst als Probe beim Einreichen: Prüfungen gegen den Entscheider erst ausführen, wenn `ctx.approvalId` gesetzt ist (oder die Spitze selbst handelt). (3) Neue CSS gehört nach `docs/design/screens/screens.css` und dann `npm run design:sync`; `apps/web/src/styles/*.css` sind generiert (`tests/unit/design/styles-sync.test.ts`). (4) Python unter Windows schreibt im Textmodus CRLF; Dateien mit `newline=''` öffnen, sonst meldet Prettier Stilfehler. (5) In Browser-Tests braucht ein Mensch, dem eine Aufgabe zugewiesen wird, `task.work` (Rollenvorlage `employee`), sonst `assigneeId: not_selectable`. (7) Der Bildvergleich `audit-trail-detail` auf dem Smartphone hängt vom Datum ab: Das Datum im Kopf („Donnerstag, 10. Dezember 2026, …“) bricht an langen Tagen in eine zweite Zeile um, obwohl es verborgen ist (die Box behält ihre Höhe); am 10.12.2026 schlug er deshalb fehl, unabhängig von diesem Task. (6) Lange Prüfwerte in Fakten verbreitern die Freigabekarte auf dem Smartphone so, dass Elemente sich überlagern; `dd.hash` bricht sie um.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen oben (Rechte, Teilnahme, RLS, Dokumentformat, Freigabeweg, Obergrenze, Datenklasse, Werkzeuge, Projektaufgaben, erklärte Verweigerungen, Bildvergleich, Polling).
- **Auswirkungen auf Folge-Tasks:** Task_22/23 schärfen Pflichtfelder der Typen und bauen die Stufen (Leiste, Schritte) in den Raum; Entscheider anders als „Mensch über dem Vorlegenden“ über Freigaberegeln. Task_17 (Szenario) kann Projekte über `POST /api/projects` als Spitze anlegen. Neue Dokumenttypen späterer Ausbaustufen (Störbericht, Prüfbericht) sind nur eine Datei. Notizen in Task_22 und Task_23 ergänzt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/permissions/project-decision-table.test.ts tests/unit/projects tests/unit/documents`; mit Datenbank `npx vitest run --project integration tests/integration/projects`; Browser `npx playwright test tests/e2e/project-rooms.spec.ts` und `npx playwright test design-match -g "project-room-empty"`. Ein eigener Typenordner für Tests: `createTestApp({ documentTypesDir })`. Die Szenen mit Drehbuch nehmen die Sperre `withScriptLock`.
