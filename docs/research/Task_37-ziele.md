# Task_37: Ziele als Knoten mit Unterzielen und Verantwortlichen

Aufarbeitung zum Task_37 (Auftrag des Nutzers vom 20.12.2026: „Wichtig, Ziele sollen dort auch erstellt werden können und verknüpft werden mit Leuten, die diese zu erfüllen haben, und unter den Zielen kann man weitere Ziele etc. verknüpfen und halt auch eben Unterziele.“). Der Nutzer hat am 20.12.2026 alle Freigaben übertragen („Ja, du hast volle Handhabe …“); die Entscheidungen unten sind unter dieser Vollmacht getroffen. Fachliche Grundlage: `docs/Konzept.md`, Abschnitt 5.4 (Rückführbarkeit: jede Aufgabe hängt an einem Projekt oder Unternehmensziel).

## 1. Begriffe

- **Ziel:** Unternehmensziel mit Titel (je Firma eindeutig, wie seit Task_07), optionaler Beschreibung und Zustand `open` (offen), `achieved` (erreicht) oder `dropped` (verworfen).
- **Unterziel:** Ziel mit Oberziel (`parent_id`). Beliebig tief, nie im Kreis. Ein Unterziel erbt nichts: keine Verantwortlichen, keinen Zustand.
- **Verantwortliche:** eine oder mehrere Stellen (Menschen oder Agenten), die ein Ziel zu erfüllen haben. Verknüpft wird die Stelle, nicht die Rolle (Annahme im Task: „Leute, die diese zu erfüllen haben“).
- **Fortschritt:** erreichte Unterziele plus erledigte Aufgaben, geteilt durch alle Unterziele und Aufgaben des Ziels; verworfene Unterziele und abgebrochene Aufgaben zählen nicht mit. Gezählt wird nur eine Ebene (die direkten Unterziele), damit ein Unterziel mit vielen Aufgaben das Oberziel nicht überwiegt.

## 2. Entscheidungen

1. **Rechte:** Anlegen, Umhängen und Zustand ändern verlangen `goal.create` (firmenweit, wie bisher). Neu ist `goal.assign` für das Verknüpfen und Lösen von Verantwortlichen; die Aktion meldet den Ort der verknüpften Stelle (`locate` = Bereich der Stelle). Die Vorlage CEO hat beide Rechte, die Vorlage Leitung (`manager`) hat `goal.assign` für den eigenen Bereich: Ein Bereichsleiter macht Stellen seines Bereichs verantwortlich, aber keine fremden.
2. **Keine Zyklen:** `checkGoalMove` läuft vom neuen Oberziel nach oben; trifft es das Ziel selbst, lehnt die Aktion mit `creates_cycle` ab (wie `checkMove` im Organigramm). Ein fehlendes Oberziel oder Ziel ist `not_found`.
3. **Verwerfen nicht still:** Ein Ziel mit offenen Unterzielen oder Aufgaben wird erst mit `confirm: true` verworfen; sonst 422 mit `confirm: has_dependents`. Die Oberfläche zeigt vorher, was daran hängt („Daran hängen noch n offene Unterziele und m offene Aufgaben“). Unterziele und Aufgaben bleiben, wie sie sind.
4. **Ereignisse:** `goal.created` (mit `parentId`), `goal.moved` (`from`, `to`), `goal.state_changed` (`from`, `to`), `goal.owner_assigned` und `goal.owner_removed` (`actorId`); Urheber ist der Handelnde. Zuordnungen werden angelegt und gelöscht, nie geändert.
5. **Agenten:** Jeder Lauf nennt in den Anweisungen die offenen Ziele, für die der Agent verantwortlich ist („Goals you are responsible for“), mit Beschreibung. Die Mission bleibt; erreichte und verworfene Ziele fallen weg.
6. **Sichtbarkeit:** Den Zielbaum sieht jeder Angemeldete (wie bisher die Liste der Ziele im Aufgabenformular). Im Seitenfeld eines Ziels stehen nur die Aufgaben, die der Betrachter ohnehin sehen darf (`listVisibleGoalTasks`, derselbe Filter wie die Aufgabenliste, offen und erledigt). Der Fortschritt zählt alle Aufgaben, zeigt aber nur Zahlen.
7. **Bestehende Ziele** werden oberste Ziele ohne Verantwortliche und mit Zustand offen (Spalten mit Standardwert, keine Datenwanderung).
8. **Auswahl im Aufgabenformular:** unverändert alle Ziele (auch Unterziele); Aufgaben über einen Beauftragungsweg verlangen weiter ein Ziel.

## 3. Fläche

- Die Spalte „Ziele“ liegt **links vom Organigramm** (`leading` der `OrgCanvas`, das Organigramm rückt um ihre Breite nach rechts). Begründung: Die Linien vom Ziel zur Stelle sind kurz und kreuzen weder Rollen noch Module, und beim Ziehen liegen Ziel und Stelle gemeinsam im Bild. Rechts vom Organigramm hätte die Spalte die Rollen so weit verschoben, dass beim Wählen einer Rolle die Stellen aus dem Bild rutschen.
- Unterziele stehen 20px eingerückt unter ihrem Ziel (Tiefensuche, Geschwister in der Reihenfolge des Anlegens). „+“ rechts am Ziel legt ein Unterziel an, „+“ im Kopf ein oberstes Ziel.
- Linien: vom gewählten Ziel zu seinen Stellen; ist kein Ziel, aber eine Stelle gewählt, von deren Zielen zu ihr. Der rechte Punkt eines offenen Ziels zieht eine Linie; Loslassen über einer Stelle verknüpft sie sofort (wie die Beauftragungswege). Auf dem Smartphone und mit der Tastatur verknüpft das Seitenfeld („Stelle verknüpfen“).
- Einpassen: Die Zielspalte kommt ins Bild, soweit das Unternehmen dabei ganz sichtbar bleibt.

## 4. Testorakel

| Fall | Erwartung |
| --- | --- |
| Umsatz 2027 → Neukunden Nord → Messe Hannover, Umsatz 2027 → Neukunden Süd | Reihenfolge Umsatz (0), Nord (1), Messe (2), Süd (1) |
| Umsatz 2027 unter Messe Hannover hängen | 422, `parentId: creates_cycle` |
| Unterziel unter einem Ziel einer anderen Firma | 422, `parentId: not_found` |
| Umsatz 2027 mit einem offenen Unterziel verwerfen, ohne Bestätigung | 422, `confirm: has_dependents`; mit Bestätigung verworfen |
| 2 Unterziele (1 erreicht), 2 Aufgaben (1 erledigt) | Fortschritt 2 von 4, offen 1 Unterziel und 1 Aufgabe |
| Leitung Nord verknüpft eine Stelle in Nord / in Süd | erlaubt / 403 |
| Agent verantwortlich für Umsatz 2027 und Neukunden Nord | beide Titel in den Anweisungen des Laufs, ein fremdes Ziel nicht |
