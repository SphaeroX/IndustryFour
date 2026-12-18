# Task_22: Produktentstehung: Idee bis Projektstart

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_22.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Geschäftsführer gibt eine Produktidee ein, ein Marktforschungs-Agent liefert dazu einen Marktbericht mit belegten Zahlen, der Geschäftsführer entscheidet, und bei Zustimmung entstehen Projekt, Projektraum und Projektauftrag von selbst. Das ist die erste Hälfte des Leitablaufs aus dem Diktat, als wiederverwendbares Stufenmodell gebaut.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_20 ist archiviert (ebenso Task_21, das in der Reihenfolge davor liegt).
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.3 (Projekträume, Übergabedokumente), 5.5 (Freigaben) und 8.1 (Produktentstehung, Stufen 1 bis 3).
  - **Aus früheren Tasks:** Aufgaben und Annahme (07), Freigaben mit eingefrorener Aktion (08), Agenten-Laufzeit und Werkzeuge (12), Chat (13), Vorlagen Marktforschung und Projektleiter (15), Projekträume und Dokumenttypen (16), Werkzeug „Marktdaten abrufen“ (20).
  - **Andockpunkte aus Task_15 (Stand 09.12.2026):** Vorlagen `market-research` und `project-lead` haben das Werkzeug `helper.create`: Teilarbeiten können an befristete Helfer gehen (Schnittmenge der Rechte, Budget des Projektleiters, höchstens drei zugleich). Ihre Aufträge sind zweisprachig in den Vorlagendateien; Dokumentablage im Projektraum (Task_16) gehört nach dem Rezept in `Roadmap/README.md` in deren `tools`/`permissions`.
  - **Andockpunkte aus Task_20 (Stand 17.12.2026):** Aufbau in `docs/architecture.md`, Abschnitt „Markt und Kunden (Task_20)“; Regeln in `Roadmap/README.md`, Eintrag Task_20. Das Werkzeug `market_data.read` (Recht `market.research`, Vorlage `market-research`) liefert je Produktart `demandPerDay` (Stück), `priceLevelMinor` (Cent je `pricePer` Stück), `trendPermillePerYear` mit `uncertaintyPermille`/`trendUncertaintyPermille` und `periodStartDay`/`periodDays` (Schätzwerte gelten je 30-Tage-Zeitraum gleich; erneutes Abfragen ändert nichts). Die Zahlen des Marktberichts mit diesem Werkzeugaufruf verknüpfen (Schritt `tool` des Agentenlaufs). Tests mit skriptierten Agenten: Szenario-Variante mit `market.maxMessagesPerDay = 0` (siehe `docs/testing.md`, Markt und Kunden).
  - **Vorbild nur als Idee:** feste Dokumente als Übergabe zwischen Rollen (Konzept, Abschnitt 11).
  - **Design:** Ansicht „Chat und Projektraum“ laut `docs/design.md`; die Stufenanzeige nutzt vorhandene Bausteine. Screen: `docs/design/screens/projektraum.html` (Stufenanzeige „Stufe x von 10“).

## Umfang

**Gehört dazu:**

- Stufenmodell als Daten: je Stufe Name, verantwortliche Rolle, erwarteter Dokumenttyp, wer freigibt, was bei Ablehnung geschieht. Die Stufen 1 bis 7 aus dem Konzept sind angelegt; aktiv sind hier die Stufen 1 bis 3.
- Produktidee erfassen: über ein Formular und aus dem zentralen Chat heraus.
- Stufe „Marktanalyse“: Aufgabe an die Rolle Marktforschung; der Agent ruft Marktdaten ab und schreibt den Dokumenttyp „Marktbericht“ mit festen Abschnitten (Nachfrage, Preisniveau, Trend, Risiken, Empfehlung).
- Zahlen im Bericht sind mit dem Werkzeugaufruf verknüpft, aus dem sie stammen.
- Stufe „Entscheidung“: Der Geschäftsführer gibt frei, lehnt ab oder verlangt Überarbeitung; die Zahl der Überarbeitungen ist begrenzt.
- Stufe „Projektstart“: Projekt und Projektraum entstehen, der Projektleiter wird zugewiesen (mit Annahme), der Dokumenttyp „Projektauftrag“ wird erzeugt.
- Variante: Die Marktforschung schlägt von sich aus Produkte vor; der Vorschlag durchläuft dieselben Stufen.
- Stufenanzeige im Projektraum: wo steht das Vorhaben, was fehlt, wer ist am Zug.

