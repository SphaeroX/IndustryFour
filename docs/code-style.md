# Code-Styling und Formatierung

> Wann lesen: vor dem Schreiben, Ändern oder Formatieren von Code.

## Werkzeuge

- Formatter: Prettier – Befehl: `npm run format` (prüfen ohne Ändern: `npm run format:check`)
- Linter: ESLint mit typescript-eslint – Befehl: `npm run lint`
- Typprüfung: TypeScript – Befehl: `npm run typecheck`
- Konfiguration liegt in `.prettierrc.json`, `eslint.config.mjs` und `tsconfig.json`; die Regeln dort sind maßgeblich und werden hier nicht wiederholt.

Prettier fasst Markdown nicht an (`.prettierignore`). Die Vorlagen in `Roadmap/` müssen wortgleich bleiben.

## Verbindlich

- **Bezeichner, Kommentare und Commit-Nachrichten sind englisch.** Die deutschen Fachbegriffe und ihre englischen Entsprechungen stehen in `Roadmap/README.md`, Abschnitt „Begriffe“.
- **Kein Text der Oberfläche steht im Code.** Texte liegen als Schlüssel in Sprachdateien. Deutsch und Englisch werden von Anfang an gepflegt; ein neuer Schlüssel bekommt beide Übersetzungen.
- **Kein Gestaltungswert steht im Code.** Farben, Abstände und Schriftgrößen kommen nur aus den zentralen Design-Token (`docs/design.md`).
- **Geldbeträge sind ganze Zahlen** in der kleinsten Einheit mit Währung, nie Kommazahlen.
- **Zeit und Zufall nur über die dafür vorgesehenen Schnittstellen.** `Date.now()`, `new Date()` ohne Argument und `Math.random()` sind im Fachkern und in der Simulation verboten.
- **`any` nur mit Begründung im Kommentar.** Unbekannte Eingaben von außen werden an der Grenze geprüft und danach als genauer Typ weitergegeben.
- **Architekturgrenzen als ESLint-Regel.** Wer eine Grenze einführt (zum Beispiel „Anbieter-Code nur in der Modell-Schicht“), trägt sie in `eslint.config.mjs` ein, statt sie nur zu beschreiben.
- **Keine Regel abschalten, um Grün zu erreichen.** Eine Ausnahme per Kommentar braucht einen Grund in derselben Zeile.

## Empfehlung

- Benannte Exporte statt Standard-Exporte.
- Kleine, reine Funktionen im Fachkern; Seiteneffekte an den Rand.
- Fehler als eigene Typen mit sprechendem Namen, keine bloßen Zeichenketten.

---
Pflege: Bei Änderungen an Stil- oder Tool-Regeln diese Datei sofort aktualisieren.
