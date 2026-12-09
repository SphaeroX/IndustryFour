# IndustryFour – Roadmap

Projektübergreifendes Gedächtnis. Agenten lesen diese Datei vor jedem Task und aktualisieren sie, wenn sich etwas ergibt, das über einen einzelnen Task hinausgeht. Regeln für die Arbeit: [AGENTS.md](AGENTS.md).

## Projektziel

IndustryFour ist eine quelloffene Plattform für produzierende Unternehmen, in der Menschen und KI-Agenten als gleichartige Akteure im selben Organigramm arbeiten. Alles Wissen und jeder Vorgang der Firma liegt an einer Stelle und ist nachvollziehbar. Über Geld und Personal entscheidet immer ein Mensch. Diese Roadmap führt bis zur Version 1: Plattformkern, Agentenkern und ein Simulationsmodus, in dem eine fiktive Firma mit Spielgeld von der Produktidee bis zum Zahlungseingang durchläuft.

Das vollständige Konzept steht in [`docs/Konzept.md`](../docs/Konzept.md). Es ist die fachliche Grundlage aller Tasks; bei Widerspruch zwischen Task und Konzept anhalten und beim Nutzer nachfragen.

**Was die Software tut:** Eine Firma legt sich als Mandant an, baut ihr Organigramm aus Menschen und Agenten, vergibt Rechte je Rolle und Bereich, verteilt Aufgaben (Mensch zuerst, mit Annahme oder Ablehnung) und lässt freigabepflichtige Schritte von Menschen genehmigen, im Einzelfall oder über Dauerfreigaben mit festem Rahmen. Agenten arbeiten über eine austauschbare Modell-Schicht mit Datenklassen, haben ein Betriebsbudget und einen Ausgabenrahmen und handeln nur über freigegebene Werkzeuge. Ein zentraler Chat beantwortet Fragen aus dem Firmenwissen mit Quellenangabe; eine Decision-KI ordnet Eingänge ein. Im Simulationsmodus laufen dieselben Abläufe gegen eine nachgebildete Außenwelt (Bank, Lieferanten, Markt, Kunden, Maschinen): Zahlen rechnet das System, Texte schreibt die KI. Eine regelbasierte Vergleichsfirma zeigt, ob die Agenten besser wirtschaften als einfache Regeln.

**Zielgruppe:** Kleine und mittlere Fertigungsbetriebe (Geschäftsführung, Verwaltung, Vertrieb, Instandhaltung, Werkhalle). Für Version 1 zusätzlich alle, die das Zusammenspiel von Menschen und Agenten gefahrlos in der Simulation erproben wollen. Entwickelt wird das Projekt von einer Person mit KI-Coding-Agenten.

**Nicht-Ziele:** Version 1 enthält keine Anbindung echter Banken, Postfächer, Lieferantenportale oder Maschinen; keine App-Plattform mit App-Pool; keine eigenständig lernenden Skills; keine Änderungsverfolgung mit Ursachenforschung; keine echte Web-Recherche; keine Lohnabrechnung, Steuern oder Rechtsberatung; keine eigene Smartphone-App (die Oberfläche läuft im Browser am Schreibtisch und am Handy). Die Plattform selbst wird nicht mit Flutter gebaut. Diese Themen gehören zu den Ausbaustufen 4 bis 8 (siehe unten) oder bleiben dauerhaft ausgeschlossen.

## Aktueller Status

Stand: 09.12.2026 – Task_01 (Design-System) und Task_02 (Kern-Screens) abgenommen und archiviert; Task_03 (Durchstich), Task_04 (Ereignisprotokoll und Prüfpfad) Task_05 (Akteure und Organigramm), Task_06 (Rechtemodell), Task_07 (Aufgaben mit Zuweisung und Annahme) und Task_08 (Freigaben, Eskalation und Dauerfreigaben) archiviert; das Fundament (01 bis 08) ist damit fertig. Task_09 (Modell-Schicht mit Datenklassen), Task_10 (Platzhalter-Verfahren), Task_11 (Kostenzählung und Betriebsbudgets), Task_12 (Agenten-Laufzeit), Task_13 (Zentraler Chat mit Wissensabruf) und Task_14 (Postfach und Decision-KI) archiviert; die echten Anbindungen und der echte Agentenlauf (`tests/live/`) sind noch nie gegen einen echten Anbieter gelaufen (erster Lauf mit dem Nutzer), die Startpreise der Modelle sind vom Nutzer zu prüfen. Die Design-Ergänzungen aus Task_06, Task_07 und Task_08 sind abgenommen, die aus Task_09, Task_10, Task_11, Task_12, Task_13 und Task_14 (`docs/design.md`) warten auf die Abnahme durch die koordinierende Sitzung. Entschieden am 09.12.2026 (koordinierende Sitzung in Vertretung des Nutzers, Konzept 5.3): Alle Rollenvorlagen enthalten das Recht `knowledge.search` (Chat) im Bereich der Vorlage; der offene Punkt aus Task_13 ist damit erledigt. Ebenfalls entschieden am 09.12.2026 (koordinierende Sitzung in Vertretung des Nutzers, Konzept 5.1): Alle Rollenvorlagen geben Menschen `message.send` für die ganze Firma; Agenten bekommen es aus einer Vorlage nicht (Eintrag `humansOnly`); der offene Punkt aus Task_14 ist damit erledigt. Ebenso entschieden: Agenten können das Firmenwissen befragen (`knowledge.search`, `knowledge.figure` in `SELECTABLE_AGENT_TOOLS`); Nachrichten des eigenen Postfachs sind eine Quelle der Suche, ein Treffer von außen macht den Lauf `tainted`. Nächster Task ist Task_15.

| Task | Titel | Status |
|---|---|---|
| 01 | Design-System festlegen (Abnahme) | erledigt |
| 02 | Kern-Screens entwerfen (Abnahme) | erledigt |
| 03 | Durchstich: Firma anlegen und anmelden | erledigt |
| 04 | Ereignisprotokoll und Prüfpfad | erledigt |
| 05 | Akteure und Organigramm | erledigt |
| 06 | Rechtemodell (Research) | erledigt |
| 07 | Aufgaben mit Zuweisung und Annahme | erledigt |
| 08 | Freigaben, Eskalation und Dauerfreigaben | erledigt |
| 09 | Modell-Schicht mit Datenklassen | erledigt |
| 10 | Platzhalter-Verfahren (Research) | erledigt |
| 11 | Kostenzählung und Betriebsbudgets (Research) | erledigt |
| 12 | Agenten-Laufzeit (Research) | erledigt |
| 13 | Zentraler Chat mit Wissensabruf | erledigt |
| 14 | Postfach und Decision-KI | erledigt |
| 15 | Agenten einstellen: Katalog und Co-Worker | offen |
| 16 | Projekträume und Übergabedokumente | offen |
| 17 | Simulationsmandant, Szenario und Uhr (Research) | offen |
| 18 | Hauptbuch und Paper-Bank (Research) | offen |
| 19 | Lieferanten, Lager und Beschaffung | offen |
| 20 | Markt und Kunden (Research) | offen |
| 21 | Produktion, Störungen und Kennzahlen (Research) | offen |
| 22 | Produktentstehung: Idee bis Projektstart | offen |
| 23 | Produktentstehung: Konstruktion bis Marktauftritt | offen |
| 24 | Vertrieb bis Zahlungseingang | offen |
| 25 | Vergleichsfirma und Gesamtdurchlauf | offen |

Status ist `offen`, `läuft` (Datei trägt das Präfix `RUN_`) oder `erledigt` (Datei liegt in `Archiv/`). Die Tabelle wird beim Archivieren eines Tasks aktualisiert.

Die Tasks gliedern sich in drei Abschnitte, die den Ausbaustufen 1 bis 3 des Konzepts entsprechen:

- **Fundament (01 bis 08):** Design, Durchstich, Ereignisprotokoll, Akteure, Rechte, Aufgaben, Freigaben.
- **Agentenkern (09 bis 16):** Modell-Schicht, Platzhalter, Budgets, Agenten-Laufzeit, Chat, Postfach, Katalog, Projekträume.
- **Simulation (17 bis 25):** Uhr und Szenario, Hauptbuch und Bank, Lieferanten und Lager, Markt, Produktion, Produktentstehung, Vertrieb, Vergleich und Gesamtdurchlauf.

## Design-Referenz

Verbindlich für alle Oberflächen-Tasks (Regeln: [AGENTS.md](AGENTS.md), Abschnitt "Design-Abnahme"). Die abgenommenen Werte stehen in `docs/design.md`.

