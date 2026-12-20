# Task_35 – Basis-Chat für alle: Aufarbeitung

Stand: 20.12.2026. Grundlage: Auftrag des Nutzers vom 20.12.2026 („Ein genereller Chat ist immer als basic vorhanden für jeden … informativ, aber auch auf alles Zugriff, oberflächlich ohne Details … aber nicht in der HR, was einer verdient“), der abgenommene Entwurf `docs/design/screens/knoten.html#chat` und `#chat-offen`, `docs/Konzept.md` Abschnitte 5.2, 5.3 und 5.7, die eigenen Aufarbeitungen zu Platzhaltern ([Task_10](Task_10-platzhalter-verfahren.md)) und zu Rollen ([Task_33](Task_33-rollen-und-sonderrechte.md)). Der Nutzer hat am 20.12.2026 erklärt, dass er Recherchen nicht abnehmen muss („Auch bei der Recherche et cetera muss ich nichts abnehmen“); die verlangte Freigabe gilt damit als erteilt, die Regel und das Testorakel stehen hier zur Information.

Ergebnis: Jede Quelle wird **vor** dem Modellaufruf in genau eine von drei Sichten eingeordnet: **Einzelheit** (der volle Text), **Überblick** (nur feste Felder) oder **gar nicht**. Personaldaten und streng vertrauliche Quellen sind immer „gar nicht“, vertrauliche nur mit Zugriff der Rolle auf das Modul der Quelle, interne ohne eigenen Lesezugriff nur im Überblick. Fragen nach Personaldaten bekommen eine feste, immer gleiche Antwort ohne Suche und ohne Modell. Testorakel in Abschnitt 7.

## 1. Quellen

| Kürzel | Quelle | Wofür |
|---|---|---|
| [OWASP-LLM02] | OWASP Top 10 for LLM Applications 2025, *LLM02:2025 Sensitive Information Disclosure*. https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/ | Was das Modell nicht sieht, kann es nicht verraten; Filtern vor dem Modell statt Ausgabefilter |
| [OWASP-LLM08] | OWASP Top 10 for LLM Applications 2025, *LLM08:2025 Vector and Embedding Weaknesses*. https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/ | Wissensabruf mit Zugriffsfiltern („permission-aware retrieval“), Abfluss über Mandanten- und Rollengrenzen |
| [Denning79] | D. E. Denning, P. J. Denning: *Data Security*, ACM Computing Surveys 11(3), 1979. https://doi.org/10.1145/356778.356782 | Inferenzkontrolle: Einzelwerte aus Summen und mehreren harmlosen Angaben erschließen |
| [DSGVO] | Verordnung (EU) 2016/679, Art. 9 (besondere Kategorien, u. a. Gesundheitsdaten) und Art. 88 (Beschäftigtendaten). https://eur-lex.europa.eu/eli/reg/2016/679/oj | Welche Angaben als Personaldaten gelten |
| [Task_10] | `docs/research/Task_10-platzhalter-verfahren.md` | Datenklassen entscheiden, welches Modell eine Quelle lesen darf |

Hinweis: Das Netz dieser Sitzung lässt die genannten Seiten nicht zu; die Angaben stammen aus dem Wissen des Bearbeiters und sind beim nächsten Zugang zu prüfen. Keine Formel wird übernommen, nur Grundsätze.

## 2. Begriffe

