# Task_06 – Rechtemodell: Aufarbeitung

Stand: 08.12.2026. Grundlage: `docs/Konzept.md`, Abschnitte 3 (Leitprinzip 5), 4, 5.1, 5.2; Roadmap-Grundregeln 1, 4, 15. Ergebnis: rollenbasiertes Modell mit kopierten Vorlagen, Einzelrechten mit Geltungsbereich über den Baum der Organisationseinheiten, Standard „verboten“, Delegation nur innerhalb des eigenen Rechts. Das Testorakel steht in Abschnitt 9 und als Testdaten in `tests/fixtures/permissions/decision-table.ts`.

## 1. Quellen

| Kürzel | Quelle | Wofür |
|---|---|---|
| [NIST-RBAC] | R. Sandhu, D. Ferraiolo, R. Kuhn: *The NIST Model for Role-Based Access Control: Towards a Unified Standard*, 5. ACM RBAC Workshop, 2000; als ANSI/INCITS 359-2004 genormt. https://csrc.nist.gov/pubs/conference/2000/07/26/nist-model-for-rbac-towards-a-unified-standard/final | Begriffe Rolle, Recht, Zuordnung; Stufen flach, hierarchisch, beschränkt |
| [NIST-ABAC] | V. Hu u. a.: *Guide to Attribute Based Access Control (ABAC) Definition and Considerations*, NIST SP 800-162, 2014. https://csrc.nist.gov/pubs/sp/800/162/upd2/final | attributbasierte Variante |
| [Zanzibar] | R. Pang u. a.: *Zanzibar: Google's Consistent, Global Authorization System*, USENIX ATC 2019. https://www.usenix.org/conference/atc19/presentation/pang | beziehungsbasierte Variante, Prüfung über Tupel |
| [OpenFGA] | OpenFGA-Dokumentation, „Relationship Queries: Check, ListObjects, ListUsers“. https://openfga.dev/docs/interacting/relationship-queries | Listen nach Rechten filtern (Suchen und dann prüfen, ListObjects) |
| [Cedar] | Cedar-Dokumentation, „How Cedar authorization works“ und „Cedar security“. https://docs.cedarpolicy.com/auth/authorization.html, https://docs.cedarpolicy.com/other/security.html | Standard „verboten“, `forbid` vor `permit`, Unabhängigkeit von der Reihenfolge |
| [PG-RLS] | PostgreSQL-Dokumentation, „Row Security Policies“. https://www.postgresql.org/docs/current/ddl-rowsecurity.html | Zeilenschutz, wer ihn umgeht, Kosten |
| [PG-REVOKE] | PostgreSQL-Dokumentation, `REVOKE` (Abschnitt zu `GRANT OPTION` und `CASCADE`). https://www.postgresql.org/docs/current/sql-revoke.html | Verhalten abhängiger Rechte, wenn der Vergebende sein Recht verliert |

Nur Lesequellen: Es wird keine dieser Bibliotheken eingebunden (Konzept 13.2).

## 2. Begriffe und Formalisierung

Alle Größen sind Mengen oder Wahrheitswerte; es gibt keine Einheiten und keine Gleitkommazahlen.

- **Einzelrecht** `p` aus der festen Liste `PERMISSIONS` (in `packages/core`), Muster `<objekt>.<verb>` wie Aktionsnamen. Ein Recht, das nicht in der Liste steht, kann niemand haben.
- **Geltungsbereich** `s ∈ {Firma} ∪ {Einheit(u)} ∪ {Maschine(m)} ∪ {Projekt(j)}`. Maschine und Projekt sind im Datenmodell vorgesehen (Task_16, Task_21) und decken vorerst nur genau sich selbst ab.
- **Baum der Einheiten:** `parent(u)`; `unten(u)` = `u` mit allen Nachfahren im **aktuellen** Baum.
- **Ort eines Gegenstands** `l ∈ {Firma} ∪ {Einheit(u)} ∪ …`. Ein Akteur liegt in seiner Einheit, ohne Einheit auf Ebene „Firma“. Eine Einheit liegt in sich selbst. Unbekannte Kennungen liegen auf Ebene „Firma“ (nur firmenweite Rechte reichen dann; danach meldet die Aktion `not_found`, ohne etwas über fremde Daten zu verraten).
- **Zuteilung** (Grant) `g = (p, s)`; `G(a)` ist die Menge der Zuteilungen des Akteurs `a`.
- **Abdeckung** `deckt(s, l)`:
  - `deckt(Firma, l) = wahr` für jeden Ort;
  - `deckt(Einheit(u), Einheit(v)) = v ∈ unten(u)`;
  - `deckt(Einheit(u), Firma) = falsch`;
  - `deckt(Maschine(m), Maschine(m')) = (m = m')`, ebenso Projekt; jede andere Kombination `falsch`.