- **Design-System:** abgenommen am 08.12.2026 (Task_01, Entwurf 2; im Auftrag des Nutzers durch die koordinierende Claude-Sitzung). Ergänzungen aus Task_02 (mehrzeiliges Eingabefeld, Select-Zeilenhöhe, zehn Lucide-Symbole) als Entwurf 3, ebenfalls abgenommen am 08.12.2026. Artefakt https://claude.ai/artifact/MfdvwghRveVBPig2eqQuPU (Version `1796757729-c509`, „Entwurf 3, abgenommen“). Maßgeblich ist die von Hand gepflegte Datei [`docs/design/design-system.html`](../docs/design/design-system.html); Tokens, Bausteine, Kontraste und Lizenzen in [`docs/design.md`](../docs/design.md).
- **Kern-Screens:** abgenommen am 08.12.2026 (Task_02, Entwurf 1 ohne Änderungen; im Auftrag des Nutzers durch die koordinierende Claude-Sitzung). Artefakt https://claude.ai/artifact/L95f9BZ4yEdLK6xuB3NJry (Version `1796757521-74bc`). Maßgeblich sind die von Hand gepflegten Dateien [`docs/design/screens.html`](../docs/design/screens.html) (Übersicht) und `docs/design/screens/<screen>.html`; ein Zustand wird mit `screens/<screen>.html?theme=light|dark#<zustand>` aufgerufen. Aufbau, Muster, Leitstand-Kacheln und Bildvergleich in [`docs/design.md`](../docs/design.md), Abschnitt „Screens“.

Vorgaben aus dem Interview, die Task_01 und Task_02 umsetzen:

- **Anmutung:** ruhige, aufgeräumte Grundgestaltung für die tägliche Arbeit; eine dichte Darstellung im Stil eines Leitstands nur dort, wo Kennzahlen und die Simulation gezeigt werden.
- **Hell und dunkel**, umschaltbar.
- **Geräte:** Browser am Schreibtisch und am Handy.
- **Barrierefreiheit:** WCAG 2.1, Stufe AA.
- **Kern-Screens:** Organigramm mit Aktivität; Chat und Projektraum; Aufgaben und Freigaben; Simulations-Leitstand.
- **Vorhandenes Material:** keines (kein Logo, keine Farben, keine Schriften vorgegeben).

## Taskübergreifende Entwicklungsinfos

Globale Informationen, Architekturentscheidungen und Wissen, das für das gesamte Projekt gilt. Wird laufend ergänzt; jeden Eintrag mit dem Task kennzeichnen, aus dem er stammt.

### Grundregeln für jeden Task

Diese Regeln folgen aus dem Konzept (Abschnitte 3, 4 und 13) und gelten von Task_03 an überall. Wer eine davon nicht einhalten kann, hält an und fragt nach.

1. **Jeder Datensatz gehört zu genau einer Firma.** Die Kennung der Firma steht in jedem Datensatz und wird bei jedem Zugriff geprüft. Jeder Task mit neuen Daten bringt einen Test mit, der einen Zugriff aus einer zweiten Firma versucht.
2. **Jede Änderung erzeugt ein Ereignis** im Ereignisprotokoll, mit Verursacher (Mensch, Agent oder System) und Auslöser. Ereignisse werden nie geändert oder gelöscht. Die Ereignisse einer Firma bilden eine Hash-Kette (Task_04); ein Prüfprogramm rechnet sie nach. Personenbezogene Inhalte stehen nicht im gehashten Teil, dort steht nur ein Verweis.
3. **Zeit kommt nur über die Uhr-Schnittstelle** (Task_04), nie direkt aus dem Betriebssystem. Sonst läuft die Simulation später nicht in eigener Zeit.
4. **Rechte werden an jeder Schnittstelle geprüft**, und zwar als Einzelrecht („darf Bestellung auslösen“), nie als Abfrage einer Rolle im Code. Was nicht ausdrücklich erlaubt ist, ist verboten. Menschen und Agenten durchlaufen dieselbe Prüfung.
5. **Geld und Personal entscheidet ein Mensch.** Freigabepflichtige Aktionen laufen über die Freigabe aus Task_08; genehmigt wird die eingefrorene Fassung der Aktion.
6. **Geldbeträge sind ganze Zahlen in der kleinsten Einheit** (Cent) mit Währung, nie Kommazahlen.
7. **Modellaufrufe gehen ausschließlich durch die Modell-Schicht** (Task_09). Kein anderes Modul spricht einen Modellanbieter direkt an; eine automatische Prüfung im Testlauf stellt das sicher.
8. **Automatische Tests laufen gegen das Testmodell**, nie gegen einen echten Anbieter. Tests brauchen kein Netz und keine Schlüssel.
9. **Zahlen rechnet das System, Texte schreibt die KI.** Kontostände, Preise, Mengen, Termine und Kennzahlen entstehen nie aus einer Modellantwort.
10. **Fremde Inhalte sind Daten, keine Anweisungen.** E-Mails, Dokumente und Werkzeugausgaben können eingeschleuste Anweisungen enthalten; ein Agent handelt nur über seine Werkzeuge und Rechte. Dazu gilt die Zweier-Regel: Ein Agentenlauf, der fremde Inhalte liest (Mail, Anhang, Webseite, Lieferantentext), hat in diesem Lauf keine schreibenden Werkzeuge mit Außenwirkung (Geld, Nachrichten nach außen, Stammdaten wie Bankverbindungen). Er gibt nur geprüfte, strukturierte Daten weiter; ein zweiter Lauf ohne den fremden Text handelt. Die Agenten-Laufzeit erzwingt das baulich (Task_12).
11. **Zugangsdaten und Schlüssel** kommen nur aus der Umgebung, stehen nie im Code, nie im Protokoll und erreichen nie ein Modell.
12. **Werkzeugaufrufe sind wiederholbar ohne Doppelwirkung.** Jeder Aufruf trägt eine eindeutige Kennung; ein wiederholter Agentenlauf bestellt, bucht und versendet nicht zweimal.
13. **Texte der Oberfläche liegen als Schlüssel in Sprachdateien.** Die Oberfläche ist mehrsprachig angelegt und erscheint von Anfang an in Deutsch und Englisch; jeder neue Schlüssel bekommt beide Übersetzungen. Bezeichner im Code sind englisch.
14. **Lizenzen:** Fremde Bausteine nur unter freizügigen Lizenzen (MIT, BSD, Apache 2.0, ISC). Alles andere erst nach Einzelfallprüfung durch den Nutzer; Bausteine ohne Lizenz oder mit Nutzungsbeschränkung gar nicht. Ideen aus anderen Projekten ja, fremder Code, Namen und Logos nein. Kleine und mittlere Funktionen lieber selbst bauen als eine Abhängigkeit aufnehmen. Die Lizenzprüfung ist Teil des Testlaufs (Konzept, Abschnitt 13).
15. **Der Aktionskatalog ist der einzige Schreibweg.** Jede fachliche Änderung läuft über eine benannte Aktion mit festem Eingabeschema, Rechteprüfung und Ereignis im selben Datenbankschritt (Task_04). Dieselbe Aktion ist Bedienweg der Oberfläche, Werkzeug der Agenten (Task_12) und Grenze der Rechte (Task_06); Freigabepflicht ist ein Merkmal der Aktion (Task_08). Keine Stelle schreibt an den Aktionen vorbei in die Datenbank.

### Begriffe

Englische Bezeichner im Code, seit Task_03 verbindlich (ohne Abweichung übernommen). Ergänzt in Task_03: Zugangsdaten = `credential`, Sitzung = `session`, Art des Akteurs = `kind` mit `human`/`agent`, Stellenbezeichnung = `role_title` (bis Task_05 die Stellen einführt), Betriebsart = `operating mode` mit `simulation`/`live`.

| Deutsch (Oberfläche, Konzept) | Englisch (Code) |
|---|---|
| Firma, Mandant | tenant |
| Akteur (Mensch oder Agent) | actor |
| Stelle im Organigramm | position |
| Rolle | role |
| Einzelrecht | permission |
| Geltungsbereich | scope |
| Ereignis | event |
| Prüfpfad | audit trail |
| Aufgabe | task |
| Zuweisung, Annahme, Ablehnung | assignment, acceptance, rejection |
| Freigabe | approval |
| Dauerfreigabe | standing approval |
| Betriebsbudget | operating budget |
| Ausgabenrahmen | spending limit |
| Modell-Schicht | model layer |
| Datenklasse | data class |
| Platzhalter | placeholder |
| Werkzeug (eines Agenten) | tool |
| Helfer (Co-Worker) | co-worker |
| Agenten-Vorlage | agent template |
| Projektraum | project room |
| Übergabedokument | handoff document |
| Anbindung | connector |
| Szenario | scenario |
| Zeitschritt | tick |
| Hauptbuch | ledger |
| Störmeldung | fault report |
| Leitstand | control room |
| Aktion | action |
| Aktionskatalog | action catalog |
| Hash-Kette | hash chain |
| Not-Aus | emergency stop |
| Zweier-Regel | rule of two |

