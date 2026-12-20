# Task_33 – Rollen als Knoten und Sonderrechte: Aufarbeitung

Stand: 20.12.2026. Grundlage: Auftrag des Nutzers vom 20.12.2026 (Zugriffe je Rolle, Sonderrechte „on top“, CEO immer alle Rechte), `docs/Konzept.md` Abschnitt 5.1, die eigene Aufarbeitung [`Task_06-rechtemodell.md`](Task_06-rechtemodell.md). Der Nutzer hat am 20.12.2026 erklärt, dass er die Aufarbeitung nicht freigeben muss („Auch bei der Recherche et cetera muss ich nichts abnehmen“); die Überführung und die Widerspruchsregel stehen deshalb hier zur Information, die Umsetzung beginnt ohne weitere Freigabe.

Ergebnis: Die Rolle wird **verknüpft** statt kopiert. Rechte einer Stelle = Rechte ihrer Rolle (bei jeder Prüfung frisch aufgelöst) ∪ Sonderrechte der Stelle. Sonderrechte fügen nur hinzu. Die Rolle CEO steht fest an der Spitze und gibt jedes Recht der Liste, auch künftige. Bestehende Firmen werden so überführt, dass jede Stelle außer der Spitze genau ihre bisherigen Rechte behält. Testorakel in Abschnitt 8.

## 1. Quellen

| Kürzel | Quelle | Wofür |
|---|---|---|
| [NIST-RBAC] | R. Sandhu, D. Ferraiolo, R. Kuhn: *The NIST Model for Role-Based Access Control: Towards a Unified Standard*, ACM RBAC 2000; ANSI/INCITS 359-2004. https://csrc.nist.gov/pubs/conference/2000/07/26/nist-model-for-rbac-towards-a-unified-standard/final | Rolle–Recht (PA) und Benutzer–Rolle (UA) als getrennte Zuordnungen, Rechte eines Benutzers als Vereinigung |
| [NIST-RBAC-FAQ] | NIST CSRC, „Role Based Access Control – FAQ“. https://csrc.nist.gov/projects/role-based-access-control/faqs | Rollen ändern wirkt sofort für alle Mitglieder; Administration der Rollen selbst |
| [ARBAC97] | R. Sandhu, V. Bhamidipati, Q. Munawer: *The ARBAC97 Model for Role-Based Administration of Roles*, ACM TISSEC 2(1), 1999. https://doi.org/10.1145/300830.300832 | Wer darf Rollen ändern und zuordnen (Verwaltungsrollen, „can-assign“) |
| [Task_06] | `docs/research/Task_06-rechtemodell.md` | Einzelrechte, Bereiche, Delegationsregel, Entscheidungstabelle O-01 bis O-30 |

Nur Lesequellen, keine Bibliothek.

## 2. Begriffe

- **Rolle** `R` mit Einträgen `E(R) = {(p, m, lvl, h)}`: Einzelrecht `p`, Bereichsart `m ∈ {Firma, eigene Einheit, eigener Platz}`, Stufe `lvl ∈ {voll, mit Freigabe}`, `h` = nur für Menschen. Die Bereichsarten sind die der Vorlagen aus Task_06/Task_08 (`tenant`, `own_unit`, `own_place`).
- **Rolle einer Stelle** `rolle(a)`: genau eine. Jede Firma hat die Startrollen (aus den bisherigen Vorlagen), die Rolle **CEO** und die leere Rolle **Ohne Rolle**.
- **Auflösung** `auf(R, a)`: für jeden Eintrag der Bereich am Platz der Stelle `a`: Firma → Firma; eigene Einheit → `Einheit(einheit(a))`, ohne Einheit entfällt der Eintrag (nie auf die Firma ausweiten); eigener Platz → Einheit der Stelle, ohne Einheit die Firma. Einträge mit `h` und alle Rechte aus `HUMAN_ONLY_PERMISSIONS` entfallen für Agenten.
- **CEO:** `auf(CEO, a) = {(p, Firma, voll) | p ∈ PERMISSIONS}` für einen Menschen, für einen Agenten leer (kommt nicht vor, s. 5).
- **Sonderrechte** `S(a)`: die gespeicherten Zuteilungen der Stelle (Tabelle `actor_permissions`, wie bisher), mit Geber, Zeit und optional Grund.
- **Rechte der Stelle:** `G(a) = auf(rolle(a), a) ∪ S(a)`. Die Prüfregel aus [Task_06] bleibt unverändert, sie bekommt nur dieses `G(a)`.

