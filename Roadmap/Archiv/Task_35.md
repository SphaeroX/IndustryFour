# Task_35: Basis-Chat für alle, Chat und Aufgaben als Knoten (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_35.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Jede Rolle hat immer einen Basis-Chat: Er kennt die ganze Firma im Überblick und nennt seine Quellen, gibt Einzelheiten aber nur aus Modulen, auf die die Rolle Zugriff hat, und nie Personaldaten. So bekommt ein Mitarbeiter an der Anlage, was er zu einem Produkt für Qualität und Weiterlernen braucht, aber nicht, was ein Kollege verdient. Chat und Aufgaben werden Knoten und öffnen sich im Seitenfeld.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_34 archiviert (Module und Zugriffe).
- **Auftrag des Nutzers (20.12.2026):** Die ganze Oberfläche wird eine Fläche aus Knoten: ganz oben das Unternehmen mit den Einstellungen, darunter der CEO und alle Stellen. Zugriffe werden **je Rolle** grafisch verknüpft (CEO, Teamleiter, Mitarbeiter …); einzelne Personen können **Sonderrechte** zusätzlich zur Rolle haben. Chat und Aufgaben sind Knoten. Ein **Basis-Chat** ist für jede Rolle immer da: informativ, Überblick über alles, ohne Einzelheiten, nie Personaldaten. Der **CEO hat immer alle Rechte**. Rollen und Agenten **beauftragen sich gegenseitig** und kommunizieren untereinander. Aufteilung in Task_32 bis Task_36 mit Zustimmung des Nutzers vom 20.12.2026 („Passt so, teile den Task auf“).
- **Design (abgenommen am 20.12.2026):** `docs/design/screens/knoten.html` (Entwurf 3) und für „+“ und Unterordnen per Linie `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Werte in `docs/design.md`, Abschnitte „Entwurf aus Task_32“, „Entwurf 2 …“ und „Entwurf 3 …“.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 5.2 (Wissensdatenbank), 5.3 (Zentraler Chat) und 5.7 (Datenklassen öffentlich, intern, vertraulich, streng vertraulich); Task_13 (Zentraler Chat mit Wissensabruf), Task_10 (Platzhalter), Task_09 (Modell-Schicht, Datenklassen), Task_07 (Aufgaben).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_35-basis-chat.md`](../../docs/research/Task_35-basis-chat.md) (abgeschlossen am 20.12.2026; Freigabe durch die Vollmacht des Nutzers vom 20.12.2026)

- **Zu klärende Fragen:**
  - Was heißt „im Überblick, ohne Einzelheiten“ prüfbar? Varianten: Filter der Quellen nach Datenklasse vor der Suche, Zusammenfassen statt Zitieren, feste Felder je Dokumenttyp, die als Überblick gelten. Welche Variante lässt sich mit dem Testmodell ohne echten Anbieter belegen?
  - Wie wird verhindert, dass der Chat aus Überblicksquellen Einzelheiten zusammensetzt (z. B. Gehalt aus mehreren internen Hinweisen erschließen)?
  - Wie werden Quellen den Modulen zugeordnet, damit „vertraulich nur mit Zugriff der Rolle“ prüfbar ist, und wie wird Personal sicher ausgeschlossen, auch in Postfach und Projekträumen?
  - Wie antwortet der Chat bei einer verbotenen Frage (freundlich, ohne zu verraten, ob es Daten gibt)?
  - Welche Testfälle (Fragen mit erwarteter erlaubter oder verweigerter Antwort) bilden das Testorakel?
- **Vorgegebene Quellen / Normen / Referenzwerte:** nur als Lesetipp: Literatur zu zugriffsgesteuertem Wissensabruf (Retrieval mit Zugriffsfiltern), OWASP Top 10 für LLM-Anwendungen (Abfluss sensibler Daten), die eigene Aufarbeitung zu Platzhaltern (`docs/research/Task_10-platzhalter-verfahren.md`).
- **Freigabe durch den Nutzer vor der Umsetzung:** ja – die Regel „Überblick vs. Einzelheit“ und das Testorakel vor dem Code vorlegen

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_35-basis-chat.md` aufarbeiten: Modell, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, Grenzfälle oder Entscheidungstabellen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen.

## Umfang

**Gehört dazu:**

- Basis-Chat für jede Rolle, fest und nicht entziehbar; Antworten nach Datenklasse: öffentlich mit Einzelheiten, intern im Überblick, vertraulich nur bei Zugriff der Rolle auf das Modul der Quelle, streng vertraulich nie; Modul Personal nie über den Basis-Chat.
- Einstellung am Unternehmensknoten „Basis-Chat“ (was er beantwortet), im Rahmen der Aufarbeitung.
- Chat-Knoten mit Plakette „Für alle“ und festen gepunkteten Linien zu jeder Rolle; Seitenfeld mit Erklärung nach Datenklassen; „Chat öffnen“ zeigt den Chat im Seitenfeld (380px) mit Quellen.
- Aufgaben-Knoten mit Anzahl offener Aufgaben; öffnet die eigene Aufgabenliste im Seitenfeld. Chat und Aufgaben verschwinden aus der schmalen Navigation.
- Agenten nutzen den Basis-Chat über ihr Werkzeug `knowledge.search` mit denselben Grenzen.

**Gehört nicht dazu:**

- Neue Modellanbieter; Läufe mit echten Modellen ohne Absprache mit dem Nutzer.

## Hinweise und Tipps

- Gefiltert wird vor dem Modellaufruf, nie erst in der Antwort: Was das Modell nicht sieht, kann es nicht verraten.
- Tests nur mit dem Testmodell (`AGENTS.md`, Regel 1).

## Umsetzungsschritte

1. Research abschließen, Regel und Testorakel dem Nutzer vorlegen.
2. Quellenfilter nach Datenklasse, Modul und Rolle (Tests zuerst).
3. Verweigerte Fragen, Antworttexte.
4. Chat- und Aufgaben-Knoten, Seitenfelder, Navigation.
5. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/knowledge && npx vitest run --project integration tests/integration/knowledge && npx playwright test tests/e2e/base-chat.spec.ts`