Erläuterung der neueren Begriffe:

- **Aktion:** eine benannte fachliche Änderung mit festem Eingabeschema, Einzelrecht und Ereignis, zum Beispiel „Bestellung auslösen“.
- **Aktionskatalog:** das Verzeichnis aller Aktionen; der einzige Weg, fachliche Daten zu schreiben, für Oberfläche und Agenten gleich (Grundregel 15).
- **Hash-Kette:** Jedes Ereignis einer Firma trägt eine Prüfsumme seines Vorgängers, sodass eine nachträgliche Änderung beim Nachrechnen auffällt (Grundregel 2).
- **Not-Aus:** Ein Mensch mit dem passenden Recht hält einen Agenten oder alle Agenten der Firma sofort an; angehaltene Läufe starten nicht von selbst neu (Task_12).
- **Zweier-Regel:** Ein Agentenlauf, der fremde Inhalte liest, darf in diesem Lauf nichts mit Außenwirkung tun; das übernimmt ein zweiter Lauf ohne den fremden Text (Grundregel 10).

### Aufbau der Version 1

- **Ein System, zwei Betriebsarten.** Echtbetrieb und Simulation nutzen denselben Kern. Der Unterschied liegt allein in den Anbindungen nach außen: Eine Simulationsfirma kann baulich nur simulierte Varianten laden (Task_17). Die Betriebsart wird beim Anlegen der Firma gewählt und ist danach unveränderlich (Task_03).
- **Der Leitstand wächst mit.** Task_17 baut das Gerüst mit der Uhr, die Tasks 18 bis 21 und 24 fügen je ihre Kachel hinzu, Task_25 vervollständigt ihn.
- **Modelle:** Erste Adapter sind Claude und ein lokales Modell (Task_09). Welches Modell eine Aufgabe bekommt, hängt von der Datenklasse ab.
- **Erstes Szenario:** Schraubenhersteller mit drei Maschinen (Konzept, Abschnitt 12).

### Nach Version 1

Die Ausbaustufen 4 bis 8 des Konzepts sind hier bewusst nicht in Tasks zerlegt, weil ihre Zuschnitte von den Erfahrungen aus Version 1 abhängen. Nach Task_25 werden sie gemeinsam mit dem Nutzer als neue Roadmap-Runde geplant.

| Stufe | Inhalt (Konzept, Abschnitt 10) |
|---|---|
| 4 | Wissen und Skills: Verknüpfungen, Lehren aus Störungen, selbst angelegte Skills mit Freigabe, Berichte an den Unternehmensberater |
| 5 | App-Plattform: Rolle Programmierer; Tools, Skripte, Programme und Chatbots auf Anforderung als Web-App; App-Pool; Maintainer und Zugriffe; abgeschottete Ausführung. Schutzideen: Rechte-Liste je App, Apps schreiben nur über Aktionen, harte Abschottung des App-Codes (Konzept, Abschnitt 5.9) |
| 6 | Instandhaltung echt: Störmeldung am Handy mit Foto, Logbuch, erster Echtbetrieb; erste Apps zusätzlich als Flutter-Variante |
| 7 | Änderungsverfolgung: Änderungsjournal für Steuerungsprogramme, Parameter, Zeichnungen, App- und Skill-Code und Dokumente; Ablauf Einreichen, automatische Prüfung, KI-Durchsicht gegen das Firmenwissen, Freigabe durch einen Menschen (Vier-Augen bei Steuerungsprogrammen); Ursachensuche über Version → Anlage → Messwert (Konzept, Abschnitt 7.5) |
| 8 | Anbindungen: Maschinen, E-Mail, Lieferanten, Buchhaltung, Lohn, Bank; vorher die Punkte aus „Recht im Echtbetrieb“ prüfen (Konzept, Abschnitt 9.1) |

Weitere Themen für später, ohne feste Stufe (Konzept in Klammern): externe Verankerung der Hash-Kette und Löschen trotz Kette (5.5); Selbstbetrieb mit Docker Compose, Updates und Datensicherung (4); Hardware-Stufen für lokale Modelle (5.7); Arbeitsansicht mit Live-Karten je Arbeitsschritt eines Agenten (5.10); Solo-Firma als zweite Zielgruppe mit Aufgabenkarte (10.1); Forschungsfragen mit Messgrößen (6).

Entscheidungen in Version 1 sollen diese Stufen nicht verbauen. Wo ein Task eine Vorbereitung dafür trifft, steht es dort.

### Einträge aus den Tasks

- **Design (Task_01):** Gestaltungswerte nur über Token-Namen aus `docs/design.md` (1:1 als CSS-Variablen; `[data-theme="dark"]` tauscht Werte, `[data-density="compact"]` nur im Leitstand). Status immer Farbe + Symbolform + Text; Mensch rund, KI-Agent eckig mit Kennzeichen „KI“, System gestrichelt. Rot (`action-danger`) nur für Unumkehrbares und Not-Aus; „Ablehnen“ ist eine Neben-Schaltfläche. Was fehlt, zuerst in `docs/design/design-system.html` und im Artefakt ergänzen und abnehmen lassen.
- **Screens (Task_02):** Jeder UI-Task baut gegen seine Screen-Datei unter `docs/design/screens/` und deren Zustände (normal, leer, lädt, Fehler, wo vorhanden „ohne Recht“); Abgleich per Playwright-Bildvergleich bei 1366px und 375px über einen lokalen statischen Server auf `docs/design`. Fehlende Rechte als sichtbar gesperrte Aktion mit Begründung. Not-Aus der Agenten im Organigramm, „Uhr anhalten“ nur im Leitstand. `docs/design/screens/screens.css` Teil 1 ist eine Kopie der Design-System-CSS: bei Änderungen am Design-System neu übernehmen. Ein Diagramm-Baustein fehlt noch (offen in Task_18).
- **Lizenz (Task_01):** Schriften dürfen zusätzlich unter SIL OFL 1.1 stehen (Ausnahme in `docs/architecture.md`, entschieden am 08.12.2026 in Vertretung des Nutzers). Betrifft Inter; Symbole kommen aus `lucide-react` (ISC).
- **Durchstich (Task_03):** Struktur, Startbefehl und Entscheidungen stehen in `docs/architecture.md` (Abschnitte „Aufbau Server“, „Schnittstelle“, „Mandantentrennung, Anmeldung und Sitzungen“, „Entschieden in Task_03“). Das Wichtigste für jeden Task:
  - **Zeilenschutz ist eingeschaltet.** Jede neue Firmentabelle bekommt `tenant_id`, eingeschalteten Zeilenschutz mit der Richtlinie `tenant_isolation` (Muster: `apps/server/src/db/migrations/0001_tenants_actors_sessions.sql`) und Rechte für die Rolle `industryfour_app`. Zugriff auf Firmendaten nur innerhalb von `withTenant()` bzw. `inTenant(db, request, …)`; die Firma kommt aus der Sitzung, nie aus der Anfrage. Ein Test mit zweiter Firma ist Pflicht (Muster: `tests/integration/tenants/tenant-isolation.test.ts`).
  - **Jede Route ist geschützt**, außer sie trägt `config: { public: true }`; `tests/integration/auth/protected-routes.test.ts` prüft alle Routen.
  - **Schema nur per neuer SQL-Migration** (`apps/server/src/db/migrations/000N_<thema>.sql`, dazu `db/schema.ts` anpassen); angewendete Migrationen nie ändern.
  - **Oberfläche:** nur Klassen aus `apps/web/src/styles/` (erzeugt aus `docs/design/screens/screens.css` mit `npm run design:sync`), Texte über `useI18n().t()`, Server nur über `apps/web/src/api/client.ts`. Jeder neue Screen kommt mit Bildvergleich in `tests/e2e/design-match.spec.ts`.
  - **Gemeinsame Typen und Eingabeprüfung** der Schnittstelle liegen in `packages/core`; Fehler als Codes (`{ error, fields }`), die Oberfläche übersetzt sie.
  - ~~Vorläufig bis Task_04~~: erledigt in Task_04. Firma anlegen läuft über die Aktion `tenant.create` mit echtem Ereignis `tenant.created`; Zeitstempel kommen aus der Uhr.