**Gehört nicht dazu:**

- Die Stufen Konstruktion, Vorschriften, Kalkulation und Marktauftritt (Task_23).
- Echte Web-Recherche (laut Arbeitsannahme nicht in Version 1).
- Mehrere Produktvorhaben gleichzeitig abstimmen (Kapazitätsplanung); technisch können mehrere laufen.

## Hinweise und Tipps

- **Das Stufenmodell ist eine Einstellung, kein fest verdrahteter Ablauf.** Task_23 und Task_24 hängen weitere Stufen an, und spätere Abläufe (Einstellung, Reklamation) sollen dieselbe Mechanik nutzen. Wer hier Sonderfälle für „Marktanalyse“ in den Code schreibt, baut das Ganze dreimal.
- **Zahlen im Bericht müssen aus dem Werkzeug stammen.** Der Bericht speichert die Kennzahlen als Daten mit Verweis auf den Werkzeugaufruf; der Fließtext drumherum ist KI. Eine Prüfung vergleicht beide und markiert Abweichungen sichtbar. Ohne das erfindet ein Modell früher oder später eine Marktgröße.
- **Der Mensch entscheidet anhand einer Zusammenfassung, nicht anhand von zwanzig Seiten.** Oben im Bericht stehen drei bis fünf Kernaussagen und die Empfehlung; die Freigabe zeigt genau diese eingefrorene Fassung (Task_08).
- **Überarbeitungen begrenzen.** Nach der festgelegten Zahl von Runden geht die Sache an den Menschen mit dem Hinweis, dass die Schleife erschöpft ist. Unbegrenzte Schleifen zwischen Agent und Prüfer sind eine bekannte Kostenfalle.
- **Ablehnung ist ein gültiges Ende.** Ein abgelehntes Vorhaben bleibt mit Begründung auffindbar und ist Wissen für spätere Ideen.
- **Annahme auch hier.** Die Rolle Projektleiter nimmt die Zuweisung an oder lehnt ab (Task_07); bei Ablehnung greift die Weitergabe.
- **Aus dem Chat heraus anlegen heißt: Entwurf zeigen, Mensch bestätigt.** Der Chat legt kein Vorhaben stillschweigend an.
- **Der Projektauftrag ist die Übergabe an die nächste Stufe.** Er enthält, was Task_23 braucht: Produktbeschreibung, Zielmarkt, Zielpreis-Spanne aus dem Marktbericht, Rahmen und Termin. Lieber wenige Pflichtfelder, die stimmen.
- **Kosten beobachten.** Ein Marktbericht ist der erste längere Agentenlauf im System. Tatsächliche Kosten je Bericht messen und in den Erkenntnissen festhalten; das ist die Grundlage für Budgets in den Vorlagen.

## Umsetzungsschritte

1. Stufenmodell als Daten anlegen: Stufen, Rollen, Dokumenttypen, Freigeber, Verhalten bei Ablehnung; Übergänge mit Tests absichern.
2. Produktidee erfassen: Formular und Entwurf aus dem Chat mit Bestätigung.
3. Dokumenttyp „Marktbericht“ mit festen Abschnitten und verknüpften Kennzahlen anlegen; Prüfung auf Abweichungen zwischen Daten und Text.
4. Stufe „Marktanalyse“ umsetzen: Aufgabe, Agentenlauf mit Werkzeug, Bericht.
5. Stufe „Entscheidung“ mit Freigabe, Ablehnung und begrenzter Überarbeitung umsetzen.
6. Stufe „Projektstart“: Projekt, Projektraum, Zuweisung des Projektleiters, Projektauftrag.
7. Variante „Vorschlag der Marktforschung“ und Stufenanzeige bauen.
8. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Nach Abschluss werden nur diese Task-Tests ausgeführt, nicht die komplette Suite; die Gesamt-Suite läuft erst vor Push, Merge oder Release (`AGENTS.md`, Abschnitt 5).

