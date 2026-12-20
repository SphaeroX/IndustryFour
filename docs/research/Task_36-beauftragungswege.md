# Task_36: Beauftragungswege zwischen Rollen und Agenten

Aufarbeitung zum Task_36 (Auftrag des Nutzers vom 20.12.2026: „dass ein Teamleiter zum Beispiel die HR beauftragen kann oder eine Marktanalyseabteilung oder einen anderen Teamleiter … dass sie untereinander auch kommunizieren. Die Agenten.“). Der Nutzer hat am 20.12.2026 alle Freigaben übertragen („Ja, du hast volle Handhabe …“); die Entscheidungen unten sind unter dieser Vollmacht getroffen.

## 1. Begriffe

- **Beauftragungsweg:** Pfeil von Rolle A zu Rolle B. Jede Stelle mit Rolle A darf Rolle B eine Aufgabe geben und ihr schreiben. Ein Weg von A zu A heißt „untereinander“.
- **Sonderweg:** Weg von **einer Person** zu Rolle B. Er gilt nur für diese Person, auch wenn sie die Rolle wechselt (wie ein Sonderrecht, Task_33).
- **CEO:** darf immer jede Rolle beauftragen (die Rolle CEO hat fest alle Rechte).

## 2. Entscheidungen

1. **Nachrichten von Agenten (neu gefasst, ersetzt die Entscheidung vom 09.12.2026 für Agenten):** Menschen behalten `message.send` für die ganze Firma aus ihrer Rolle (unverändert). Agenten bekommen `message.send` weiterhin weder aus einer Rolle noch aus einer Vorlage (`humansOnly`), dürfen aber **entlang eines Beauftragungswegs** schreiben: an eine Stelle der Zielrolle (`message.send`, Prüfung im zentralen Rechtecheck) oder an die Rolle (`message.commission`). Ohne Weg bleibt eine Nachricht eines Agenten gesperrt. Nach außen schreibt ein Agent über diesen Weg nie: Beide Aktionen sind intern.
2. **Prüfung im zentralen Rechtecheck:** Die Aktionen `task.commission` und `message.commission` verlangen die Berechtigung `commission.give`. Sie steht nicht in `PERMISSIONS` und kann nicht vergeben werden; `rightsAuthorizer` erlaubt sie genau dann, wenn ein Weg zur Zielrolle führt (oder der Handelnde CEO ist). Ohne Zielrolle (`check()`) erlaubt er sie nur, wenn der Handelnde überhaupt einen Weg hat: Ein Agent ohne Weg kann damit weiterhin keine ändernde Aktion ausführen.
3. **Aufgabe an eine Rolle:** Die Kandidaten sind die aktiven Stellen der Zielrolle mit `task.work`, ohne den Auftraggeber, in der Reihenfolge „Mensch zuerst, dann nach Auslastung“ (Standardregel). Danach läuft alles wie bisher: Zuweisung, Annahmefrist, Annahme oder Ablehnung, nach dem letzten Kandidaten die Vorgesetztenkette. Kann niemand der Rolle die Aufgabe annehmen, wird sie abgelehnt (`no_candidate`), statt an der Rolle vorbei zu laufen. Ein Ziel ist Pflicht (keine Arbeit ohne Zweck).
4. **Nachricht an eine Rolle:** an die genannte Stelle der Rolle oder an die erste Stelle der Reihenfolge wie bei Aufgaben; wenn niemand Aufgaben annehmen kann, an die erste aktive Stelle der Rolle.
5. **Schleifenschutz:** Eine Aufgabe, die ein Agent während eines Laufs gibt, ist ein Glied länger als die Kette, die den Lauf geweckt hat (`tasks.chain_depth`, wie `messages.chain_depth` seit Task_12). Die Zuweisung weckt den Agenten mit dieser Tiefe. Über `AGENT_LIMITS.maxChainDepth` (3) lehnt die Aktion mit `chain_too_deep` ab. Das gilt für `task.create` ebenso wie für `task.commission`. Budget und Schritte je Lauf (Task_11, Task_12) bleiben zusätzlich.
6. **Personal entscheidet ein Mensch:** Ein HR-Agent darf `actor.create` als Werkzeug haben (aus `AGENT_FORBIDDEN_TOOLS` genommen). Die Aktion hat `approval: 'possible'` und die Klasse `personnel`; sie endet für einen Agenten immer in einer Freigabe für einen Menschen. Dauerfreigaben gibt es für `personnel` nicht (`STANDING_CLASSES`: nur Geld und externe Nachrichten). `actor.deactivate` und `actor.move` bleiben verbotene Werkzeuge.
7. **Taint:** Nachrichten über einen Weg sind intern (`origin = internal`) und machen einen Lauf nicht `tainted`; Nachrichten von außen bleiben wie bisher.
8. **Wer Wege verknüpft:** wer `role.manage` für die ganze Firma hat (wie Rechte einer Rolle); für Agenten mit Freigabe der Klasse `permissions`. Jeder Weg und jede Entfernung ist ein Ereignis (`commission_path.created`, `commission_path.deleted`).
9. **Sichtbarkeit von „Zuletzt“:** Die Wege sieht jeder Angemeldete (wie die Rollen). Aufträge sieht, wer Rollen verwaltet, sonst nur, wer sie gegeben oder bekommen hat; den Text einer Nachricht nur die Beteiligten.

## 3. Zustand eines Auftrags

| Aufgabe | Anzeige |
| --- | --- |
| erstellt, zugewiesen, abgelehnt | Angeboten |
| angenommen, in Arbeit, dokumentiert | In Arbeit; Wartet auf Freigabe, wenn der Zuständige seit dem Auftrag eine noch offene Freigabe angefragt hat |
| abgeschlossen | Erledigt |
| abgebrochen | Abgebrochen |

Nachrichten: „Gesendet“, „Beantwortet“, sobald der Empfänger dem Absender danach geschrieben hat.

## 4. Grenzen

- Pfeile auf der Fläche nur für Wege von Rollen; Sonderwege stehen im Seitenfeld der Rolle der Person.
- Eine Freigabe, die „wartet“, ist eine Näherung: Freigaben tragen keinen Bezug zur Aufgabe.
