# Task_06: Rechtemodell

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_06.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Jeder Akteur darf nur sehen und tun, was ihm erlaubt ist: Rollen dienen als Vorlagen, Rechte lassen sich pro Akteur einzeln erweitern oder beschneiden, sie gelten für einen Bereich, und niemand kann mehr Rechte vergeben, als er selbst hat. Die Prüfung greift an jeder Schnittstelle und gilt für Menschen und Agenten gleich.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_05 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 5), 5.1 (Rollen als Vorlagen, Geltungsbereich, Einstellen als Recht) und 5.2 (Rechte gelten auch beim Abruf).
  - **Aus Task_05:** Akteure, Organisationseinheiten, Hierarchie.
  - **Andockpunkte aus Task_04 (Stand 08.12.2026):** Der Aktionskatalog ruft vor jeder Aktion den Einhängepunkt `authorize({ tenantId, actor, action, permission, input })` auf (Typ `Authorizer` in `apps/server/src/actions/catalog.ts`, Antwort `{ allowed }` oder `{ allowed: false, reason }`); bis hierhin ist das der Platzhalter `allowAll` (`buildApp({ authorize })`, in Tests `createTestApp({ authorize })`). Jede Aktion nennt ihr Recht im Feld `permission` (bisher `tenant.create`, `actor.create`); Ergebnis bei Ablehnung `denied`, ohne Änderung und ohne Ereignis. Der Prüfpfad (`GET /api/events`, `/api/events/:id`) ist bis hierhin nur für den Master-User (`tenants.master_actor_id`) offen und antwortet sonst 403; das durch ein Einzelrecht ersetzen. Das Prüfprogramm `npm run audit:verify` liest bisher als Eigentümerrolle (`DATABASE_URL`); die eigene nur lesende Rolle steht noch aus.
  - **Andockpunkte aus Task_05 (Stand 08.12.2026):** Der Standard-Authorizer ist nicht mehr `allowAll`, sondern `masterUserOnly` (`apps/server/src/actions/provisional-authorizer.ts`: `tenant.create` immer, sonst nur der menschliche Master-User, Ablehnung mit `reason: 'master_user_only'`); ihn ersetzt dieser Task. Der Authorizer bekommt seit Task_05 einen zweiten Parameter `{ scope }` (Datenbankzugriff in der Firma, z. B. für Rollen und Stellen). Neue Rechte: `actor.create`, `actor.move`, `actor.deactivate`, `org_unit.create`. `catalog.check(scope, invocation, name)` fragt ein Recht ohne Ausführung; `GET /api/org-chart` liefert damit `permissions` (`createActor`, `moveActor`, `deactivateActor`, `createOrgUnit`), nach denen die Oberfläche Schaltflächen zeigt oder den Hinweis „ohne Bearbeitungsrechte“. Lesen des Organigramms ist für alle Angemeldeten offen. Konzept: Manager und Teamleiter dürfen Akteure in ihrem eigenen Zweig anlegen und verschieben (Zweig über `isWithin()` aus `packages/core/src/actors/org-chart.ts`).
  - **Aus Task_03 (Stand 08.12.2026):** Zeilenschutz ist bereits auf allen Firmentabellen eingeschaltet (`enable`, nicht `force`: die Anwendungsrolle ist nicht Eigentümer); die Anwendung verbindet sich als `industryfour_app` (ohne `BYPASSRLS`). Ausnahmen sind zwei `security definer`-Funktionen für Anmeldung und Sitzung (`auth_find_login`, `auth_find_session`). Der Test, dass jede Route ohne Anmeldung abgelehnt wird, zählt alle Routen über `app.routeCatalog` auf (`tests/integration/auth/protected-routes.test.ts`); dort lässt sich die Prüfung „jede Route hat ein Einzelrecht“ anschließen. Hier bleibt: den Zeilenschutz prüfen, die Zählung aller Tabellen als Test ergänzen und die Research-Frage dazu beantworten.
  - **Design:** vorhandene Bausteine laut `docs/design.md`; die Ansicht zur Rechteverwaltung ist kein abgenommener Kern-Screen und wird aus den Bausteinen zusammengesetzt.

