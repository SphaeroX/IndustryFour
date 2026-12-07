# Projektbild

> Wann lesen: wenn Ziel, Umfang oder Abgrenzung des Projekts unklar sind.

Diese Datei ist eine Kurzfassung. Maßgeblich sind [`Konzept.md`](Konzept.md) (fachlich, vollständig) und [`../Roadmap/README.md`](../Roadmap/README.md) (Ziel der Version 1, Status, Grundregeln). Bei Widerspruch gilt das Konzept; den Widerspruch dem Nutzer melden.

## Ziel und Zielgruppe

IndustryFour ist eine quelloffene Plattform für kleine und mittlere Fertigungsbetriebe. Menschen und KI-Agenten arbeiten als gleichartige Akteure im selben Organigramm; Wissen und Vorgänge der Firma liegen an einer Stelle; über Geld und Personal entscheidet immer ein Mensch. Version 1 liefert Plattformkern, Agentenkern und einen Simulationsmodus mit Spielgeld.

## Kernfunktionen (Version 1)

- Firma anlegen, Organigramm aus Menschen und Agenten, Rechte je Rolle und Bereich
- Aufgaben mit Zuweisung und Annahme, Freigaben und Dauerfreigaben, lückenloser Prüfpfad
- Austauschbare Modell-Schicht mit Datenklassen, Platzhalter-Verfahren, Kostenzählung und Budgets
- Agenten-Laufzeit mit Werkzeugen, zentraler Chat mit Quellenangabe, Postfach mit Einordnung
- Projekträume mit festen Übergabedokumenten
- Simulation: Uhr und Szenario, Bank und Hauptbuch, Lieferanten und Lager, Markt und Kunden, Produktion mit Kennzahlen
- Durchgängiger Ablauf von der Produktidee bis zum Zahlungseingang, Vergleich mit einer regelbasierten Firma

## Nicht-Ziele (Version 1)

- Anbindung echter Banken, Postfächer, Lieferanten oder Maschinen
- App-Plattform mit App-Pool, selbst lernende Skills, Änderungsverfolgung
- Lohnabrechnung, Steuern, Rechtsberatung
- Eigene Smartphone-App; die Plattform wird nicht mit Flutter gebaut

## Rahmenbedingungen

- **Team:** eine Person mit KI-Coding-Agenten (Claude Code).
- **Plattform:** Web-Anwendung im Browser, am Schreibtisch und am Handy; Barrierefreiheit nach WCAG 2.1 AA; hell und dunkel.
- **Sprache der Oberfläche:** mehrsprachig angelegt, Deutsch und Englisch von Anfang an.
- **Sprache der Dokumentation:** Deutsch. Code, Bezeichner und Commits englisch.
- **Lizenz:** AGPL-3.0-or-later, späterer Wechsel muss möglich bleiben; fremde Bausteine nur unter freizügigen Lizenzen (Konzept, Abschnitt 13).
- **Datenschutz:** Datenklassen steuern, welches Modell welche Daten sehen darf; lokales Modell für vertrauliche Inhalte.
- **Kosten:** Jeder Modellaufruf kostet Geld. Automatische Tests laufen ohne echte Modelle; Läufe mit echten Modellen sind gedeckelt und mit dem Nutzer abgestimmt.

## Offene Entscheidungen

- Hosting und Betrieb: noch nicht festgelegt, für Version 1 nicht nötig.
- Datei `LICENSE` mit dem vollen Lizenztext: noch nicht angelegt.
- Zuschnitt der Ausbaustufen 4 bis 8: wird nach Task_25 gemeinsam geplant.
- Technische Einzelentscheidungen: siehe [`architecture.md`](architecture.md), Abschnitt „Offene Entscheidungen“.

---
Pflege: Bei Änderungen an Zielen oder Umfang diese Datei aktualisieren.