## 3. Rolle verknüpfen: betrachtete Varianten

| Variante | Vorteile | Nachteile |
|---|---|---|
| (a) Weiter kopieren (Task_06), Rolle nur als Beschriftung | keine Änderung der Prüfung | widerspricht dem Auftrag: eine Änderung der Rolle wirkt nicht auf bestehende Stellen |
| (b) Kopieren und bei jeder Rollenänderung allen Stellen nachtragen | Prüfung bleibt eine Tabelle | Rolle und Kopien laufen auseinander (gelöschte Kopien, Sonderrecht oder Rolle?), jede Änderung schreibt viele Zeilen und Ereignisse |
| **(c) Verknüpfen, bei jeder Prüfung auflösen** [NIST-RBAC] | eine Wahrheit; Änderung gilt sofort für alle; Herkunft jedes Rechts ist eindeutig (Rolle oder Sonderrecht) | Auflösung bei jeder Prüfung (ein zusätzlicher Lesezugriff, vernachlässigbar) |

**Gewählt: (c).** `listGrants()` liefert die aufgelösten Rechte der Rolle und die Sonderrechte zusammen, mit Herkunft (`role`, `special`). Alle bestehenden Prüfungen (Authorizer, Listenfilter, Delegationsregel) nutzen diese eine Funktion und bekommen damit keinen Umweg.

**Bereiche folgen dem Platz.** Weil die Auflösung bei jeder Prüfung läuft, folgen Rechte der Art „eigene Einheit“ der Stelle, wenn sie umgesetzt wird (vorher behielt eine kopierte Zuteilung die alte Einheit). Das ist das, was eine Rolle meint („Meister seiner Halle“). Folge für die Delegationsregel: Das Umsetzen in eine andere Einheit gibt dort Rechte; deshalb prüft `actor.move`, wenn sich die Einheit ändert, dass der Umsetzende die dann aufgelösten platzabhängigen Rechte der Rolle selbst hat (wie beim Anlegen mit Vorlage, `checkTemplate`).

## 4. Widerspruch zwischen Rolle und Sonderrecht

- **Sonderrechte fügen nur hinzu** (Auftrag: „on top“). Ein Verbot gibt es weiterhin nicht ([Task_06], Abschnitt 5).
- Ein Recht, das die Stelle aus der Rolle hat, lässt sich bei dieser Stelle nicht nehmen. „Nehmen“ wirkt nur auf Sonderrechte; die Oberfläche bietet es bei Rechten aus der Rolle nicht an, der Server lehnt mit `from_role` ab. Wer einer Stelle ein Rollenrecht nehmen will, ändert die Rolle oder ordnet der Stelle eine andere Rolle zu.
- Ein Sonderrecht, das die Rolle inzwischen auch gibt, bleibt gespeichert (keine stille Löschung); es wirkt nicht doppelt und bleibt, wenn die Rolle das Recht wieder verliert. Ein neues Sonderrecht, das die Rolle in demselben Bereich schon gibt, lehnt der Server ab (`taken`).

## 5. CEO hat immer alle Rechte

- Die Rolle CEO ist keine Liste, sondern eine Markierung (`is_ceo`). Die Auflösung gibt jedes Recht aus `PERMISSIONS`, auch eines, das ein späteres Update hinzufügt; Rechte des Systems (`SYSTEM_PERMISSIONS`) und die Gründung (`BOOTSTRAP_PERMISSIONS`) stehen nicht in `PERMISSIONS` und bleiben damit ausgeschlossen.
- Die Rolle CEO gehört fest der Spitze des Organigramms (der Master-User, immer ein Mensch). Sie lässt sich weder ändern noch einer anderen Stelle zuordnen, und die Spitze bekommt keine andere Rolle. Damit kann sie kein Agent haben, und niemand kann sich über „Rolle CEO zuordnen“ alle Rechte verschaffen.
- „Geld und Personal entscheidet ein Mensch“ bleibt gewahrt: Die Rechte entscheiden, wer eine Aktion *starten* darf; Freigabepflichten (Task_08) gelten unverändert, und die Spitze ist ein Mensch.
- Folge der Überführung: Die Spitze bestehender Firmen gewinnt Rechte, die nicht in der Vorlage CEO standen (gewollt, Auftrag des Nutzers). Für alle anderen Stellen gilt „keine Änderung“ (Abschnitt 6).