## Umfang

**Gehört dazu:**

- Benannte Einzelrechte (Fähigkeiten) für alle bisher gebauten Aktionen: Akteure anlegen, verschieben und deaktivieren, Rechte vergeben, Prüfpfad lesen, Firmeneinstellungen ändern.
- Rollenvorlagen als Bündel von Rechten für die Rollen aus dem Konzept; beim Anlegen eines Akteurs werden sie übernommen.
- Abweichung pro Akteur: einzelne Rechte hinzufügen oder entziehen.
- Geltungsbereich je Recht: gesamte Firma oder eine Organisationseinheit samt Untereinheiten. Maschine und Projekt als Bereich sind im Modell vorgesehen und werden in Task_16 und Task_21 genutzt.
- Zentrale Prüfung an jeder Schnittstelle, für Einzelzugriffe und für Listen.
- Delegationsregel: Ein Akteur kann nur Rechte vergeben, die er selbst im selben oder größeren Bereich hat.
- Ansicht zur Rechteverwaltung je Akteur; Oberfläche zeigt nur erlaubte Aktionen.
- Bereits gebaute Funktionen (Tasks 03 bis 05) werden auf die Prüfung umgestellt.

**Gehört nicht dazu:**

- Freigaben für Rechteänderungen (Task_08).
- Datenklassen und was ein KI-Modell sehen darf (Task_09). Das ist eine zweite, unabhängige Schutzschicht.
- Rechte für Funktionen, die es noch nicht gibt. Jeder spätere Task ergänzt seine eigenen Einzelrechte.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_06-rechtemodell.md`](../../docs/research/Task_06-rechtemodell.md); Entscheidungstabelle als Testdaten in `tests/fixtures/permissions/decision-table.ts`.

- **Zu klärende Fragen:**
  - Welches Grundmodell passt: rollenbasiert mit Einzelabweichungen, attributbasiert oder beziehungsbasiert? Vor- und Nachteile für eine Hierarchie mit Bereichen.
  - Wie werden Geltungsbereiche über den Baum der Organisationseinheiten ausgewertet, auch nach Umhängen von Einheiten?
  - Wie lässt sich die Delegationsregel („nicht mehr vergeben, als man hat“) eindeutig formulieren und prüfen, auch bei Bereichen?
  - Was gilt bei Widerspruch zwischen Rollenvorlage, hinzugefügtem und entzogenem Einzelrecht?
  - Wie erzwingt man die Prüfung so zentral, dass eine neue Schnittstelle nicht versehentlich ungeprüft bleibt?
  - Wie filtert man Listen nach Rechten, ohne für jeden Eintrag einzeln zu prüfen?
  - Was passiert mit vergebenen Rechten, wenn der Vergebende sein eigenes Recht später verliert?
  - Wie ergänzt der Zeilenschutz von PostgreSQL („Row Level Security“) die Prüfung im Anwendungscode als zweite Sicherung der Mandantentrennung, und was kostet er an Aufwand und Leistung?
- **Vorgegebene Quellen / Normen / Referenzwerte:** nur als Lesetipp, keine Abhängigkeit: OpenFGA (beziehungsbasierte Rechte nach dem Zanzibar-Prinzip) und Cedar (Regelsprache für Rechte) als Vorbilder für Modell und Prüflogik; Dokumentation von PostgreSQL zu Row Level Security. Gebaut wird selbst in TypeScript.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_06-rechtemodell.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/Task_06-rechtemodell.md`

## Hinweise und Tipps