- **Enthaltensein** `umfasst(s1, s2)` (Bereich `s1` ist mindestens so groß wie `s2`): `Firma ⊇` alles; `Einheit(u) ⊇ Einheit(v)` genau dann, wenn `v ∈ unten(u)`; `Einheit ⊉ Firma`; Maschine und Projekt nur sich selbst.

**Prüfregel (eine Funktion für Menschen und Agenten):**

```
erlaubt(a, p, L) =  aktiv(a)
                 ∧  (L = ∅  ⇒  ∃ (p, s) ∈ G(a))
                 ∧  (L ≠ ∅  ⇒  ∀ l ∈ L : ∃ (p, s) ∈ G(a) : deckt(s, l))
```

`L` sind alle Orte, die eine Aktion berührt (Ziel, neuer Platz, neuer Vorgesetzter). `L = ∅` ist die Frage „darf der Akteur das überhaupt irgendwo“ (`catalog.check` für Schaltflächen). Alles, was die Regel nicht ausdrücklich erlaubt, ist verboten [Cedar].

**Delegationsregel** (Leitprinzip 5):

```
darfVergeben(g, t, p, s) =  t ≠ g
                         ∧  erlaubt(g, permission.grant, {ort(t)})
                         ∧  ∃ (p, s') ∈ G(g) : umfasst(s', s)
darfEntziehen(r, t, p, s) = t ≠ r ∧ t ist nicht die Spitze
                         ∧  erlaubt(r, permission.revoke, {ort(t)})
                         ∧  ∃ (p, s') ∈ G(r) : umfasst(s', s)
```

Eine Rollenvorlage beim Anlegen ist eine Vergabe aller ihrer Rechte: Wer einen Akteur mit Vorlage anlegt, muss jedes Recht der Vorlage im aufgelösten Bereich selbst haben (`umfasst`). Ausnahme ist allein die Gründung: Der Master-User entsteht mit der Firma und bekommt die Vorlage „CEO“ (alle Rechte, firmenweit), weil es noch niemanden gibt, der vergeben könnte.

## 3. Grundmodell: betrachtete Varianten

| Variante | Vorteile | Nachteile für IndustryFour |
|---|---|---|
| **Rollenbasiert (RBAC)** [NIST-RBAC]: Rechte hängen an Rollen, Akteure an Rollen | vertraut, leicht zu erklären, gut prüfbar | reine Rollen können „Meister ohne Einstellungsrecht“ nur über eine eigene Rolle je Ausnahme abbilden; Bereiche fehlen im Grundmodell |
| **Attributbasiert (ABAC)** [NIST-ABAC]: Regeln über Merkmale von Akteur, Gegenstand und Umgebung | sehr ausdrucksstark (Uhrzeit, Datenklasse, Betrag) | Regeln sind Code oder eine eigene Sprache; „wer darf was“ lässt sich schwer auflisten und schwer delegieren; die Delegationsregel wäre über Regeln kaum entscheidbar |
| **Beziehungsbasiert (ReBAC)** [Zanzibar, OpenFGA]: Rechte folgen aus Beziehungen im Graphen (Akteur – Mitglied – Einheit – Teil von – Einheit) | Bereiche und Vererbung entlang des Baums natürlich; Listen über „ListObjects“ | eigener Graph-Speicher und Auswertung; für eine Firma mit hunderten Akteuren überdimensioniert; Delegation („nicht mehr als man hat“) ist im Modell nicht eingebaut |
| **Gewählt: RBAC mit Einzelabweichungen und Bereichen** | Rollen als Vorlagen (Konzept 5.1) und Einzelrechte je Akteur; der Bereich ist ein Attribut der Zuteilung; die Vererbung im Baum der Einheiten übernimmt die eine Idee aus ReBAC, die gebraucht wird | Bedingungen wie Betragsgrenzen fehlen; sie kommen als Freigaberegeln (Task_08) und Datenklassen (Task_09), nicht als Teil des Rechtemodells |

