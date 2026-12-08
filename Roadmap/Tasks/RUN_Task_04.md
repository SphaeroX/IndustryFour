# Task_04: Ereignisprotokoll und Prüfpfad

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_04.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Jede Änderung im System wird als unveränderliches Ereignis mit Urheber, Zeitpunkt, Anlass und betroffenem Objekt gespeichert und ist in einer Prüfpfad-Ansicht einsehbar. Das Ereignisprotokoll ist die Grundlage für Wissensdatenbank, Ursachenforschung und die Nachvollziehbarkeit jeder Agenten-Aktion (Konzept, Leitprinzip 2). Die Ereignisse sind je Firma über eine Hash-Kette verbunden, sodass eine nachträgliche Änderung auffällt. Zusammen mit dem Protokoll entsteht das Grundgerüst des Aktionskatalogs: Jede fachliche Änderung läuft über eine benannte Aktion, die im selben Datenbankschritt ihr Ereignis schreibt (Konzept, Abschnitt 4).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_03 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 2), 5.2 (Ereignisse als Inhalt der Wissensdatenbank) und 5.5 (Prüfpfad).
  - **Aus Task_03:** Datenmodell für Firma und Nutzer, zentrale Mandantentrennung. Erkenntnisse in `Roadmap/Archiv/Task_03.md` lesen.
  - **Andockpunkte aus Task_03 (Stand 08.12.2026):** `createTenant()` in `apps/server/src/tenants/create-tenant.ts` schreibt Firma, Master-User und Zugangsdaten noch direkt in einer Transaktion; sie wird zur Aktion „Firma anlegen“. Anmeldung und Fehlschlag liegen in `apps/server/src/auth/login.ts`. Die Startseite (`apps/web/src/pages/home-page.tsx`, Liste „Erste Schritte“) zeigt „Firma angelegt“ bisher aus `tenants.created_at` (`TenantView.founder`/`createdAt`); auf das echte Ereignisprotokoll umstellen. Zeitstempel setzt bisher die Datenbank mit `now()` (auch Ablauf der Sitzung); mit der Uhr-Schnittstelle entscheiden, welche davon zur fachlichen Zeit gehören. Zeilenschutz ist eingeschaltet: Die Ereignistabelle braucht Richtlinie und Rechte für `industryfour_app` wie in `0001_tenants_actors_sessions.sql`; das Prüfprogramm der Hash-Kette läuft als Eigentümerrolle oder je Firma über `withTenant()`. Eingaben prüfen bisher handgeschriebene Funktionen in `packages/core` (`validateCreateTenantInput`, `validateLoginInput`); die Schema-Bibliothek für Aktionen kann sie ablösen.
  - **Design:** abgenommenes Design laut `Roadmap/README.md` und `docs/design.md` (Baustein „Eintrag im Ereignisstrom“, Tabelle).

## Umfang

**Gehört dazu:**

- Ereignisspeicher: nur anfügen, nie ändern oder löschen.
- Ereignisfelder: Firma, Urheber (Akteur oder „System“), Zeitpunkt, Ereignisname, betroffenes Objekt, Anlass (auslösendes Ereignis, später Aufgabe oder Freigabe), Nutzdaten, Datenklasse.
- Eine einzige Funktion zum Schreiben von Ereignissen, die alle Module verwenden.
- **Hash-Kette je Firma:** Jedes Ereignis trägt den Hash seines Vorgängers in derselben Firma und seinen eigenen Hash über die gehashten Felder.
- **Prüfprogramm als Befehl** (zum Beispiel `npm run audit:verify`): rechnet die Kette einer Firma oder aller Firmen nach, ohne die Anwendung zu starten, und meldet die erste Bruchstelle (Firma, Ereignis, erwarteter und gefundener Hash).
- **Grundgerüst des Aktionskatalogs:** eine Aktion registrieren (eindeutiger Name, festes Eingabeschema, benötigtes Einzelrecht als Platzhalter, Ereignisname) und ausführen. Ausführen heißt: Eingabe gegen das Schema prüfen, Rechteprüfung aufrufen, fachliche Änderung und Ereignis im selben Datenbankschritt schreiben.
- Die Vorgänge aus Task_03 (Firma angelegt, Nutzer angelegt, angemeldet, Anmeldung fehlgeschlagen) erzeugen Ereignisse; die ändernden Vorgänge (Firma anlegen, Nutzer anlegen) laufen als Aktionen.
- Prüfpfad-Ansicht: Liste mit Filter nach Zeitraum, Urheber, Objekt und Ereignisname; Detailansicht eines Ereignisses.

**Gehört nicht dazu:**