- **Standard ist „verboten“.** Ein Recht, das nicht ausdrücklich vorliegt, existiert nicht. Fehlt die Prüfung an einer Schnittstelle, muss der Aufruf scheitern, nicht durchgehen.
- **Die Aktion ist die Grenze der Rechte.** Jede Aktion aus dem Aktionskatalog (Task_04) nennt ihr Einzelrecht; die Prüfung greift beim Ausführen der Aktion, für Oberfläche und Agenten gleich. Die Liste der Einzelrechte ergibt sich so weitgehend aus dem Katalog. Lesende Schnittstellen deklarieren ihr Recht genauso.
- **Mandantentrennung auch in der Datenbank.** Zusätzlich zur Prüfung im Code den Zeilenschutz von PostgreSQL (Row Level Security) auf allen Tabellen mit Firmenkennung einschalten, falls Task_03 das nicht schon getan hat. Die Anwendung verbindet sich mit einer Datenbankrolle, die den Zeilenschutz nicht umgehen kann. Das Prüfprogramm der Hash-Kette (Task_04) braucht für alle Firmen eine eigene, nur lesende Rolle, die ausschließlich dieser Befehl nutzt.
- **Im Code nie nach Rollen fragen.** Geprüft wird ein Einzelrecht wie „Akteur anlegen“, niemals „ist Meister“. Nur so funktioniert das Beispiel aus dem Diktat: ein Meister, der ausnahmsweise niemanden einstellen darf.
- **Eine Prüfung, die Lücken selbst findet.** Ein Test zählt alle Schnittstellen der Anwendung auf und schlägt fehl, wenn eine davon keine Rechteprüfung deklariert. Dieser Test schützt alle späteren Tasks.
- **Listen filtern, nicht nur Einzelzugriffe.** Der häufigste Fehler ist eine geschützte Detailansicht neben einer ungeschützten Liste oder Suche.
- **Rechteänderungen sind Ereignisse** mit Vorher- und Nachher-Stand. Wer wem wann welches Recht gab, ist die erste Frage in jedem Sicherheitsvorfall.
- **Agenten sind kein Sonderfall.** Sie durchlaufen dieselbe Prüfung mit ihren eigenen Rechten. Jeder Sonderweg für Agenten wird später zur Lücke.
- **Entscheiden, wie Änderungen an einer Rollenvorlage wirken:** nur auf neu angelegte Akteure oder auch auf bestehende. Die Entscheidung in `Roadmap/README.md` festhalten; stillschweigende Rechteausweitung bei bestehenden Akteuren vermeiden.
- **Das Testorakel ist eine Entscheidungstabelle.** Aus dem Research entsteht eine Tabelle mit Fällen (Akteur, Recht, Bereich, erwartetes Ergebnis). Die Tests prüfen gegen diese Tabelle, nicht gegen die eigene Umsetzung.
- **Kein Fremd-Framework ohne Not.** Das Modell ist überschaubar und ein Kernstück des Produkts; im Zweifel selbst bauen (Konzept, Abschnitt 13.2). Wird doch eine Bibliothek gewählt, zuerst Lizenz prüfen.

## Umsetzungsschritte