## 6. Überführung bestehender Firmen (Migration `0030_roles.sql`)

Für jede Firma:

1. Startrollen anlegen: je bisherige Vorlage eine Rolle mit dem Code der Vorlage und deren Einträgen; dazu `CEO` und `Ohne Rolle` (leer).
2. Die Spitze bekommt die Rolle CEO; ihre gespeicherten Zuteilungen entfallen (die Rolle CEO umfasst sie alle).
3. Jede andere Stelle mit Vorlagen-Code `v` (Spalte `actors.role_template`): Hat sie **jede** Zuteilung, die `auf(v, a)` heute ergibt (gleiches Recht, gleicher Bereich, Stufe voll), bekommt sie die Rolle `v`, und genau diese Zuteilungen werden gelöscht; alles Übrige bleibt als Sonderrecht. Fehlt ihr eine davon (jemand hat sie genommen), bekommt sie die Rolle **Ohne Rolle**, und alle Zuteilungen bleiben als Sonderrechte.
4. Stellen ohne Vorlage (befristete Helfer, ohne Vorlage angelegt) bekommen **Ohne Rolle**; ihre Zuteilungen bleiben Sonderrechte.

Begründung: Nach Schritt 3 gilt für jede Stelle `a` außer der Spitze `auf(rolle(a), a) ∪ S'(a) = S(a)` (vorher gespeicherte Zuteilungen), weil nur Zuteilungen gelöscht werden, die die Rolle genau so gibt, und eine Rolle nur dann zugeordnet wird, wenn sie nichts gibt, was die Stelle nicht schon hatte. Eine Zuteilung „mit Freigabe“ zählt nicht als Rollenrecht (Rollen der Vorlagen geben nur volle Rechte), sie bleibt Sonderrecht.

Verworfen: für abweichende Stellen eine eigene Rolle je Stelle („Meister (angepasst)“). Das hält die Rechte zwar auch gleich, füllt die Rollenspalte aber mit Einzelrollen.

## 7. Delegationsregel für Rollen

Nach [ARBAC97] ist das Verwalten von Rollen selbst ein Recht. Umsetzung:

- **Rolle anlegen** und **Rechte einer Rolle ändern** (Aktionen `role.create`, `role.update`): Einzelrecht `role.manage` firmenweit. Beim Hinzufügen oder Entfernen eines Eintrags muss der Ändernde das Recht selbst **voll und firmenweit** haben: Eine Rolle wirkt auf Stellen überall in der Firma, auch auf künftige. Die Oberfläche zeigt vorher, wie viele Stellen betroffen sind. Die Rolle CEO und „Ohne Rolle“ sind nicht änderbar (`role_fixed`).
- **Rolle zuordnen** (`actor.assign_role`): wie Vergeben und Entziehen zugleich: `permission.grant` und `permission.revoke` am Platz der Stelle, und der Zuordnende hat jedes Recht der alten und der neuen aufgelösten Rolle selbst (`holdsAtLeast`). Nie sich selbst, nie die Spitze, nie die Rolle CEO.
- **Anlegen mit Rolle** (`actor.create`): wie bisher mit Vorlage, `checkTemplate` über die aufgelöste Rolle.
- **Sonderrecht geben und nehmen:** die bestehenden Aktionen `permission.grant`/`permission.revoke` mit der Regel aus [Task_06]; neu ist nur der optionale Grund und die Ablehnung `from_role`.
- `humansOnly`: Einträge mit `h` und `HUMAN_ONLY_PERMISSIONS` entfallen bei der Auflösung für Agenten; als Sonderrecht verweigert sie wie bisher die Aktion und die Datenbank.

## 8. Nachvollziehbarkeit

Jede Änderung schreibt ein Ereignis mit Urheber: `role.created` (Name, Einträge), `role.updated` (hinzugefügt/entfernt, betroffene Stellen), `actor.role_assigned` (alte und neue Rolle), `permission.granted`/`permission.revoked` (Sonderrechte, mit Grund). „Wer hatte wann welches Recht“ ergibt sich aus der Rolle der Stelle zum Zeitpunkt (Ereignisse `actor.created`, `actor.role_assigned`) und den Einträgen der Rolle zu dem Zeitpunkt (`role.created`, `role.updated`).

## 9. Testorakel