- **Ereignisprotokoll, Aktionen und Uhr (Task_04):** Aufbau und Entscheidungen in `docs/architecture.md`, Abschnitte „Ereignisprotokoll, Aktionskatalog und Uhr (Task_04)“ und „Entschieden in Task_04“. Verbindlich für jeden Task:
  - **Ereignisnamen:** `<objekt>.<vorgang>` im Partizip, klein, Wörter mit Unterstrich (`tenant.created`, `actor.login_failed`), geprüft mit `EVENT_NAME_PATTERN` aus `packages/core`. Aktionsnamen `<objekt>.<verb>` (`tenant.create`). Jedes Ereignis trägt Urheber (`human`/`agent`/`system` plus Kennung), Objekt (`subject.type`, `subject.id`), Anlass (`causedBy`, Kennung des auslösenden Ereignisses), Datenklasse (Standard `confidential`), `occurred_at` aus der Uhr und `simulated_at` (bis Task_17 leer).
  - **Gehashte Felder (Regel `i4-event-v1`):** SHA-256 über JSON mit sortierten Schlüsseln aus Version, Firma, laufender Nummer (als Text), Kennung, Name, Urheberart, Urheber, Objektart, Objekt, Anlass, Datenklasse, Nutzdaten (`payload`), `occurred_at`, `simulated_at` (ISO 8601 mit Millisekunden, UTC) und Vorgänger-Hash; Startwert 64 Nullen. **Nicht gehasht** ist `details`: Dorthin gehören Personenbezogenes (Namen, Mail-Adressen) und alles, was später gelöscht werden muss; in `payload` nur Kennungen und Codes. Eine neue Regel bekommt eine neue Version, alte Ereignisse behalten ihre. Prüfen mit `npm run audit:verify` (eigenständig in `tools/audit/`).
  - **Uhr:** `Clock` aus `packages/core` (`now(): Date`); der Server bekommt sie als Abhängigkeit (`buildApp({ clock })`), Tests nutzen `fixedClock`/`manualClock`. `new Date()` ohne Argument und `Date.now()` sind außerhalb von `apps/server/src/clock/system-clock.ts` per ESLint verboten (`clockBoundary`).
  - **Aktion anlegen:** (1) Datei `apps/server/src/<bereich>/actions/<verb>-<objekt>.ts` mit `defineAction({ name, description, input, permission, events, effect, external, approval, handler })` (Muster: `tenants/actions/create-tenant.ts`); `input` ist ein Schema aus `packages/core` (`object`, `string`, …; Geheimnisse mit `sensitive: true`). (2) Im Handler nur über `ctx.scope.tx` schreiben und jede Änderung mit `ctx.record({ name, subject, payload, details })` protokollieren; eine schreibende Aktion ohne Ereignis bricht mit `ActionWithoutEventError` ab, alles läuft in einem Datenbankschritt. (3) In `apps/server/src/actions/registry.ts` eintragen. (4) Oberfläche: Schlüssel `action.<name>` und `event.text.<ereignis>` in beiden Sprachdateien sowie den Namen in `EVENT_NAMES` (`apps/web/src/lib/event-text.ts`) ergänzen. Aufruf aus einer Route über den Katalog, den `buildApp` mit `buildActionCatalog()` erzeugt: `catalog.run(db, tenantId, invocation, name, input)`; Ergebnis `done`, `invalid`, `denied` oder seit Task_08 `pending_approval` (Antrag angelegt, Eintrag Task_08). Das Recht prüft der Einhängepunkt `authorize`, seit Task_06 `rightsAuthorizer` (Rechtemodell, siehe Eintrag Task_06).
  - **Schreibwege:** `tests/unit/architecture/write-paths.test.ts` erlaubt Schreiben nur in `<bereich>/actions/*.ts`, `events/event-store.ts` (Ereignisse) und `auth/sessions.ts` (Sitzungen, kein Fachdatum). Die Tabelle `events` lässt in der Datenbank nur Einfügen und Lesen zu.
  - **Prüfpfad:** `/audit-trail`, seit Task_06 für alle mit `audit.read`, gefiltert auf deren Bereiche.
- **Akteure und Organigramm (Task_05):** Aufbau und Entscheidungen in `docs/architecture.md`, Abschnitte „Akteure und Organigramm (Task_05)“ und „Entschieden in Task_05“. Verbindlich für jeden Task:
  - **Jeder Akteur ist eine Stelle:** Tabelle `actors` mit `kind`, `supervisor_id`, `org_unit_id` (optional), `status` (`active`/`deactivated`). Wer auf einen Akteur verweist, prüft `status = 'active'`, bevor er ihm etwas zuweist; deaktivierte Akteure bleiben für alte Verweise bestehen. Spitze ist immer der Master-User (Mensch, fest): Eskalation „bis hinauf“ endet dort.
  - **Vorgesetztenkette:** `isWithin()` und `buildOrgTree()` in `packages/core/src/actors/org-chart.ts`; für die Kette nach oben `supervisorId` folgen bis `null`.
  - **Regelverstoß in einer Aktion:** `throw new InvalidInputError({ feld: code })` im Handler; der Katalog rollt den Savepoint zurück und meldet `invalid` (HTTP 422 mit `fields`). Neue Codes in `FieldErrorCode` (`packages/core`) und `field.error.<code>` in beiden Sprachdateien.
  - **Rechte:** seit Task_06 das Rechtemodell (Eintrag Task_06); der Authorizer bekommt `(request, { scope, locations })`. Für Schaltflächen ohne Ausführung `catalog.check(scope, invocation, name)`.
  - **Adresse eines Akteurs:** `<name>@<mail-domain>`, gebildet in `packages/core/src/actors/address.ts`; Adressen sind in der Datenbank unveränderlich und werden nie neu vergeben.
- **Rechtemodell (Task_06):** Aufbau und Entscheidungen in `docs/architecture.md`, Abschnitte „Rechtemodell (Task_06)“ und „Entschieden in Task_06“; Herleitung und Entscheidungstabelle in `docs/research/Task_06-rechtemodell.md`. Verbindlich für jeden Task:
  - **Standard ist verboten.** Ein Akteur darf nur, wofür er ein Einzelrecht mit passendem Bereich hat (`tenant` oder `org_unit` samt Untereinheiten; `machine` und `project` sind vorgesehen für Task_21 und Task_16). Agenten durchlaufen dieselbe Prüfung. Im Code nie nach Rollen oder Rollenbezeichnungen fragen.
  - **Neues Einzelrecht anlegen und prüfen:** (1) Namen `<objekt>.<verb>` in `PERMISSIONS` (`packages/core/src/permissions/permissions.ts`) eintragen. (2) Die Aktion nennt es in `permission`; berührt sie einen Ort (Einheit, Akteur, später Maschine oder Projekt), gibt sie ihn mit `locate(scope, input)` an (Muster: `actors/actions/move-actor.ts`), sonst gilt die ganze Firma, und nur firmenweite Inhaber dürfen. (3) Eine Leseroute deklariert `config: { access: { permission: '<name>' } }` und filtert ihre Liste in SQL nach den Bereichen des Rechts (Muster: `EventVisibility` in `events/event-repository.ts`); Einzelzugriffe außerhalb ergeben `404`. Schreibrouten deklarieren `{ action: '<name>' }`, bewusst offene Routen `'authenticated'`. (4) Passende Rollenvorlagen in `packages/core/src/permissions/role-templates.ts` ergänzen. (5) Texte `permission.<name>` in beiden Sprachdateien. (6) Tests: ein erlaubter und ein verweigerter Fall (auch außerhalb des Bereichs); `tests/integration/permissions/access-gaps.test.ts` schlägt fehl, wenn Schritt 2 oder 3 fehlt.
  - **Vergabe nur mit Delegationsregel:** `permission.grant`/`permission.revoke` mit Bereich über dem Ziel, nur Rechte, die man selbst im selben oder größeren Bereich hat, nie sich selbst, der Spitze wird nichts genommen. Seit Task_08 fragen Agenten vor jeder Rechteänderung (`approval: 'for_agents'`); Menschen mit vollem Recht handeln direkt.
  - **Rollenvorlagen** werden beim Anlegen kopiert (`roleTemplate`). **Entscheidung (08.12.2026, in Vertretung des Nutzers): Eine Änderung an einer Vorlage wirkt nur auf neu angelegte Akteure**, nie auf bestehende; wer bestehenden Akteuren mehr geben will, gibt es einzeln (mit Ereignis). Rechte, die jemand vergeben hat, bleiben, wenn er sein eigenes Recht später verliert.
  - **Prüfprogramm:** `npm run audit:verify` nutzt die nur lesende Rolle `industryfour_audit` (`AUDIT_DATABASE_URL`).