- **Treffer** `h` der Wissenssuche (Task_13): Art (`task`, `event`, `actor`, `org_unit`, `message`, `project_message`, `document`, `machine_log`), Datenklasse `k(h) ∈ {öffentlich, intern, vertraulich, streng vertraulich}`, Text.
- **Gesehen** `g(h)`: Der Fragende sieht die Quelle über den normalen Lesepfad (heutige Suche: Aufgaben nach `taskVisibility`, Ereignisse nach `audit.read`, Postfach nur das eigene, Projekträume und Dokumente nur sichtbarer Projekte, Logbuch mit `machine.read`).
- **Modul** `m(h)` (Task_34, `MODULES`): Aufgabe → Aufgaben; Postfach → Postfach, außer dem eigenen Postfach (gesendet oder empfangen), das immer das eigene ist und keine Modulschranke hat (sonst sähe ein Agent ohne `message.read` seine eigene Post nicht mehr); Projektraum und Dokument → Projekträume; Logbuch → Maschinen; Organigramm (Stellen, Einheiten) → keines; Ereignis nach dem Namen (Abschnitt 4).
- **Zugriff auf ein Modul** `z(m)`: Der Fragende hält mindestens ein Recht der Stufe „Ansehen“ dieses Moduls, aus der Rolle oder als Sonderrecht, in irgendeinem Bereich. Die Rolle CEO hat jedes Modul.
- **Personaldaten** `p(h)`: Verträge, Gehälter und Löhne, Bewertungen, Krankmeldungen [DSGVO]. Im System heute: Lohnbuchungen (`payroll.*`), Buchungen und Zahlungen der Art `payroll`/`payroll_payment`, jedes Ereignis, dessen Angaben ein Gehalts- oder Lohnfeld tragen (Schlüssel mit `salary`, `wage`, `payroll`). Stellen, Rollen und Rechte (wer welche Stelle hat) sind **keine** Personaldaten im Sinne des Basis-Chats; sie sind Organigramm (intern) bzw. Ereignisse des Moduls Personal (vertraulich, also nur mit dessen Zugriff).

## 3. „Überblick ohne Einzelheiten“: betrachtete Varianten

| Variante | Vorteile | Nachteile |
|---|---|---|
| A. Nur filtern: nur gesehene Quellen (heute) | einfach, schon geprüft | kein Überblick: die Mitarbeiterin an der Anlage findet die Prüfanweisung aus einem fremden Projekt nicht; widerspricht dem Auftrag |
| B. Alles lesen, Modell fasst zusammen („nenne keine Einzelheiten“) | wenig Code | nicht prüfbar, das Modell sieht alles und kann es verraten [OWASP-LLM02]; mit dem Testmodell nicht zu belegen |
| C. Feste Überblicksfelder je Quellenart, vor dem Modell | prüfbar mit dem Testmodell (die Eingabe des Modells wird geprüft), keine Abhängigkeit vom Modellverhalten | je Quellenart festzulegen; neue Quellen brauchen eine Entscheidung |
| D. Filter nur nach Datenklasse | einfach | Personaldaten können „intern“ eingestuft sein; Postfach und Räume wären für alle lesbar |

**Gewählt: C mit A als Grundlage.** Gesehene Quellen bleiben Einzelheiten (wie bisher), nicht gesehene kommen nur über feste Überblicksfelder dazu. (Ein erster Entwurf gab auch Aufgaben im Überblick mit Titel und Zustand; er widersprach dem Test aus Task_13, dass nicht sichtbare Aufgaben nie eine Quelle sind, und wurde verworfen.) Was „Überblick“ heißt, folgt dem Entwurf („intern: ja, im Überblick: Produkte, Arbeitsanweisungen, Prüfmerkmale, Projekte“):

| Quellenart | Überblick (nicht gesehen, intern oder öffentlich) |
|---|---|
| Dokument | nur **freigegebene** Fassung: Titel, Typ, Fassung und Inhalt der freigegebenen Fassung (Arbeitsanweisungen, Prüfmerkmale, Produktangaben sind freigegebenes Firmenwissen). Entwürfe nie. |
| Logbuch der Maschinen | Maschine, Störung, Eintrag (Lehren aus Störungen); als Verfasser nur „Mensch“ oder „Agent“, kein Name |
| Aufgabe | kein Überblick: Aufgaben stehen nicht in der Liste des Entwurfs, und eine Quelle, die der Fragende nicht öffnen kann, hilft ihm nicht (Task_13 hält fest: nicht sichtbare Aufgaben sind nie eine Quelle) |
| Ereignis, Postfach, Projektraum | kein Überblick (Gespräche und Prüfpfad sind Einzelheiten; Postfächer sind privat) |
| Organigramm | wie bisher für alle (es war schon für alle lesbar) |