1. Research abschließen und die Entscheidungstabelle als Testorakel festhalten.
2. Einzelrechte, Rollenvorlagen, Abweichungen und Geltungsbereiche im Datenmodell anlegen.
3. Zentrale Prüfung bauen und an allen bestehenden Schnittstellen einhängen; Standard ist Ablehnung.
4. Listen und Suchen nach Rechten filtern.
5. Vergabe und Entzug von Rechten mit Delegationsregel umsetzen, jeweils als Ereignis.
6. Rollenvorlagen für die Rollen aus dem Konzept anlegen.
7. Rechteverwaltung in der Oberfläche bauen; nicht erlaubte Aktionen ausblenden.
8. Den Test bauen, der ungeprüfte Schnittstellen findet; übrige Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Alle Fälle der Entscheidungstabelle aus dem Research.
- Ein Meister mit entzogenem Einstellungsrecht kann keinen Akteur anlegen, ein anderer Meister kann es.
- Ein Recht für eine Organisationseinheit wirkt in deren Untereinheiten, nicht in Nachbareinheiten.
- Ein Akteur kann kein Recht vergeben, das er selbst nicht hat, und keines für einen größeren Bereich als seinen eigenen.
- Listen enthalten nur Einträge aus dem erlaubten Bereich.
- Eine Schnittstelle ohne deklarierte Rechteprüfung lässt den Lücken-Test fehlschlagen.
- Jede Vergabe und jeder Entzug erzeugt ein Ereignis mit Vorher- und Nachher-Stand.
- Ein Agent mit denselben Rechten wie ein Mensch erhält dieselben Ergebnisse.
- Jede Aktion im Aktionskatalog nennt ein Einzelrecht; eine Aktion ohne Recht lässt den Lücken-Test fehlschlagen.
- Zeilenschutz: Eine Abfrage ohne Firmenfilter, direkt mit der Datenbankrolle der Anwendung ausgeführt, liefert nur Zeilen der gesetzten Firma; ohne gesetzte Firma liefert sie nichts.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [x] Die Aufarbeitung liegt in `docs/research/` und ist oben verlinkt; die Entscheidungstabelle ist als Testdaten in `tests/` abgelegt.
- [x] Alle unter „Tests“ genannten Fälle laufen grün.
- [x] Jede bestehende Schnittstelle und jede Aktion deklariert ihre Rechteprüfung; der Lücken-Test läuft grün.
- [x] Alle Tabellen mit Firmenkennung stehen unter Zeilenschutz (Row Level Security); ein Test zählt sie auf und schlägt bei einer ungeschützten Tabelle fehl.
- [x] Im Code gibt es keine Abfrage auf Rollenbezeichnungen zur Zugriffsentscheidung (per Suche belegt).
- [x] Die Rechteverwaltung verwendet nur Bausteine und Token des abgenommenen Design-Systems.
- [x] `Roadmap/README.md` beschreibt, wie ein späterer Task ein neues Einzelrecht anlegt und prüft.

## Offene Fragen / Annahmen