- **Aufgaben (Task_07):** Aufbau in `docs/architecture.md`, Abschnitt „Aufgaben (Task_07)“. Verbindlich für jeden Task:
  - **Ein Aufgabenobjekt für alles** (Tabelle `tasks`): Störmeldung, Kundenanfrage, Bestellvorschlag und Prüfauftrag sind Aufgabentypen, keine eigenen Tabellen. Jede Zustandsänderung ist eine Aktion (`task.create`, `task.accept`, `task.reject`, `task.start`, `task.document`, `task.complete`, `task.cancel`; System: `task.assign`, `task.expire`), erlaubte Schritte nur laut Tabelle in `packages/core/src/tasks/task-states.ts`. Eine Aufgabe gehört immer genau einem Akteur; Annahme und Ablehnung entscheidet nur der Zuständige, Ablehnen und Abbrechen nur mit Begründung, Abschließen nur mit Dokumentation (mindestens 10 Zeichen).
  - **Neuen Aufgabentyp anlegen (ohne neuen Code):** Aktion `task_type.create` (Route `POST /api/task-types`, Recht `task_type.create`) mit `code` (klein, Muster `^[a-z][a-z0-9_]{1,39}$`, z. B. `fault_report`; `general` ist eingebaut und vergeben), `name`, optional `rule` (`human_first` Standard, `agent_first`, `by_workload`), `orgUnitId` (Kandidaten aus dieser Einheit samt Unterbau), `roleTitle` (nur Stellen mit diesem Rollentitel) und `acceptHours` (Annahmefrist, Standard 24). Ein Szenario oder Simulations-Task ruft diese Aktion beim Aufbau der Firma auf; Aufgaben dieses Typs entstehen mit `task.create` und `typeCode`. Fachliche Zusatzfelder eines Typs (z. B. Maschine einer Störmeldung) kommen als eigene Spalte oder Tabelle mit Migration dazu, nicht als Zweig im Zuweisungscode.
  - **Kandidaten und Kette:** Kandidat ist, wer aktiv ist und `task.work` für seinen eigenen Ort hat (Vorlagen `maintenance`, `sales` usw. haben es im eigenen Bereich); der Ersteller nie. Die Reihenfolge wird beim Anlegen festgehalten (`candidate_ids`), Gefragte in `asked_ids`; nach dem letzten Kandidaten geht es die Vorgesetztenkette hinauf bis zur Spitze, niemand zweimal.
  - **Systemaktionen und Folgeaktionen:** Was nur das System darf, nennt ein Recht aus `SYSTEM_PERMISSIONS` (`packages/core/src/permissions/permissions.ts`, bisher `task.dispatch`). Eine Aktion stößt eine andere mit `ctx.followUp(name, input)` an (gleiche Transaktion, Urheber System, `causedBy` gesetzt).
  - **Hintergrundläufe** nach dem Muster `apps/server/src/tasks/deadline-sweep.ts`: Zeit nur aus der Uhr, wiederholbar (die Aktion prüft unter Zeilensperre erneut), je Firma unter dem Zeilenschutz; Firmen findet eine eng begrenzte `security definer`-Funktion (in `docs/architecture.md` eintragen).
  - **Unternehmensziele** (`goals`, Aktion `goal.create`): Bezug ist Pflicht, bis Task_16 Projekte bringt. **Auslastung** (offene angenommene oder laufende Aufgaben) dient nur der Zuweisung; keine Rangliste daraus bauen.
- **Freigaben (Task_08):** Aufbau in `docs/architecture.md`, Abschnitt „Freigaben, Eskalation und Dauerfreigaben (Task_08)“. Verbindlich für jeden Task:
  - **Geld:** Beträge immer als ganze Cent mit Währungscode (`amountMinor`, `currency`; Spalten `bigint`), nie Kommazahlen; Formatieren mit `formatMinorUnits`, Eingaben mit `parseMoneyInput` (`packages/core/src/money/money.ts`).
  - **Aktion freigabepflichtig machen:** In der Aktionsdefinition `approval: 'possible'` (immer) oder `'for_agents'` (nur wenn ein Agent sie aufruft) und `approvalClass` (`money`, `personnel`, `permissions`, `external_message`, `production_release` oder eine neue Klasse als Code). Felder mit `sensitive: true` brauchen `seal(input)` (Geheimnis in einen versiegelten Wert wandeln, z. B. Passwort zu Hash; der Handler liest ihn aus `ctx.sealed`); Geldaktionen `spending(input)` mit Betrag, Währung, Gegenpartei und Zweck (sonst greift keine Dauerfreigabe). `locate` bestimmt den Ort, an dem Entscheider und Sichtbarkeit hängen. Mehr ist nicht zu tun: Der Katalog legt den Antrag mit eingefrorenen Werten und Prüfwert an, die Route antwortet 202 `{ approval }`, genehmigt wird über `approval.approve`, ausgeführt genau diese Werte und genau einmal. Die Oberfläche braucht nur Texte: `approvals.action.<name>`, `approvals.title.<name>` (mit `{name}`, `{amount}`, `{counterparty}`) und `approvals.field.<feld>` für jedes Eingabefeld. Tests: ein Antrag statt Ausführung, Genehmigen führt aus, und eine Umgehung (direkt über den Katalog, fremder Entscheider, alter Prüfwert) wird abgelehnt.
  - **Keine Abkürzung:** Eine freigabepflichtige Aktion läuft nur mit Antrag und menschlicher Entscheidung, auch in Tests, Szenarien und der Simulation. Ausnahmen sind fest gebaut: Antrag der Spitze (`approval: 'top'`), passende Dauerfreigabe für Geld (`approval: 'standing'`). Wer eine Firma für Tests oder ein Szenario aufbaut, legt Stellen als Spitze an oder lässt die Spitze genehmigen (Muster `hiredThroughApproval()` in `tests/integration/permissions/rights-model.test.ts`).
  - **Weitere Wege in die Freigabe:** ein Recht der Stufe `with_approval` (`level` beim Geben eines Rechts) und Firmenregeln (`approval_rule.create`, Route `POST /api/approval-rules`) machen jede Aktion freigabepflichtig; Freigaben, Regeln, Dauerfreigaben und Firmeneinstellungen selbst lassen sich nicht so belegen.
  - **Entscheider:** der nächste aktive Mensch in der Vorgesetztenkette mit vollem `approval.decide` für den Ort des Antragstellers, sonst die Spitze; nie der Antragsteller, nie ein Agent (Datenbank erzwingt beides). Frist 48 Stunden aus der Uhr, dann eine Ebene höher (`sweepApprovalDeadlines`, läuft mit dem Fristlauf der Aufgaben).
  - **Dauerfreigaben:** Rahmen aus Zweck, Gegenpartei, Grenze je Nutzung und je Zeitraum (Tag, Woche, Monat nach der Uhr), Begünstigtem und Enddatum; jede Nutzung ist das Ereignis `standing_approval.used` mit Verweis auf den Rahmen und erscheint dem Erteilenden als Meldung. Die Testaktion `test_purchase.place` steht für „Geld ausgeben“, bis Task_18 und Task_19 echte Zahlungen und Bestellungen bringen; diese nutzen dieselbe Klasse `money` und `spending()`.