Task-Testbefehl: `npx vitest run tests/unit/ventures tests/unit/web/audit-filter-texts.test.ts && npx vitest run --project integration tests/integration/ventures && npx playwright test tests/e2e/ventures.spec.ts`

- Ein Vorhaben durchläuft Idee, Marktbericht, Freigabe und Projektstart; am Ende existieren Projekt, Projektraum, zugewiesener Projektleiter und Projektauftrag.
- Die Kennzahlen im Marktbericht stimmen mit den Ausgaben des Werkzeugs überein; nennt das Testmodell im Text eine andere Zahl, wird die Abweichung markiert.
- Ohne Freigabe des Geschäftsführers entsteht kein Projekt.
- Eine Ablehnung beendet das Vorhaben mit Begründung; es bleibt auffindbar.
- Nach der festgelegten Zahl von Überarbeitungen endet die Schleife beim Menschen.
- Die Freigabe zeigt die eingefrorene Fassung; eine nachträgliche Änderung des Berichts macht sie ungültig.
- Lehnt der vorgesehene Projektleiter ab, geht die Zuweisung an den nächsten Kandidaten.
- Ein Vorhaben aus dem Chat entsteht erst nach Bestätigung durch den Menschen.
- Ein Stufenübergang außerhalb der festgelegten Reihenfolge wird abgelehnt.
- Jeder Schritt steht mit Verursacher im Prüfpfad.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Alle unter „Tests“ genannten Fälle laufen mit dem Testmodell grün.
- [x] Im laufenden Szenario lässt sich im Browser eine Idee eingeben und bis zum Projektraum mit Projektauftrag verfolgen.
- [x] Die Stufenanzeige zeigt jederzeit Stand, nächsten Schritt und Verantwortlichen und entspricht dem abgenommenen Entwurf.
- [x] Das Stufenmodell steht als Daten bereit; eine weitere Stufe lässt sich ohne Änderung am Ablaufcode anhängen (durch einen Test belegt).
- [x] Die gemessenen Kosten eines Marktberichts mit echtem Modell stehen unter „Erkenntnisse“ (ein gezielter, gedeckelter Handlauf genügt).

## Offene Fragen / Annahmen

