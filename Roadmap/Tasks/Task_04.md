# Task_04: Ereignisprotokoll und Prüfpfad

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_04.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Jede Änderung im System wird als unveränderliches Ereignis mit Urheber, Zeitpunkt, Anlass und betroffenem Objekt gespeichert und ist in einer Prüfpfad-Ansicht einsehbar. Das Ereignisprotokoll ist die Grundlage für Wissensdatenbank, Ursachenforschung und die Nachvollziehbarkeit jeder Agenten-Aktion (Konzept, Leitprinzip 2).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_03 ist archiviert.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 2), 5.2 (Ereignisse als Inhalt der Wissensdatenbank) und 5.5 (Prüfpfad).
  - **Aus Task_03:** Datenmodell für Firma und Nutzer, zentrale Mandantentrennung. Erkenntnisse in `Roadmap/Archiv/Task_03.md` lesen.
  - **Design:** abgenommenes Design laut `Roadmap/README.md` und `docs/design.md` (Baustein „Eintrag im Ereignisstrom“, Tabelle).

## Umfang

**Gehört dazu:**

- Ereignisspeicher: nur anfügen, nie ändern oder löschen.
- Ereignisfelder: Firma, Urheber (Akteur oder „System“), Zeitpunkt, Ereignisname, betroffenes Objekt, Anlass (auslösendes Ereignis, später Aufgabe oder Freigabe), Nutzdaten, Datenklasse.
- Eine einzige Funktion zum Schreiben von Ereignissen, die alle Module verwenden.
- Die Vorgänge aus Task_03 (Firma angelegt, Nutzer angelegt, angemeldet, Anmeldung fehlgeschlagen) erzeugen Ereignisse.
- Prüfpfad-Ansicht: Liste mit Filter nach Zeitraum, Urheber, Objekt und Ereignisname; Detailansicht eines Ereignisses.

**Gehört nicht dazu:**

- Suche und Fragen an das Wissen (Task_13).
- Verknüpfungen zwischen Stammdaten und semantische Suche (spätere Ausbaustufe 4).
- Rechteprüfung auf den Prüfpfad (Task_06). Bis dahin sieht ihn nur der Master-User.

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

## Umsetzungsschritte

1. Uhr-Schnittstelle einführen und im bestehenden Code verwenden.
2. Ereignisspeicher mit den genannten Feldern anlegen und gegen Ändern und Löschen schützen.
3. Zentrale Schreibfunktion bauen, die im Datenbankvorgang der auslösenden Änderung läuft.
4. Vorgänge aus Task_03 auf Ereignisse umstellen.
5. Schnittstelle zum Lesen mit Filtern und Blättern bauen.
6. Prüfpfad-Ansicht nach Entwurf umsetzen.
7. Namensmuster und Felder in `Roadmap/README.md` dokumentieren, Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder Vorgang aus Task_03 erzeugt genau ein Ereignis mit korrektem Urheber, Objekt und Namen.
- Schlägt die fachliche Änderung fehl, existiert auch kein Ereignis, und umgekehrt.
- Ändern und Löschen eines Ereignisses ist nicht möglich.
- Ereignisse von Firma A sind für Firma B nicht sichtbar.
- Filter nach Zeitraum, Urheber, Objekt und Name liefern die erwarteten Einträge; Blättern liefert keine Dopplungen.
- Im Ereignis einer Anmeldung steht kein Passwort und keine Sitzungskennung.
- Mit einer Test-Uhr tragen Ereignisse exakt die vorgegebene Zeit.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [ ] Im gesamten Code gibt es genau eine Stelle, die Ereignisse schreibt; kein Modul liest die Systemzeit an der Uhr-Schnittstelle vorbei.
- [ ] Die Prüfpfad-Ansicht entspricht dem abgenommenen Design (Abgleich per Bildschirmfoto).
- [ ] `Roadmap/README.md` beschreibt das Namensmuster der Ereignisse und die Uhr-Schnittstelle.

## Offene Fragen / Annahmen

- Annahme: Ereignisse werden in Version 1 unbegrenzt aufbewahrt. Löschfristen und Auskunftsrechte nach Datenschutzrecht sind für den Echtbetrieb zu klären, nicht für die Simulation.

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
