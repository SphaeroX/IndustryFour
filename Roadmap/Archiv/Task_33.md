# Task_33: Rollen als Knoten und Sonderrechte (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_33.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Rollen werden eigene Knoten: Jede Stelle hat genau eine Rolle, und die Rechte einer Rolle gelten dauerhaft für alle ihre Stellen. Ändert sich eine Rolle, gilt das sofort für alle. Die Rolle CEO hat fest alle Rechte. Einzelne Personen können Sonderrechte zusätzlich zu ihrer Rolle bekommen. Damit wird das Rechtemodell aus Task_06 von „Vorlage einmal kopieren“ auf „Rolle verknüpfen“ umgestellt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_32 archiviert (Knotenfläche).
- **Auftrag des Nutzers (20.12.2026):** Die ganze Oberfläche wird eine Fläche aus Knoten: ganz oben das Unternehmen mit den Einstellungen, darunter der CEO und alle Stellen. Zugriffe werden **je Rolle** grafisch verknüpft (CEO, Teamleiter, Mitarbeiter …); einzelne Personen können **Sonderrechte** zusätzlich zur Rolle haben. Chat und Aufgaben sind Knoten. Ein **Basis-Chat** ist für jede Rolle immer da: informativ, Überblick über alles, ohne Einzelheiten, nie Personaldaten. Der **CEO hat immer alle Rechte**. Rollen und Agenten **beauftragen sich gegenseitig** und kommunizieren untereinander. Aufteilung in Task_32 bis Task_36 mit Zustimmung des Nutzers vom 20.12.2026 („Passt so, teile den Task auf“).
- **Design (abgenommen am 20.12.2026):** `docs/design/screens/knoten.html` (Entwurf 3) und für „+“ und Unterordnen per Linie `docs/design/screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Werte in `docs/design.md`, Abschnitte „Entwurf aus Task_32“, „Entwurf 2 …“ und „Entwurf 3 …“.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitt 5.1 (Organisation, Rollen und Rechte); Task_06 mit `docs/research/Task_06-rechtemodell.md` (Einzelrechte, Geltungsbereiche, Delegationsregel, Rollenvorlagen werden heute beim Anlegen kopiert), Task_08 (Freigaben), Task_15 (Katalog-Vorlagen mit Rechten), Eintrag `humansOnly` und die Entscheidung vom 09.12.2026 zu `knowledge.search`/`message.send` in `Roadmap/README.md`.
- **Andockpunkte:** `packages/core/src/permissions/` (Einzelrechte, Prüfung), Rollenvorlagen, Aktionen `permission.grant`/`permission.revoke`, Formular „Stelle besetzen“ (Auswahl „Rechte nach Vorlage“).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_33-rollen-und-sonderrechte.md`](../../docs/research/Task_33-rollen-und-sonderrechte.md) (abgeschlossen am 20.12.2026)

- **Zu klärende Fragen:**
  - Wie werden Rollen als dauerhafte Verknüpfung abgebildet (Rolle hat Rechte, Stelle hat Rolle), und wie verhalten sich Geltungsbereiche („eigener Bereich der Stelle“ vs. „ganze Firma“) dabei?
  - Wie werden bestehende Firmen überführt: aus kopierten Vorlagenrechten Rolle plus Sonderrechte machen, ohne dass jemand Rechte gewinnt oder verliert?
  - Was gilt bei Widerspruch zwischen Rolle und Sonderrecht (nur hinzufügen, oder auch entziehen)? Der Nutzer hat „on top“ gesagt: Sonderrechte fügen nur hinzu.
  - Wie gilt die Delegationsregel („nicht mehr geben, als man hat“) beim Ändern einer Rolle, die viele Stellen betrifft, und beim Geben eines Sonderrechts?
  - Wie wird „CEO hat immer alle Rechte“ sicher umgesetzt (auch für künftige Rechte), ohne die Regel zu verletzen, dass Geld und Personal immer ein Mensch entscheidet und dass Agenten bestimmte Rechte nie bekommen (`humansOnly`)?
  - Wie werden Rollenänderungen im Ereignisprotokoll nachvollziehbar (wer hatte wann welches Recht über welche Rolle)?