- Offen bis zum Research: Wirkung von Vorlagenänderungen auf bestehende Akteure und Verhalten bei nachträglichem Rechteverlust des Vergebenden. Ergebnis dem Nutzer mitteilen, falls es vom Konzept abweicht.
- Annahme: Ein ausdrücklich entzogenes Einzelrecht hat Vorrang vor der Rollenvorlage.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Entscheidung in Vertretung des Nutzers, 08.12.2026: Grundmodell rollenbasiert mit kopierten Vorlagen und Einzelrechten mit Bereich, ohne Verbotseinträge, selbst gebaut, Grund: überschaubar, als reine Funktion prüfbar; Verbote machen die Delegationsregel mehrdeutig (Research, Abschnitt Varianten).
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Änderungen an einer Rollenvorlage wirken nur auf neu angelegte Akteure, Grund: keine stille Rechteausweitung bei bestehenden Akteuren (festgehalten in `Roadmap/README.md`).
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Vergebene Rechte bleiben, wenn der Vergebende sein eigenes Recht später verliert, Grund: ein Entzug soll nicht unbemerkt Rechte Dritter ändern; Aufräumen geschieht ausdrücklich mit Ereignis.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Niemand ändert seine eigenen Rechte, der Spitze wird nichts genommen, Grund: keine Selbstermächtigung, immer ein Berechtigter an der Spitze.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die Annahme „ein entzogenes Einzelrecht hat Vorrang vor der Rollenvorlage“ ist gegenstandslos: Vorlagen werden kopiert, Entziehen löscht die Kopie; es gibt keinen Widerspruch zwischen Vorlage und Einzelrecht, Grund: einfacheres, eindeutiges Modell.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Organigramm lesen (Baum, Akteursliste) darf jeder Angemeldete; fremde Rechte nur mit `permission.read`, der Prüfpfad nur mit `audit.read` für den eigenen Bereich, Grund: Konzept 5.1, jeder soll sehen, wer zuständig ist.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: `tenant.update` ist als Einzelrecht angelegt, hat aber noch keine Aktion; `tenant.create` ist ein Gründungsrecht, erlaubt nur, solange die Firma nicht existiert, Grund: Firmeneinstellungen gibt es noch nicht; die Gründung hat noch keinen Akteur.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Ein Akteur ohne Bereich steht auf Firmenebene; ihn betreffen nur firmenweite Rechte, Grund: sonst könnte ein Bereichsleiter Akteure „außerhalb jedes Bereichs“ verändern.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: `npm run audit:verify` läuft als eigene nur lesende Rolle `industryfour_audit` (`AUDIT_DATABASE_URL`), ohne Rückgriff auf `DATABASE_URL`, Grund: Prüfprogramm braucht weder Schreib- noch Eigentümerrechte.
- Entscheidung in Vertretung des Nutzers, 08.12.2026: Die beiden Fehler aus Task_05 sind mitbehoben: alle Feldfehler von „Stelle besetzen“ beim ersten Absenden (Regeln im Eingabeschema `s.object(..., { rules })`), Seitenfeld nach Antippen einer Stelle im Blick und mit Fokus, Grund: Auftrag der koordinierenden Sitzung.
- Schaltflächen im Organigramm bleiben „Recht irgendwo“ (`catalog.check` ohne Orte); erst der Server entscheidet am Ort. Wer `actor.move` nur für Halle 1 hat, sieht „Verschieben“ auch bei einer Stelle außerhalb und bekommt beim Speichern „Dafür fehlt dir das Recht.“ Die Vorlagenauswahl beim Anlegen zeigt alle Vorlagen; nicht gebbare lehnt der Server ab.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Research mit Entscheidungstabelle O-01 bis O-38 (`docs/research/Task_06-rechtemodell.md`, Testdaten `tests/fixtures/permissions/decision-table.ts`); Einzelrechte, Bereiche, Rollenvorlagen und Prüfung als reine Funktionen in `packages/core/src/permissions/`; Tabelle `actor_permissions` (Migration `0004_permissions.sql`); `rightsAuthorizer` ersetzt `masterUserOnly`; Aktionen nennen ihre Orte (`locate`); Routen deklarieren `config.access`; Aktionen `permission.grant`/`permission.revoke` mit Ereignissen samt Vorher/Nachher; Prüfpfad nach `audit.read`-Bereich in SQL gefiltert; Lücken-Test, Zeilenschutz-Test, nur lesende Rolle für `audit:verify`; Oberfläche: Schaltfläche „Rechte“, Seitenfeld „Rechte von …“, Vorlagenauswahl in „Stelle besetzen“. Abweichung: keine Verbotseinträge (siehe Notizen); Vorlagenrechte stehen im Ereignis `actor.created` statt als eigene Ereignisse, damit Nummern und Ereigniszahl bestehender Abläufe gleich bleiben.
- **Learnings & Stolpersteine:** Strings in Ereignis-Nutzdaten dürfen kein `@` enthalten (Prüfung auf Freitext), darum heißen Rechte im Ereignis `perm:scopeKey` (z. B. `actor.create:org_unit:<id>`). Ein Akteur ohne Einheit liegt auf Firmenebene: wer Akteure mit Bereichsrecht anlegt, muss Einheit und Vorgesetzten im eigenen Bereich wählen. Bildvergleich nach einem Klick: Seite zurückscrollen und Zeiger wegbewegen (`design-match.spec.ts`, `org-chart-rights`), sonst stehen feste Leisten und Hover anders.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen oben und `docs/architecture.md`, „Entschieden in Task_06“.
- **Auswirkungen auf Folge-Tasks:** Jede neue Aktion und Route braucht ein Einzelrecht bzw. `config.access` (Anleitung in `Roadmap/README.md`, Eintrag Task_06); Andockpunkte in Task_07, 08, 09, 12, 16 und 21 eingetragen. Task_08 ergänzt die Stufe „nur mit Freigabe“; Task_16/21 schalten die Bereiche `project`/`machine` frei.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/permissions`, `npx vitest run --project integration tests/integration/permissions tests/integration/db`, `npx playwright test tests/e2e/rights.spec.ts`. `.env` braucht `AUDIT_DATABASE_URL` (siehe `.env.example`); `npm run db:migrate` legt die Rolle an. Testfirmen: Gründer hat die Vorlage `ceo`, andere Akteure ohne `roleTemplate` haben keine Rechte.
