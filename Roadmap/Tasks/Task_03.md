# Task_03: Durchstich: Firma anlegen und anmelden

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_03.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Master-User legt eine Firma an, meldet sich mit seiner E-Mail-Adresse an und sieht die leere Startseite im abgenommenen Design. Der Task ist der kleinste Durchstich durch alle Schichten (Oberfläche, Schnittstelle, Logik, Datenbank, Tests) und beweist, dass Technik, Testwerkzeuge und Projektstruktur zusammenpassen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_01 und Task_02 sind archiviert (Design abgenommen). Das Projekt ist initialisiert: `docs/architecture.md` und `docs/testing.md` existieren.
- **Relevantes Vorwissen:** `docs/Konzept.md`, Abschnitte 4 (Architektur), 5.1 (Master-User, E-Mail als Login) und 13 (Lizenzen).
  - **Design:** abgenommenes Design laut `Roadmap/README.md`, Abschnitt „Design-Referenz“, und `docs/design.md` (Ansichten Grundgerüst, Anmeldung, „Firma anlegen“, leere Startseite). Maßgebliche Fassung des Design-Systems ist `docs/design/design-system.html`; die Token-Namen aus `docs/design.md` werden 1:1 zu CSS-Variablen (`[data-theme="dark"]` tauscht Werte, `[data-density="compact"]` die Dichte). Screens: `docs/design/screens/anmeldung.html` (Zustände `#normal`, `#laedt`, `#fehler`, `#firma`, `#firma-laedt`, `#firma-fehler`) und `docs/design/screens/geruest.html` (Zustände `#normal`, `#leer`, `#laedt`, `#fehler`); `#leer` ist die leere Startseite.
  - **Schrift und Symbole (aus Task_01):** Inter als WOFF2-Datei mit Lizenztext im Projekt einbinden, nicht von einem fremden Server (SIL OFL 1.1, Ausnahme für Schriften in `docs/architecture.md`). Symbole über das npm-Paket `lucide-react` (ISC); vor der Aufnahme Lizenz mit `npm view` prüfen. Beide erscheinen im automatisch erzeugten Verzeichnis der Fremdbausteine; die Lizenzprüfung muss die OFL-Ausnahme für Schriftdateien kennen.
  - **Technik:** Stack, Ordnerstruktur und Testbefehle stehen in `docs/architecture.md` und `docs/testing.md`.

## Umfang

**Gehört dazu:**

- Zentrale Stelle für alle Design-Token (Hell und Dunkel) im Code und ein Umschalter in der Oberfläche.
- Grundgerüst der Oberfläche nach Entwurf: Navigation, Kopfzeile, leere Startseite.
- Firma (Mandant) anlegen: Name, interne Mail-Domain, Betriebsart. In Version 1 lässt sich nur die Betriebsart „Simulation“ wählen.
- Master-User als erster menschlicher Akteur der Firma; E-Mail-Adresse ist der Login.
- Anmelden, Abmelden, Sitzung.
- Mandantentrennung im Datenzugriff von der ersten Tabelle an.
- Textschlüssel statt fest eingetragener Texte; ausgeliefert werden Deutsch und Englisch, mit einem Umschalter für die Sprache.
- Lizenzprüfung und automatisch erzeugtes Verzeichnis aller Fremdbausteine als Teil des Testlaufs.

**Gehört nicht dazu:**

- Weitere Akteure und das Organigramm (Task_05), Rechte (Task_06).
- Passwort zurücksetzen, Bestätigungsmail, Zwei-Faktor-Anmeldung. Es gibt in Version 1 keinen echten Mailversand.
- Installierbarkeit auf dem Handy als App (spätere Ausbaustufe).
- Betriebsart „Echtbetrieb“. Das Feld existiert, der Wert ist gesperrt.

## Hinweise und Tipps