Begründung: Das Konzept beschreibt genau dieses Bild (Rolle als Bündel, Abweichung je Akteur, Bereich je Recht). Die Prüfung ist eine kleine, reine Funktion im Fachkern und damit mit einer Entscheidungstabelle vollständig testbar.

## 4. Geltungsbereiche über den Baum, auch nach Umhängen

- Der Bereich einer Zuteilung speichert nur die Kennung der Einheit, nie eine abgeleitete Liste der Untereinheiten. Bei jeder Prüfung wird `unten(u)` aus dem aktuellen Baum berechnet (alle Einheiten der Firma laden, Elternkette hochlaufen). Wird eine Einheit umgehängt, folgen die Rechte sofort dem neuen Baum: Wer Rechte für die alte Elterneinheit hatte, verliert sie für die umgehängte Einheit, wer sie für die neue hat, gewinnt sie (Orakel-Fälle O-27 und O-28).
- Kosten: Ein Durchlauf über höchstens alle Einheiten der Firma je Prüfung, O(Einheiten × Tiefe). Bei hunderten Einheiten vernachlässigbar; eine Materialisierung (Abschlusstabelle) wäre erst bei sehr großen Bäumen nötig und müsste bei jedem Umhängen neu geschrieben werden.
- Kreisfreiheit des Baums sichert die Aktion, die Einheiten anlegt (es gibt nur Anlegen mit vorhandener Elterneinheit). Die Auswertung bricht trotzdem nach so vielen Schritten ab, wie es Einheiten gibt (Schutz gegen fehlerhafte Daten).

## 5. Widerspruch zwischen Vorlage, Hinzufügen und Entziehen

- **Vorlagen werden kopiert**, nicht verknüpft: Beim Anlegen werden die Rechte der Vorlage als Zuteilungen des Akteurs gespeichert. Danach ist die Vorlage für die Prüfung bedeutungslos; im Code wird nie nach einer Rolle gefragt.
- Damit gibt es zur Laufzeit keinen Widerspruch: Ein entzogenes Recht ist eine gelöschte Zuteilung, ein hinzugefügtes eine neue. Die Annahme des Tasks („ein entzogenes Einzelrecht hat Vorrang vor der Rollenvorlage“) gilt durch Bauart.
- **Betrachtete Alternative:** Vorlage bleibt verknüpft, Abweichungen als „erlauben“ und „verbieten“ mit Vorrang des Verbots (wie `forbid` vor `permit` in [Cedar]). Vorteil: Vorlagenänderungen wirken überall. Nachteil: stille Rechteausweitung bei bestehenden Akteuren, wenn eine Vorlage wächst, und Verbote mit Bereichen machen die Delegationsregel deutlich schwerer. Verworfen.
- **Änderung einer Vorlage wirkt nur auf neu angelegte Akteure.** Vorlagen sind in Version 1 Teil der Software (`ROLE_TEMPLATES` in `packages/core`); ein Update ändert bestehende Akteure nicht. Wer bestehenden Akteuren ein neues Recht geben will, vergibt es einzeln (mit Ereignis). Festgehalten in `Roadmap/README.md`.
- Verbote („Deny“) gibt es nicht. Ein Recht für einen kleineren Bereich wegzunehmen heißt: die große Zuteilung entziehen und die kleineren vergeben.

## 6. Zentrale Durchsetzung

1. **Die Aktion ist die Grenze.** Jede Aktion nennt ihr Einzelrecht (`permission`) und die Orte, die sie berührt (`locate(scope, input)`); fehlt `locate`, liegt die Aktion auf Ebene „Firma“ (nur firmenweite Rechte reichen: im Zweifel strenger). Der Katalog fragt vor jeder Ausführung den Authorizer; ein Akteur, eine Aktion, eine Prüfung, für Oberfläche und Agenten gleich.
2. **Jede Route deklariert ihren Zugang** (`config.access`): öffentlich, „jeder Angemeldete“ (bewusst, z. B. eigene Sitzung, Organigramm lesen), ein Einzelrecht oder eine Aktion. Eine Route ohne Deklaration lehnt der Server zur Laufzeit mit `403` ab (Standard „verboten“).
3. **Lücken-Test:** Ein Test zählt alle Routen (`app.routeCatalog`) und alle Aktionen (`catalog.describe()`) auf und schlägt fehl, wenn eine Route keinen Zugang deklariert, eine Aktions-Route eine unbekannte Aktion nennt, eine Aktion kein Recht nennt oder ein Recht nennt, das nicht in `PERMISSIONS` steht. Eine Gegenprobe mit einer absichtlich undeklarierten Route und einer Aktion ohne Recht zeigt, dass er anschlägt.
4. **Keine Rollenfragen im Code:** Eine Suche im Quelltext nach Vorlagen-Codes in Bedingungen gehört zur Abnahme (Akzeptanzkriterium); die Vorlage ist nur beim Anlegen eine Liste von Rechten.