- Suche und Fragen an das Wissen (Task_13).
- Verknüpfungen zwischen Stammdaten und semantische Suche (spätere Ausbaustufe 4).
- Rechteprüfung auf den Prüfpfad (Task_06). Bis dahin sieht ihn nur der Master-User.
- Die echte Rechteprüfung in Aktionen (Task_06), Freigaben für Aktionen (Task_08) und Aktionen als Werkzeuge der Agenten (Task_12). Hier entsteht nur die Stelle, an der diese Prüfungen später greifen.
- Externe Verankerung der Kette (etwa bei einem Zeitstempeldienst) und „Löschen trotz Kette“ (personenbezogene Inhalte verschlüsselt ablegen und durch Vernichten des Schlüssels löschen). Beides ist ein späteres Thema (Konzept, Abschnitt 5.5).

## Hinweise und Tipps

- **Ereignis und Änderung im selben Datenbankvorgang schreiben.** Schlägt eines fehl, schlägt beides fehl. Ein nachträglich geschriebenes Ereignis fehlt genau dann, wenn man es braucht.
- **„Nur anfügen“ technisch erzwingen**, nicht nur versprechen: keine Funktion zum Ändern oder Löschen anbieten und, wo die Datenbank es erlaubt, die Tabelle entsprechend schützen. Ein Test versucht beides.
- **Den Anlass von Anfang an mitführen.** Das Feld „ausgelöst durch“ verbindet später Kundenanfrage, Aufgabe, Agentenlauf, Freigabe und Buchung zu einer Kette. Ohne dieses Feld ist die Ursachenforschung der Ausbaustufe 7 nicht möglich.
- **Einheitliche Ereignisnamen** nach dem Muster Objekt und Vorgang (zum Beispiel `tenant.created`, `user.login_failed`). Das Muster in `Roadmap/README.md` festhalten.
- **Keine Geheimnisse in Nutzdaten.** Passwörter, Sitzungskennungen und später Zugangsdaten und API-Schlüssel dürfen nie in einem Ereignis stehen. Ein Test prüft das für die Anmeldung.
- **Zwei Zeitfelder vorsehen:** die echte Uhrzeit und ein zunächst leeres Feld für die Simulationszeit. Task_17 führt die Simulationsuhr ein; ein fehlendes Feld bedeutet dann einen Umbau aller Ereignisse.
- **Die Zeit kommt aus einer austauschbaren Uhr**, nicht direkt aus der Systemzeit. Diese Uhr-Schnittstelle hier einführen; Fristen, Budgets und Simulation hängen später daran.
- **Die Datenklasse ist vorerst nur ein Feld** mit sicherem Standardwert. Ihre Wirkung bekommt sie in Task_09.
- **Auf Menge achten.** Die Liste braucht Blättern und einen Index auf Firma und Zeit; in der Simulation entstehen schnell zehntausende Ereignisse.
- **Aktionen sind der einzige Schreibweg.** Ab diesem Task schreibt keine Stelle mehr an einer Aktion vorbei fachliche Daten (Grundregel 15 in `Roadmap/README.md`). Dieselbe Aktion ist später Bedienweg der Oberfläche, Werkzeug der Agenten (Task_12) und Grenze der Rechte (Task_06). Deshalb das Eingabeschema maschinenlesbar halten: Task_12 leitet daraus die Werkzeugbeschreibung für das Modell ab.
- **Den Katalog schmal anfangen.** Registrieren, nachschlagen, ausführen; dazu je Aktion ein Merkmal, ob sie freigabepflichtig sein kann (Wirkung in Task_08), ob sie lesend, schreibend oder unumkehrbar ist und ob sie Außenwirkung hat (Geld, Nachricht nach außen, sensible Stammdaten wie Bankverbindungen; Wirkung in Task_12). Keine Oberfläche für den Katalog.
- **Hash-Kette sauber bauen.** Gehasht wird eine eindeutige, feste Darstellung der Felder (gleiche Reihenfolge, gleiche Zahlen- und Zeitformate), sonst ändert sich der Hash ohne echte Änderung. Die Reihenfolge je Firma muss eindeutig sein (laufende Nummer je Firma); zwei gleichzeitige Schreibvorgänge dürfen nicht denselben Vorgänger verwenden. Das erste Ereignis einer Firma hat einen festen Startwert als Vorgänger.
- **Personenbezogenes nicht in den gehashten Teil.** Namen, E-Mail-Adressen und freie Texte über Personen stehen nicht im gehashten Teil des Ereignisses, sondern nur ein Verweis (Kennung des Akteurs oder Datensatzes). So bleibt späteres Löschen möglich, ohne die Kette zu brechen. Welche Felder gehasht werden, in `Roadmap/README.md` festhalten.
- **Das Prüfprogramm ist eigenständig.** Es liest nur die Datenbank und rechnet nach; es nutzt nicht dieselbe Funktion, die beim Schreiben den Hash bildet, sondern eine eigene, kleine Umsetzung derselben Regel. Sonst bestätigt ein Fehler sich selbst.