- **Vollständig vor schön.** Ziel ist ein dünner Faden durch alle Schichten. Lieber eine karge Startseite, die wirklich aus der Datenbank kommt, als ein aufwendiges Gerüst ohne Unterbau.
- **Passwörter nie selbst verschlüsseln.** Das Hash-Verfahren kommt aus einer etablierten, weit verbreiteten Bibliothek mit freizügiger Lizenz. Hier ist Eigenbau ausdrücklich falsch; die Eigenbau-Regel des Konzepts (Abschnitt 13.2) gilt für Fachfunktionen, nicht für Kryptografie.
- **Gleiche Fehlermeldung für „unbekannte Adresse“ und „falsches Passwort“.** Sonst lässt sich über die Anmeldung herausfinden, wer ein Konto hat.
- **Die Mandanten-Kennung gehört in jeden Datensatz**, und zwar jetzt. Nachträglich einzubauen ist die teuerste Änderung im ganzen Projekt. Ein Test mit zwei Firmen belegt, dass Firma B nichts von Firma A sieht.
- **Die Betriebsart ist nach dem Anlegen unveränderlich** (Konzept, Abschnitt 4: nie Simulation und Echtbetrieb zugleich). Ein Test versucht die Änderung und erwartet eine Ablehnung.
- **Keine Gestaltungswerte im Code.** Farben, Abstände und Schriftgrößen kommen nur aus der Token-Datei. Eine automatische Prüfung, die fest eingetragene Farbwerte außerhalb der Token-Datei findet, spart später jede Diskussion.
- **Lizenzprüfung mit Gegenprobe.** Ein Test füttert die Prüfung mit einer erfundenen Abhängigkeit unter verbotener Lizenz und erwartet den Abbruch. Eine Prüfung, die nie anschlägt, beweist nichts. Sie muss auch indirekte Abhängigkeiten erfassen.
- **Vor jeder neuen Abhängigkeit die Lizenz prüfen** (Konzept, Abschnitt 13.1) und die aktuelle Dokumentation lesen, nicht aus dem Gedächtnis arbeiten.
- **Mandantentrennung doppelt absichern (Entwurfsentscheidung).** Neben der zentralen Prüfung im Anwendungscode zusätzlich den Zeilenschutz von PostgreSQL („Row Level Security“) vorsehen: Die Datenbank liefert dann nur Zeilen der Firma, die für die laufende Verbindung gesetzt ist, auch wenn eine Abfrage im Code den Filter vergisst. Ob das schon hier eingeschaltet wird oder erst in Task_06, hier entscheiden und in `Roadmap/README.md` festhalten; die Tabellen jetzt so anlegen, dass es ohne Umbau möglich ist (Mandanten-Kennung in jeder Zeile, kein Zugriff mit einer Datenbankrolle, die den Zeilenschutz umgeht).
- **Schreibweg noch vorläufig.** Task_04 führt den Aktionskatalog ein: Jede fachliche Änderung läuft dann über eine benannte Aktion (Grundregel 15 in `Roadmap/README.md`). Die Schreibvorgänge dieses Tasks (Firma anlegen, Nutzer anlegen) schlank halten und keinen eigenen, allgemeinen Schreibweg erfinden; Task_04 stellt sie auf Aktionen um.
- **Bezeichner festlegen.** Im Code heißen die Dinge englisch (Vorschlag in `Roadmap/README.md`, Abschnitt „Begriffe“). Was hier entschieden wird, gilt für alle Folge-Tasks; Abweichungen in der README nachtragen.

## Umsetzungsschritte

1. Design-Token aus `docs/design.md` in eine zentrale Stelle im Code übernehmen; Umschalter für Hell und Dunkel einbauen.
2. Grundgerüst der Oberfläche nach Entwurf bauen, alle Texte über Textschlüssel.
3. Datenmodell für Firma und Nutzer anlegen, mit Mandanten-Kennung und unveränderlicher Betriebsart.
4. „Firma anlegen“ Ende zu Ende umsetzen: Formular, Schnittstelle, Speicherung, Master-User.
5. Anmelden und Abmelden mit Sitzung umsetzen; Passwort-Hash aus etablierter Bibliothek.
6. Mandantentrennung im Datenzugriff zentral erzwingen, nicht in jeder einzelnen Abfrage.
7. Lizenzprüfung und Verzeichnis der Fremdbausteine in den Testlauf einhängen.
8. Tests schreiben, `Roadmap/README.md` um getroffene Grundsatzentscheidungen ergänzen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Firma anlegen erzeugt Firma und Master-User; danach gelingt die Anmeldung.
- Falsches Passwort und unbekannte Adresse werden mit derselben Meldung abgelehnt.
- Ein angemeldeter Nutzer von Firma A erhält keine Daten von Firma B (Abfrage und direkter Zugriff über Kennung).
- Die Betriebsart lässt sich nach dem Anlegen nicht ändern; „Echtbetrieb“ lässt sich nicht wählen.
- Ohne Anmeldung liefert jede geschützte Schnittstelle eine Ablehnung.
- Die Token-Stelle enthält alle Token aus `docs/design.md` für Hell und Dunkel.
- Die Lizenzprüfung bricht bei einer Abhängigkeit mit nicht erlaubter Lizenz ab (Gegenprobe) und läuft mit dem echten Bestand durch.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- [ ] Der dokumentierte Startbefehl aus `docs/` startet die Anwendung; im Browser lässt sich eine Firma anlegen und der Master-User anmelden.
- [ ] Die Startseite entspricht dem abgenommenen Entwurf (Abgleich per Bildschirmfoto in Hell und Dunkel, Desktop und Smartphone-Breite).
- [ ] Alle unter „Tests“ genannten Fälle sind durch Tests in `tests/` belegt und laufen grün.
- [ ] Die automatische Prüfung findet keine fest eingetragenen Farbwerte außerhalb der Token-Stelle.
- [ ] Das Verzeichnis der Fremdbausteine wird beim Testlauf erzeugt und enthält Name, Version und Lizenz jedes Bausteins.
- [ ] Im Repository liegen keine Geheimnisse (Schlüssel, Passwörter); `.gitignore` deckt lokale Konfiguration ab.

## Offene Fragen / Annahmen

- Annahme: In Version 1 kann jeder, der die Anwendung erreicht, eine Firma anlegen; es gibt keine Bestätigung per Mail. Für ein öffentliches gehostetes Angebot muss das später abgesichert werden.
- Annahme: Die interne Mail-Domain der Firma ist ein frei wählbarer Text und wird nur innerhalb der Plattform verwendet (Konzept, Abschnitt 5.1).
- Offen: Wird der Zeilenschutz der Datenbank (Row Level Security) schon in diesem Task eingeschaltet oder erst in Task_06? Spätestens Task_06 prüft ihn (siehe dort).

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