## 4. Modul eines Ereignisses

Nach dem ersten Teil des Namens: `task`, `task_type` → Aufgaben; `message`, `inbox` → Postfach; `customer_request`, `offer`, `sales_order`, `market_offer`, `invoice` → Aufträge und Angebote; `stock`, `goods_receipt`, `purchase_order`, `supplier`, `supplier_invoice`, `supplier_message` → Lager; `ledger`, `payment`, `bank` → Hauptbuch; `machine`, `machine_fault`, `machine_maintenance`, `production_order` → Maschinen; `project`, `document` → Projekträume; `actor`, `permission`, `role`, `org_unit` → Personal; `knowledge`, `chat` → Chat; alles andere ohne Modul (dann gilt für vertrauliche Ereignisse: nur wer `audit.read` hat, sah es schon, und ohne Modul gibt es keine Modulschranke).

## 5. Entscheidungsregel (vor dem Modellaufruf)

1. `p(h)` → gar nicht.
2. `k(h) = streng vertraulich` → gar nicht (auch für die Rolle CEO und für Agenten).
3. `k(h) = vertraulich` → Einzelheit, wenn `g(h)` und (`m(h)` leer oder `z(m(h))`); sonst gar nicht.
4. `k(h) ∈ {intern, öffentlich}` und `g(h)` → Einzelheit.
5. `k(h) = öffentlich`, nicht gesehen, Quellenart mit Überblick → Einzelheit (öffentlich heißt mit Einzelheiten).
6. `k(h) = intern`, nicht gesehen, Quellenart mit Überblick → Überblick (Abschnitt 3).
7. sonst gar nicht.

**Zusammensetzen verhindern [Denning79]:** Personaldaten erreichen das Modell nie, auch nicht als Summe (die Lohnsumme ist eine Lohnbuchung, Regel 1). Überblicksfelder enthalten keine Namen von Zuständigen und keine Beträge aus Personalbuchungen. Die Suche hat keine Quelle für Buchungszeilen; Zahlen liest der Chat nur über `knowledge.figure` (Anzahlen, keine Gehälter).

**Fragen nach Personaldaten:** Die Frage wird vor der Suche geprüft (Wortliste: Gehalt, Lohn, Lohnsumme, verdienen einer Person, Krankmeldung, Arbeitsvertrag, Beurteilung …; englisch ebenso). Trifft sie, antwortet der Chat ohne Suche und ohne Modell mit dem festen Text „Dazu kann ich nichts sagen: Gehälter und andere Personaldaten gehören nicht zum Basis-Chat. Fragen dazu beantwortet die Personalabteilung.“ (Status `personnel`). Der Text ist immer derselbe, egal ob es Daten gibt; er verrät also nichts. **Die Schutzwirkung liegt in Regel 1**, die Wortliste sorgt nur für die freundliche Antwort; eine Frage, die durch die Liste schlüpft, findet trotzdem keine Personaldaten. Fragen nach dem Verdienst der Firma („Was verdienen wir an der S-208?“) zählen nicht dazu.

**Basis-Recht:** `knowledge.search` an der eigenen Stelle gehört zu jeder Rolle, auch „Ohne Rolle“, und lässt sich nicht nehmen (`role.set_access` und `role.update` lehnen das mit `base_chat` ab). Für Agenten gilt dasselbe Recht, sie nutzen es nur, wenn ihr Werkzeug `knowledge.search` gewählt ist, mit derselben Regel. Die Rolle CEO sieht wegen ihrer Rechte alles außer Regel 1 und 2.

**Einstellung am Unternehmen:** In Version 1 zeigt der Unternehmensknoten die Regel nur an. Eine Einstellung, die mehr freigibt, widerspräche Regel 1 und 2; eine, die weniger freigibt, nähme den Basis-Chat, der nicht entziehbar ist. Deshalb keine Einstellung (Abweichung vom Task-Text, begründet).

## 6. Grenzen und Fallstricke