## Umsetzungsschritte

1. Uhr-Schnittstelle einführen und im bestehenden Code verwenden.
2. Ereignisspeicher mit den genannten Feldern anlegen und gegen Ändern und Löschen schützen.
3. Zentrale Schreibfunktion bauen, die im Datenbankvorgang der auslösenden Änderung läuft und die Hash-Kette fortschreibt.
4. Prüfprogramm für die Kette als eigenen Befehl bauen und in `docs/testing.md` oder `docs/architecture.md` dokumentieren.
5. Grundgerüst des Aktionskatalogs bauen (registrieren, Eingabe prüfen, Rechteprüfung als Einhängepunkt, Änderung und Ereignis in einem Datenbankschritt).
6. Vorgänge aus Task_03 auf Ereignisse umstellen; Firma anlegen und Nutzer anlegen als Aktionen.
7. Schnittstelle zum Lesen mit Filtern und Blättern bauen.
8. Prüfpfad-Ansicht nach Entwurf umsetzen.
9. Namensmuster, gehashte Felder und das Anlegen einer Aktion in `Roadmap/README.md` dokumentieren, Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder Vorgang aus Task_03 erzeugt genau ein Ereignis mit korrektem Urheber, Objekt und Namen.
- Schlägt die fachliche Änderung fehl, existiert auch kein Ereignis, und umgekehrt.
- Ändern und Löschen eines Ereignisses ist nicht möglich.
- Ereignisse von Firma A sind für Firma B nicht sichtbar.
- Filter nach Zeitraum, Urheber, Objekt und Name liefern die erwarteten Einträge; Blättern liefert keine Dopplungen.
- Im Ereignis einer Anmeldung steht kein Passwort und keine Sitzungskennung.
- Mit einer Test-Uhr tragen Ereignisse exakt die vorgegebene Zeit.
- Jedes Ereignis trägt den Hash seines Vorgängers in derselben Firma; die Ketten zweier Firmen sind unabhängig.
- Das Prüfprogramm meldet eine unveränderte Kette als in Ordnung. Wird in einem Test ein Ereignis an der Schutzschicht vorbei direkt in der Datenbank verändert oder gelöscht, meldet es genau dieses Ereignis als erste Bruchstelle.
- Gleichzeitig geschriebene Ereignisse derselben Firma ergeben eine lückenlose, gültige Kette.
- Im gehashten Teil eines Ereignisses stehen keine Namen oder E-Mail-Adressen, nur Verweise.
- Eine Aktion mit ungültiger Eingabe wird abgelehnt und schreibt weder Änderung noch Ereignis; eine gültige Aktion schreibt beides im selben Datenbankschritt.
- Eine Aktion, deren Rechteprüfung ablehnt (im Test mit einer verweigernden Prüfung), ändert nichts.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [ ] Im gesamten Code gibt es genau eine Stelle, die Ereignisse schreibt; kein Modul liest die Systemzeit an der Uhr-Schnittstelle vorbei.
- [ ] Fachliche Daten werden nur über Aktionen des Katalogs geschrieben; eine automatische Prüfung im Testlauf findet keine schreibenden Datenbankzugriffe außerhalb der Aktionen und des Ereignisspeichers.
- [ ] Der Befehl für das Prüfprogramm ist in `docs/` dokumentiert und läuft gegen die Testdatenbank ohne Befund durch.
- [ ] Die Prüfpfad-Ansicht entspricht dem abgenommenen Design (Abgleich per Bildschirmfoto).
- [ ] `Roadmap/README.md` beschreibt das Namensmuster der Ereignisse, die Uhr-Schnittstelle, die gehashten Felder und das Anlegen einer Aktion.

## Offene Fragen / Annahmen

- Annahme: Ereignisse werden in Version 1 unbegrenzt aufbewahrt. Löschfristen und Auskunftsrechte nach Datenschutzrecht sind für den Echtbetrieb zu klären, nicht für die Simulation.
- Offene Entwurfsfrage (nicht Teil von Version 1): Wie wird die Kette später außerhalb des Systems verankert (etwa regelmäßig bei einem Zeitstempeldienst), damit auch der Betreiber sie nicht unbemerkt neu schreiben kann? Und wie wird „Löschen trotz Kette“ umgesetzt (personenbezogene Inhalte getrennt und verschlüsselt ablegen, Löschen durch Vernichten des Schlüssels)? Ob das rechtlich als Löschung gilt, ist ungeprüft. Der Aufbau dieses Tasks (nur Verweise im gehashten Teil) soll beides ermöglichen.
- Annahme: Anmeldevorgänge (angemeldet, Anmeldung fehlgeschlagen) sind Ereignisse, aber keine Aktionen, weil sie keine fachlichen Daten ändern.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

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