Musterfirma wie [Task_06] (Einheiten Werk ─ Halle 1 ─ Linie A, Halle 2, Verwaltung). Rolle **Meister** = {actor.create @eigene Einheit, permission.read @eigene Einheit, task.work @eigene Einheit, message.send @Firma nur Menschen}.

| Fall | Ausgang | Frage | Erwartet |
|---|---|---|---|
| R-01 | Mensch m1 (Halle 1, Meister) | actor.create @ Halle 1 | erlaubt (Rolle) |
| R-02 | m1 | actor.create @ Halle 2 | verboten |
| R-03 | Rolle Meister bekommt audit.read @eigene Einheit | m1 und m2 (Halle 2, Meister): audit.read am eigenen Platz | beide erlaubt, sofort |
| R-04 | audit.read aus der Rolle entfernt | m1, m2 | beide verboten |
| R-05 | wie R-04, m1 hat audit.read @ Halle 1 als Sonderrecht | m1 | erlaubt (Sonderrecht bleibt) |
| R-06 | Sonderrecht von m1 | m2 | verboten (nur die eine Stelle) |
| R-07 | Agent a1 (Halle 1, Meister) | message.send | verboten (nur Menschen) |
| R-08 | Agent a1 | Sonderrecht approval.decide geben | abgelehnt (`not_selectable`) |
| R-09 | Spitze (CEO) | jedes Recht aus `PERMISSIONS`, auch eines, das die Vorlage CEO nicht hatte | erlaubt |
| R-10 | Spitze | ein Recht außerhalb von `PERMISSIONS` (`task.dispatch`) | verboten |
| R-11 | Rolle CEO ändern oder einer anderen Stelle zuordnen | – | abgelehnt (`role_fixed`) |
| R-12 | Teamleiter t1 (teamLead in Halle 1, kein role.manage) | Rolle Meister ändern | verboten (`missing_permission`) |
| R-13 | Stelle mit role.manage firmenweit, ohne audit.read firmenweit | audit.read zur Rolle hinzufügen | verboten (`exceeds_own_permissions`) |
| R-14 | m1 (Meister mit Sonderrecht permission.grant/revoke @ Halle 1), x Mensch in Linie A ohne Rolle | x die Rolle Meister zuordnen / die Rolle Manager zuordnen | erlaubt (m1 hat jedes aufgelöste Recht selbst) / verboten (`exceeds_own_permissions`) |
| R-15 | m1 nach Umsetzen nach Halle 2 (durch die Spitze) | actor.create @ Halle 2 / @ Halle 1 | erlaubt / verboten (Bereich folgt dem Platz) |
| R-16 | Stelle ohne Einheit mit Rolle Meister | actor.create irgendwo | verboten (Eintrag entfällt, keine Ausweitung) |
| R-17 | Rechte aus der Rolle bei der Stelle nehmen | – | abgelehnt (`from_role`) |

**Überführung (Entscheidungstabelle):**

| Fall | vorher gespeichert | nachher Rolle | nachher Sonderrechte |
|---|---|---|---|
| M-01 | Spitze, Vorlage CEO | CEO | keine |
| M-02 | Meister in Halle 1, genau die Vorlage | Meister | keine |
| M-03 | Meister in Halle 1, Vorlage + audit.read @ Halle 1 | Meister | audit.read @ Halle 1 |
| M-04 | Meister in Halle 1, Vorlage ohne actor.create (genommen) | Ohne Rolle | alle bisherigen |
| M-05 | Agent mit Vorlage Vertrieb (ohne message.send, nur Menschen) | Vertrieb | keine |
| M-06 | Helfer ohne Vorlage, task.work @ Halle 1 | Ohne Rolle | task.work @ Halle 1 |
| M-07 | Meister, Vorlage, aber actor.create nur „mit Freigabe“ | Ohne Rolle | alle bisherigen |

In jedem Fall außer M-01 gilt: Menge der Rechte nachher = vorher.

## 10. Fallstricke

- Eine Prüfung darf nie nach dem Namen einer Rolle fragen; nur `listGrants()` kennt Rollen. Die Suche nach Vorlagen-Codes in Bedingungen bleibt Teil der Abnahme.
- Rollen gehören der Firma (Zeilenschutz je Firma wie alle Tabellen); eine fremde Rollen-Kennung verhält sich wie eine unbekannte.
- Die Auflösung braucht den aktuellen Platz der Stelle; sie wird bei jeder Prüfung frisch gelesen, nie gespeichert.