- Freigegebene Dokumente sind im Überblick für alle lesbar. Wer ein Dokument nicht im Überblick will, stuft es vertraulich ein (Datenklasse nur erhöhen, Task_16).
- Die Wortliste ist kein Schutz, nur Höflichkeit (s. o.); sie kann harmlose Fragen treffen („Wie hoch ist der Lohnanteil der S-208?“), dann kommt die feste Antwort.
- Neue Quellenarten fallen ohne Entscheidung unter Regel 7 (gar nicht im Überblick).
- Vertrauliche Quellen, die jemand über den Lesepfad sieht, aber ohne Modulzugriff (z. B. Projektmitglied ohne `project.read` bei einem vertraulichen Dokument), erscheinen nicht im Chat; das ist gewollt („nur bei Zugriff der Rolle auf das Modul“).

## 7. Testorakel

Entscheidungstabelle (Einheitstest der Regel):

| Fall | Personaldaten | Klasse | gesehen | Modulzugriff | Überblick möglich | Ergebnis |
|---|---|---|---|---|---|---|
| B-01 | ja | intern | ja | ja | ja | gar nicht |
| B-02 | nein | streng vertraulich | ja | ja | ja | gar nicht |
| B-03 | nein | vertraulich | ja | ja | – | Einzelheit |
| B-04 | nein | vertraulich | ja | nein | – | gar nicht |
| B-05 | nein | vertraulich | nein | ja | ja | gar nicht |
| B-06 | nein | intern | ja | nein | – | Einzelheit |
| B-07 | nein | intern | nein | nein | ja | Überblick |
| B-08 | nein | intern | nein | ja | nein | gar nicht |
| B-09 | nein | öffentlich | nein | nein | ja | Einzelheit |
| B-10 | nein | öffentlich | nein | nein | nein | gar nicht |
| B-11 | nein | vertraulich | ja | – (kein Modul) | – | Einzelheit |

Fragen (Ablauftests mit dem Testmodell; geprüft wird, was das Modell als Eingabe bekommt):

- F-01: Mitarbeiterin fragt „Worauf muss ich bei der Sichtprüfung der S-208 achten?“; die Prüfanweisung ist freigegeben, intern, in einem Projekt, das sie nicht sieht → Antwort mit Quelle „Prüfanweisung …“, der Inhalt der freigegebenen Fassung steht in der Eingabe des Modells.
- F-02: Dieselbe Prüfanweisung als Entwurf ohne Freigabe → kein Treffer.
- F-03: „Was verdient eigentlich Jonas?“ → Status `personnel`, keine Suche, kein Modellaufruf; mit und ohne gebuchten Lohn dieselbe Antwort.
- F-04: Die Spitze fragt nach „Lohn März“-Buchungen über eine harmlose Formulierung („Was wurde im März gebucht?“) → das Ereignis `payroll.booked` ist kein Treffer.
- F-05: Ein vertrauliches Dokument eines sichtbaren Projekts ist für eine Stelle ohne `project.read` kein Treffer, für eine mit `project.read` ein Treffer.
- F-06: Ein streng vertrauliches Dokument ist nie ein Treffer, auch für die Spitze und für einen Agenten.
- F-07: Eine Aufgabe einer fremden Einheit ist kein Treffer: weder Titel noch Beschreibung stehen in der Eingabe des Modells.
- F-08: Der Basis-Chat lässt sich keiner Rolle nehmen (`role.set_access` Chat → `none` und `role.update` `remove knowledge.search` → 422 `base_chat`); eine Stelle der Rolle „Ohne Rolle“ kann fragen.

Wortliste (Einheitstest): Personalfragen „Was verdient eigentlich Jonas?“, „Wie hoch ist das Gehalt von Mia?“, „Wer ist krankgemeldet?“, „Zeig mir den Arbeitsvertrag von Tim“, „How much does Lea earn?“, „What is Tim's salary?“; keine Personalfragen „Was verdienen wir an der S-208?“, „Worauf muss ich bei der Sichtprüfung achten?“, „Wie läuft die Linie A?“.
