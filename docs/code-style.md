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
- **Zeit und Zufall nur über die dafür vorgesehenen Schnittstellen.** Zeit kommt aus der Uhr (`Clock.now()`, seit Task_04); `Date.now()` und `new Date()` ohne Argument verbietet die ESLint-Regel `clockBoundary` in `apps/`, `packages/` und `tools/` (Ausnahmen: `apps/server/src/clock/system-clock.ts`, die Systemzeit; dazu die Dauer eines Modellaufrufs mit `performance.now()` in `apps/server/src/models/model-layer.ts`, weil sie echte Laufzeit beim Anbieter misst und die Uhr der Firma in der Simulation steht oder springt; Begründung in `docs/architecture.md`). `Math.random()` ist im Fachkern und in der Simulation verboten.
- **`any` nur mit Begründung im Kommentar.** Unbekannte Eingaben von außen werden an der Grenze geprüft und danach als genauer Typ weitergegeben.
- **Architekturgrenzen als ESLint-Regel.** Wer eine Grenze einführt (zum Beispiel „Anbieter-Code nur in der Modell-Schicht“), trägt sie in `eslint.config.mjs` ein, statt sie nur zu beschreiben.
- **Bestehende Grenzen** (`eslint.config.mjs`): `packages/core` importiert nur relativ (keine Pakete, kein `node:`); `apps/web` importiert nichts aus `apps/server`, kein `node:`, `pg`, `drizzle-orm` oder `fastify`; `tools/audit` importiert nichts aus `apps/` oder `packages/` (`auditBoundary`); Zeit nur über die Uhr (`clockBoundary`).
- **Importe mit Dateiendung `.ts`** (Node führt TypeScript ohne Build aus); nur Typen mit `import type`. TypeScript-Syntax, die Code erzeugt (`enum`, `namespace`, Parameter-Eigenschaften), ist verboten (`erasableSyntaxOnly`); statt `enum` eine Liste `as const` mit abgeleitetem Typ.
- **Gestaltung der Oberfläche** nur über die Klassen aus `apps/web/src/styles/` (erzeugt aus dem Design, nie von Hand ändern) und die Token (`var(--…)`). Kein `style`-Attribut mit Farbwerten; Farbwerte außerhalb von `tokens.css` lässt die Farbprüfung im Test fehlschlagen.
- **Keine Regel abschalten, um Grün zu erreichen.** Eine Ausnahme per Kommentar braucht einen Grund in derselben Zeile.

## Empfehlung

- Benannte Exporte statt Standard-Exporte.
- Kleine, reine Funktionen im Fachkern; Seiteneffekte an den Rand.
- Fehler als eigene Typen mit sprechendem Namen, keine bloßen Zeichenketten.

---
Pflege: Bei Änderungen an Stil- oder Tool-Regeln diese Datei sofort aktualisieren.