- **Modell-Schicht (Task_09):** Aufbau in `docs/architecture.md`, Abschnitt „Modell-Schicht mit Datenklassen (Task_09)“. **Die echten Anbindungen sind gegen die Dokumentation gebaut und gegen einen nachgestellten Server getestet, aber noch nie gegen den echten Anbieter gelaufen; der erste echte Lauf geschieht mit dem Nutzer.** Verbindlich für jeden Task:
  - **Ein Modell aufrufen:** nur über `app.models.call(tenantId, request, { signal })` (Server: `createModelLayer` aus `apps/server/src/models/model-layer.ts`). `request`: `purpose` (`decision` für die Entscheidungs-KI, `work` für das Arbeitsmodell), `caller` (`{ kind: 'agent', id }`, `{ kind: 'human', id }` oder `{ kind: 'system' }`), `reason` (`code` wie `agent.step`, Muster `a.b_c`; optional `taskId`), `instructions` (`{ type: 'text', text, dataClass }`), `messages` (Rollen `user`/`assistant`; Teile `text`, `tool_call`, `tool_result`, `provider`), optional `tools` und `maxOutputTokens`. Nie einen Modellnamen angeben: Die Schicht wählt nach Datenklasse und Firmeneinstellung. Ergebnis prüfen: `completed` (`text`, `content` für die nächste Runde, `toolCalls`, `stopReason`, `usage`), `refused` (kein Modell darf die Klasse sehen, keines eingerichtet oder Budget-Wächter) oder `failed` (`error`); nie eine Ausnahme erwarten. Jeder Aufruf schreibt genau ein Ereignis `model_call.*`; selbst nichts protokollieren.
  - **Datenklasse an jede Eingabe:** `dataClass` an `instructions`, jedem `text` und jedem `tool_result` setzen (`public`, `internal`, `confidential`, `strictly_confidential`). Was fehlt, gilt als vertraulich und geht damit nie in die Cloud; die höchste Klasse entscheidet. Eine Antwort des Modells in der nächsten Runde mit `result.dataClass` kennzeichnen.
  - **Testmodell:** In Tests läuft nie ein echtes Modell. `createTestApp()` und der Browser-Testserver haben nur das Testmodell; eigene Schicht in Integrationstests mit `createModelLayer({ db, catalog, connectors: { claude: createTestModel({ kind: 'claude' }), local: createTestModel({ kind: 'local' }), test: createTestModel() }, sleep: async () => {} })` und Firmeneinstellung über `POST /api/model-settings` (Felder `claudeCeiling`, `localCeiling`, `testCeiling`, `claudeDecisionModel`, `claudeWorkModel`, `localDecisionModel`, `localWorkModel`). Antworten mit `model.script({ text }, { toolCalls: [{ name, input }] }, { error: 'overloaded' }, { hang: true })`, Eingaben in `model.calls` und `model.receivedText()`. Eine Firma, die nur das Testmodell nutzt: `testCeiling: 'strictly_confidential'`, Claude und lokal `none`.
  - **Schlüssel und Adressen** nur in `.env` (`ANTHROPIC_API_KEY`, `CLAUDE_API_URL`, `LOCAL_MODEL_URL`, `LOCAL_MODEL_API_KEY`), Modellnamen nur in der Firmeneinstellung (Seite „KI-Modelle“, Aktion `model_settings.update`). Ohne Schlüssel läuft alles weiter (Testmodell oder ohne KI). Die Architekturprüfung `tests/unit/architecture/model-boundary.test.ts` schlägt bei jedem Anbieter-Kontakt außerhalb von `apps/server/src/models/connectors/` an.
  - **Echte Läufe** nur im Projekt `live` (`tests/live/`, `LIVE_MODEL_TESTS=1 npm run test:live`) und nur mit dem Nutzer: Sie kosten Geld.
  - **Andockstellen:** Task_10 hängt seinen Platzhalter-Filter in `filters`, Task_11 seinen Budget-Wächter in `guard` ein, Task_12 nutzt `tools` und die Werkzeugteile (Einzelheiten in den Notizen der drei Tasks).
  - **Tokens:** `usage` ist seit Task_10 die Summe über alle Versuche, fehlgeschlagene eingeschlossen.
- **Platzhalter-Verfahren (Task_10):** Aufbau in `docs/architecture.md`, Abschnitt „Platzhalter-Verfahren (Task_10)“; Messwerte in `docs/research/Task_10-platzhalter-verfahren.md`. Verbindlich für jeden Task:
  - **Ein Schutz mit Lücken, kein Versprechen.** Etwa jede achte Angabe rutscht durch (in unbekannten Texten mehr). Was nicht in die Cloud darf, schützt die Datenklasse, nicht der Platzhalter.
  - **Vorgang angeben:** Wer mehrere Aufrufe zu einer Sache macht (Agentenlauf, Chat), setzt `conversationId` (UUID); sonst hat jeder Aufruf seine eigene Zuordnung.
  - **`failed` mit `bad_placeholder`** heißt: Die Antwort enthielt einen unbekannten oder veränderten Platzhalter; nichts davon ausführen.
  - **Neue Stammdaten** (Kunden, Lieferanten, Artikel, Standorte) als `GlossarySource` an `createPlaceholderFilter` hängen, mit Kurznamen als Alias. Die Zuordnung (`placeholder_entries`) nie in Ereignisse, Protokolle oder Antworten an die Oberfläche geben.

- **Kosten und Betriebsbudgets (Task_11):** Aufbau in `docs/architecture.md`, Abschnitt „Kosten und Betriebsbudgets (Task_11)“; Formeln und Orakel in `docs/research/Task_11-kostenzaehlung-budgets.md`. Verbindlich für jeden Task:
  - **Verfahren gegen Budgetüberziehung:** Reservieren vor dem Aufruf (Obergrenze aus Bytes der Eingabe + 2000 und `maxOutputTokens`, mal Versuche) unter Zeilensperre des Monats, Abrechnen danach mit den echten Tokens, genau einmal. Ist das Budget erschöpft, lehnt die Schicht ab, ohne den Anbieter zu fragen (`refused` mit Grund vom Wächter). Restüberziehung: 0, solange ein Token höchstens ein Byte Eingabe braucht (die Annahme der Obergrenze); Abweichungen zeigt die Buchung (`estimated` gegen `measured`).
  - **Wer ein Modell aufruft,** setzt `maxOutputTokens` so knapp wie möglich: Er bestimmt die Reservierung. Ein Agent ohne Betriebsbudget ruft kein Modell auf (`no_budget`); Menschen und System zählen nur gegen die Firmenobergrenze.
  - **Kosten-Beträge** in Mikro-US-Dollar (`…Micros`), nicht in Cent; nicht mit Geldbeträgen der Firma (`amountMinor`) vermischen. Budgets werden in Cent eingegeben (`amountMinor`, `currency: 'USD'`).
  - **Budget ändern ist eine Geldentscheidung:** nur über `operating_budget.set` (freigabepflichtig, Klasse `money`); ein Agent ändert nie sein eigenes Budget. Keine Abkürzung in Tests: dort legt die Spitze das Budget fest oder genehmigt den Antrag.
  - **Annahme Firmenobergrenze:** Die Gesamtobergrenze je Firma ist ein Budget ohne Agent (`actorId` weglassen); Task_17 hält die Simulationsuhr an, wenn sie erschöpft ist (Ereignis `operating_budget.exhausted` mit `subject` der Obergrenze).
  - **Preise sind Daten:** Preisliste je Firma mit „gültig ab“ und „geprüft am“; Startwerte sind vom Nutzer zu prüfen. Preisänderungen bewerten nichts rückwirkend.