- Annahme: Den Projektleiter schlägt das System aus den Stellen mit dieser Rolle vor; der Geschäftsführer kann bei der Freigabe einen anderen wählen.
- Annahme: Höchstens zwei Überarbeitungsrunden je Stufe, als Einstellung änderbar.
- Wie viel eigene Initiative die Marktforschung zeigen soll (wie oft sie von sich aus Vorschläge macht), ist eine Kostenfrage; Vorgabe hier: höchstens ein Vorschlag je Simulationsmonat, einstellbar.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.
- **Stand 17.12.2026 (ausführender Agent):** Umsetzung, Doku, README-Eintrag und Andockpunkte der Folge-Tasks fertig; Task-Tests grün (Unit 20, Integration 10, Browser desktop und mobil). Offen vor dem Archivieren: (1) Freigabe des Nutzers für zwei bestehende Tests, die die Erweiterung festnageln (`tests/unit/chat/chat-answer.test.ts` „offers only task.create“ erwartet `CHAT_ACTIONS = ['task.create']`, das Rezept aus Task_13 erweitert die Liste um `venture.create`; `tests/integration/simulation/simulation.test.ts` zählt fünf Agenten, der Marktforschungs-Agent ist der sechste). (2) Gedeckelter Handlauf eines Marktberichts mit echtem Modell nur nach Absprache (Kosten). Nebenbei behoben: fehlende Filtertexte des Prüfpfads für `machine`/`production_order` aus Task_21 (Seite brach), mit Test.
- **Stand 17.12.2026, später (ausführender Agent):** Die beiden Tests sind mit Freigabe des Nutzers angepasst (`venture.create` im Chat, sechs Agenten). Erster gedeckelter Handlauf mit `claude-opus-5-5` (`tests/live/market-report.live.test.ts`, Deckel 1 US-Dollar über das Betriebsbudget des Agenten): 2 Modellaufrufe, 12.388 Eingabe- und 1.270 Ausgabe-Token, **0,075 US-Dollar**, aber **kein Bericht**: Der Lauf endete mit `model_cut_off`, weil `AGENT_LIMITS.stepMaxOutputTokens` (1.024, Recherche Task_12, festgenagelt in `tests/unit/agents/agent-runtime.test.ts`) für den Aufruf von `venture.write_report` samt immer aktivem Nachdenken nicht reicht. Die Aufgabe blieb angenommen, es gab keinen zweiten Lauf. Offen: Freigabe, den Wert anzuheben, und ein zweiter Handlauf.
- **Zweiter Handlauf (17.12.2026, nach Freigabe, Grenze 8.192):** 3 Modellaufrufe, 20.566 Eingabe- und 2.743 Ausgabe-Token, **0,137 US-Dollar**; der Agent schrieb einen vollständigen Bericht (Kennzahlen aus dem Werkzeug, keine Abweichung), eine zweite gleichlautende Fassung, legte aber nicht vor: Lauf endete mit `model_refused`/`no_model_for_class`. **Ursache (Fehler aus Task_09/12):** Eigener Text des Modells neben einem Werkzeugaufruf trug keine Datenklasse und zählte als „vertraulich“, mit Claude-Grenze „intern“ wurde der nächste Schritt abgelehnt. Behoben in `agent-runtime.ts` (Text bekommt die Klasse seines Schritts) und `chat-service.ts` (Klasse der Runde), je mit Test (`agent-loop.test.ts`, `chat.test.ts`).
- **Dritter Handlauf (18.12.2026, nach Freigabe):** 4 Modellaufrufe, 30.538 Eingabe- und 2.867 Ausgabe-Token, **0,179 US-Dollar**; Bericht geschrieben und vorgelegt (`awaiting_decision`), Test grün. Der Lauf endete danach mit `budget`/`budget_exhausted`, bevor der Agent die Aufgabe abschloss: Die Kostenbremse (Task_10) reserviert vor jedem Aufruf den schlimmsten Fall (ein Token je Byte Gesprächsinhalt plus 2.000, volle 8.192 Ausgabe-Token, mal drei Versuche), bei rund 0,82 US-Dollar Rest passte der fünfte Aufruf nicht mehr. Das liegt am Testdeckel von 1 US-Dollar; im Szenario hat der Agent 20 US-Dollar (`budgetMinor` 2000).
- **Abschluss (18.12.2026):** Der Reset-Test in `tests/integration/simulation/simulation.test.ts` baut vier Firmen und lag mit dem sechsten Agenten über 5 Sekunden (Einstellen kostet rund 195 ms je Agent, jedes Recht ist eine eigene Aktion). Mit Freigabe des Nutzers hat er ein Zeitlimit von 20 Sekunden, die Prüfungen sind unverändert. Task-Tests, Agenten-, Chat- und Simulationstests, Typprüfung, Lint und Prettier grün.
- **Aus Task_16 (10.12.2026):** Projekt, Raum, Brett und Dokumente stehen (`docs/architecture.md`, Abschnitt Task_16; Format der Dokumenttypen in `Roadmap/README.md`). Die Stufen der Produktentstehung fehlen noch: Leiste „Produktentstehung“ (`.meter` in `projektraum#normal`) und „Schritt n von m“ auf den Karten sind in `pages/project-rooms-page.tsx` vorzusehen. Freigeben läuft über `document.submit` → Antrag `document.approve` (Entscheider: Mensch über dem Vorlegenden, nie der Verfasser); braucht eine Stufe einen anderen Entscheider, über eine Freigaberegel lösen. Agenten bekommen Dokumente mit `document.submit` und `recipientId` (Weckgrund `document_submitted`). Die Pflichtfelder der acht Typen schärfen (neue Datei-Version des Typs, alte Dokumentversionen bleiben). Bekannte Grenze: Die Spitze kann eigene Versionen nicht freigeben lassen (`own_document`).
- **Aus Task_13 (09.12.2026):** „Vorhaben aus dem Chat anlegen“ folgt dem Rezept „Neue Aktion im Chat“ in `Roadmap/README.md` (Eintrag Task_13): Werkzeug speichert nur einen Vorschlag, die Bestätigung führt die Aktion mit den Rechten des Nutzers aus.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Stufenmodell als Datei `apps/server/stage-models/product-development.json` (10 Stufen, aktiv 1 bis 3), reine Übergangslogik `ventureStep` in `packages/core/src/ventures/stage-model.ts`, Marktbericht mit Kennzahlen aus dem Werkzeugschritt und Abweichungsprüfung (`market-report.ts`), Aktionen `venture.*`, Seite „Vorhaben“, Stufenanzeige im Projektraum, Chat-Aktion `venture.create` mit Bestätigung, Szenario-Abschnitt `ventures` mit dem sechsten Agenten `marktforschung-agent`. Abweichung: Der Projektauftrag entsteht als Entwurf erst, wenn die Projektleitung annimmt (nicht schon bei der Freigabe). Danach ruht das Vorhaben an Stufe 4 (`paused`), bis Task_23 sie aktiv schaltet. Nebenbei behoben: fehlende Filtertexte des Prüfpfads (Task_21), Datenklasse von Modelltext im Agentenlauf und im Chat (Task_09/12), Ausgabegrenze je Agentenschritt 1.024 → 8.192 Token (mit Freigabe).
- **Learnings & Stolpersteine:** Mit echtem Modell zeigen sich Fehler, die das Testmodell nie auslöst: Opus 5.5 denkt immer nach, und das zählt gegen die Ausgabegrenze (1.024 Token reichten nicht für einen Werkzeugaufruf mit Bericht). Text des Modells neben einem Werkzeugaufruf hatte keine Datenklasse und galt als „vertraulich“. **Gemessene Kosten eines Marktberichts (18.12.2026, `claude-opus-5-5`, 4 USD/20 USD je Mio. Token):** 4 Aufrufe, 30.538 Eingabe- und 2.867 Ausgabe-Token, **0,179 US-Dollar** bis zur Vorlage; die drei Handläufe kosteten zusammen 0,39 US-Dollar. Die Kostenbremse reserviert je Aufruf den schlimmsten Fall (rund 1 US-Dollar gegen Ende des Berichts) und beendete den Lauf mit 1 US-Dollar Testdeckel vor dem Abschließen der Aufgabe. Integrationstests mit gleicher simulierter Zeit dürfen Aufgaben nicht nach Reihenfolge wählen, sondern nach Zustand.
- **Wichtige Entscheidungen und ihre Gründe:** Ablaufcode nennt keine Stufe beim Namen, damit Task_23/24 und spätere Abläufe nur Daten anhängen. Kennzahlen setzt das System aus `agent_run_steps`, nie aus Modelltext, damit kein Modell eine Marktgröße erfindet. Überarbeitungen höchstens zwei je Stufe, Vorschläge der Marktforschung höchstens einer je 30 Simulationstage (Annahmen, als Einstellung änderbar).
- **Auswirkungen auf Folge-Tasks:** Task_23 verallgemeinert `venture.write_report` auf weitere Dokumenttypen und schaltet Stufe 4 aktiv (Andockpunkte in Task_23 bis Task_25). Agentenbudgets nach der Reservierung bemessen, nicht nach den echten Kosten: Ein Agent mit längeren Läufen braucht mehrere US-Dollar Rest. Chat-Antworten sind noch auf 1.024 Ausgabe-Token begrenzt (`chat-service.ts`); mit Opus 5.5 können längere Antworten dort abgeschnitten werden, ein Lauf mit echtem Modell (Task_25) sollte das prüfen.
- **Hinweise zu Tests und Befehlen:**