- Rolle Mitarbeiter fragt nach der Prüfanweisung eines Produkts und bekommt die Antwort mit Quelle.
- Rolle Mitarbeiter fragt nach einem Gehalt und bekommt eine Verweigerung, die nicht verrät, ob es Daten gibt; keine Personalquelle erreicht das Modell.
- Vertrauliche Quellen erscheinen nur, wenn die Rolle Zugriff auf das Modul hat.
- Streng vertrauliche Quellen erscheinen im Basis-Chat nie, auch nicht für Agenten.
- Der Basis-Chat lässt sich keiner Rolle entziehen.
- Chat und Aufgaben öffnen sich aus ihren Knoten im Seitenfeld.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Research abgeschlossen, verlinkt und vom Nutzer freigegeben.
- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: als Mitarbeiterin die Produktfrage und die Gehaltsfrage aus dem Entwurf (`knoten.html#chat-offen`) nachstellen.

## Offene Fragen / Annahmen

- Annahme: Der CEO nutzt denselben Chat, sieht aber wegen seiner Rolle alles.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 20.12.2026 (aus Task_33): „Zugriff der Rolle“ heißt seit Task_33: Rechte der Rolle am Ort der Stelle (`resolveRole`) plus Sonderrechte; wirksame Rechte liefert `listGrants`/`listTenantGrants` (`permission-repository.ts`), nie `actor_permissions` allein. Die Rolle CEO hat jedes Recht.
- 20.12.2026 (aus Task_34): Module gibt es jetzt (`MODULES` in `packages/core/src/permissions/modules.ts`). Das Chat-Modul ist `knowledge.search` und steht als Knoten in der Modulspalte; das Modul „Personal“ (`permission.read`, `actor.create`, `actor.move`) ist der Anhaltspunkt für Personaldaten, die der Basis-Chat nie zeigt. Zugriffe setzen nur `role.set_access`/`actor.set_access`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Regel des Basis-Chats in `packages/core/src/chat/base-chat.ts` (Sicht je Quelle, Modul eines Ereignisses, Personaldaten, Wortliste, Basis-Recht in `resolveRole`); Überblicksquellen und Filter in `apps/server/src/knowledge/knowledge-search.ts`; feste Antwort `personnel` im Chat (Migration `0031_base_chat.sql`); `role.update`/`role.set_access` lehnen das Nehmen mit `base_chat` ab; Chat-Knoten „Für alle“ mit festen Linien, Seitenfeld mit den Datenklassen, Chat im Seitenfeld, Aufgaben-Knoten mit „n offen“ (`apps/web/src/pages/org-chat.tsx`). Abweichungen: keine Einstellung „Basis-Chat“ am Unternehmen (die Regel ist fest, Aufarbeitung Abschnitt 5); Chat und Aufgaben bleiben in der Navigation, wie der abgenommene Entwurf zeigt; Aufgaben gibt es nicht im Überblick (widersprach Task_13 und dem Entwurf).
- **Learnings & Stolpersteine:** Das Basis-Recht in `resolveRole` tauchte überall auf, wo Rechte genau verglichen werden (Delegation beim Vergeben einer Rolle, `permission.grant` „taken“, Ereignisse mit Vorher/Nachher): `withoutBaseChat` und die Ausnahme in `grant-permission.ts` halten die Delegation sauber. Das eigene Postfach braucht eine Ausnahme von der Modulschranke, sonst sieht ein Agent ohne `message.read` seine eigene Post nicht mehr (Zweierregel-Test). Statuswerte von Chat-Antworten stehen auch in einer Check-Bedingung der Tabelle `chat_entries`. Überblicksquellen kann der Fragende nicht öffnen: im Chat ohne Link (`ChatSourceView.overview`).
- **Wichtige Entscheidungen und ihre Gründe:** Gefiltert wird vor dem Modell, nie in der Antwort (OWASP LLM02). Überblick = freigegebene Unterlagen und Lehren aus dem Logbuch, sonst nichts. Personaldaten sind Lohn- und Gehaltsangaben (und künftig Verträge, Bewertungen, Krankmeldungen), nicht „wer hat welche Stelle“. Die Wortliste der Personalfragen ist Höflichkeit, kein Schutz.
- **Auswirkungen auf Folge-Tasks:** Task_36: `message.send` steckt in der Stufe „Bearbeiten“ des Postfachs, in Rollen immer `humansOnly`; ein Agent, der eine andere Stelle beauftragt, braucht dafür eine eigene Entscheidung. Task_37: Ziele als Quelle der Wissenssuche bräuchten `module` (keins oder `tasks`) und eine Entscheidung zum Überblick. Neue Wissensquellen setzen `module`/`personnel`.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/knowledge`, `npx vitest run --project integration tests/integration/knowledge tests/integration/chat`, `npx playwright test tests/e2e/base-chat.spec.ts`. Geänderte Tests mit Begründung (Vollmacht vom 20.12.2026): `chat.test.ts` (Chat ohne Recht in der Rolle), `agent-knowledge.test.ts` (Agent ohne Recht sucht), `rights-model.test.ts` und `roles.test.ts` (Rechtelisten mit Basis-Recht). Das Referenzbild `agents.spec.ts/agent-detail-mobile.png` hängt an der Uhrzeit des ersten Laufs (nicht maskiert) und schlägt unabhängig von diesem Task fehl, sobald die Minute eine andere ist.