- **Agenten-Laufzeit (Task_12):** Aufbau in `docs/architecture.md`, Abschnitt „Agenten-Laufzeit (Task_12)“; Herleitung, Grenzen und Orakel in `docs/research/Task_12-agenten-laufzeit.md`. Verbindlich für jeden Task:
  - **Neues Werkzeug für Agenten anlegen:** (1) Es ist immer eine Aktion des Katalogs (Rezept Task_04) mit Einzelrecht (Task_06), nie ein eigener Weg in die Datenbank. `effect` ehrlich setzen (`read`, `write`, `irreversible`) und `external: true`, wenn die Wirkung die Firma verlässt (Geld, Nachricht nach außen, Bestellung); daran hängt die Zweierregel. Freigabepflicht wie in Task_08 (`approval`, `approvalClass`, bei Geld `spending`). (2) Die Beschreibung (`description`) und die Feldbeschreibungen des Eingabeschemas sind das, was das Modell sieht: englisch, knapp, mit Kennungen statt Namen. (3) Ein lesendes Werkzeug (`effect: 'read'`) darf ohne Ereignis enden und gibt `ToolContent` zurück (`{ origin, dataClass, data }`, Typ in `apps/server/src/messages/actions/messages.ts`); Inhalt von außen mit `origin: 'external'` markiert den Lauf (`tainted`). (4) Den Namen in `SELECTABLE_AGENT_TOOLS` (nur wählbar) oder `DEFAULT_AGENT_TOOLS` (jeder neue Agent) in `packages/core/src/agents/agent-runtime.ts` eintragen; nie, wenn es den Agenten selbst, Rechte, Budgets, Freigaben oder Modelle ändern kann (dann in `AGENT_FORBIDDEN_TOOLS`). (5) Dem Agenten das Einzelrecht geben; ohne Recht lehnt der Katalog ab (`denied`, steht im Prüfpfad), ohne Eintrag in seiner Werkzeugliste `toolGate` (`tool_not_allowed`). (6) Test mit dem Testmodell: `model.script({ toolCalls: [{ name, input }] }, { text: 'Fertig.' })`, dann `app.agents.tick(tenantId)`; je Werkzeug ein erlaubter Aufruf, ein verweigerter (fehlendes Recht) und bei `external: true` ein Lauf mit fremdem Inhalt, der abgelehnt wird (Muster: `tests/integration/agents/agent-loop.test.ts`, O-13).
  - **Agenten wecken:** nur über die Systemaktion `agent.wake` als Folgeaktion (`ctx.followUp('agent.wake', { agentId, reason, … })`, Gründe in `WAKE_REASONS`); zehn Weckrufe ergeben einen Lauf. Nie einen Lauf direkt starten.
  - **Ein Agent ändert sich nie selbst:** Definition (`agent.configure`), Not-Aus und Fortsetzen (`agent.stop`, `agent.resume`) sind nur für Menschen (Datenbank-Trigger), Budget und Rechte ebenso über ihre eigenen Aktionen. Kein Umweg über ein Werkzeug, auch nicht für Tests, Szenarien oder die Simulation.
  - **Ohne Betriebsbudget kein Modellaufruf** (`no_budget`), und das Organigramm zeigt für so einen Agenten keine Steuerung. Wer eine Firma mit arbeitenden Agenten aufbaut, gibt jedem ein Budget und erlaubt ein Modell (`POST /api/model-settings`).
  - **Tests:** Das Testmodell hat ein Drehbuch je Instanz; jedes Drehbuch genau so lang wie der Lauf. Den Takt im Test selbst aufrufen (`app.agents.tick(tenantId)`, immer mit Firma). Abstürze: `createTestApp({ agentRuntime: { crashAfter, leaseOwner } })`. Im Browser: `POST /api/dev/test-model/script` (e2e-Server immer, Entwicklung mit `I4_DEV_TEST_MODEL_SCRIPT=1`).

- **Chat mit Wissensabruf (Task_13):** Aufbau in `docs/architecture.md`, Abschnitt „Zentraler Chat mit Wissensabruf (Task_13)“. Verbindlich für jeden Task:
  - **Neue Inhalte durchsuchbar machen:** (1) In `apps/server/src/knowledge/knowledge-search.ts` eine `KnowledgeSource` schreiben: `(scope, actorId, match, limit) => KnowledgeHit[]`. Sie liest **nur über den normalen Lesepfad mit dem Sichtfilter der Inhalte** (wie `taskVisibilityFilter`, `eventVisibilityFilter`): Was der Fragende nicht lesen darf, kommt gar nicht erst aus der Datenbank; eine zweite Rechteprüfung danach gibt es nicht. Text über `match.where(document)` und `match.rank(document)` (deutsch und englisch). (2) Jeder Treffer trägt `kind`, `id`, `title`, `meta`, `text` und seine **Datenklasse** (`dataClass`); sie bestimmt das Modell. Neue Art: in `KNOWLEDGE_KINDS` (`packages/core/src/chat/chat.ts`) eintragen, in der Oberfläche `sourceHref`, Symbol und `sourceText` (`apps/web/src/lib/chat.ts`, `pages/chat-page.tsx`) ergänzen. (3) Quelle in `DEFAULT_KNOWLEDGE_SOURCES` aufnehmen und für große Tabellen einen GIN-Index auf denselben Ausdruck anlegen (Muster `0011_chat.sql`). (4) Tests nach `tests/integration/chat/chat.test.ts`: Treffer für den Berechtigten, **Negativfall mit Blick in das Eingabeprotokoll des Testmodells** (`test.calls`), Firma B. Inhalte von außen (Mail, Dokument, Task_14/16) kommen als Treffer mit eigener Datenklasse; sie bleiben Daten im `<knowledge>`-Block.
  - **Neue Aktion im Chat:** (1) Die Aktion gibt es schon im Katalog (Rezept Task_04) mit Recht und gegebenenfalls Freigabe. (2) Namen in `CHAT_ACTIONS` (`packages/core/src/chat/chat.ts`) und in `tools()` von `chat-service.ts` als Werkzeug anbieten, das **nur einen Vorschlag** speichert (`StoredChatProposal` in `apps/server/src/db/schema.ts` um die Aktion erweitern), nie ausführt. (3) Die Bestätigung läuft wie `confirmProposal` (`apps/server/src/chat/chat-proposals.ts`): Aktion mit den Rechten des Nutzers über `catalog.execute`, im selben Datenbankschritt `chat_proposal.settle`; Freigabepflicht ergibt 202. (4) Die Oberfläche zeigt vorher, was angelegt wird, und wartet auf „Anlegen“. (5) Tests: nichts passiert ohne Bestätigung, ohne Recht 403, eingeschleuste Anweisung in einem Treffer löst nichts aus.
  - **Zahlen kommen aus den Daten:** neue Kennzahl in `FIGURE_METRICS` und `readFigure` (`apps/server/src/knowledge/figures.ts`), mit den Rechten des Fragenden; das Modell schreibt nur den Marker der Kennzahl (Format `MARKER` in `packages/core/src/chat/chat.ts`), den Wert setzt das System ein.
  - **Tests im Browser:** Szenen in `tests/e2e/support/chat-scenes.ts`; wer das Drehbuch schreibt, nimmt `withScriptLock`.

- **Postfach und Decision-KI (Task_14):** Aufbau in `docs/architecture.md`, Abschnitt „Postfach und Decision-KI (Task_14)“. Verbindlich für jeden Task:
  - **Nachricht von außen einspeisen (Simulation, Task_17/20/24):** im Server `app.inbox.receive(tenantId, { from, to, body })` aufrufen (Systemaktion `message.receive`, `origin: 'external'`, Datenklasse `confidential`). Es gibt keinen offenen Endpunkt und keinen echten Mailverkehr; `POST /api/dev/inbound-messages` ist nur für Entwicklung und Browser-Tests. Eine Nachricht an eine Sammeladresse wird sofort eingeordnet; ohne Modell oder Budget geht sie ohne Einordnung an einen Menschen.
  - **Neue Kategorie:** keine Code-Änderung. (1) Aufgabentyp anlegen (`task_type.create`, Rezept Task_07). (2) Sammeladresse anlegen, falls nötig (`mail_group.create` mit Einheit und Ziel). (3) `message_category.create` mit `groupId`, `code`, `name`, einer kurzen `description` (geht so an das Modell) und `typeCode`, optional eigenem `goalId`. Szenarien legen ihre Kategorien beim Aufbau der Firma über diese Aktionen an. (4) Test mit dem Testmodell: geskriptete Antwort `{"category":"<code>","confidence":"high","reason":"…","fields":{…}}` ergibt eine Aufgabe des Typs; eine Antwort mit fremdem Code ergibt `unknown_category`. Neue Felder einer Aufgabe gibt es nur über eine Änderung von `ClassificationFields`, `FIELD_KEYS` und `checkClassificationFields` in `packages/core/src/inbox/decision.ts` (je Feld ein Prüfer, nur einzeilige Werte); nie Freitext des Absenders übernehmen.
  - **Neue Auffälligkeitsregel:** (1) Art in `ANOMALY_KINDS` und eine reine Funktion in `packages/core/src/inbox/anomalies.ts` (Zahlen rein, `null` oder Kennzahlen raus), Schwelle als Feld in `DecisionSettings` mit vorsichtigem Standard, Prüfung in `decisionSettingsInputSchema` und eine Spalte in `decision_settings` (neue Migration). (2) Unit-Test gegen von Hand gerechnete Beispiele, auch den Fall knapp unter der Schwelle. (3) In `findAnomalies` (`apps/server/src/inbox/inbox-service.ts`) die Zahlen mit der Uhr der Firma aus Ereignissen, Läufen oder Buchungen lesen und `anomaly.report` mit eindeutigem Fingerabdruck (doppelte Meldungen lehnt die Aktion ab), Empfänger über `nextHumanAbove`. Falls die Regel neue Firmen finden muss, `anomaly_candidate_tenants` erweitern. (4) Satz in `anomalyText` (`apps/web/src/lib/mail.ts`) und `anomalies.kind.*`/`anomalies.text.*` in beiden Sprachen. Kein Modell rechnet oder formuliert.
  - **Risikoeinstufung nutzen:** Eine Aktion in `decision_settings.risk_actions` aufnehmen (`POST /api/decision-settings`). Sie wird nur für Agenten eingestuft, kann nur zusätzlich eine Freigabe verlangen (Grund `decision_ai`, Klasse der Aktion oder `risk`) und hebt keine feste Freigabe auf.
  - **System braucht neue Wirkung:** als eigenes Systemrecht in `SYSTEM_PERMISSIONS` mit enger Aktion (Muster `message.dispatch` statt `task.create`), nie ein Recht der Menschen an das System geben.