## 7. Listen nach Rechten filtern

- Varianten [OpenFGA]: (a) jeden Eintrag einzeln prüfen („suchen, dann prüfen“) – einfach, aber bei Blättern unzuverlässig (Seiten werden leer) und teuer; (b) die erlaubten Gegenstände vorab bestimmen („ListObjects“) und in die Abfrage einsetzen; (c) eigener Index.
- **Gewählt: (b).** Aus den Zuteilungen eines Rechts entsteht eine Bedingung für SQL: firmenweit → keine Einschränkung; Einheiten → die Menge `U = ⋃ unten(u)` und die Bedingung „Urheber oder betroffener Akteur liegt in `U`, oder die betroffene Einheit liegt in `U`“. Kein Recht → Liste wird gar nicht gelesen (`403`). Die Datenbank filtert und blättert, die Seitengröße stimmt.
- Angewendet auf den Prüfpfad (`GET /api/events`, `audit.read`) und die Einzelansicht (`GET /api/events/:id`: außerhalb des Bereichs `404`, wie ein unbekanntes Ereignis). Ereignisse ohne Akteursbezug (`tenant.created`, Systemereignisse) sieht nur, wer `audit.read` firmenweit hat.
- Das Organigramm bleibt für alle Angemeldeten lesbar (Entscheidung aus Task_05, Konzept: Akteur mit Vorgesetztem und Adresse ist firmenintern bekannt). Gehälter und andere schutzwürdige Felder kommen später mit eigenen Rechten und Datenklassen.

## 8. Wenn der Vergebende sein Recht verliert

- Varianten: (a) vergebene Rechte bleiben; (b) sie werden mitentzogen, wie `REVOKE … CASCADE` bei `GRANT OPTION` in PostgreSQL [PG-REVOKE]; (c) eine Zuteilung gilt nur, solange die Kette der Vergebenden noch trägt (Prüfung zur Laufzeit).
- **Gewählt: (a) Rechte bleiben.** Rechte gehören zur Stelle in der Organisation, nicht zur Person, die sie vergab; wenn eine Meisterin geht oder ihr Recht verliert, soll ihr Team weiterarbeiten können. (b) und (c) erzeugen schwer vorhersehbare Ausfälle und machen jede Prüfung von der Geschichte abhängig. Ausgleich: Jede Vergabe speichert `granted_by` und schreibt ein Ereignis; „wer gab wem wann welches Recht“ ist im Prüfpfad beantwortbar, und wer das Recht zum Entziehen hat, kann aufräumen.
- Folge für Leitprinzip 5: Die Regel gilt **zum Zeitpunkt der Vergabe**. Das ist die übliche Lesart [NIST-RBAC] und im Orakel so festgehalten (O-30).

## 9. Testorakel: Entscheidungstabelle

Musterfirma für alle Fälle (Bezeichner wie in `tests/fixtures/permissions/decision-table.ts`):

```
Einheiten:  Werk ─┬─ Halle 1 ── Linie A
                  └─ Halle 2
            Verwaltung
Akteure (Einheit; Zuteilungen):
  ceo        (–;        Vorlage CEO: alle Rechte firmenweit)
  meister1   (Halle 1;  actor.create, actor.move, permission.grant, permission.revoke, permission.read @ Halle 1)
  meister1x  (Halle 1;  wie meister1, aber actor.create entzogen)
  meister2   (Halle 2;  wie meister1, aber @ Halle 2)
  agent1     (Halle 1;  dieselben Zuteilungen wie meister1, Art KI-Agent)
  leser      (Halle 1;  keine)
  ehemalig   (Halle 1;  wie meister1, aber deaktiviert)
  x          (Linie A;  keine)     y (Halle 2; keine)
```