- **Vorgegebene Quellen / Normen / Referenzwerte:** nur als Lesetipp: NIST RBAC-Modell (rollenbasierte Rechte mit Hierarchie), die eigene Aufarbeitung `docs/research/Task_06-rechtemodell.md`.
- **Freigabe durch den Nutzer vor der Umsetzung:** ja – die Überführung bestehender Firmen und die Regel für Widersprüche vor dem Code vorlegen

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_33-rollen-und-sonderrechte.md` aufarbeiten: Modell, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, Grenzfälle oder Entscheidungstabellen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen.

## Umfang

**Gehört dazu:**

- Datenmodell und Prüfung: Rolle mit Rechten und Geltungsbereich, genau eine Rolle je Stelle, Sonderrechte je Stelle zusätzlich; Rolle CEO fest mit allen Rechten, nicht änderbar und nicht entziehbar.
- Aktionen für Rolle anlegen, Rolle einer Stelle zuordnen, Rechte einer Rolle ändern, Sonderrecht geben und nehmen; jede mit Ereignis.
- Überführung bestehender Firmen (Migration) nach dem Ergebnis der Aufarbeitung.
- Fläche: Spalte „Rollen“ mit Rollenknoten (Anzahl der Stellen, CEO mit Schloss), Rollenfeld an jeder Stelle, gewählte Rolle zeigt ihre Stellen (gepunktete Linien); Baustein „Rolle“ in der Werkzeugleiste.
- Seitenfeld der Stelle: „Aus der Rolle …“ und „Sonderrechte“ (Geber, Datum, Grund); Stern „+n“ am Knoten. Seitenfeld der Rolle CEO mit Hinweis „Alle Rechte, fest“.
- „Stelle besetzen“ wählt eine Rolle statt einer Vorlage.

**Gehört nicht dazu:**

- Module und Zugriffslinien zu Modulen (Task_34); bis dahin werden Rechte der Rolle als Liste im Seitenfeld gepflegt.
- Basis-Chat (Task_35), Beauftragungswege (Task_36).

## Hinweise und Tipps

- Standard bleibt „verboten“; die zentrale Prüfung aus Task_06 darf keinen Umweg bekommen.
- Eine Rollenänderung kann viele Stellen auf einmal betreffen: im Seitenfeld vorher zeigen, wie viele Stellen betroffen sind.
- `humansOnly` bleibt: Ein Agent mit einer Rolle bekommt solche Rechte nicht, auch nicht über die Rolle.

## Umsetzungsschritte

1. Research abschließen, Überführung und Widerspruchsregel dem Nutzer vorlegen.
2. Datenmodell, Migration, Prüfung (Tests zuerst gegen die Entscheidungstabelle).
3. Aktionen mit Ereignissen.
4. Rollenspalte, Rollenfeld, Seitenfelder, Sonderrechte auf der Fläche.
5. Doku (`docs/architecture.md`, `docs/research/`, `Roadmap/README.md`).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

Task-Testbefehl: `npx vitest run tests/unit/permissions && npx vitest run --project integration tests/integration/permissions && npx playwright test tests/e2e/roles.spec.ts`

- Ein Recht, das der Rolle gegeben wird, gilt sofort für alle Stellen der Rolle; entzogen, ist es bei allen weg, außer als Sonderrecht.
- Ein Sonderrecht gilt nur für die eine Stelle und nur zusätzlich.
- Die Rolle CEO hat jedes Recht, auch ein später neu angelegtes; sie lässt sich nicht einschränken.
- Ein Agent bekommt ein `humansOnly`-Recht weder über die Rolle noch als Sonderrecht.
- Die Delegationsregel gilt für Rollenänderungen und Sonderrechte.
- Nach der Überführung hat jede Stelle einer bestehenden Firma genau die Rechte wie vorher (Entscheidungstabelle).
- Jede Änderung erzeugt ein Ereignis mit Urheber.
- Rollen von Firma A sind für Firma B nicht sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Research abgeschlossen, verlinkt und vom Nutzer freigegeben (Freigabe am 20.12.2026 vom Nutzer erlassen, siehe Notizen).
- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Im Browser: Rolle Teamleiter anlegen, zwei Stellen zuordnen, ein Recht der Rolle ändern, einer Person ein Sonderrecht geben.

## Offene Fragen / Annahmen

- Annahme: Sonderrechte fügen nur hinzu, sie entziehen nichts („on top“).
- Annahme: Die bisherigen Rollenvorlagen werden die Startrollen jeder Firma.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 20.12.2026: Der Nutzer hat die Freigabe der Aufarbeitung erlassen: „Ja, du hast volle Handhabe. Auch bei der Recherche et cetera muss ich nichts abnehmen, programmiere alle Tasks komplett durch und melde dich, wenn alles fertig ist.“ Überführung und Widerspruchsregel stehen in der Aufarbeitung, Abschnitte 4 und 6.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Rollen als verknüpfte Objekte (`roles`, `role_permissions`, `actors.role_id`, Migration `0030_roles.sql` mit Startrollen je Firma und Überführung nach M-01 bis M-07 der Aufarbeitung), Sonderrechte in `actor_permissions` mit optionalem Grund, Aktionen `role.create`, `role.update`, `actor.assign_role` mit Ereignissen, neues Einzelrecht `role.manage`. Fläche: Rollen-Spalte rechts vom Organigramm mit gepunkteten Linien zu den Stellen, Rollen-Chip und Stern „+n“ an jeder Stelle, Seitenfeld der Rolle, Rechte einer Stelle mit Herkunft und „Andere Rolle geben“; „Stelle besetzen“ wählt eine Rolle (Feldname „Rechte nach Vorlage“ blieb, die Werte sind Rollen). Abweichungen: keine Bausteinleiste („Baustein Rolle“ entfällt, „Rolle anlegen“ steht im Seitenkopf, weil ein „+“ in der Spalte auf dem Desktop unter dem Seitenfeld lag). Nebenbei behoben: Unterordnen per Linie (Task_32) verlor den Bereich der Stelle; `MoveConfirm` schickt jetzt `orgUnitId` mit (der Fix kam vor seinem fehlschlagenden e2e-Test, der Test `a line keeps the area …` belegt ihn jetzt). Ein mit der Tastatur erreichter, verdeckter Knoten schiebt die Fläche ins Bild (`panToShow`).
- **Learnings & Stolpersteine:** Mehrere Stellen im Server lasen `actor_permissions` direkt (Entscheider der Freigaben, Bearbeiter der Aufgaben, Klärende im Einkauf); sie laufen jetzt über `listTenantGrants`. Ein Fokus durch Tippen darf die Fläche nicht verschieben, sonst trifft der Tipp daneben (Zeigerzustand in `org-canvas.tsx`). Ein zweites `.badge` auf der Stellenkarte bricht bestehende Tests (`card.locator('.badge')`): der Rollen-Chip hat deshalb eine eigene Klasse. `rule-firm-year` läuft rund 20 Minuten und darf nicht neben einem anderen Integrationslauf laufen (das Setup legt die Testdatenbank neu an).
- **Wichtige Entscheidungen und ihre Gründe:** Variante „verknüpfen“ statt „kopieren“ oder „kopieren und abgleichen“ (Aufarbeitung Abschnitt 3): nur so gilt eine Rollenänderung sofort für alle. Sonderrechte fügen nur hinzu; ein Recht der Rolle an der Stelle nehmen gibt `422 from_role`. Die Rolle CEO gibt jedes Recht aus `PERMISSIONS` (auch künftige), nur der Spitze und nie einem Agenten. Wer einer Stelle eine Rolle gibt, muss die Rechte der alten und der neuen Rolle an dem Ort selbst haben. Alle Freigaben der Aufarbeitung hat der Nutzer am 20.12.2026 übertragen.
- **Auswirkungen auf Folge-Tasks:** Task_34 baut Zugriffslinien als Bündel von `role.update`; der Einhängepunkt `extra` der Fläche muss dafür mehrere Spalten tragen. Task_35 und Task_36 lesen „Zugriff der Rolle“ über `listGrants`. Task_37 (Ziele) braucht auf der Fläche ebenfalls eine eigene Spalte.
- **Hinweise zu Tests und Befehlen:** Task-Testbefehl siehe oben. Geänderte bestehende Tests (Vollmacht des Nutzers vom 20.12.2026, jeweils mit Begründung im Test): `tests/integration/permissions/rights-model.test.ts` (Meister bekommt „Ohne Rolle“, statt ein Recht der Vorlage zu verlieren; ein Recht der Rolle nehmen ergibt 422), `tests/integration/inbox/inbox.test.ts`, `tests/integration/agents/agent-catalog.test.ts` (wirksame Rechte über die Schnittstelle statt aus `actor_permissions`), `tests/integration/db/row-level-security.test.ts` (`role_permissions` statt `actor_permissions`), `tests/e2e/rights.spec.ts` („Aus der Rolle Meister“ statt „Mit der Vorlage“). Referenzbilder neu: Organigramm-Zustände des Bildvergleichs (aus der Anwendung übernommen) und `agents.spec.ts/agent-detail-*`. In dieser Umgebung schlagen 184 Bildvergleiche ohne Organigramm fehl, genau dieselben wie auf dem Stand vor Task_33 (Browserversion, nicht der Code).