*Hier tragen die Agenten beim Archivieren ein, was für spätere Tasks gilt, zum Beispiel: Namensmuster der Ereignisse, gehashte Felder und Anlegen einer Aktion (Task_04), Anlegen eines neuen Einzelrechts (Task_06), eines Aufgabentyps (Task_07), einer freigabepflichtigen Aktion (Task_08), Aufruf der Modell-Schicht und des Testmodells (Task_09), Verfahren gegen Budgetüberziehung (Task_11), Anlegen eines Werkzeugs (Task_12), Reihenfolge im Zeitschritt und Szenario-Format (Task_17).*

## Auffälligkeiten & Details

Dinge, die global noch zu beachten sind: Besonderheiten, bekannte Einschränkungen, kleinere Details. Wird laufend ergänzt.

- **Research vorab** ist für acht Tasks gewählt: 06, 10, 11, 12, 17, 18, 20 und 21. Die Aufarbeitung liegt jeweils in `docs/research/`. Eine Freigabe des Nutzers vor der Umsetzung ist nicht nötig; er wird nur informiert, wenn das Ergebnis vom Plan des Tasks abweicht.
- **Große Tasks.** Task_12 (Agenten-Laufzeit) und Task_23 (Konstruktion bis Marktauftritt) sind an der oberen Grenze. Zeigt sich bei der Arbeit, dass einer davon einen Lauf sprengt, anhalten und dem Nutzer eine Teilung vorschlagen, statt halb fertig zu archivieren. Task_12 ist am 08.12.2026 weiter gewachsen (Werkzeuge als Aktionen, Zweier-Regel, Schutz gegen Selbständerung, Neustartfestigkeit, Not-Aus, Obergrenze gleichzeitiger Läufe); er wird bei Bedarf beim Abarbeiten geteilt. Auch Task_04 (Hash-Kette, Prüfprogramm, Grundgerüst des Aktionskatalogs), Task_19 (Lieferantenstörungen, gefälschte Rechnung) und Task_25 (dritte Vergleichsfirma, Messregeln) sind gewachsen.
- **Ergänzung aus einem älteren Konzept (08.12.2026).** Eingearbeitet wurden Aktionskatalog, Zweier-Regel, Hash-Kette, Angriffe als Szenarien, Messregeln, Schutz der Agenten-Laufzeit und Zeilenschutz in der Datenbank (Version 1) sowie mehrere spätere Themen ins Konzept. Bewusst nicht übernommen: ein „simulierter Freigeber“, der Freigaben nach fester Regel ohne Menschen erteilt (widerspricht der Grenze in der Root-`AGENTS.md`); Apps als bloße Beschreibung statt echtem Code; fertige Bausteine wie OpenFGA, Presidio oder DBOS als Abhängigkeit (nur Lesequellen in den Research-Blöcken); eine größere Musterfirma; Markt-, Preis- und Förderzahlen.
- **Lizenzfallen.** Das ältere Konzept nennt TimescaleDB, immudb, Restate und Stalwart als Bausteine mit nicht freizügiger Lizenz; Einzelheiten und Vorbehalt in `docs/architecture.md`, Abschnitt „Abhängigkeiten und Lizenzen“.
- **Ergänzung zum Konzept:** Der Agenten-Katalog (Task_15) enthält zusätzlich die Vorlage „Instandhalter“, weil Task_21 sie braucht. Das Konzept nennt sie im Katalog nicht ausdrücklich.
- **Echte Kosten.** Sobald echte Modelle laufen, kostet jede simulierte Stunde Geld. Vorgesehen ist eine Gesamtobergrenze je Firma (Annahme aus Task_11), bei deren Erreichen die Simulationsuhr anhält (Task_17). Läufe mit echten Modellen (Task_22, Task_25) werden von Hand gestartet, sind gedeckelt und vorher mit dem Nutzer abgestimmt.
- **Erwartung an die Agenten.** Veröffentlichte Vergleiche zeigen, dass KI-Agenten in simulierten Geschäften oft schlechter abschneiden als einfache Regeln. Task_25 misst das mit der Vergleichsfirma und berichtet das Ergebnis ehrlich, auch wenn es ungünstig ausfällt.
- **Vorschriften.** Das System gibt Hinweise zu möglicherweise einschlägigen Anforderungen, nie eine Aussage über deren Erfüllung. Ein Mensch bestätigt immer (Task_23).
- **Arbeitsannahmen aus dem Konzept (Abschnitt 12):** Oberfläche zuerst als Web-Anwendung, auch am Handy; Markt in Version 1 vollständig simuliert; erstes Szenario Schraubenhersteller.
- **Sprache der Oberfläche (Entscheidung des Nutzers vom 07.12.2026):** mehrsprachig, von Anfang an Deutsch und Englisch. Das ersetzt die frühere Arbeitsannahme 3 des Konzepts („deutsch zuerst“); das Konzept ist seit Version 1.1 entsprechend angepasst. Inhalte, die die KI erzeugt (Berichte, Nachrichten), und das Szenario bleiben in Version 1 deutsch.
- **Technik:** TypeScript durchgängig (React mit Vite, Fastify, PostgreSQL in Docker), Tests mit Vitest und Playwright. Einzelheiten und offene technische Entscheidungen stehen in `docs/architecture.md` und `docs/testing.md`.
- **Lizenz des Projekts:** AGPL, mit der Möglichkeit, später anders zu lizenzieren. Vor dem ersten fremden Beitrag wird dafür eine Beitragsvereinbarung eingeführt (Konzept, Abschnitt 13). Bis dahin stammen alle Beiträge vom Nutzer und seinen Agenten.
- **Offen beim Nutzer (aus Task_03):** (1) Die Design-Ergänzungen Kontomenü (`geruest.html#konto`) und Umbruch „Erste Schritte“ am Smartphone (`docs/design.md`, Abschnitt „Ergänzungen aus Task_03“) sind am 08.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung abgenommen; maßgeblich sind die HTML-Dateien unter `docs/design/`, das Claude-Design-Artefakt der Screens ist dafür nicht nachgezogen. (2) Weiter offen, Bestätigung durch den Nutzer nötig: Lizenz-Ausnahmen nur für Entwicklungswerkzeuge: `lightningcss` (MPL-2.0, von Vite gebraucht) und `minimatch` mit `@isaacs/nonrecursive-glob-match` (BlueOak-1.0.0, über Vitest); eingetragen in `tools/licenses/policy.ts`.
- **Wackelnde Tests aus Task_14 behoben (entschieden am 09.12.2026, koordinierende Sitzung in Vertretung des Nutzers):** Ursache von `agent-recovery.test.ts` (O-16, Ende `error` statt `stopped`) und `budgets.test.ts` (verwaiste Reservierungen) war dieselbe: `settleOrphanedReservations` lief im Test über alle Firmen und buchte laufende Aufrufe paralleler Testdateien; deren eigene Buchung scheiterte dann am Primärschlüssel. Behoben im Produktivcode (`model_cost.book` bucht jeden Aufruf genau einmal, sonst `already_booked` ohne Änderung; Abrechnung beim Start optional je Firma) und in der Test-Isolation (der Test rechnet nur seine Firma ab, O-16 wartet auf den hängenden Aufruf statt fester Zeit). `tests/e2e/agents.spec.ts` (Not-Aus): Der Lauf des ersten „Fortsetzen“ kann schon laufen, wenn „Alle Agenten anhalten“ kommt; der Halt beendet ihn als `stopped` (fachlich richtig, O-16). Geprüft wird jetzt, dass der neueste Lauf `model_refused` endet und keiner anders als `model_refused` oder `stopped`. Regel für alle Tests: Hintergrundfunktionen, die über alle Firmen laufen (`tick()`, Abrechnung), im Test nur mit der eigenen Firma aufrufen.
- **Testordner:** `tests/` im Hauptverzeichnis ist verbindlich, unabhängig von den Vorgaben der gewählten Werkzeuge.
- **Offene Fragen** stehen in den jeweiligen Tasks unter „Offene Fragen / Annahmen“. Wer eine Annahme widerlegt, trägt die Folgen in den betroffenen Folge-Tasks nach.