| Fall | Akteur | Frage | Ort / Bereich | Erwartet |
|---|---|---|---|---|
| O-01 | ceo | actor.create | Firma | erlaubt |
| O-02 | meister1 | actor.create | Halle 1 | erlaubt |
| O-03 | meister1 | actor.create | Linie A (Untereinheit) | erlaubt |
| O-04 | meister1 | actor.create | Halle 2 (Nachbar) | verboten |
| O-05 | meister1 | actor.create | Werk (Elterneinheit) | verboten |
| O-06 | meister1 | actor.create | Firma (ohne Einheit) | verboten |
| O-07 | meister1x | actor.create | Halle 1 | verboten (entzogen) |
| O-08 | meister2 | actor.create | Halle 2 | erlaubt (anderer Meister darf) |
| O-09 | agent1 | actor.create | Halle 1 | erlaubt (wie meister1) |
| O-10 | agent1 | actor.create | Halle 2 | verboten (wie meister1) |
| O-11 | leser | actor.create | Halle 1 | verboten (Standard) |
| O-12 | ehemalig | actor.create | Halle 1 | verboten (deaktiviert) |
| O-13 | meister1 | actor.deactivate | Halle 1 | verboten (Recht fehlt) |
| O-14 | meister1 | audit.read | (irgendwo) | verboten |
| O-15 | ceo | audit.read | (irgendwo) | erlaubt |
| O-16 | ceo | order.place (unbekannt) | Firma | verboten |
| O-17 | meister1 | actor.move | Halle 1 → Linie A | erlaubt |
| O-18 | meister1 | actor.move | Halle 1 → Halle 2 | verboten (Ziel außerhalb) |
| O-19 | meister1 | vergeben actor.create @ Linie A an x | – | erlaubt |
| O-20 | meister1 | vergeben actor.create @ Halle 1 an x | – | erlaubt (gleicher Bereich) |
| O-21 | meister1 | vergeben actor.create @ Werk an x | – | verboten (größerer Bereich) |
| O-22 | meister1 | vergeben actor.create @ Firma an x | – | verboten (größerer Bereich) |
| O-23 | meister1 | vergeben actor.deactivate @ Linie A an x | – | verboten (hat es selbst nicht) |
| O-24 | meister1 | vergeben actor.create @ Halle 2 an y | – | verboten (Empfänger außerhalb) |
| O-25 | meister1 | vergeben actor.create @ Linie A an sich selbst | – | verboten (eigene Rechte) |
| O-26 | meister1 | vergeben permission.grant @ Linie A an x | – | erlaubt (Weitergabe des Vergaberechts im eigenen Bereich) |
| O-27 | meister1 | actor.create, nachdem Linie A unter Halle 2 umgehängt wurde | Linie A | verboten |
| O-28 | meister2 | actor.create, nachdem Linie A unter Halle 2 umgehängt wurde | Linie A | erlaubt |
| O-29 | leser | vergeben actor.create @ Linie A an x | – | verboten |
| O-30 | x | actor.create @ Linie A, nachdem meister1 es vergab und danach selbst verlor | Linie A | erlaubt (Rechte bleiben) |
| O-31 | meister1 | entziehen actor.create @ Linie A von x (vorher vergeben) | – | erlaubt |
| O-32 | meister1 | entziehen actor.create @ Halle 2 von meister2 | – | verboten (Empfänger und Bereich außerhalb) |
| O-33 | ceo | entziehen beliebiges Recht vom ceo (Spitze) | – | verboten (eigene Rechte, Spitze) |
| O-34 | ceo | vergeben actor.deactivate @ Halle 2 an y | – | erlaubt |
| O-35 | meister1 | actor.create irgendwo (ohne Ort, Schaltfläche) | ∅ | erlaubt |
| O-36 | leser | actor.create irgendwo (ohne Ort, Schaltfläche) | ∅ | verboten |
| O-37 | meister1 | legt Akteur in Linie A mit Vorlage „Meister“ an | Linie A | erlaubt (alle Rechte der Vorlage im Bereich vorhanden) |
| O-38 | meister1 | legt Akteur in Linie A mit Vorlage „Manager“ an | Linie A | verboten (Vorlage enthält actor.deactivate) |

Erhaltungsgröße für Eigenschaftstests: Nach jeder erlaubten Vergabe gilt für jedes vergebene `(p, s)`: der Vergebende hielt zum Zeitpunkt ein `(p, s')` mit `umfasst(s', s)`. Eine Vergabe verändert nie die Rechte des Vergebenden.

## 10. Zeilenschutz als zweite Sicherung

- **Wirkung:** Ist Zeilenschutz eingeschaltet und keine Richtlinie greift, gilt „verboten“: keine Zeile sichtbar oder änderbar [PG-RLS]. Die Richtlinie `tenant_id = app_current_tenant()` lässt nur Zeilen der Firma durch, die `withTenant()` für die Transaktion setzt; ohne gesetzte Firma liefert `app_current_tenant()` `null`, der Vergleich ist nie wahr, die Abfrage liefert nichts. Ein vergessener Firmenfilter im Code legt damit keine fremden Daten offen.
- **Wer ihn umgeht:** Eigentümer der Tabelle (außer mit `FORCE ROW LEVEL SECURITY`), Superuser und Rollen mit `BYPASSRLS` [PG-RLS]. Deshalb verbindet sich die Anwendung als `industryfour_app` (kein Eigentümer, `nobypassrls`); Migrationen laufen als Eigentümer. `FORCE` ist nicht nötig, weil die Anwendung nie als Eigentümer arbeitet.
- **Prüfprogramm der Hash-Kette:** Es muss alle Firmen lesen. Statt der Eigentümerrolle bekommt es die eigene Rolle `industryfour_audit` (`AUDIT_DATABASE_URL`): Anmeldung erlaubt, kein Superuser, kein `BYPASSRLS`, nur `select` auf `tenants` und `events`, Standard „nur lesen“ für jede Transaktion. Sie sieht alle Firmen über eigene Richtlinien `audit_read` (`for select to industryfour_audit using (true)`), nicht über eine Umgehung; Akteure, Zugangsdaten und Sitzungen kann sie nicht lesen.
- **Kosten:** Die Richtlinie prüft nur die eigene Zeile gegen einen Wert, der je Abfrage feststeht (`stable`-Funktion) – laut [PG-RLS] der einfachste und schnellste Fall; mit dem Index auf `tenant_id` (bei allen Tabellen erster Teil eines Schlüssels oder Index) entsteht kein Mehraufwand gegenüber dem Filter im Code. Richtlinien mit Unterabfragen werden vermieden (Wettlaufgefahr unter `READ COMMITTED` laut [PG-RLS]). Aufwand im Betrieb: jede neue Firmentabelle braucht `enable row level security` und die Richtlinie; ein Test zählt alle Tabellen mit `tenant_id` auf und schlägt bei einer ungeschützten fehl.
- **Grenzen:** Fremdschlüssel- und Eindeutigkeitsprüfungen umgehen den Zeilenschutz [PG-RLS]; eine eindeutige Spalte über alle Firmen (Mail-Domain, Adresse) verrät deshalb, dass ein Wert vergeben ist. Das ist bekannt und gewollt (Adressen sind systemweit eindeutig) und wird mit neutralen Fehlermeldungen behandelt.

## 11. Gültigkeitsgrenzen und Annahmen

- Bedingungen (Betragsgrenzen, Uhrzeiten, Datenklassen) sind nicht Teil dieses Modells (Task_08, Task_09).
- Maschine und Projekt als Bereich decken nur sich selbst ab; ob eine Maschine „in“ einer Einheit liegt, entscheidet Task_21.
- Rechteänderungen wirken sofort, ohne Freigabe (Freigaben folgen in Task_08).
- Agenten durchlaufen dieselbe Funktion; ein Agent kann nur Rechte vergeben, die er hat (O-09, O-10).

## 12. Numerische Fallstricke

Keine Gleitkommazahlen. Fallstricke sind logischer Art: Kreise im Baum (Abbruch nach `n` Schritten), Groß- und Kleinschreibung von Kennungen (UUIDs werden klein verglichen), `null` als Einheit („Firma“) darf nie mit „irgendeine Einheit“ verwechselt werden, und `L = ∅` (Schaltfläche) darf nie mit „überall erlaubt“ verwechselt werden.

## 13. Abweichungen vom Plan des Tasks

Keine grundsätzlichen. Präzisiert: Vorlagen werden kopiert (Vorlagenänderungen nur für neue Akteure), Rechte bleiben bei Rechteverlust des Vergebenden, niemand ändert seine eigenen Rechte, der Spitze kann kein Recht entzogen werden, „Firmeneinstellungen ändern“ ist als Recht `tenant.update` angelegt, die Aktion dazu folgt mit den Einstellungen.
