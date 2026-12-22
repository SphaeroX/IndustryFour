# Design-System

> **Stand: Design-System abgenommen am 08.12.2026** (Entwurf 2, Task_01; Ergänzungen aus Task_02 als Entwurf 3, ebenfalls abgenommen am 08.12.2026). **Screens abgenommen am 08.12.2026** (Task_02, Abschnitt „Screens“). Beides abgenommen im Auftrag des Nutzers durch die koordinierende Claude-Sitzung. Verbindlich für alle Oberflächen-Tasks.
>
> Wann lesen: bevor du an der Oberfläche arbeitest.

Quelle der Wahrheit für das Aussehen ist das abgenommene Design:

- Versionierte Fassung: [`docs/design/design-system.html`](design/design-system.html) (eine Datei, ohne Netz, Hell/Dunkel, Dichte und Graustufen umschaltbar).
- Claude-Design-Artefakt (Typ Design System): https://claude.ai/artifact/MfdvwghRveVBPig2eqQuPU, Stand „Entwurf 3, abgenommen“ (Version 1796757729-c509). Beide haben denselben Inhalt.

**Maßgeblich ist `docs/design/design-system.html`**; sie wird ab jetzt von Hand gepflegt (das Generator-Skript aus Task_01 war nur ein Hilfsmittel und liegt nicht im Repository). Jede Änderung dort wird ins Artefakt übernommen und in dieser Datei nachgetragen.

## Regeln für die Umsetzung

- **Werte nur aus Tokens.** Im Code nie Farben, Abstände, Radien oder Schriftgrößen fest eintragen. Die Token-Namen unten werden 1:1 zu CSS-Variablen (`--surface-base` usw.); das dunkle Schema (`[data-theme="dark"]`) tauscht nur Werte.
- **Dichte über ein Attribut.** `data-density="comfortable"` (Standard) oder `"compact"` (Leitstand, Simulation) an einem Bereich; Bausteine lesen `--control-height`, `--row-height`, `--pad-card`, `--gap`, `--font-size-ui`, `--font-size-kpi`. Kein zweiter Satz Bausteine für den Leitstand.
- **Rot nur für Unumkehrbares.** `action-danger` gilt für Löschen, endgültiges Stornieren und Not-Aus. Entscheidungspaare wie Freigeben/Ablehnen: „Freigeben“ ist die eine Hauptaktion (`accent`), „Ablehnen“ die Neben-Schaltfläche (neutral mit Rand), nie rot.
- **Nie Farbe allein.** Status = Farbe + Symbolform + Text. Mensch/Agent = Form + Inhalt + Kennzeichen.
- **Zahlen mit `font-variant-numeric: tabular-nums`**, Beträge rechtsbündig, deutsch formatiert (`12.480,00 €`).
- **Fokus:** 2px `focus-ring`, Abstand 2px, an jedem bedienbaren Element (`:focus-visible`).
- **Touch:** bei `pointer: coarse` mindestens 44px Höhe für Bedienelemente.
- **Bewegung:** Ladeanimationen entfallen bei `prefers-reduced-motion: reduce`.
- Was das Design nicht abdeckt, wird erst im Artefakt ergänzt und abgenommen (Roadmap/AGENTS.md, Abschnitt „Design-Abnahme“).

## Farben

| Token | Hell | Dunkel | Verwendung |
|---|---|---|---|
| **Flächen** | | | |
| `canvas` | `#f4f5f7` | `#0e1215` | Seitenhintergrund hinter allen Flächen. |
| `surface-base` | `#ffffff` | `#161b20` | Karten, Tabellen, Seitenleiste, Eingabefelder. |
| `surface-sunken` | `#eceef1` | `#0a0d10` | Vertiefte Bereiche: Spur von Balken, Platzhalter beim Laden, Code. |
| `surface-raised` | `#ffffff` | `#1d2329` | Erhobene Flächen mit Schatten: Menüs, schwebende Karten. |
| `surface-overlay` | `#ffffff` | `#232a31` | Dialoge. |
| `surface-hover` | `#f0f2f4` | `#20272d` | Zeile oder Eintrag unter dem Zeiger. |
| `surface-selected` | `#e3f0f2` | `#15343a` | Ausgewählte Zeile, aktiver Navigationspunkt. |
| `surface-inverse` | `#1b2127` | `#e6eaee` | Tooltip, kurze Rückmeldung. |
| `scrim` | `rgba(14, 18, 21, 0.55)` | `rgba(0, 0, 0, 0.66)` | Abdunklung hinter Dialogen. |
| **Linien** | | | |
| `border-subtle` | `#dde1e6` | `#2a3239` | Trennlinien, Kartenrand (dekorativ, kein Kontrastzwang). |
| `border-control` | `#7b848d` | `#6e7882` | Rand von Bedienelementen (Eingabe, Auswahl, Schalter aus). Mindestens 3:1. |
| `focus-ring` | `#0a63c9` | `#6fb1ff` | Fokusrahmen, 2px mit 2px Abstand. Mindestens 3:1 zu jeder Fläche. |
| **Text** | | | |
| `text-primary` | `#151a1f` | `#e8ecef` | Fließtext, Überschriften, Werte. |
| `text-secondary` | `#48515a` | `#b4bdc5` | Beschriftungen, Nebeninformation. |
| `text-muted` | `#5f6871` | `#929ca5` | Zeitstempel, Hilfetext, Platzhalter in Feldern. |
| `text-disabled` | `#9aa1a9` | `#59626b` | Deaktivierte Beschriftung (von WCAG ausgenommen, trotzdem lesbar gehalten). |
| `text-inverse` | `#f3f5f7` | `#151a1f` | Text auf surface-inverse. |
| **Akzent** | | | |
| `accent` | `#0b6b78` | `#4cb5c2` | Hauptaktion, Auswahl, Fortschritt. Petrol. |
| `accent-hover` | `#085a65` | `#6cc6d1` | Hauptaktion unter dem Zeiger. |
| `accent-pressed` | `#064a53` | `#8ed4dc` | Hauptaktion gedrückt. |
| `accent-subtle` | `#e3f0f2` | `#15343a` | Leiser Akzentgrund (Quellen-Chip, aktiver Punkt). |
| `accent-text` | `#0a5f6a` | `#7fcbd5` | Links und Akzenttext auf Flächen. |
| `on-accent` | `#ffffff` | `#08191c` | Text und Symbole auf accent. |
| `action-danger` | `#b3261e` | `#ff8f85` | Unumkehrbare Aktion und Not-Aus (Löschen, Not-Aus). Nicht für Ablehnen. |
| `action-danger-hover` | `#93201a` | `#ffb1a9` | Zerstörende Aktion unter dem Zeiger. |
| `on-danger` | `#ffffff` | `#2a0907` | Text auf action-danger. |
| **Status** | | | |
| `status-ok-fg` | `#1c6b35` | `#72d08d` | In Ordnung: Text und Symbol. |
| `status-ok-bg` | `#e3f3e7` | `#122d1a` | In Ordnung: Grund des Kennzeichens. |
| `status-ok-border` | `#8dc89d` | `#2f6b42` | In Ordnung: Rand von Hinweisen (dekorativ). |
| `status-warning-fg` | `#875000` | `#f2b64f` | Warnung: Text und Symbol. Bernstein, dunkel genug für Text. |
| `status-warning-bg` | `#fcf0d6` | `#352708` | Warnung: Grund des Kennzeichens. |
| `status-warning-border` | `#e3b763` | `#7a5714` | Warnung: Rand von Hinweisen (dekorativ). |
| `status-error-fg` | `#b3261e` | `#ff8f85` | Störung/Fehler: Text und Symbol. |
| `status-error-bg` | `#fbe5e3` | `#3b1613` | Störung/Fehler: Grund des Kennzeichens. |
| `status-error-border` | `#eba59f` | `#7d2c25` | Störung/Fehler: Rand von Hinweisen (dekorativ). |
| `status-info-fg` | `#1b5cb3` | `#86b8f3` | Information: Text und Symbol. |
| `status-info-bg` | `#e2ecfa` | `#12284a` | Information: Grund des Kennzeichens. |
| `status-info-border` | `#9cbfec` | `#2b4f80` | Information: Rand von Hinweisen (dekorativ). |
| `status-neutral-fg` | `#48515a` | `#b4bdc5` | Neutral (offen, angehalten, Entwurf): Text und Symbol. |
| `status-neutral-bg` | `#eceef1` | `#242b32` | Neutral: Grund des Kennzeichens. |
| `status-neutral-border` | `#c3c9cf` | `#3b444c` | Neutral: Rand von Hinweisen (dekorativ). |
| **Akteure** | | | |
| `actor-human-fg` | `#24496b` | `#b9d3ec` | Mensch: Initialen und Symbol im Avatar. |
| `actor-human-bg` | `#dde8f2` | `#22364a` | Mensch: Grund des runden Avatars. |
| `actor-agent-fg` | `#5a3ea8` | `#c4b1f6` | KI-Agent: Symbol im eckigen Avatar, Rand des Kennzeichens. |
| `actor-agent-bg` | `#ece6fa` | `#2b2248` | KI-Agent: Grund des eckigen Avatars. |
| `actor-agent-tag-bg` | `#5a3ea8` | `#c4b1f6` | KI-Agent: Grund des Kennzeichens „KI“. |
| `on-actor-agent-tag` | `#ffffff` | `#1d1436` | KI-Agent: Text im Kennzeichen „KI“. |
| `actor-system-fg` | `#48515a` | `#b4bdc5` | System (Uhr, Regelwerk): Symbol. |
| `actor-system-bg` | `#eceef1` | `#242b32` | System: Grund des gestrichelten Avatars. |

## Status

| Status | Symbol (Lucide) | Tokens |
|---|---|---|
| In Ordnung | `circle-check` | `status-ok-fg`, `-bg`, `-border` |
| Warnung | `triangle-alert` | `status-warning-*` |
| Störung / Fehler | `octagon-x` | `status-error-*` |
| Information | `info` | `status-info-*` |
| Neutral | `circle-minus` | `status-neutral-*` |

Fachliche Texte („Wartet auf Freigabe“, „Maschine steht“) sind erlaubt; die Statusart bleibt eine der fünf.

## Mensch, KI-Agent, System

| | Mensch | KI-Agent | System |
|---|---|---|---|
| Form | Kreis (`radius-full`) | abgerundetes Quadrat (`radius-md`, groß `radius-lg`) mit 1,5px Rand `actor-agent-fg` | abgerundetes Quadrat, gestrichelter Rand |
| Inhalt | Initialen (später Foto) | Symbol `bot`, nie ein Foto | Symbol `cpu` |
| Kennzeichen am Namen | – | „KI“ (`actor-agent-tag-bg` / `on-actor-agent-tag`) | „SYSTEM“ |
| Farben | `actor-human-*` | `actor-agent-*` | `actor-system-*` |

Avatar-Größen: 28px (`avatar-sm`), 40px, 56px (`avatar-lg`). Anwesenheitspunkt: grün aktiv, blau arbeitet, leerer Ring angehalten, rot Fehler, immer mit Text für Bildschirmleser.

## Typografie

- Schrift: **Inter** (SIL OFL 1.1), eine Familie. Ersatzkette: `"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`.
- Kennungen, Hash-Werte: `ui-monospace, "Cascadia Mono", "Segoe UI Mono", Menlo, Consolas, monospace` (Systemschriften, nichts mitgeliefert).

| Stil | Größe | Zeilenhöhe | Gewicht | Verwendung |
|---|---|---|---|---|
| `display` | 32px | 40px | 600 | Seitentitel auf Übersichten. |
| `title-1` | 24px | 32px | 600 | Titel einer Ansicht. |
| `title-2` | 19px | 26px | 600 | Abschnittstitel, Dialogtitel. |
| `title-3` | 16px | 24px | 600 | Kartentitel. |
| `body` | 15px | 22px | 400 | Fließtext, Chat (ruhige Dichte). |
| `body-strong` | 15px | 22px | 600 | Hervorhebung im Text, Namen. |
| `small` | 13px | 18px | 400 | Beschriftungen, Tabellen (dichte Stufe), Metadaten. |
| `caption` | 12px | 16px | 500 | Kennzeichen, Zeitstempel, Achsen. |
| `kpi` | 30px | 36px | 600 | Kennzahl, Ziffern gleicher Breite (tabular-nums). |
| `mono` | 13px | 20px | 400 | Kennungen, Hash-Werte, Belegnummern. |

## Abstände, Radien, Schatten

| Token | Wert | Verwendung |
|---|---|---|
| `space-1` | 4px | Abstand Symbol zu Text in kleinen Kennzeichen. |
| `space-2` | 8px | Abstand Symbol zu Text, eng gesetzte Gruppen. |
| `space-3` | 12px | Innenabstand dicht, Abstand zwischen Feldern dicht. |
| `space-4` | 16px | Innenabstand von Bedienelementen, Lücke im Raster. |
| `space-5` | 20px | Innenabstand von Karten (ruhig). |
| `space-6` | 24px | Abstand zwischen Abschnitten innerhalb einer Ansicht. |
| `space-8` | 32px | Abstand zwischen Hauptbereichen. |
| `space-12` | 48px | Seitenränder am Desktop, große Abschnitte. |
| `radius-sm` | 4px | Kennzeichen, Kontrollkästchen, kleine Chips. |
| `radius-md` | 6px | Schaltflächen, Eingabefelder, Avatar „KI-Agent“ (klein). |
| `radius-lg` | 10px | Karten, Dialoge, Kacheln, Avatar „KI-Agent“ (groß). |
| `radius-full` | 9999px | Avatar „Mensch“, Schalter, Balken. |

| Schatten | Hell | Dunkel | Verwendung |
|---|---|---|---|
| `shadow-raised` | `0 1px 2px rgba(21, 26, 31, 0.08), 0 2px 6px rgba(21, 26, 31, 0.06)` | `0 1px 2px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35)` | Menüs, schwebende Karten. |
| `shadow-overlay` | `0 8px 28px rgba(21, 26, 31, 0.18), 0 2px 6px rgba(21, 26, 31, 0.08)` | `0 10px 32px rgba(0, 0, 0, 0.6), 0 2px 6px rgba(0, 0, 0, 0.4)` | Dialoge. |

## Dichtestufen

| Token (Variable ohne Suffix) | Ruhig (`-comfortable`) | Dicht (`-compact`) | Verwendung |
|---|---|---|---|
| `control-height` | 40px | 32px | Höhe von Schaltflächen, Feldern, Auswahl. |
| `row-height` | 52px | 34px | Höhe einer Tabellen- oder Listenzeile. |
| `pad-card` | 20px | 12px | Innenabstand von Karten und Kacheln. |
| `gap` | 16px | 8px | Lücke im Raster von Karten und Kacheln. |
| `font-size-ui` | 15px | 13px | Grundschriftgröße der Bausteine. |
| `font-size-kpi` | 30px | 22px | Wert in der Kennzahl-Kachel. |

## Bausteine

Alle mit den Zuständen normal, Hover, Fokus, deaktiviert, Fehler, lädt, leer; wo ein Zustand nicht anwendbar ist, steht es im Design.

| Baustein | Kennung | Kurzregel |
|---|---|---|
| Schaltfläche | `Button` | Schaltfläche in vier Varianten (Haupt, Neben, leise, zerstörend) mit allen Zuständen. |
| Eingabefeld | `TextField` | Einzeiliges Eingabefeld mit Beschriftung, Hilfetext und Fehlermeldung. **Ergänzung Task_02:** mehrzeilige Variante (`.control-multiline` mit `textarea`, mindestens zwei Steuerhöhen, in der Höhe ziehbar) für Begründungen und Nachrichten. |
| Auswahl | `Select` | Auswahlliste auf Basis des nativen select, damit Tastatur und Handy ohne Zusatzcode funktionieren. **Korrektur Task_02:** Zeilenhöhe an die Steuerhöhe gebunden, damit der Text bei 44px Touchhöhe mittig steht. |
| Schalter | `Switch` | Schalter für sofort wirksame Ein/Aus-Einstellungen, mit Text zum Zustand. |
| Status-Kennzeichen | `StatusBadge` | Fünf Status, jeder mit eigener Farbe, eigenem Symbol und Text; nie Farbe allein. |
| Hinweis | `Alert` | Hinweis im Seitenfluss für die vier Statusarten plus neutral, optional mit Aktionen. |
| Avatar Mensch und Agent | `Avatar` | Mensch: rund mit Initialen. KI-Agent: eckig mit Roboter-Symbol, Rand und Kennzeichen „KI“. System: gestrichelt mit Chip-Symbol. |
| Karte | `Card` | Fläche für zusammengehörige Inhalte, statisch oder als Ganzes anklickbar. |
| Tabelle | `Table` | Datentabelle mit Zeilenzuständen, rechtsbündigen Beträgen und Ziffern gleicher Breite; in beiden Dichtestufen. |
| Liste | `List` | Liste für Aufgaben, Postfach und Akteure; am Handy Ersatz für Tabellen. |
| Navigation | `Navigation` | Seitenleiste am Desktop (ab 1024px), untere Leiste mit fünf Zielen am Smartphone. |
| Dialog | `Dialog` | Modaler Dialog, hier als Freigabe-Dialog mit eingefrorenen Werten. |
| Kennzahl-Kachel | `KpiTile` | Kennzahl mit Ziffern gleicher Breite, Veränderung mit Symbol und Text, Zustände für Grenzwert, Laden, keine Daten und Fehler. |
| Budget- und Fortschrittsbalken | `Meter` | Balken für Betriebsbudget, Ausgabenrahmen und Fortschritt; Grenzwerte mit Symbol und Text. |
| Eintrag im Ereignisstrom | `EventEntry` | Zeile im Ereignisstrom: Uhrzeit, Verursacher (Mensch, Agent, System), Aussage, Ereignisart und Bezug. |
| Chat-Nachricht mit Quellenangabe | `ChatMessage` | Nachrichten von Mensch und Agent; Agentenantworten tragen nummerierte Quellen aus dem Firmenwissen. |

Einzelregeln je Baustein: siehe Abschnitt des Bausteins in `docs/design/design-system.html`.

Navigation: Seitenleiste 248px ab 1024px Breite; darunter untere Leiste mit höchstens fünf Zielen. Die Betriebsart „Simulation“ steht als Kennzeichen sichtbar in der Navigation.

## Screens

> **Screens abgenommen am 08.12.2026** (Entwurf 1 ohne Änderungen, Task_02). Verbindlich für alle Oberflächen-Tasks.

Fundorte:

- Versionierte Fassung: [`docs/design/screens.html`](design/screens.html) (Übersicht mit Vorschau in beiden Breiten) und je Screen eine Seite unter `docs/design/screens/` (`geruest`, `anmeldung`, `organigramm`, `chat`, `projektraum`, `eingang`, `leitstand`, seit Task_04 `pruefpfad`). Ohne Netz; die Seiten wachsen mit: unter 1024px Breite gilt der Smartphone-Aufbau.
- Claude-Design-Artefakt (Typ Design): https://claude.ai/artifact/L95f9BZ4yEdLK6xuB3NJry (Version 1796757521-74bc), eine Seite je Screen, Zustände als Artboards.

**Maßgeblich sind die HTML-Dateien unter `docs/design/`**; sie werden ab jetzt von Hand gepflegt (das Generator-Skript aus Task_02 war nur ein Hilfsmittel und liegt nicht im Repository). Ändert sich ein Screen, wird das Artefakt ergänzt und erneut abgenommen.

Pflege und Nutzung:

- **Zustand aufrufen:** `docs/design/screens/<screen>.html?theme=light|dark#<zustand>`, z. B. `eingang.html?theme=dark#liste`. Ohne Anker erscheint `normal`. Die Zustände je Screen stehen in der Übersicht `screens.html` und als `data-state` an den Blöcken.
- **`screens/screens.css`:** Teil 1 ist eine unveränderte Kopie der CSS aus `design-system.html` (Tokens und Bausteine). Ändert sich das Design-System, diesen Teil neu übernehmen, nie hier abweichen. Teil 2 ist das Seitenlayout, ausschließlich mit Tokens.
- **Umsetzung in der Anwendung (seit Task_03):** `npm run design:sync` teilt `screens/screens.css` in `apps/web/src/styles/tokens.css`, `components.css` (Teil 1 ohne Token) und `layout.css` (Teil 2). Die Anwendung nutzt genau diese Klassen; ein Test schlägt fehl, wenn die erzeugten Dateien veraltet sind oder ein Token aus diesem Dokument fehlt.
- **Bildvergleich:** `tests/e2e/design-match.spec.ts` stellt `docs/design` über `scripts/serve-design.ts` bereit, fotografiert `screens/<screen>.html?theme=…#<zustand>` bei 1366px und 375px Breite und vergleicht die Anwendung mit demselben Bild (Einzelheiten in [`testing.md`](testing.md)). Bisher verglichen: Anmeldung (`anmeldung#normal`), Firma anlegen (`anmeldung#firma`), Startseite (`geruest#leer`), Prüfpfad (`pruefpfad#neu`, `pruefpfad#detail`), Organigramm (`organigramm#aufbau`, `#aufbau-ohne-recht`, `#aufbau-leer`, `#anlegen`, `#fehler`, seit Task_06 `#rechte`, seit Task_32 als Knotenfläche und dazu `#unternehmen`, `#darunter-besetzen`), je hell und dunkel. Neue Screens kommen mit ihrem Task in diese Datei.

### Aufbau (Grundgerüst)

- Seitenleiste 248px ab 1024px Breite: Wortmarke mit Kennzeichen „Simulation“, Ziele Übersicht, Chat, Aufgaben, Freigaben (mit Zähler), Abschnitt „Firma“: Organigramm, Projekträume, Leitstand.
- Kopfleiste: Firmenname, Umschalter Hell/Dunkel, angemeldete Person mit Stelle.
- Unter 1024px: keine Seitenleiste, untere Leiste mit fünf Zielen (Start, Chat, Aufgaben, Freigaben, Mehr). Umgeschaltet wird über Container-Abfragen auf `.app`, nicht über die Fensterbreite.
- Seitenkopf: Titel, Unterzeile, Aktionen rechts (am Smartphone darunter, umbrechend).
- Jeder Screen hat die Zustände normal, leer, lädt (Platzhalter in Form des Inhalts) und Fehler (Hinweis mit „Erneut versuchen“, Inhalt bleibt, wo möglich, stehen). Wo Rechte fehlen, gibt es den Zustand „ohne Recht“: Aktionen fehlen nicht still, sondern sind sichtbar gesperrt mit Begründung („Nur der CEO …“).

### Muster je Screen

| Screen | Muster |
|---|---|
| Anmeldung, Firma anlegen | Zentrierte Karte ohne Navigation. Gleiche Fehlermeldung für unbekannte Adresse und falsches Passwort. Betriebsart „Simulation (Spielgeld)“; Echtbetrieb sichtbar, aber gesperrt. Sprache wählbar. |
| Organigramm | Baum von oben nach unten mit Ästen je Bereich; jede Stelle zeigt Avatar (Mensch, Agent), Rolle, Tätigkeit und Budget. Ausgewählte Stelle: `surface-selected` mit Akzentrand; Details in einer Seitenspalte (am Smartphone darunter). Not-Aus gehört hierher: „Agent anhalten“ in der Detailspalte und „Alle Agenten anhalten“ im Seitenkopf, beide `action-danger`. |
| Chat | Liste der Gespräche links, Verlauf rechts; Agentenantworten tragen nummerierte Quellen; @-Ansprache eines Agenten; Freigabebezug als Hinweis im Verlauf. Am Smartphone Liste und Verlauf nacheinander. |
| Projektraum | Kopf mit Phase (Stufe x von 10), Beteiligten, Brett mit vier Spalten (Offen, In Arbeit, Wartet auf Freigabe, Erledigt), Raum-Chat und Übergabedokumente. Am Smartphone zuerst Chat, dann Brett. |
| Aufgaben und Freigaben | Liste links, Entscheidung rechts. Freigabe mit eingefrorenen Werten, Pflicht-Begründung (mehrzeiliges Feld) und drei Aktionen: Ablehnen, Überarbeitung verlangen (beide neutral), Genehmigen (Hauptaktion). Verlauf mit Eskalation. Am Smartphone Liste und Entscheidung getrennt, Rücksprung „Alle Freigaben“. Geld und Personal entscheidet immer ein Mensch. |
| Simulations-Leitstand | Einzige Ansicht mit `data-density="compact"`. Kennzeichen „Simulation“ am Titel. „Uhr anhalten“ steuert nur die Simulationszeit und ist bewusst getrennt vom Not-Aus der Agenten (Organigramm); ist der Not-Aus aktiv, zeigt der Leitstand das als Hinweis mit Weg ins Organigramm. 12-Spalten-Raster; am Smartphone nur Uhr, Kontostand, Agentenkosten und Ereignisstrom plus Hinweis auf die Desktop-Ansicht. |

### Kacheln des Leitstands (Attribut `data-tile`)

| Kennung | Kachel | Baut | Inhalt |
|---|---|---|---|
| `uhr` | Uhr | Task_17 | Simulationszeit, Status, Not-Aus-Anzeige; Uhr anhalten/fortsetzen, Ein Schritt, Tempo |
| `kontostand` | Kontostand | Task_18 | Spielgeld aus dem Hauptbuch, Veränderung zum Vortag |
| `agentenkosten` | Agentenkosten (echtes Geld) | Task_17/25 | echte Modellkosten des Laufs gegen die Obergrenze; gemessen und geschätzt getrennt |
| `auftragsbestand` | Auftragsbestand | Task_20/24 | Stückzahl, Anfragen, offene Angebote, Aufträge, Umsatz |
| `lager` | Lager | Task_19 | Bestand und Reichweite je Artikel |
| `maschinen` | Maschinen | Task_21 | drei Maschinen mit Status und Leistung |
| `oee` | Gesamtanlageneffektivität | Task_21 | Wert, Ziel, Definition als Hilfetext |
| `agenten` | Tätigkeit der Agenten | Task_28 | Agenten nach Zustand: arbeiten, warten, ruhen, angehalten |
| `ereignisstrom` | Ereignisstrom | Task_17 | jüngste Ereignisse mit Verursacher |
| `vergleich` | Vergleichsfirma | Task_28 | Agenten-Firma, Regel-Firma, Firma ohne Handeln |

Noch nicht entworfen: ein Diagramm-Baustein für Verläufe (Kontostand, Kosten über die Zeit). Er wird vor Task_18 (Verlauf des Kontostands) im Design-System ergänzt und abgenommen, bevor er gebaut wird; Task_21 und Task_28 nutzen ihn mit.

### Ergänzungen am Design-System aus Task_02 (mit abgenommen)

- `TextField` mehrzeilig und Korrektur der `Select`-Zeilenhöhe (siehe Bausteine).
- Weitere Lucide-Symbole, nachgezeichnet und im Symbolraster von `design-system.html` ergänzt: skip-forward, user-plus, at-sign, users, history, pencil, lock, scale, log-out, arrow-left.
- Ausgewählte Stelle im Organigramm (`surface-selected` + Akzentrand) und das Seitenlayout aus `screens.css` Teil 2.

### Ergänzungen aus Task_03 (abgenommen am 08.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung)

In Vertretung des Nutzers am 08.12.2026 aufgenommen, klein gehalten, nur mit vorhandenen Token und Bausteinen:

- **Kontomenü** (Zustand `geruest.html#konto`): Ein Klick auf die angemeldete Person in der Kopfleiste öffnet ein Menü (`.account-menu`, Fläche `surface-raised`, Schatten `shadow-2`) mit Name, Anmeldeadresse, Sprachwahl und „Abmelden“ (Symbol log-out). Das Menü ist höchstens so hoch wie der freie Bildschirm (auf dem Smartphone ohne Kopfleiste und untere Navigation) und scrollt innen (Nacharbeit 19.12.2026: mit allen Einträgen verdeckten sonst Einträge und Navigation „Abmelden“). Grund: Das Grundgerüst zeigte die Person, aber keinen Ort für Abmelden und Sprache; beides verlangt Task_03.
- **Wortmarke in Seitenleiste und Anmeldung** mit fester Größe (18px bzw. 28px) und Sprachwahl im Fuß der Anmeldekarte in Steuerhöhe 36px: setzt nur um, was die abgenommenen Screens schon zeigten, als Klassen statt Einzelwerte.
- **Korrektur am Smartphone:** In der Liste „Erste Schritte“ (`geruest#normal`) wurde der Text bei 375px auf ein Wort je Zeile zusammengedrückt; die Aktion rutscht jetzt unter den Text (`.steps .list-item > .list-main`, volle Breite abzüglich Symbol). Am Schreibtisch unverändert.

### Ergänzungen aus Task_04 (abgenommen am 08.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung)

In Vertretung des Nutzers am 08.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Eintrag im Ereignisstrom, Karte, Fakten, Auswahl, Eingabefeld, Hinweis, Schaltfläche):

- **Screen „Prüfpfad“** (`screens/pruefpfad.html`, Zustände `normal`, `liste`, `neu`, `detail`, `leer`, `laedt`, `fehler`, `ohne-recht`): Seitenkopf; Filterleiste als Karte (Von, Bis, Urheber, Objekt, Ereignis, „Zurücksetzen“ als leise Schaltfläche, gesperrt ohne aktiven Filter); links die Ereignisse nach Tagen (Tagestitel im Stil `list-group-title`, darunter `.stream` mit `EventEntry`: Uhrzeit, Avatar, Satz mit fetten Namen, darunter Aktion bzw. Ereignisart und „Nr. n“), unten „Weitere laden“ (Neben-Schaltfläche) oder der Hinweis „Anfang des Protokolls“; rechts die Einzelheiten als Karte (Satz als Titel, Zeit mit Sekunden, Fakten: Ereignis als Code, Urheber, Objekt mit „Nur dieses Objekt“, Ausgelöst durch als Link, Aktion, Datenklasse, Laufende Nummer; Nutzdaten und personenbezogene Angaben als Codeblock; Hash-Kette mit Vorgänger und Hash). Ohne Auswahl steht dort ein Hinweis. Grund: Task_04 verlangt die Ansicht, der Entwurf hatte sie nicht.
- **Smartphone:** Filter in zwei Spalten, Liste und Einzelheiten nacheinander wie im Eingang; die Einzelheiten haben den Rücksprung „Alle Ereignisse“.
- **Gewähltes Ereignis:** `surface-selected` mit Akzentrand links, wie die ausgewählte Stelle im Organigramm.
- **Neue Layoutklassen** in `screens.css` Teil 2: `.filter-bar`, `.filter-actions`, `.audit-layout` (1fr + 400px, zwischen 1024 und 1279px 340px), `.audit-list`, `.audit-detail`, `.audit-more`, `.audit-back`, `.audit-object`, `.payload`, `.facts dd.hash`, `.event[aria-current="true"]`.

### Ergänzungen aus Task_05 (abgenommen am 08.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung)

In Vertretung des Nutzers am 08.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Stellenkarte, Karte, Fakten, Auswahl, Eingabefeld, Hinweis, Schaltfläche, Leerzustand).

- **Screen „Organigramm“, Zustände für den Aufbau** (`screens/organigramm.html`, `aufbau`, `aufbau-ohne-recht`, `aufbau-leer`, `anlegen`): wie `normal`, `ohne-recht` und `leer`, aber nur mit dem, was es nach Task_05 gibt. Stellenkarte mit Avatar (ohne Statuspunkt), Name, KI-Kennzeichen, Rolle, Kennzeichen „Aktiv“ und dem Bereich statt der laufenden Aufgabe; kein Budgetbalken, kein Arbeitsstatus, kein Not-Aus (kommen mit Task_09 ff. an dieselbe Stelle der Karte bzw. in die Kopfzeile). Seitenaktionen „Bereich anlegen“ (Neben-Schaltfläche) und „Stelle besetzen“ (Haupt-Schaltfläche). Seitenfeld mit Adresse, Berichtet an, Bereich, Status, Anmeldung und den Aktionen „Verschieben“ und „Deaktivieren“ (Neben-Schaltflächen); ohne Recht stattdessen der Hinweis „Nur ansehen“ und oben der Info-Hinweis. Grund: Die abgenommenen Zustände zeigen Budgets und Aktivität, die es noch nicht gibt; erfundene Zahlen sind verboten.
- **Zweig ein- und ausklappen:** leise kleine Schaltfläche unter der Karte („Zweig einklappen“ mit Pfeil nach unten, eingeklappt „n Untergebene anzeigen“ mit Pfeil nach rechts). Tiefere Ebenen stehen eingerückt in `.org-children`, eine Stelle mit eigenen Untergebenen darin wieder als `.org-branch`.
- **Formulare im Seitenfeld:** „Stelle besetzen“ (Art, Name, Rolle mit Vorschlagsliste, Berichtet an, Bereich, Anmeldename, Passwort nur für Menschen), „Bereich anlegen“ (Name, Gehört zu) und „Verschieben“ (Berichtet an, Bereich) als Karte mit Titel, Feldern und den Aktionen unten. Deaktivieren bestätigt man im Seitenfeld mit einer Gefahr-Schaltfläche („… deaktivieren?“), weil es nicht umkehrbar ist.
- **Neue Klassen** in `screens.css` Teil 2: `a.position` (Stellen sind Links, ohne Unterstreichung), `.org-toggle`.
- **Startseite:** Die Karte „Was zuletzt geschah“ (`geruest#leer`, `#konto`) hat rechts den Link „Prüfpfad“, wie „Ereignisstrom“ in `geruest#normal`.

### Ergänzungen aus Task_06 (abgenommen am 09.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 08.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Karte, Liste, Auswahl, Hinweis, Schaltfläche) und Lucide-Symbolen aus dem Symbolraster (`list-checks`, `x`, `plus`). **Noch nicht abgenommen.**

- **Rechte einer Stelle** (`screens/organigramm.html#rechte`, Bildvergleich `org-chart-rights`): Seitenfeld statt der Einzelheiten, Titel „Rechte von …“ (eigene: „Deine Rechte“). Die Rechte als `List`: Titel ist das Recht, darunter der Bereich („Ganze Firma“ oder „Bereich …“) und die Herkunft („Gegeben von …“ bzw. „Mit der Vorlage“); rechts „Nehmen“ als leise kleine Schaltfläche mit Symbol `x`, nur wo die Delegationsregel es erlaubt. Darunter „Recht geben“ (Abschnittstitel `section-title`) mit den Auswahlen „Recht“ und „Gültig für“, nur mit dem, was der Betrachter geben darf, und „Geben“ (Haupt-Schaltfläche, Symbol `plus`); unten „Schließen“ (Neben-Schaltfläche). Ohne gebbares Recht steht ein Hinweistext; bei den eigenen Rechten der Satz „Eigene Rechte ändert immer jemand anderes.“ statt des Formulars. Grund: Task_06 verlangt die Rechteverwaltung, der Entwurf hatte sie nicht.
- **Schaltfläche „Rechte“** (Symbol `list-checks`, Neben-Schaltfläche) in den Aktionen des Seitenfelds (`organigramm.html#aufbau`); ohne Bearbeitungsrecht unter dem Hinweis „Nur ansehen“, aber nur für die eigene Stelle oder mit dem Recht „Rechte ansehen“.
- **„Stelle besetzen“** (`organigramm.html#anlegen`) hat die Auswahl „Rechte nach Vorlage“ (Keine Rechte oder eine Rollenvorlage) mit Hilfetext.
- **Texte ohne Rechte** (`organigramm.html#aufbau-ohne-recht`, `pruefpfad.html#ohne-recht`): statt „nur der Master-User“ der Hinweis auf das fehlende Recht.
- **Zustände, die das Seitenfeld ohne eigenes Bild zeigt:** lädt (Satz „Rechte werden geladen“), Fehler (Hinweis `alert-error`), ohne Recht (Hinweis `alert-info` „Die Rechte dieser Stelle darfst du nicht sehen.“), keine Rechte (Satz „Keine Rechte …“), abgelehnte Vergabe (Hinweis `alert-error` mit „Niemand gibt mehr, als er selbst hat.“).

### Ergänzungen aus Task_07 (abgenommen am 09.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 08.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Liste, Entscheidungskarte, Ereignisstrom, Feld, Auswahl, Hinweis, Schaltfläche) und Lucide-Symbolen aus dem Symbolraster. Die Zustände wurden aus der Anwendung übernommen, weil `#aufgabe` und `#liste` Freigaben enthalten, die erst Task_08 bringt. **Noch nicht abgenommen.**

- **Aufgabe annehmen, nur Aufgaben** (`screens/eingang.html#aufgabe-annehmen`, Bildvergleich `tasks-accept`): Liste nur mit der Gruppe „Deine Aufgaben“ (ohne Freigaben), rechts die Entscheidungskarte wie `#aufgabe`: Kopf mit Zustand und Annahmefrist, Kurzkennung, Titel, Ersteller und Regel, Beschreibung als Zitat, Faktenzeilen Ziel, Zuständig, „Wenn du ablehnst“ (nächster Empfänger) und „Wenn die Frist abläuft“, Feld „Begründung“ (Pflicht beim Ablehnen), „Ablehnen“ und „Annehmen“, darunter der Verlauf als Ereignisstrom und „Im Prüfpfad ansehen“.
- **Keine Aufgaben** (`screens/eingang.html#aufgaben-leer`, Bildvergleich `tasks-empty`): Gruppe „Deine Aufgaben“ mit leerer Zeile („Keine offenen Aufgaben“); rechts nichts ausgewählt. Dieselbe leere Zeile steht in einer Gruppe, deren letzte Aufgabe gerade erledigt wurde.
- **Aufgabe anlegen** (`screens/eingang.html#aufgabe-anlegen`, Bildvergleich `tasks-create`): Seitenfeld wie „Stelle besetzen“ mit Titel, Beschreibung, Unternehmensziel (Auswahl oder neues Ziel direkt anlegen), Aufgabentyp mit Regel, Bereich, „Zuweisen an“ („Nach Regel“ oder eine Stelle), Fällig am; Schaltfläche „Aufgabe anlegen“ im Seitenkopf nur mit `task.create`.
- **Schritte nach der Annahme** (ohne eigenes Bild, in derselben Karte): angenommen → „Beginnen“; in Arbeit → Feld „Dokumentation“ (Pflicht, Fehler „Ohne Dokumentation lässt sich die Aufgabe nicht erledigen.“) und „Dokumentation speichern“; dokumentiert → „Als erledigt melden“; erledigt → Dokumentation als Zitat, Zustand „Erledigt“. „Aufgabe abbrechen“ als leise Gefahr-Schaltfläche mit Begründung, nur mit `task.cancel`.
- **Zuständig ist ein Agent:** Hinweis `alert-info`, dass Agenten Aufgaben erst mit Task_12 selbst bearbeiten; keine gespielte Arbeit.
- **Zähler „Aufgaben“** in der Seitenleiste (`count count-neutral`) nur bei mehr als 0 offenen eigenen Aufgaben. Der Zähler der Freigaben bleibt bis Task_08 weg.

### Ergänzungen aus Task_08 (abgenommen am 09.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Liste, Entscheidungskarte mit eingefrorenen Werten, Hinweis, Feld, Auswahl, Ereignisstrom, Schaltfläche, Zähler, Kennzahl) und Lucide-Symbolen. Die Zustände wurden aus der Anwendung übernommen: Die abgenommenen Zustände `#normal`, `#liste`, `#ohne-recht` und `#fehler` zeigen Freigaben, die ein Einkaufs-Agent mit Bestellungen auslöst; beides gibt es erst mit Task_12 und Task_18/19. Die Anwendung setzt ihren Aufbau um (eingefrorene Werte, „Warum eine Freigabe?“, Begründung, „Ablehnen“ und „Überarbeitung verlangen“ als zweitrangige Schaltflächen, „Genehmigen“ als Hauptschaltfläche, Verlauf mit Eskalation, „Im Prüfpfad ansehen“). **Noch nicht abgenommen.**

- **Freigabe entscheiden, Stelle besetzen** (`screens/eingang.html#freigabe-stelle`, Bildvergleich `approvals-decide`): Gruppe „Zu entscheiden“ mit Zähler der offenen Anträge (Akzentfarbe), Zeile mit Titel „Stelle für … besetzen?“, Antragsteller und Zustand; rechts die Entscheidungskarte: Kopf „Wartet auf dich seit …“, Kurzkennung, Titel, „Beantragt von“, Entscheidungsfrist („sonst geht sie eine Ebene höher“), Block „Genau diese Werte werden freigegeben“ (Aktion und jedes eingefrorene Feld in der Reihenfolge des Formulars, Kennungen als Namen, Beträge in Euro aus Cent, nie ein Passwort), Hinweis „Warum eine Freigabe?“ (Klasse, Stufe, Firmenregel oder Grund, warum keine Dauerfreigabe passte), Feld „Deine Begründung“ (Pflicht bei Ablehnen und Überarbeitung; Fehler „Bitte begründen, …“), Schaltflächen, Verlauf.
- **Keine Freigaben** (`screens/eingang.html#freigaben-leer`, Bildvergleich `approvals-empty`): Gruppe „Zu entscheiden“ mit leerer Zeile („Keine offenen Freigaben“), rechts nichts ausgewählt; die Gruppe „Deine Anträge“ erscheint nur mit eigenen Anträgen.
- **Dauerfreigaben verwalten** (`screens/eingang.html#dauerfreigaben`, Bildvergleich `standing-approvals`): eigene Seite, erreichbar über „Dauerfreigaben“ im Seitenkopf der Freigaben. Links „Von dir erteilt“ (Rahmen mit Begünstigtem, Grenze je Nutzung, Verbrauch im Zeitraum, Enddatum, Zustand, „Widerrufen“), „Für dich“ (mit Erteilendem) und „Meldungen“ (jede Nutzung, „Zur Kenntnis“); rechts „Dauerfreigabe erteilen“ (Für, Art – „Geld ausgeben“ oder „Angebote an Kunden“, seit Task_25 mit Zustimmung des Nutzers vom 18.12.2026; bei Angeboten ist der Zweck die Produktart und die Gegenpartei ein Kunde oder „*“ für jeden –, Zweck oder Warengruppe, Gegenpartei, Höchstens je Nutzung, Höchstens je Zeitraum, Zeitraum, Gültig bis) und „Testkauf“ (Platzhalter für Geld ausgeben, nur mit `test_purchase.place`).
- **Zustände ohne eigenes Bild:** eigener Antrag offen → Hinweis „Wartet auf …“; fremder Antrag, den man sehen, aber nicht entscheiden darf → Hinweis „Diese Freigabe entscheidet …“ (entspricht `#ohne-recht`); Überarbeitung verlangt → Hinweis und Formular mit den änderbaren Werten (Texte und Beträge; geheime Felder wie das Passwort werden neu eingegeben), „Erneut einreichen“; Lädt und Fehler wie bei den Aufgaben (Skelett, Fehlerhinweis mit „Erneut versuchen“).
- **Zähler „Freigaben“** in Seitenleiste und Smartphone-Leiste in der Akzentfarbe (`count`) bei mehr als 0 offenen Anträgen, die man entscheidet; die Kachel „Offene Freigaben“ der Übersicht zeigt die Zahl und führt zu den Freigaben, bei 0 bleibt sie leer („Keine“).
- **Stelle besetzen unterhalb der Spitze:** Nach „Anlegen“ entsteht keine Stelle, sondern ein Antrag; Hinweis „Antrag gestellt“ über dem Organigramm mit „Zur Freigabe“.

### Ergänzungen aus Task_09 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Seitenkopf, Hinweis, Karte, Liste, Plakette, Auswahl, Feld, Schaltfläche) und Lucide-Symbolen (`Bot`, `Save`). Das Design hat keine Seite für Einstellungen der KI-Modelle; der Zustand wurde aus der Anwendung übernommen (wie in Task_07 und Task_08). **Noch nicht abgenommen.**

- **KI-Modelle ohne Schlüssel** (`screens/geruest.html#ki-modelle`, Bildvergleich `model-settings`): Seite `/settings/models`, erreichbar über den Eintrag „KI-Modelle“ im Kontomenü (nur mit `model_settings.update`; zweitrangige leise Schaltfläche über „Abmelden“). Oben Hinweis `alert-info` „Kein Cloud-Modell eingerichtet“, solange kein Schlüssel in der Umgebung steht. Links die Karte „Verbindungen“ (Claude, lokales Modell, Testmodell mit Plakette „Eingerichtet“, „Kein Schlüssel“ oder „Keine Adresse“) und die Karte „Wohin welche Daten gehen“ (je Datenklasse Modell und Name oder Grund der Ablehnung, Plakette „Erlaubt“/„Abgelehnt“); rechts die Karte „Zuordnung ändern“ (je Anschluss „… darf sehen“ als Auswahl von „Nichts“ bis „Alles, auch streng vertraulich“, Modellnamen für Entscheidungs-KI und Arbeit, „Speichern“). Auf dem Smartphone stehen die Karten untereinander.
- **Zustände ohne eigenes Bild:** gespeichert → Hinweis „Gespeichert“ mit „Ab dem nächsten Aufruf gilt die neue Zuordnung.“; ungültiger Modellname → Feldfehler; Lädt und Fehler wie bei den Dauerfreigaben (Skelett, Fehlerhinweis mit „Erneut versuchen“).

### Ergänzungen aus Task_10 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Karte, Hinweis `alert-info`, Schalter `.switch`, Feld-Beschriftung). Der Zustand wurde aus der Anwendung übernommen (wie in Task_09). **Noch nicht abgenommen.**

- **KI-Modelle mit Platzhaltern** (`screens/geruest.html#ki-modelle`, Bildvergleich `model-settings`, neu aufgenommen): links unter „Wohin welche Daten gehen“ die Karte „Platzhalter statt Namen und Zahlen“ mit einem Satz, was ersetzt wird, und dem Hinweis `alert-info` „Ein Schutz mit Lücken, kein Versprechen“ (gemessene Lücke, was nicht erkannt wird, Rat zur Datenklasse). Ein Warnhinweis wäre passender, aber das Design hat kein Warn-Symbol; deshalb der Info-Hinweis. Rechts in „Zuordnung ändern“ nach „Testmodell darf sehen“ die Beschriftung „Platzhalter verwenden“ und je Anschluss ein Schalter („Platzhalter für Claude“ usw., Zustand „An“/„Aus“ darunter); ohne Recht sind die Schalter gesperrt (`aria-disabled`). Gespeichert wird mit „Speichern“ zusammen mit der Zuordnung.
- **KI-Modelle mit DeepSeek** (Task_31, `screens/geruest.html#ki-modelle`, Bildvergleich `model-settings`, neu aufgenommen; Abnahme durch den Nutzer steht aus): DeepSeek erscheint wie Claude mit denselben Bausteinen: in „Verbindungen“ die Zeile „DeepSeek (Cloud)“ nach Claude (Hinweis: Daten in China, sieht nur, was die Zuordnung erlaubt); in „Zuordnung ändern“ nach den Claude-Feldern „DeepSeek darf sehen“ (Vorgabe „Nichts“) und die beiden Modellnamen; bei den Schaltern „Platzhalter für DeepSeek“ (Vorgabe „An“). Die Preisliste der Seite „KI-Kosten“ (`geruest#ki-kosten`, Bildvergleich `ai-costs`) zeigt die Startpreise `deepseek-flash` und `deepseek-v4-pro` nach den Claude-Modellen. Der Hinweis „Kein Cloud-Modell eingerichtet“ steht, solange weder Claude noch DeepSeek einen Schlüssel hat. Kein neues Muster.

### Ergänzungen aus Task_11 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Seitenkopf, Auswahl, Hinweis, Karte, Liste, Budgetbalken `.meter`, Tabelle `.ds-table`, Plakette, Feld, Schaltfläche) und Lucide-Symbolen (`CircleDollarSign`, `Pencil`, `Plus`, `Save`, `X`, `TriangleAlert`, `CircleAlert`). Der Zustand wurde aus der Anwendung übernommen (wie in Task_09). **Noch nicht abgenommen.** Abweichung vom Design: Beträge in US-Dollar („0,00 $ von 25,00 $“), nicht in Euro wie im Organigramm-Entwurf, weil der Anbieter in Dollar abrechnet.

- **KI-Kosten** (`screens/geruest.html#ki-kosten`, Bildvergleich `ai-costs`): Seite `/costs`, erreichbar über „KI-Kosten“ im Kontomenü (nur mit `cost.read`, leise Schaltfläche über „Abmelden“). Im Seitenkopf die Auswahl „Monat“. Links die Karte „Betriebsbudgets“ (Firmenobergrenze, dann je Agent ein Budgetbalken „Betriebsbudget“ mit „x von y“ und Fußzeile „gemessen … · geschätzt … · n ohne Preis“, ohne Budget der Satz „Kein Budget: Dieser Agent darf keine Modelle aufrufen.“; „Budget ändern“ öffnet darunter das Feld „Budget je Monat“ in Dollar mit „Budget speichern“/„Abbrechen“), „Je Aufgabe“ (Tabelle gemessen, geschätzt, unbekannt) und „Letzte Aufrufe“ (Zeit, Wer, Modell, Art als Plakette `badge-ok` gemessen, `badge-warning` geschätzt, neutral unbekannt, Betrag mit vier Stellen); rechts „Summe des Monats“ und „Preisliste“ (je Modell Preise je Million Token und „geprüft am“, Plakette „Startwert, zu prüfen“ `badge-warning` oder „eigener Preis“ `badge-ok`; „Preis eintragen“ öffnet das Formular Anbindung, Modell, Eingabe, Ausgabe, Geprüft am). Auf dem Smartphone stehen die Karten untereinander.
- **Budgetbalken im Organigramm** (ohne eigenes Bild, Markup wie `organigramm.html#normal`): auf der Karte eines Agenten mit Budget „Betriebsbudget“ und „x von y“; im Detail „Betriebsbudget (Monat)“ mit Fußzeile „gemessen · geschätzt“ und dem Link „Zu den KI-Kosten“. Ab 80 % `is-warning` mit Marke bei 80 % und „n % verbraucht“, aufgebraucht `is-error` mit „Budget aufgebraucht, Aufrufe werden abgelehnt“. Ohne Budget oder ohne `cost.read` kein Balken (die Szenen ohne Budgets bleiben unverändert).
- **Zustände ohne eigenes Bild:** Agent ohne Budget → Hinweis `alert-info` „Agenten ohne Budget“; Budget unterhalb der Spitze geändert → Hinweis „Freigabe beantragt“ mit „Zur Freigabe“; ungültiger Betrag → Feldfehler; Lädt und Fehler wie bei den KI-Modellen.

### Ergänzungen aus Task_12 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Plakette, Avatar-Punkt `.avatar-dot` mit `dot-busy`/`dot-paused`, Hinweis `alert-info`, Fakten `.facts`, Feld, Mehrzeiliges Feld, Schaltfläche `btn-danger`, Hinweiszeile `.hint-line`) und Lucide-Symbolen (`Info`, `TriangleAlert`, `CircleMinus`, `Power`, `Play`, `Pencil`). Vorlage ist `screens/organigramm.html#normal`. **Noch nicht abgenommen.**

- **Zustand eines Agenten im Organigramm** (Bildvergleich `tests/e2e/__screenshots__/<Betriebssystem>/agents.spec.ts/agent-detail-*.png`, ohne Design-Referenz): Plakette statt „Aktiv“: „Arbeitet“ `badge-info` mit `Info` und Punkt `dot-busy` am Avatar, „Wartet auf Freigabe“ `badge-warning` mit `TriangleAlert`, „Angehalten“ neutral mit `CircleMinus` und Punkt `dot-paused`, „Ruht“ neutral mit `CircleMinus`. Darunter in `position-task` die Aufgabe, an der er arbeitet, sonst seine älteste offene, sonst der Bereich wie bisher.
- **Abweichung von `organigramm#normal`, bewusst:** Ein Agent ohne Betriebsbudget kann kein Modell aufrufen (Task_11). Solange er keins hat und nichts läuft, zeigt er sich wie jede Stelle („Aktiv“, keine Steuerung); so bleiben die abgenommenen Szenen `organigramm#aufbau` (Agenten ohne Budget) unverändert. Aus demselben Grund steht „Alle Agenten anhalten“ erst im Seitenkopf, wenn mindestens ein Agent arbeiten kann.
- **Not-Aus im Seitenkopf:** „Alle Agenten anhalten“ `btn btn-danger` mit `Power` hinter „Stelle besetzen“ (nur mit `agent.stop`). Wirkt sofort ohne Rückfrage (Not-Aus). Danach Hinweis `alert-info` „Alle Agenten angehalten“ mit „Kein Agent arbeitet, bis ein Mensch fortsetzt, auch nach einem Neustart.“ und der Schaltfläche „Fortsetzen“ (`Play`, nur mit `agent.resume`); die Schaltfläche im Seitenkopf verschwindet, solange der Halt gilt.
- **Detail eines Agenten:** nach dem Budgetbalken Fakten „Arbeitsstand“, „Aufgabe“, „Auftrag“, „Werkzeuge“ (Namen der Aktionen in Monospace), „Schritte je Lauf“; darunter „Letzte Läufe“ (bis zu fünf: Zeit · Ausgang wie „erledigt“, „wartet auf Freigabe“, „angehalten“, „Schrittgrenze erreicht“, „Budget reicht nicht“ · Schritte). Dann eine eigene Aktionszeile: „Festlegen“ `btn-secondary` mit `Pencil` (nur mit `agent.configure`) und „Agent anhalten“ `btn-danger` mit `Power` (nur mit `agent.stop`), nach dem Anhalten „Fortsetzen“ `btn-secondary` mit `Play`; darunter die Hinweiszeile des Designs „Anhalten wirkt sofort. …“. Die Aktionen der Stelle (Verschieben, Deaktivieren, Rechte) folgen wie bisher darunter. Auf dem Smartphone untereinander wie das übrige Detail.
- **Agent festlegen** (ohne eigenes Bild, Muster `organigramm#anlegen`): Seitenformular „<Name> festlegen“ mit „Auftrag“ (mehrzeilig), „Werkzeuge“ (Kästchen je wählbarem Werkzeug, Namen in Monospace; Werkzeuge, die ein Agent nie haben darf, stehen gar nicht zur Wahl), „Schritte je Lauf“ mit Hilfe „1 bis 50; danach geht die Aufgabe an den Vorgesetzten.“, „Speichern“/„Abbrechen“.

### Ergänzungen aus Task_13 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Nachricht `.msg`, Quellen `.sources`/`.source`/`.cite`, Plakette, Hinweis `alert-warning`/`alert-error`, Select, Hinweiszeile `.hint-line`, Erwähnung `.mention`, Tippen `.typing`) und Lucide-Symbolen (`Bot`, `AtSign`, `Info`, `ListChecks`, `ScrollText`, `UserRound`, `Network`, `Package`, `TriangleAlert`, `OctagonX`, `CircleMinus`, `Search`, `Send`, `ChevronDown`). Vorlage ist `screens/chat.html#normal`. **Noch nicht abgenommen.** Neue Zustände in `screens/chat.html`, mit Bildvergleich (Hell, Dunkel, Desktop, Smartphone):

- **`screens/chat.html#antwort`** (Szene `chat-answer`): Antwort des Firmenwissens mit Verweis `.cite` im Text, Kennzahl fett, darunter „Quellen“: zitierte Einträge mit Nummer, Symbol der Art (Aufgabe `ListChecks`, Ereignis `ScrollText`, Mensch `UserRound`, Einheit `Network`) und Zeile (Zustand · Zuständiger), Kennzahlen als „<Bezeichnung> (Systemwert)“ mit `Package` und Wert, ohne Nummer und ohne Link. Darunter der Vorschlag „Aufgabe anlegen?“ als `alert-warning` in `.msg-action` mit Select „Ziel wählen“, „Anlegen“ (`btn-primary`, erst mit Ziel aktiv) und „Verwerfen“ (`btn-ghost`), Hinweiszeile „Die Aufgabe entsteht erst mit deiner Bestätigung, mit deinen Rechten.“ Nach dem Anlegen Plakette `badge-ok` „Aufgabe angelegt“ mit Link „Aufgabe öffnen“ (bei Freigabepflicht „Als Freigabe beantragt“), nach dem Verwerfen neutrale Plakette „Vorschlag verworfen“. Der Kopf des Gesprächs trägt unter dem Namen „Antwortet nur mit Wissen, das du sehen darfst“.
- **`screens/chat.html#kein-modell`** (Szene `chat-no-model`): Statt einer leeren Antwort ein `alert-warning` mit dem Grund. Gleiches Muster für „Kein Budget“, „Budget aufgebraucht“, „Kein Preis für das KI-Modell“, „Aufruf nicht erlaubt“; `alert-error` mit `OctagonX` für „Antwort fehlgeschlagen“ und „Antwort verworfen“ (unbekannter Platzhalter).
- **`screens/chat.html#agent`** (Szene `chat-agent`): Gespräch mit einem Agenten; die eigene Nachricht beginnt mit der Erwähnung `.mention`, die Antwort des Agenten trägt die Hinweiszeile `Info` „Aussage des Agenten, kein bestätigtes Firmenwissen“. Hinweiszeile unter dem Eingabefeld je Gegenüber (Agent: „Ein Agent antwortet mit seiner Aussage …“; Mensch: „Die Nachricht geht an <Name>. …“). Auf dem Smartphone ersetzt eine Zeile kleiner Schaltflächen (`btn-sm`, aktives Gespräch `btn-primary`) die Gesprächsliste, sobald es Gespräche gibt.
- **Ohne eigenes Bild:** Warten auf die Antwort wie `#laedt` (Tippen `.typing`, beim Firmenwissen mit Hinweiszeile `Search` „Sucht nur in Wissen, das du sehen darfst …“); „Nicht gesendet.“ mit „Erneut senden“ unter der eigenen Nachricht (`.msg.is-error`, Muster `#fehler`); Laden der Ansicht fehlgeschlagen als `alert-error` mit „Erneut versuchen“; ohne Recht gesperrtes Eingabefeld mit dem Grund in der Hinweiszeile; unbekannter Name nach „@“ als Feldfehler unter dem Eingabefeld.
- **Abweichung von `chat.html#normal` und `#fehler`, bewusst:** Deren Inhalte (Dokumente, Projekträume, Freigaben im Chat) gibt es in Version 1 noch nicht; verglichen werden `#leer` und die neuen Zustände. Das große Symbol im leeren Zustand ist vom Vergleich ausgenommen (ältere Nachzeichnung von „message-square“ im Design).

### Ergänzungen aus Task_14 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Seitenkopf, Karte, Liste `.list`/`.list-item`, Plakette `badge`/`badge-ok`/`badge-warning`, Avatar Mensch und System, Feld, Mehrzeiliges Feld, Schaltfläche, leise Schaltfläche, Hinweiszeile, Leerzustand `.empty`, Hinweis `alert-error`) und Lucide-Symbolen (`Mail`, `TriangleAlert`, `Globe`, `Users`, `Send`, `ArrowRight`, `Inbox`, `CircleCheck`). Das Design hat kein Postfach und keine Auffälligkeiten; die Zustände wurden aus der Anwendung übernommen (wie in Task_09 bis Task_13). **Noch nicht abgenommen.** Neue Zustände in `screens/eingang.html`, mit Bildvergleich (Hell, Dunkel, Desktop, Smartphone):

- **`screens/eingang.html#postfach`** (Szene `mail`): Seite `/mail`, erreichbar über „Postfach“ im Kontomenü (für alle, leise Schaltfläche über „KI-Modelle“). Seitenkopf mit der eigenen Adresse. Links die Karte „Nachrichten“: je Nachricht Avatar (von außen: System-Avatar mit `Globe`), „<Absender> an <Empfänger>“, Zeit, Text, bei eingeordneten Nachrichten „Begründung der Decision-KI: …“, darunter Plaketten „Von außen“ (neutral), „Eingeordnet: <Kategorie>“ (`badge-ok`), „Ohne Einordnung an einen Menschen: <Grund>“ (`badge-warning`) oder „Wird eingeordnet“ (neutral) und „Aufgabe öffnen“ (leise Schaltfläche). Rechts „Nachricht schreiben“ (An, Nachricht, „Senden“) und „Sammeladressen“ (Name, Adresse, Plakette „Du liest mit“). Auf dem Smartphone untereinander.
- **`screens/eingang.html#auffaelligkeiten`** (Szene `anomalies`): Seite `/anomalies`, über „Auffälligkeiten“ im Kontomenü (für alle; jeder sieht nur, was an ihn gemeldet wurde). Eine Karte mit Liste: `TriangleAlert`, Art („Wiederholte Werkzeugaufrufe“, „Budget schnell verbraucht“, „Oft weitergereicht“), Satz mit den Zahlen, Zeit und „Agent ansehen“ bzw. „Aufgabe öffnen“.
- **Ohne eigenes Bild:** leeres Postfach und keine Auffälligkeiten als Leerzustand (`Inbox` bzw. `CircleCheck`); ohne Recht `message.send` gesperrtes Formular mit Hinweiszeile „Dir fehlt das Recht, Nachrichten zu senden.“; „Gesendet.“ als Hinweiszeile; Lädt und Fehler wie bei den KI-Modellen. In „KI-Kosten“ steht unter den Agenten die Zeile „Decision-KI (System)“ mit gemessen/geschätzt, sobald sie Aufrufe hatte (die Szene `ai-costs` bleibt unverändert). Der Grund `decision_ai` einer Freigabe erscheint wie die anderen Gründe als Satz („Die Decision-KI hat die Aktion als riskant eingestuft“).
- **Abweichung, bewusst:** Postfach und Auffälligkeiten stehen im Kontomenü, nicht in der Navigation, damit die abgenommene Navigation mit fünf Zielen und alle Bildvergleiche unverändert bleiben. Ein eigener Platz in der Navigation (etwa unter „Firma“) ist eine Frage an die Abnahme.

### Ergänzungen aus Task_15 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 09.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Seitenformular wie `organigramm#anlegen`, Positionskarte `.position` als Schaltfläche, Avatar KI-Agent, Plakette `badge`/`badge-ok`/`badge-warning`, Hinweis `alert-info`/`alert-error`, Feld, Mehrzeiliges Feld, Select, Kästchen, Fakten `.facts`, leise Schaltfläche) und Lucide-Symbolen (`LibraryBig`, `Hourglass`, `CircleMinus`, `UserPlus`, `ArrowRight`, `X`). Ohne eigenes Bild und ohne Bildvergleich; geprüft im Browser in Hell und Dunkel, Desktop und Smartphone. **Noch nicht abgenommen.**

- **Einstieg:** „Stelle besetzen“ → Select „Art“ mit der dritten Wahl „KI-Agent aus dem Katalog“; bei „KI-Agent“ zusätzlich die Hinweiszeile „Standard-Agenten … gibt es im Katalog.“ mit leiser Schaltfläche „Agenten-Katalog“ (`LibraryBig`). **Abweichung, bewusst:** Das Design `organigramm#leer` zeigt im Leerzustand eine zweite Schaltfläche „Agenten-Katalog ansehen“; die später abgenommenen Szenen `#aufbau`, `#aufbau-leer` und `#anlegen` haben sie nicht und bleiben im Bildvergleich unverändert. Ob die Schaltfläche in den Seitenkopf oder den Leerzustand kommt, ist eine Frage an die Abnahme.
- **Agenten-Katalog** (Seitenpanel rechts, auf dem Smartphone unter dem Organigramm und beim Öffnen in Sicht gerollt): Titel mit Schließen (`X`), Hinweiszeile, je Vorlage eine Positionskarte als Schaltfläche (Avatar KI-Agent, Name, Kurzbeschreibung, „Vorschlag: <Betrag> im Monat · <n> Werkzeuge“). Darunter „Deine Einstellungen“: Name (Link zur Stelle, sobald es sie gibt), Plakette „Wartet auf Personalfreigabe“/„Wartet auf Budgetfreigabe“ (`badge-warning`), „Arbeitsfähig“ (`badge-ok`), „Abgelehnt“/„Budget abgelehnt“/„Fehlgeschlagen“ (neutral), dazu „Antrag öffnen“ (leise, `ArrowRight`). Vorlagen mit Fehlern als `alert-error` mit Dateiname und Grund. **Ohne Recht** (Muster `#ohne-recht`): `alert-info` „Du kannst keine Agenten einstellen“ mit den fehlenden Rechten in Worten, Karten gesperrt.
- **„<Vorlage> einstellen“** (Muster `#anlegen`): Hinweiszeile zum Ablauf, Name, Rolle (vorbelegt), Berichtet an (vorbelegt: du), Bereich (vorbelegt: deiner), Auftrag (mehrzeilig, in der Sprache des Nutzers vorbelegt), Werkzeuge (Kästchen mit den Namen der Aktionen in Worten), Betriebsbudget im Monat (USD) mit Hilfe, Hinweiszeile mit Rollenvorlage und zusätzlichen Rechten; „Einstellen“ (`UserPlus`)/„Abbrechen“ (zurück zum Katalog). Unterhalb der Spitze danach `alert-info` „Einstellung beantragt“ mit „Antrag öffnen“ wie „Antrag gestellt“ aus Task_08.
- **Befristete Helfer im Organigramm:** Karte unter dem Erzeuger wie jede Stelle (Rolle „Helfer von <Erzeuger>“), zusätzlich neutrale Plakette „Befristet bis <Uhrzeit>“ mit `Hourglass`. Im Detail eines Helfers Fakten „Befristeter Helfer“ („Helfer von <Name>“), „Läuft ab“, nach dem Ende „Beendet“ mit Zeit und Grund. Im Detail des Erzeugers die Liste „Helfer“: Name als Link, aktive mit „Befristet bis …“, beendete mit „Deaktiviert“ (`CircleMinus`) und Grund („Teilaufgabe erledigt“, „Aufgabe abgeschlossen“, „Zeit abgelaufen“, „angehalten“, „Budget erschöpft“, „Ersteller nicht mehr aktiv“, „Lauf beendet“). Beendete Helfer stehen nicht mehr im Baum (wie jede deaktivierte Stelle).
- **Agent festlegen:** zusätzliches Feld „Helfer gleichzeitig“ (0 bis 10), nicht bei Helfern.
- **Freigaben:** Bei einem Antrag eines Helfers zeigt die Liste „<Helfer> (Helfer von <Erzeuger>)“ und der Kopf „Beantragt von <Helfer>, befristeter Helfer von <Erzeuger>“.

### Ergänzungen aus Task_16 (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

In Vertretung des Nutzers am 10.12.2026 aufgenommen, nur mit vorhandenen Token und Bausteinen (Seitenkopf, Teilnehmer `.participants`, Brett `.board`, Aufgabenkarte `.task-card`, Raum-Chat `.msg`/`.mention`, Liste, Plakette, Hinweis, Feld, Select, Kästchen, Fakten `.facts`, Tabelle `.ds-table`) und Lucide-Symbolen (`Folder`, `FileText`, `ListChecks`, `MessageSquare`, `UserPlus`, `UserMinus`, `Users`, `Send`, `FileCheck`, `Trash2`, `ArrowLeft`). Bildvergleich nur für `projektraum#leer` (Hell und Dunkel, Desktop und Smartphone); die übrigen Zustände im Browser geprüft. **Noch nicht abgenommen.**

- **Projektraum `#leer`:** Abweichung, bewusst: unter dem leeren Raum-Chat steht das Eingabefeld (sonst ließe sich die erste Nachricht nicht schreiben), unter den Dokumenten die leise Schaltfläche „Dokument anlegen“ (`Plus`). Im Bildvergleich lässt die Szene beide weg (`remove`).
- **Projektraum `#normal`:** Die Leiste „Produktentstehung“ (`.meter`) fehlt, bis Task_22 die Stufen bringt. Die Unterzeile nennt das Ziel des Projekts. Teilnehmer ohne Plakette; die Leitung steht zuerst (für Vorleser „Leitung“). Aufgabenkarten zeigen Zugewiesenen und bei Erledigtem „Erledigt“; „Schritt n von m“ und die Frist kommen mit den Abläufen.
- **„Teilnehmer“** (nur mit `project.manage`): klappt eine Zeile auf mit Select „Mensch oder Agent“ und „Aufnehmen“; an jedem Teilnehmer außer der Leitung eine Symbol-Schaltfläche „<Name> entfernen“ (`UserMinus`).
- **„Aufgabe anlegen“** im Raum: Karte mit Titel und Select der Teilnehmer, Fehler am Feld.
- **Raum-Chat:** `@Name` eines Teilnehmers als `.mention`. Erreichen die Agenten die Obergrenze, steht unter dem Verlauf der Fehlertext „Die Agenten in diesem Raum haben die Obergrenze … erreicht“.
- **Liste „Projekträume“** (`/project-rooms`, Muster Liste aus `eingang`): je Projekt Name, Leitung, Teilnehmerzahl, Datum, Plakette „Du nimmst teil“ (`badge-info`); „Projekt anlegen“ öffnet eine Formularkarte (Name, Ziel, Unternehmensziel, Projektleitung). Ohne Recht keine Schaltfläche.
- **Dokument** (`/project-rooms/documents/:id`): Kopf mit „Zurück zum Projektraum“ (`ArrowLeft`), Titel, Unterzeile Typ · Verfasser · Version · Datenklasse, rechts Plakette „Entwurf“ (`badge-info`), „Wartet auf Freigabe“ (`badge-warning`) oder „Freigegeben“ (`badge-ok`), „Neue Version schreiben“, „Zur Freigabe vorlegen“ (`Send`), „Antrag ansehen“ (`FileCheck`). Darunter die aktuelle Version als Fakten (Tabellenfelder als Aufzählung), die Liste „Versionen“ und „Versionen vergleichen“ (zwei Selects, Kästchen „Nur Änderungen“, Tabelle Feld · Version a · Version b mit `del`/`ins`, geänderte Zeilen auf `--surface-sunken`). Die Design-Liste nennt Zustände „Fertig“, „In Arbeit“, „Offen“; die App nennt die drei Zustände des Dokuments „Freigegeben“, „Entwurf“, „Wartet auf Freigabe“.
- **Dokument-Formular** (Muster `#anlegen`): je Feld des Typs ein Feld; Geld als Betrag und Währung, Menge als Wert und Einheit (Select, wenn der Typ Einheiten vorgibt) nebeneinander (`.field-row`, auf dem Smartphone untereinander), Tabellen als Karten je Zeile mit „Zeile entfernen“ und „Zeile hinzufügen“; Pflichtfelder mit „*“, Fehler am Feld.
- **Freigabe eines Dokuments:** Titel „Dokumentversion freigeben?“, Fakten Dokument, Version, Prüfwert; lange Prüfwerte brechen um (`dd.hash`).
- **Organigramm `#aufbau-leer`:** zweite Schaltfläche „Agenten-Katalog ansehen“ (sekundär, ohne Symbol) wie in `organigramm#leer`; die Design-Datei hat sie in diesem Zustand jetzt auch, die Referenzbilder sind neu aufgenommen.

### Ergänzungen aus den Nacharbeiten zum Agentenkern (abgenommen am 10.12.2026 im Auftrag des Nutzers durch die koordinierende Claude-Sitzung, nach Durchsicht in der laufenden Anwendung)

Aufgenommen am 10.12.2026, nur mit vorhandenen Bausteinen (Hinweis `Alert`, Feld, Select, leise Schaltfläche) und Lucide-Symbolen. Kein Bildvergleich (die Zustände kommen in den abgenommenen Szenen nicht vor); im Browser geprüft in `tests/e2e/side-forms.spec.ts`. **Noch nicht abgenommen.**

- **Formulare in der Seitenspalte und Formularkarten, nach einem Fehler** (`organigramm#anlegen` und alle übrigen: Stelle, Bereich, Verschieben, Agent, Katalog-Einstellung, Rechte, Aufgabe, Dauerfreigabe, Testkauf, Postfach, Budget, Preis, Entscheidung, KI-Modelle, Projekt, Raum-Aufgabe, Dokument): Das erste Feld mit Fehler rückt in die Mitte des Bildschirms und bekommt den Fokus (`useFirstErrorFocus` in `apps/web/src/components/fields.tsx`). Keine neue Gestaltung.
- **Katalog-Einstellung (`organigramm#katalog`, Formular „<Vorlage> einstellen“), Vorlage braucht einen Bereich:** Hat die Firma noch keinen, steht unter dem Hinweis oben ein Info-Hinweis „Diese Vorlage braucht einen Bereich“ mit der Schaltfläche „Bereich anlegen“ (`Users`). Das Select „Bereich“ bietet dann kein „Kein Bereich“, sondern den gesperrten Platzhalter „Bereich wählen“ mit dem Hinweis „Die Rechte der Vorlage gelten in diesem Bereich.“; gibt es schon Bereiche, steht darunter eine leise Schaltfläche „Bereich anlegen“. Der Umweg über „Bereich anlegen“ führt mit „Anlegen“ oder „Abbrechen“ zurück in das Einstellen-Formular, alle Eingaben bleiben, der neue Bereich ist gewählt.
- **Organigramm, Bereich angelegt:** Über dem Organigramm ein Info-Hinweis „Bereich „<Name>“ angelegt“ mit „Im Organigramm erscheint er, sobald eine Stelle darin besetzt ist. …“. Ein Bereich ohne Stelle hat im Entwurf keine eigene Darstellung (Bereiche erscheinen nur als Angabe an den Stellen); deshalb die Bestätigung statt eines leeren Kastens.
- **Seite „Sammeladressen und Entscheidungs-KI“** (`/settings/inbox`, Muster `geruest#ki-modelle`, Eintrag im Kontomenü mit `MailCheck` nur mit `inbox.configure` oder `decision_settings.update`): Seitenkopf; links Karte „Sammeladressen“ (Liste: Name, Adresse in `mono`, Kategorien mit Aufgabentyp; Plakette Bereich; leer „Noch keine Sammeladresse.“) und Karte „Entscheidungs-KI“ (drei Zahlfelder mit Hinweis, Betragsfeld mit Zusatz „USD“, Kästchenliste „Vor dem Ausführen einschätzen“ nach Beschriftung sortiert, „Speichern“ mit `Save`, danach Info „Gespeichert“); rechts die Formularkarten „Sammeladresse anlegen“ (Name, Adresse vor dem @, Bereich, Ziel der Aufgaben) und „Kategorie anlegen“ (Sammeladresse, Kürzel, Name, Beschreibung, Aufgabentyp; gesperrt mit Hinweis, solange es keine Sammeladresse gibt), Schaltfläche „Anlegen“ (`Plus`). Auf dem Smartphone untereinander. Ohne Recht Info-Hinweis „Dafür fehlt dir das Recht“. Fehlt ein Teil-Recht, fehlt der Teil.
- **Chat, Ablehnungsgrund mit Weg zur Abhilfe:** Unter dem Hinweis „Kein KI-Modell zugelassen“ steht für jemanden mit `model_settings.update` die Schaltfläche „KI-Modelle öffnen“ (sekundär, klein, `ArrowRight`); unter „Kein Budget“ und „Budget aufgebraucht“ mit `operating_budget.set`, unter „Kein Preis für das KI-Modell“ mit `model_price.set` die Schaltfläche „KI-Kosten öffnen“. Ohne das Recht bleibt der Hinweis wie bisher. Abweichung von `chat#kein-modell`, bewusst: Dort steht keine Schaltfläche; im Bildvergleich lässt die Szene sie weg (`remove`).
- **Dokument, von der Spitze selbst freigegeben:** Der Hinweis „Freigegeben“ sagt zusätzlich „Die Spitze der Firma hat diese Version selbst freigegeben, weil niemand über ihr steht.“; im Prüfpfad-Detail heißt der Satz „<Name> hat <Dokument> als Spitze der Firma selbst freigegeben (niemand steht über ihr)“.

### Ergänzungen aus der Nacharbeit Demo-Firma (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 15.12.2026, nur mit vorhandenen Bausteinen (Hinweis `Alert` in der Art „info“, kleine sekundäre Schaltflächen, `mono`) und Lucide-Symbolen (`Info`, `LogIn`). Neuer Zustand `anmeldung#demo`; Bildvergleich in `tests/e2e/demo.spec.ts` gegen einen eigenen Server mit eingeschalteter Demo-Firma. **Noch nicht abgenommen.**

- **Anmelden mit Demo-Zugang** (`anmeldung#demo`, `/login`): Nur wenn die Demo-Firma eingeschaltet und aufgebaut ist (`GET /api/demo-access`), steht in der Karte unter „Anmelden“ ein Info-Hinweis „Demo-Zugang“ (`role="note"`, über den Titel benannt): „Zum Ausprobieren gibt es eine Demo-Firma mit den Zugängen <Adresse> (<Rolle>) und <Adresse> (<Rolle>). Passwort: <Passwort>“, Adressen und Passwort in `mono`. Darunter je Zugang eine kleine sekundäre Schaltfläche „<Rolle> eintragen“ (`LogIn`); sie trägt Adresse und Passwort in das Formular ein und setzt den Fokus in das Feld „Passwort“, angemeldet wird wie immer mit „Anmelden“ (Enter genügt). Adressen und Passwort stehen immer da, auch im Echtbetrieb (Nachtrag des Nutzers, 15.12.2026: „damit es jeder weiß“). Die Seite „KI-Modelle“ der Demo-Firma zeigt im Echtbetrieb bei Claude und dem lokalen Modell den Zustand „In der öffentlichen Demo-Firma gesperrt“ (wie die übrigen Gründe als Text der Statuszeile). Läuft der Aufbau noch, fragt die Seite bis zu fünfmal nach und zeigt den Hinweis, sobald die Demo fertig ist. Unter dem Formular statt darüber, damit ein Fehlerhinweis oben an seinem Platz bleibt. Auf dem Smartphone brechen die Schaltflächen um.
- **Seite ließ sich nicht anzeigen** (Nachprüfung, ohne eigenes Bild, Muster Fehlerzustand): Wirft eine Seite beim Zeichnen einen Fehler, ersetzt nur der Inhaltsbereich (`main.page`) die Seite durch einen Hinweis `alert-error` (`OctagonX`) „Diese Seite ließ sich nicht anzeigen“ / „Beim Anzeigen ist ein Fehler aufgetreten. Die Navigation funktioniert weiter.“ mit der kleinen sekundären Schaltfläche „Neu laden“ (`RefreshCw`, lädt die Seite neu). Seitennavigation, Kopfleiste und Leiste unten bleiben bedienbar; ein Wechsel auf eine andere Seite zeichnet diese wieder normal. Browser-Test `tests/e2e/page-error.spec.ts`.
- **Übersicht einer Firma mit Belegschaft** (Nachprüfung, ohne eigenes Bild, Erweiterung von `geruest#leer`): Arbeitet mehr als die Spitze in der Firma (aktive Akteure aus `GET /api/actors`), lautet die Unterzeile „Hier arbeiten <n Menschen> und <n KI-Agenten>.“, und Schritt 2 „Organigramm aufbauen“ ist erledigt wie Schritt 1 (Avatar mit `Check`, Zeile mit den Zahlen wie im Organigramm „10 Stellen · 6 Menschen, 4 KI-Agenten“, Plakette „Erledigt“ statt „Stelle besetzen“). Mit der Spitze allein, beim Laden und bei einem Fehler bleibt alles wie im leeren Zustand, die Bildvergleiche der leeren Firma ändern sich nicht. Schritt 3 (Szenario, Task_17) bleibt unverändert.
- **Text aus einem Code des Servers** (Nachprüfung): Fehlt einer Ereignisart, einem Aufgabenzustand, einem Systemwert, einem Feldfehler oder einem Grund der Ersatzperson die Übersetzung, steht der Code selbst da; die Seite bricht nie ab.

### Ergänzungen aus Task_17 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 16.12.2026, nur mit vorhandenen Bausteinen (Kachel, `Alert`, Plaketten, Felder, `meter`, `mini-facts`, `stream`) und Lucide-Symbolen. Gebaut sind Gerüst und die Kacheln `uhr`, `agentenkosten` und `ereignisstrom` aus `leitstand.html`; Bildvergleich der Zustände `#leer`, `#normal`, `#notaus` (die übrigen Kacheln entfallen im Designbild). **Noch nicht abgenommen.**

- **Kachel „Lauf n“** (`data-tile="lauf"`, ohne Designbild): Überschrift „Lauf <n>“ (`RotateCcw`), Text, dass ein neuer Lauf das Szenario als neue Firma von vorn startet, dieser Lauf mit seiner Anmeldung lesbar bleibt und sich nur mit dem Testmodell genau wiederholt (echte Modelle antworten jedes Mal anders, dann gleicht nur die Außenwelt), Felder „Passwort für den neuen Lauf“ und „Startwert“ (leer heißt derselbe), sekundäre Schaltfläche „Neuen Lauf starten“.
- **Uhr angehalten wegen Budget:** Plakette „Angehalten: Kostengrenze erreicht“, Hinweis, dass die Kostengrenze des Monats erreicht ist und sich unter KI-Kosten erhöhen lässt; „Fortsetzen“ und „Ein Schritt“ gesperrt. **Angehalten von Hand:** Plakette „Angehalten“, „Fortsetzen“ primär. **Nicht gestartet:** Plakette „Nicht gestartet“, primäre Schaltfläche „Simulation starten“ und die Zeile mit Szenario, Startwert und Startkapital. „Ein Schritt“ hält eine laufende Uhr erst an.
- **Kein Szenario** (`/control-room` in einer Firma ohne Lauf): Karte mit leerem Zustand „Kein Szenario“ und dem Formular „Firma aus dem Szenario „Schraubenhersteller“ anlegen“ (Firmenname, Kennung, Passwort; Name und Anmeldename der Spitze aus der Sitzung), das eine neue Simulationsfirma anlegt und dorthin wechselt.
- **Agentenkosten:** Ohne Modellaufrufe entfallen die Zeilen gemessen/geschätzt/heute (wie im Designzustand `#leer`); Beträge in US-Dollar wie auf der Seite „Kosten“ (das Designbild zeigt Euro).
- **Ereignisstrom:** zeigt erst Ereignisse, wenn die Uhr gelaufen ist, mit der Uhrzeit der Firma; ohne das Recht `audit.read` entfällt die Kachel.

### Ergänzungen aus Task_18 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 17.12.2026, nur mit vorhandenen Bausteinen (Kachel, `kpi`, Karte, `ds-table`, `Alert`, Plaketten, Felder) und Lucide-Symbolen. **Noch nicht abgenommen.**

- **Kachel „Kontostand“** (`data-tile="kontostand"` aus `leitstand.html`): Zustände wie im Entwurf (`#leer`: „Noch keiner“ / „Startkapital wird beim Start gebucht“; sonst Saldo in ganzen Einheiten mit Einheit, Änderung seit dem Ende des Vortags in Prozent mit einer Nachkommastelle, `TrendingUp`/`TrendingDown`, Herkunft „Spielgeld · Hauptbuch“). Ergänzt: am ersten Tag „Erster Tag des Laufs“ (flach, ohne Symbol), unverändert „Unverändert seit Tag n“. Ohne das Recht `ledger.read` entfällt der Saldo (leerer Zustand). **Kein Verlauf als Diagramm:** Der Diagramm-Baustein fehlt im Design-System weiterhin (offen aus Task_02); der Entwurf zeigt für diese Kachel ohnehin nur die Kennzahl.
- **Seite „Hauptbuch“** (`/ledger`, ohne Designbild, erreichbar im Kontomenü „Hauptbuch und Bank“ mit `ledger.read`): Seitenkopf, Hinweis (`Alert` info) „Vereinfachte Buchführung der Simulation“ mit den Lücken (Steuern, Umsatzsteuer, Sozialabgaben, Abschreibungen, Jahresabschluss; Gehälter ohne Abzüge im Voraus; Agentenkosten zum festen Kurs; keine echte Buchhaltung), Karten „Konten“ (Saldo Soll − Haben, Satz zu den Prüfsummen), „Offene Posten“ (Verbindlichkeiten an Lieferanten mit sekundärer Schaltfläche „Bezahlen“, die ein Betragsfeld und „Zahlung auslösen“ öffnet; Ergebnis als Hinweis: ausgeführt, wartet auf Freigabe, mangels Deckung abgelehnt), „Buchungen“ (Nr., Zeitpunkt, Text mit Plakette „storniert“, Soll/Haben je Konto, Betrag, Geister-Schaltfläche „Stornieren“ mit `Undo2` nur mit `ledger.correct` und ohne Bankbewegung) und „Kontoauszug SIM-…“ (abgelehnte Aufträge mit Plakette „abgelehnt“).

### Ergänzungen aus Task_19 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 17.12.2026, nur mit vorhandenen Bausteinen (Kachel, `kpi`, Karte, `ds-table`, `Alert`, Plaketten, Felder) und Lucide-Symbolen. **Noch nicht abgenommen.**

- **Kachel „Lager“** (`data-tile="lager"` aus `leitstand.html`, nur breite Bildschirme wie im Entwurf): Zustände wie im Entwurf (`#leer`: „Leer“ / „Anfangsbestand kommt mit dem Szenario“; sonst Tabelle Artikel, Bestand mit Einheit, Reichweite als Plakette „n Tage“, unter dem Mindestbestand Warnung mit `TriangleAlert`). Ergänzt: Artikel ohne Tagesverbrauch zeigen statt der Plakette den gedämpften Text „kein Tagesverbrauch“ (Draht und Verpackung verbraucht erst die Fertigung aus Task_21).
- **Seite „Lager und Einkauf“** (`/purchasing`, ohne Designbild, im Kontomenü mit `stock.read`, Symbol `Package`): Karten „Lager“ (Bestand, bestellt, Mindestbestand, Reichweite; sekundäre Schaltfläche „Bestellen“ öffnet Lieferant mit Preis und Lieferzeit aus dem Katalog, Menge und „Bestellung auslösen“; Ergebnis als Hinweis: bestellt oder wartet auf Freigabe), „Bestellungen“ (Stand als Plakette offen/geliefert/verloren, falsche Ware als Fehler-Plakette; Geister-Schaltfläche „Wareneingang buchen“ mit `PackageCheck`), „Lieferantenrechnungen“ (gebucht, bezahlt, zur Klärung mit den Befunden der Prüfung als Zeilen; „Buchen“ und „Ablehnen“ nur mit `supplier_invoice.resolve`) und „Lieferanten“ (bekannter Kanal, Bankverbindung, Lieferzeit, Zustand; Satz, dass eine neue Bankverbindung erst nach Freigabe und Rückfrage gilt).

### Ergänzungen aus Task_20 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 17.12.2026, nur mit vorhandenen Bausteinen (Kachel, `kpi`, `mini-facts`) und Lucide-Symbolen. **Noch nicht abgenommen.**

- **Kachel „Auftragsbestand“** (`data-tile="auftragsbestand"` aus `leitstand.html`, nur breite Bildschirme wie im Entwurf, Symbol `ListChecks`): leerer Zustand wie im Entwurf (`#leer`: „Noch keiner“ / „Erste Anfragen kommen nach dem Start“). Sonst Kennzahl offene Stück mit Einheit „Stk.“; statt der Veränderung zum Vortag steht vorerst gedämpft „offen angefragt“ (Verlauf kommt mit Task_26). Die Kurzfakten zeigen „Anfragen“ und „Bestellwünsche“ (offene Anfragen und Bestellungen der Kunden, Ergänzung Task_20) und seit Task_26 wie im Entwurf „Angebote offen“, „Aufträge“ (noch nicht geliefert) und „Umsatz bisher“ (Summe der Rechnungen an Kunden); der Bildvergleich vergleicht sie wieder, nur ohne die Zeile „Bestellwünsche“ und mit verdeckten Werten.

### Ergänzungen aus Task_21 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 17.12.2026, nur mit vorhandenen Bausteinen (Kachel, `kpi`, `ds-table`, Karte, Felder, Plaketten, `mini-facts`, `source-tag`) und Lucide-Symbolen. **Noch nicht abgenommen.**

- **Kacheln „Maschinen“ und „Gesamtanlageneffektivität“** (`data-tile="maschinen"`/`"oee"` aus `leitstand.html`, Symbole `Factory` und `Gauge`): Aufbau und Zustände wie im Entwurf (`#leer`: alle „Aus“ mit „–“, „Noch keine Daten“ / „Ab der ersten Schicht“; sonst Zustand als Plakette, gestörte Maschine mit „seit HH:MM · Zuständige(r)“ und Fehlerrahmen der Kachel, Kennzahl mit „Ziel n %“ und Plakette „Unter Ziel“/„Ziel erreicht“). Ergänzt: Zustände „Kein Material“ (Warnung) und „Wartung“ (Info) als Plaketten; die Überschrift und das Quellenschild der Kennzahl tragen die Definition als Hilfetext (`title`), der Wert die drei Faktoren.
- **Seite „Maschinen“** (`/machines`, ohne Designbild, im Kontomenü mit `machine.read`, Symbol `Factory`): Karten „Maschinen“ (Tabelle wie die Kachel, Name als Link), „Gesamtanlageneffektivität“ (heute mit den drei Faktoren als Kurzfakten, Definition und Ziel als Satz), „Fertigungsauftrag anlegen“ (Maschine, Produkt, Gutteile) und „Fertigungsaufträge“.
- **Seite je Maschine** (`/machines/:id`, Zurück-Link wie bei anderen Detailseiten): Zustand als Plakette und Alter seit der letzten Wartung; Karten Kennzahl (heute und letzte 7 Tage), „Störung melden“ (nur ohne offene Störung; darüber die letzten gelösten Störungen mit Lösung), „Wartung anfordern“, „Störungen“ (Zeit, Art, Aufgabe als Link, Stand), „Logbuch“ (Zeit, Anlass, Verfasser mit Herkunft „Agent“/„Mensch“), „Stunden“ und „Fertigungsaufträge“.

### Ergänzungen aus Task_22 (zur Abnahme durch die koordinierende Sitzung)

Aufgenommen am 17.12.2026, nur mit vorhandenen Bausteinen (`meter`, Karte, `ds-table`, Felder, Plaketten, Hinweise) und Lucide-Symbolen. **Noch nicht abgenommen.**

- **Stufenanzeige im Projektraum** (`projektraum#normal`): die Leiste „Produktentstehung“ mit „Stufe n von 10: <Stufe>“ wie im Entwurf zwischen Kopf und Teilnehmern, nur bei Projekten aus einem Vorhaben. Ergänzt: darunter eine gedämpfte Zeile „Als Nächstes: …“ und „am Zug: <Name>“ (Task-Vorgabe: was fehlt, wer ist am Zug). Füllung: erledigte Stufen durch alle Stufen.
- **Seite „Produktentstehung“** (`/ventures`, ohne Designbild, im Kontomenü mit `venture.read` oder `venture.create`, Symbol `Lightbulb`): Karte „Vorhaben“ (Tabelle Idee mit Produktart und Herkunft, Stufe n von 10, Stand als Plakette, Datum) und Karte „Produktidee einbringen“ (Name, Beschreibung, Produktart).
- **Seite je Vorhaben** (`/ventures/:id`, Zurück-Link): Karte „Stand“ mit Plakette, Stufenanzeige, Begründung, Hinweis bei geänderter Vorlage, Liste der zehn Stufen (aktuelle fett, offene gedämpft, „folgt später“ bei inaktiven) und Link „Zum Projektraum“; Karte „Marktbericht, Fassung n“ mit oben Kernaussagen und Empfehlung (Plakette), Warnhinweis „Zahlen im Text ohne Beleg“ mit den markierten Zahlen, Tabelle der Kennzahlen mit Quelle, dann die Abschnitte; Karte „Entscheidung über Fassung n“ (Runden, Auswahl Freigeben/Ablehnen/Überarbeitung, bei Freigabe Wahl der Projektleitung, sonst Begründung).
- **Unterlagen einer Stufe** (Task_23, ohne Designbild, aus vorhandenen Bausteinen): auf der Seite je Vorhaben nach dem Marktbericht eine Karte „Unterlagen der Stufe <Stufe>“ mit je Dokument einer Überschrift „<Typ>, Fassung n“, gedämpfter Zeile „von <Name>, <Zeit>“ und dem Text des Dokuments; darunter gedämpft „Noch nicht geschrieben: …“. In der Stufe „Vorschriften“ steht oben ein Hinweis (`Alert` info) „Hinweise, keine Rechtsberatung“ mit dem Satz, dass ein Mensch prüft und bestätigt. In der Entscheidung kommt „Zurückschicken an die frühere Stufe“ dazu (mit Begründung); nach dem Projektstart entfällt die Wahl der Projektleitung. Die Zeile „Als Nächstes“ heißt ab der Konstruktion „Unterlagen der Stufe schreiben und vorlegen“ bzw. „Entscheidung über die Unterlagen der Stufe“. Wartet wie die Ergänzungen aus Task_22 auf die Abnahme.
- **Produkt und Kampagne** (Task_24, ohne Designbild, aus vorhandenen Bausteinen): Sobald die Kalkulation freigegeben ist, steht vor dem Marktbericht eine Karte „Produkt: <Name>“ mit Badge „Preis freigegeben“ (`badge-info`) bzw. „Verkaufsfähig“ (`badge-ok`), Verkaufspreis und Stückkosten je Bezugsmenge („je 1.000 Stück“) als Währung und einer gedämpften Zeile mit dem Zeitpunkt. In der Stufe „Marktauftritt“ steht über den Unterlagen ein Hinweis (`Alert` info) „Vereinfachung der Simulation“: nur Budget und Zeitraum wirken, die Freigabe überweist das Budget. Wartet wie die übrigen Ergänzungen auf die Abnahme.
- **Angebot an der Aufgabe** (Task_25, ohne Designbild, aus vorhandenen Bausteinen): In der Aufgabe einer Kundenanfrage steht nach den Fakten eine Karte „Angebot Nr. n“ (vor dem Entwurf „Angebot“) mit Badge des Zustands („Noch kein Angebot“ und „Versandt“ `badge-info`, „Entwurf“ `badge-warning`, „Angenommen“ `badge-ok`, „Abgelehnt“ `badge-error`), Fakten (Anfrage, Produkt, Menge, Preis je Bezugsmenge, Angebotspreis nur wenn niedriger, Gesamt, Liefertermin, Auftrag) und dem gedämpften Satz, dass das System die Zahlen setzt. Ohne Angebotspreis ein Hinweis (`Alert` info) „Kein Angebotspreis“; wer `market_offer.set` hat, legt ihn dort fest. Sonst Feld „Anschreiben“ mit „Angebot entwerfen“/„Entwurf speichern“ (`FilePen`), „An den Kunden schicken“ (`Send`) und „Niedrigerer Preis je …“ mit „Niedrigeren Preis erbitten“ (`BadgePercent`); ein freigegebener niedrigerer Preis als Hinweis („unter den Stückkosten“, wenn es so ist). Auf der Freigabekarte von „Angebot an einen Kunden schicken“ und „Preis unter dem Angebotspreis“ steht dieselbe Karte schreibgeschützt nach den eingefrorenen Werten. Faktenlisten brechen lange Namen um (`.facts dd .nowrap`), damit die Seite auf dem Smartphone nicht breiter wird. Wartet wie die übrigen Ergänzungen auf die Abnahme.
- **Auftrag mit Verkettung** (Task_26, ohne Designbild, aus vorhandenen Bausteinen): Seite `/sales-orders/:orderId` mit Rückweg zum Leitstand, Titel „Auftrag Nr. n“, darunter Badge des Zustands („In Arbeit“ `badge-info`, „Geliefert, Rechnung offen“ `badge-warning`, „Bezahlt“ `badge-ok`), Kunde und Produkt. Eine Karte „Verkettung“ (`Link2`) als Faktenliste: Kundenmail, Angebot, Auftrag, Fertigung (Fertigungsauftrag auf Maschine mit Gut und Ausschuss, sonst „Ab Lager“), Material (Lieferant), Lieferung (mit `badge-warning` „n Tage zu spät“), Rechnung, Zahlung (sonst „Fällig an Tag n“), Reklamation; jede Station mit eigener Seite ist ein Link (Aufgabe, Maschine, Hauptbuch, Lager und Einkauf), Fehlendes gedämpft „Noch nicht“. An der Aufgabe einer Anfrage, eines Angebots oder einer Reklamation steht eine schmale Karte „Auftrag Nr. n“ mit „Verkettung ansehen“ (`btn-secondary`), im Journal des Hauptbuchs bei Rechnung und Zahlung der Link „Auftrag“. Tabellenrahmen (`.table-wrap`) sind `position: relative`, damit versteckte Spaltentitel die Seite auf dem Smartphone nicht verbreitern. Wartet wie die übrigen Ergänzungen auf die Abnahme.
- **Meldung verdächtiger Mails** (Task_27, keine neue Ansicht): Die Meldung an einen Menschen ist eine interne Nachricht im vorhandenen Postfach. **Nachtrag Task_27:** Die Regeln `.table-wrap { position: relative }` (Task_26) und `.facts` mit `minmax(0, 1fr)` samt `.facts dd .nowrap { white-space: normal }` (Task_25) standen nur in der erzeugten `components.css`; sie stehen jetzt in `design-system.html` und `screens/screens.css` Teil 1, und `npm run design:sync` erzeugt sie.
- **Kacheln „Tätigkeit der Agenten“ und „Vergleichsfirma“** (Task_28, `data-tile="agenten"`/`"vergleich"` aus `leitstand.html`, Symbole `Users` und `Scale`): wie im Entwurf. „Vergleichsfirma“ vor dem Start (`#leer`) „Läuft mit dem Start mit“ / „Gleiches Szenario, gleicher Startwert, ohne KI“, sonst Tabelle „Kennzahl, Tag n“ × Agenten-Firma, Regel-Firma, Niemand handelt mit Kontostand und Umsatz in ganzen Einheiten, Gesamtanlageneffektivität mit einer, Liefertreue ohne Nachkommastelle, fehlende Werte „–“; Quellenschild „Alle drei mit Startwert n.“ und wer beim Kontostand vorn liegt (gleichauf: „Beim Kontostand liegen sie gleichauf.“). Ergänzt: „Tätigkeit der Agenten“ ohne Agenten „Noch keine Agenten“ / „Stellen besetzt du im Organigramm.“ Der Bildvergleich deckt die Zahlen beider Kacheln ab; im leeren Zustand vergleicht er von „Tätigkeit der Agenten“ nur den Kopf (die Szenario-Firma hat von Anfang an acht Agenten). Verlauf als Diagramm weiter offen (Diagramm-Baustein fehlt).
- **Vorschlag im Chat:** dieselbe Vorschlagskarte wie bei Aufgaben, Titel „Vorschlag: Produktidee“, ohne Zielauswahl, Knopf „Vorhaben anlegen“; nach der Bestätigung „Vorhaben öffnen“.

### Entwurf aus Task_32: Organigramm als Knoten (abgenommen am 20.12.2026 durch den Nutzer)

Vorgelegt am 20.12.2026, **abgenommen am 20.12.2026** für die Interaktionen „+“ und Unterordnen per Linie; Rahmen und Seitenfeld gelten in der Fassung von Entwurf 3. Zustände `screens/organigramm.html#knoten`, `#knoten-verbinden`, `#knoten-zuordnen`, `#knoten-anlegen`; Stile in `screens.css`, Abschnitt „Organigramm als Knoten“, nur mit vorhandenen Token und Lucide-Symbolen (`Plus`, `Minus`, `Scan`, `X`, `Check`, `UserPlus`).

- **Arbeitsfläche:** `surface-sunken` mit Punkteraster (`border-control`, 20px), Rahmen `border-subtle`; unten links Werkzeugleiste „Verkleinern“, Zoomstufe, „Vergrößern“, „Einpassen“.
- **Knoten:** 220 × 92px, `surface-raised`, `shadow-raised`; Avatar klein, Name (abgeschnitten mit Tooltip), KI-Kennzeichen, Rolle, Bereich als kleines Feld. Punkte oben (eingehend) und unten (ausgehend), 12px. Gewählt: `surface-selected` mit Akzentrand, Linien zu Vorgesetztem und Untergebenen in `accent`, darunter rundes „+“ (Neben-Schaltfläche, Symbol).
- **Linien:** rechtwinklig mit gerundeten Ecken, 2px `border-control`; beim Ziehen und als Vorschau gestrichelt in `accent`, die wegfallende Linie gepunktet in `text-disabled`. Ziel beim Ziehen: Akzentrand mit Fokusring, Hinweis am Zeiger (`surface-inverse`).
- **Einzelheiten:** Seitenfeld 340px rechts über der Fläche (`shadow-overlay`, Schließen oben rechts), am Smartphone unter der Fläche; neue Haupt-Schaltfläche „Stelle darunter besetzen“. Bestätigung „Neu unterordnen?“ mit Stelle, Bisher, Künftig und „Unterordnen“/„Abbrechen“. Formular „Stelle unter <Name> besetzen“ mit vorausgewähltem „Berichtet an“; die neue Stelle als gestrichelter Vorschau-Knoten.

### Entwurf 2 aus Task_32: Knoten-Oberfläche (abgenommen in der Fassung von Entwurf 3)

Vorgelegt am 20.12.2026; die Zustände sind durch Entwurf 3 ersetzt, die folgenden Regeln gelten weiter, soweit Entwurf 3 nichts anderes sagt. Datei `screens/knoten.html`, Zustände `#gesamt`, `#unternehmen`, `#zugriff`, `#modul`; Stile in `screens.css`, Abschnitt „Knoten-Oberfläche“, nur mit vorhandenen Token.

- **Rahmen:** Navigationsleiste ab 1024px schmal (72px, nur Symbole, Namen für Screenreader), Fläche über die ganze Seite ohne Seitenkopf. Oben links Werkzeugleiste „Bausteine“ (Mensch, KI-Agent, Aus dem Katalog, Bereich; zum Ziehen auf die Fläche), unten Mitte Schalter für die Linien, unten links Zoom.
- **Unternehmensknoten** ganz oben: 320 × 100px, Rand 2px `accent`, Avatar mit Symbol `Factory` auf `accent-subtle`, darunter „Einstellungen · n Stellen · n Module“. Gewählt: Seitenfeld mit Fakten und der Liste „Einstellungen“ (Einstiege in die vorhandenen Seiten).
- **Module und Daten:** Spalte rechts in einem gestrichelten Rahmen (`surface-base`), Modulknoten 196 × 56px mit Symbol auf `status-info-bg`. Zugriffspunkte eckig in `status-info-fg` (rechts an jeder Stelle, links an jedem Modul).
- **Zugriffslinien:** Kurven 2px `status-info-fg` mit Plakette der Stufe („Nutzen“, „Ansehen“, „Bearbeiten“); verknüpfte Module `status-info-bg`. Beim Ziehen gestrichelt `accent`, Ziel mit Fokusring. Formular „Zugriff auf <Modul>“ mit Stufe, Gültig für, aufklappbaren Einzelrechten und dem Hinweis zur Delegationsregel.

### Entwurf 3 aus Task_32: Rollen, Basis-Chat, Chat und Aufgaben als Knoten (abgenommen am 20.12.2026 durch den Nutzer)

Vorgelegt am 20.12.2026, **abgenommen am 20.12.2026** („Passt so, teile den Task auf“). Umsetzung verteilt auf Task_32 (Fläche, Unternehmen, Stellen), Task_33 (Rollen, Sonderrechte), Task_34 (Module, Zugriffe), Task_35 (Basis-Chat, Chat und Aufgaben), Task_36 (Beauftragungswege). Ersetzt die Zustände von Entwurf 2 in `screens/knoten.html`: `#gesamt` (Rolle gewählt), `#unternehmen`, `#ceo`, `#zugriff` (Linie Rolle → Modul), `#chat` (Basis-Chat erklärt), `#chat-offen` (Frage an der Anlage). Stile in `screens.css`, Abschnitt „Knoten-Oberfläche, Entwurf 3“.

- **Rollen:** Spalte „Rollen“ zwischen Stellen und Modulen; Rollenknoten als Pille (150 × 40px) mit Symbol `BadgeCheck`, Anzahl der Stellen; CEO mit Schloss statt Anzahl. Jede Stelle zeigt ihre Rolle als Feld unten. Gewählte Rolle: Linien zu ihren Stellen gepunktet in `accent`, Zugriffslinien zu Modulen mit Stufe.
- **Basis-Chat:** Modulknoten „Chat“ mit Rand `status-ok-border` und Plakette „Für alle“; von jeder Rolle eine feste gepunktete Linie in `status-ok-border`. Seitenfeld mit den Datenklassen (öffentlich ja, intern im Überblick, vertraulich nur mit Zugriff der Rolle, streng vertraulich nie) und dem Hinweis „Nie im Basis-Chat: Personal“.
- **CEO:** Info-Hinweis „Alle Rechte, fest“; Linien zu allen Modulen in `text-muted` ohne Stufe, kein Entfernen.
- **Chat im Seitenfeld:** 380px, Nachrichten wie im Screen „Chat“ mit Quellen; Eingabe unten.
- **Beauftragen** (`#beauftragen`): Pfeile Rolle → Rolle links an der Rollenspalte in `actor-agent-fg`, Schleife mit „untereinander“ für Wege innerhalb einer Rolle; Seitenfeld „Darf beauftragen“ und „Zuletzt“ mit Aufträgen und Plaketten (In Arbeit, Wartet auf Freigabe, Beantwortet).
- **Sonderrecht** (`#sonderrecht`): Linie Stelle → Modul in `status-warning-fg` mit Plakette „Sonderrecht“; geerbte Zugriffe der Rolle blass (`status-info-border`); am Knoten Stern mit „+n“ auf `status-warning-bg`; Seitenfeld „Aus der Rolle …“ und „Sonderrechte“ mit Geber, Datum, Grund.

### Umsetzung Task_32: Organigramm als Knotenfläche

Umgesetzt nach dem abgenommenen Entwurf (Entwurf 1 für „+“ und Unterordnen per Linie, Entwurf 3 für Unternehmen und Seitenfeld). Die Zustände `organigramm#aufbau`, `#aufbau-ohne-recht`, `#aufbau-leer`, `#anlegen`, `#rechte` sowie neu `#unternehmen` und `#darunter-besetzen` sind nach der Umstellung aus der Anwendung übernommen (Zustimmung des Nutzers vom 20.12.2026, die Bildvergleiche auf die neue Darstellung umzustellen); die alten Baum-Zustände `#normal`, `#ohne-recht`, `#leer`, `#laedt` und die Entwurfszustände `#knoten*` sind entfernt. Der Entwurf der ganzen Knoten-Oberfläche bleibt in `knoten.html` (eigene Regeln in `knoten-entwurf.css`) die Vorlage für Task_33 bis Task_36.

- **Rahmen:** Seitenkopf wie bisher (Titel, Zusammenfassung, „Bereich anlegen“, „Stelle besetzen“, Not-Aus), darunter der Hinweis (`Info`, `field-hint`) und die Fläche `.org-canvas`: 560px hoch (Smartphone 420px, leeres Organigramm 320px), `surface-sunken` mit Punkteraster aus `border-control` im 20px-Raster, Rand `border-subtle`, `radius-md`. Abweichung von Entwurf 3: Die Navigationsleiste bleibt breit, der Seitenkopf bleibt (Titel, Aktionen); Grund: dieselben Einstiege wie auf allen Seiten, die Leiste „Bausteine“ ersetzt der Seitenkopf.
- **Knoten:** Stellenkarte wie bisher (`position`, 220px breit, `shadow-raised`), Anschlusspunkte 12px (`surface-raised`, Rand `border-control`, gewählt `accent`), oben eingehend, unten ausgehend (nur mit Recht zum Verschieben). Ein-/Ausklappen als kleine Geisterschaltfläche unten rechts in der Karte (`ChevronDown`/`ChevronRight`, eingeklappt mit Zahl der Untergebenen). „+“ als runde Neben-Schaltfläche unter der gewählten Stelle (nur mit Recht zum Besetzen).
- **Unternehmensknoten:** 300×76px, Symbol `Factory` in `accent-subtle`, Name, „Unternehmen · Simulation“, „Einstellungen · n Stellen“ mit `Settings`; gewählt `surface-selected` mit Akzentrand. Seitenfeld: Fakten „Spitze“, „Stellen“ und die Liste „Einstellungen“ (KI-Modelle, Budgets, Freigaben, Postfach, Simulation) als `List` mit Symbol in `accent-subtle` und `ChevronRight`; Einträge nur mit dem passenden Recht (KI-Modelle `model_settings.update`, Budgets `cost.read`, Postfach `inbox.configure` oder `decision_settings.update`).
- **Linien:** 2px `border-control` mit abgerundetem Knick auf halber Höhe; zur gewählten Stelle `accent`; Vorschau und gezogene Linie gestrichelt in `accent`. Ziel beim Ziehen: Akzentrand mit `focus-ring`-Schatten, Hinweis am Zeiger „<Name> hier unterordnen“ (`surface-inverse`). Danach im Seitenfeld „Neu unterordnen?“ mit „<Name> berichtet dann an <Name>. Der Bereich bleibt, wie er ist.“, „Unterordnen“ (Haupt) und „Abbrechen“.
- **Vorschau-Knoten:** gestrichelter Akzentrand auf `surface-base`, Text „Neue Stelle“, solange „Stelle besetzen“ offen ist, unter dem vorausgewählten Vorgesetzten.
- **Seitenfeld:** 360px, über der Fläche rechts oben (`shadow-overlay`, Schließen `X` oben rechts); am Smartphone unter der Fläche. Beim Einpassen bleibt der Platz des Seitenfelds frei.
- **Zoom:** Leiste unten links (−, Prozent, +, „Einpassen“ mit `Maximize`); eingepasst wird zwischen 60 % und 100 %.

### Umsetzung Task_33: Rollen als Knoten und Sonderrechte

Umgesetzt nach Entwurf 3 (`knoten.html#gesamt`). Die Bildvergleiche des Organigramms sind auf die neue Darstellung umgestellt (Vollmacht des Nutzers vom 20.12.2026).

- **Rollen-Spalte:** rechts neben dem Organigramm, Kopf „Rollen“ (12px, 600, Großbuchstaben, `text-secondary`), darunter je Rolle eine Pille `.org-rolecard` (Höhe 32px, `radius-full`, `surface-raised`, `shadow-raised`) mit Symbol `BadgeCheck`, Name, Zahl der Stellen und bei festen Rollen (CEO, Ohne Rolle) ein Schloss. Gewählt: Akzentrand, `aria-pressed`. Reihenfolge: CEO, Startrollen in Vorlagenreihenfolge, eigene Rollen, „Ohne Rolle“ zuletzt.
- **Linien:** von der gewählten Rolle gepunktet (`stroke-dasharray`) in `accent` zu jeder Stelle mit ihr.
- **Stellenkarte:** zusätzlich die Rolle als Chip `.org-node-rolechip` (gleiche Maße wie `.badge`, eigene Klasse, damit das Zustandsabzeichen das einzige `.badge` bleibt) und bei Sonderrechten ein Stern mit „+n“ (`status-warning-fg`).
- **Seitenfeld der Rolle:** Kopf mit Name und „Rolle · n Stellen“, Abschnitt „Rechte der Rolle“ (Liste mit „Entfernen“), Satz „Jede Änderung gilt sofort für n Stellen.“, Formular „Recht hinzufügen“ (Recht, Gilt für: Ganze Firma, Eigener Bereich der Stelle, Eigener Platz der Stelle), Liste „Stellen mit dieser Rolle“. CEO: „Alle Rechte, fest“; Ohne Rolle: Hinweis, dass sie leer bleibt; ohne `role.manage`: „Rollen ändert, wer Rollen verwalten darf.“
- **Rechte einer Stelle:** Zeile „Rolle: <Name>“, Formular „Andere Rolle geben“ mit „Rolle geben“, je Recht die Herkunft („Aus der Rolle X“ oder „Sonderrecht · Gegeben von … am …“ mit Grund); Sonderrechte mit Stern und linkem Rand in `status-warning-fg`, nur sie haben „nehmen“. Beim Geben ein freiwilliges Feld „Grund“.
- **Abweichungen vom Entwurf:** keine Bausteinleiste auf der Fläche; „Rolle anlegen“ steht im Seitenkopf neben „Bereich anlegen“ (auf dem Desktop lag ein „+“ in der Spalte unter dem Seitenfeld). Ein mit der Tastatur erreichter, verdeckter Knoten schiebt die Fläche ins Bild.

### Umsetzung Task_34: Module und Zugriffe per Linie

Umgesetzt nach Entwurf 3 (`knoten.html#zugriff`). Die Bildvergleiche des Organigramms sind auf die neue Spalte umgestellt (Vollmacht des Nutzers vom 20.12.2026).

- **Modulspalte:** Kopf „Module und Daten“ (wie „Rollen“) mit Schalter „Alle Zugriffe“ / „Zugriffe der Auswahl“ (`btn-ghost btn-sm`, `aria-pressed`); darunter je Modul ein Knoten `.org-module` (240×52px, `radius-md`, Symbol 28px in `status-info-bg`/`status-info-fg`, Titel 13px/600, Unterzeile 12px `text-secondary`, Anschlusspunkt links eckig in `status-info-fg`). Verknüpft: `status-info-bg` mit `status-info-border`; gewählt `surface-selected` mit Akzentrand; Ziel beim Ziehen: Akzentrand mit `focus-ring`-Schatten. Symbole: `MessageSquare`, `ListChecks`, `Mail`, `FileText`, `Package`, `BookOpen`, `Cog`, `Folder`, `Users`.
- **Linien:** Rolle → Modul 2px `status-info-fg`, Person → Modul 2px `status-warning-fg`, Rolle CEO 1,5px `text-muted` ohne Beschriftung; gezogene Linie gestrichelt in `accent`. Beschriftung vor dem Modul als Kästchen (10px/600, `surface-raised` mit Rand `status-info-border` bzw. `status-warning-border`), mehrere Linien zum selben Modul stapeln ihre Kästchen.
- **Punkt an der Rolle:** rechts mittig, 12px, eckig, Rand `status-info-fg`, Zeiger Fadenkreuz; nur für änderbare Rollen und nur mit `role.manage`.
- **Formular „Zugriff auf <Modul>“:** Unterzeile „für die Rolle X · gilt für n Stellen“ bzw. „Sonderrecht für <Name>“, Stufe als Optionsfelder (`check`) mit Erklärung je Modul, „Gültig für“ (Rolle: Ganze Firma, Eigener Bereich der Stelle, Eigener Platz der Stelle; Person: Bereich der Person oder Ganze Firma), aufklappbar „Einzelrechte (n)“, Hinweis „Du kannst nur geben, was du selbst hast. Geld und Personal entscheidet immer ein Mensch.“ (`hint-line`), bei Personen „Grund (freiwillig)“; „Zugriff geben“, „Abbrechen“.
- **Seitenfeld des Moduls:** Kopf mit Symbol 32px, „Über Rollen“ (Rolle als Schaltfläche zur Rolle, Stufe · Geltung, „Nehmen“; CEO „Alle Rechte, fest“ mit Schloss), „Sonderrechte“ mit Stern (Person, Stufe · Geltung, „Nehmen“), darunter „Sonderrecht für“ mit Auswahl der Person und „Weiter“.
- **Abweichungen vom Entwurf:** Sonderrecht-Linien zieht man nicht von der Person aus, sie entstehen im Seitenfeld des Moduls (die Stellenkarte hat unten schon den Punkt zum Unterordnen); der Schalter der Linien steht im Kopf der Modulspalte statt in einer Werkzeugleiste.

### Umsetzung Task_35: Basis-Chat, Chat und Aufgaben als Knoten

Umgesetzt nach Entwurf 3 (`knoten.html#chat`, `#chat-offen`). Bildvergleiche des Organigramms neu erzeugt (Vollmacht des Nutzers vom 20.12.2026).

- **Knoten „Chat“:** Rand `status-ok-border`, Symbol in `status-ok-bg`/`status-ok-fg`, Unterzeile „Basis“, Plakette „Für alle“ (`badge badge-ok`) rechts. Von jeder Rolle eine feste gepunktete Linie (1,5px `status-ok-border`, `stroke-dasharray: 2 4`). Auf den Chat lässt sich keine Zugriffslinie ziehen; im Formular „Zugriff auf …“ fehlt der Chat in der Modulauswahl.
- **Seitenfeld „Chat“:** Kopf „Chat“, „Basis für alle Rollen, fest“; Erklärung; „Was der Basis-Chat beantwortet“ als Liste (Datenklasse 128px, Antwort in `text-secondary`, „nie im Basis-Chat“ in `status-error-fg`); Hinweis `alert-warning` „Nie im Basis-Chat“ mit Symbol `ShieldOff`; „Chat öffnen“ (Haupt).
- **Chat im Seitenfeld:** Seitenfeld 380px, Kopf „Chat“ mit „<Name> · Rolle <Rolle>“, Nachrichten wie im Screen „Chat“ (höchstens 300px hoch, scrollt zur neuesten), Eingabe unten. Die feste Antwort auf Personalfragen steht als normale Antwortblase. Quellen, die nur im Überblick gefunden wurden, sind kein Link.
- **Knoten „Aufgaben“:** Unterzeile „n offen“ (eigene offene Aufgaben); im Seitenfeld oben „Meine Aufgaben“ mit Links und „Alle Aufgaben“, darunter wie bei jedem Modul, wer Zugriff hat.
- **Abweichung:** Chat und Aufgaben bleiben in der Navigation (der abgenommene Entwurf zeigt sie dort weiterhin; der Task-Text wollte sie entfernen). Keine Einstellung „Basis-Chat“ am Unternehmen: Die Regel ist fest (Aufarbeitung, Abschnitt 5).

### Umsetzung Task_36: Beauftragungswege

Umgesetzt nach Entwurf 3 (`knoten.html#beauftragen`). Bildvergleiche des Organigramms neu erzeugt (Vollmacht des Nutzers vom 20.12.2026).

- **Pfeile:** 2px `actor-agent-fg` mit Pfeilspitze, vom linken Rand einer Rolle zum linken Rand der Zielrolle, nach links ausgebogen; „untereinander“ als Schleife an derselben Rolle. Ohne Auswahl alle Wege, mit Auswahl einer Rolle nur deren Wege.
- **Ziehen:** linker Punkt der Rolle (12px, Rand `actor-agent-fg`, nur für wer Rollen verwaltet); gestrichelte Vorschau; die Zielrolle hebt sich wie ein Modul hervor. Loslassen verknüpft den Weg sofort.
- **Seitenfeld der Rolle:** nach den Rechten „Darf beauftragen“ (Zielrolle, darunter Stellen der Zielrolle oder „untereinander“ oder „Sonderweg für …“, „· Aufgaben, Nachrichten“, Entfernen), Hinweis zum Ziehen, Formular „Weg zur Rolle“ und „Gilt für“ (alle Stellen oder eine Person: Sonderweg); „Beauftragen“ (Aufgabe, Ziel, „Aufgabe geben“, gesperrt, bis die Ziele geladen sind), wenn ein Weg des Betrachters zur Rolle führt; „Zuletzt“ mit Plaketten Angeboten, In Arbeit (`badge-info`), Wartet auf Freigabe (`badge-warning`), Erledigt (`badge-ok`), Gesendet, Beantwortet; Hinweis „Personal entscheidet immer ein Mensch …“.
- **Abweichung:** Die Pfeile tragen keine Beschriftung (der Entwurf zeigt keine). Sonderwege werden nicht als Pfeil gezeichnet, nur im Seitenfeld genannt.

### Umsetzung Task_37: Ziele als Knoten

Ohne eigenen Entwurf (Vollmacht des Nutzers vom 20.12.2026), nach der Knotenfläche aus Task_32 bis Task_36. Bildvergleiche des Organigramms neu erzeugt.

- **Spalte „Ziele“** links vom Organigramm: Kopf wie „Rollen“ mit „+“ („Ziel anlegen“, nur mit `goal.create`); ohne Ziele 160px breit mit „Noch keine Ziele.“, sonst 240px. Zielknoten 52px hoch, `radius-md`, linker Rand 3px `status-ok-fg`, Fahne (`Flag`) in `status-ok-fg`, Titel 13px/600, Unterzeile 12px `text-secondary` („1/2 erreicht · 1 verantwortlich“, ohne beides „Offen“). Unterziele 20px eingerückt, rechte Kanten bündig. Erreicht: `status-ok-bg`; verworfen: gedämpft (`text-muted`); gewählt: `surface-selected` mit Akzentrand.
- **„+“** rechts neben jedem offenen Ziel („Unterziel zu <Ziel> anlegen“), **rechter Punkt** (12px, Rand `status-ok-fg`) zum Ziehen, nur mit `goal.assign`.
- **Linien:** 2px `status-ok-fg`, gestrichelt (6/4), vom rechten Rand des Ziels zum linken Rand der Stelle; Vorschau beim Ziehen in `accent`. Gezeigt für das gewählte Ziel, sonst für die Ziele der gewählten Stelle.
- **Seitenfeld des Ziels:** Kopf mit Fahne (`status-ok-bg`), Titel, „Unterziel von <Ziel>“ oder „Oberstes Ziel“, Plakette Offen (`badge-info`), Erreicht (`badge-ok`), Verworfen; Beschreibung; „Fortschritt“ als `.meter`; „Verantwortlich“ (Liste mit Lösen, Formular „Stelle verknüpfen“ und Hinweis zum Ziehen); „Unterziele“; „Aufgaben“ (nur sichtbare, mit Zustand und Zuständigem); Aktionen „Unterziel anlegen“, „Erreicht“, „Verwerfen“ (mit offenen Teilen erst Warnung „Ziel trotzdem verwerfen?“) oder „Wieder öffnen“.
- **Seitenfeld der Stelle:** „Verantwortlich für“ mit ihren Zielen und deren Fortschritt.
- **Formular „Ziel anlegen“ / „Unterziel zu <Ziel>“:** Felder „Ziel“ und „Beschreibung“, Schaltfläche „Anlegen“.

### Umsetzung Task_38: Freie Anordnung

Ohne eigenen Entwurf (Auftrag des Nutzers vom 20.12.2026: „Ich würde das Ganze dann auch direkt alles bauen“), nach der Knotenfläche aus Task_32 bis Task_37. Ohne gespeicherte Positionen sieht die Fläche aus wie zuvor (Bildvergleiche unverändert).

- **Verschieben:** jeder Knoten (Unternehmen, Stelle, Ziel, Rolle, Modul) am Körper ziehen; Punkte, „+“ und Auf-/Zuklappen behalten ihre Bedeutung. Raster 8px. Der gezogene Knoten bekommt `shadow-raised`, Deckkraft 0,92, Zeiger „grabbing“. Smartphone: langes Drücken (450ms), sonst verschiebt der Finger die Fläche. Tastatur: Alt+Pfeil um 16px.
- **Linien folgen:** Unterstellung wie bisher mit Knick, liegt der Untergebene nicht darunter eine Kurve; Unterziele hängen mit einer feinen Linie (1,5px `status-ok-fg`, Deckkraft 0,6) an ihrem Ziel.
- **Knöpfe neben dem Zoom:** „Anordnen“ (nur mit Recht und gespeicherten Positionen; fragt „Alle Knoten für alle neu anordnen?“ mit „Neu anordnen“ / „Abbrechen“) und „Gemeinsame Anordnung“ (nur mit eigener Ansicht).

### Umsetzung Task_39: Rechtsklick-Menü

Ohne eigenen Entwurf (Auftrag des Nutzers vom 20.12.2026). Bildvergleiche des Organigramms neu erzeugt (Knopf „Neu“ in der Zoomleiste).

- **Menü:** Karte 240px auf `surface-overlay` mit `shadow-overlay`, Kopf 12px/600 `text-secondary` („Hier anlegen“ oder der Name des Knotens), ab vier Einträgen Suchfeld (30px, Lupe), Einträge 32px, Zeiger und Fokus `surface-hover`, „Nichts gefunden.“ bei leerer Suche.
- **Knopf „Neu“** (sekundär, klein, `Plus`) in der Zoomleiste hinter „Einpassen“; öffnet das Menü nach oben.
- **Abweichung vom Task:** Angelegt wird weiter im Seitenfeld (das auf dem Desktop über der Fläche liegt) statt in einem eigenen Popup, damit es nur ein Formular je Sache gibt; die Karte „Noch keine weiteren Stellen“ bleibt als erster Schritt einer neuen Firma.

### Umsetzung Task_40: Verknüpfen überall

Ohne eigenen Entwurf (Auftrag des Nutzers vom 20.12.2026); die Bildvergleiche des Organigramms bleiben unverändert.

- **Vorschläge:** dasselbe Menü wie Task_39, Kopf „Unter <Name>“, Einträge „Neue Person“, „KI-Agent: <Vorlage>“, „<Name> unterordnen“.
- **Rolle geben?:** Karte wie „Neu unterordnen?“ im Seitenfeld, Text „<Name> bekommt die Rolle <Rolle>. Bisher: <Rolle>. Eine Stelle hat genau eine Rolle.“, Knöpfe „Rolle geben“ (`BadgeCheck`) und „Abbrechen“. Beim Ziehen über einer Rolle der Hinweis „Rolle <Rolle> geben“.
- **Modul-Ansicht:** 176×44, wie ein Modulknoten, Rand gestrichelt `border-control`, Zeile 2 „Ansicht von <Name>“ 12px `text-secondary`; Linie von der Person gestrichelt (4/4) in `border-control`.
- **Ziel als Ziel einer Linie:** Fokusrand wie bei Stellen; danach eine schmale Hinweisleiste über der Fläche (Info: „<Ziel> hängt jetzt unter <Ziel>.“, Fehler: „Ein Ziel kann nicht unter eines seiner eigenen Unterziele.“), mit Schließen.
- **Abweichung vom Task:** Der Zugriff auf ein Modul öffnet weiter das Formular im Seitenfeld (auf dem Desktop über der Fläche) statt eines Popups direkt an der Linie; Vorschläge bieten alle Vorlagen des Katalogs, ob der Bereich passt, prüft das Einstellen.

### Umsetzung Task_41: Einstellungen über der Fläche

Ohne eigenen Entwurf (Auftrag des Nutzers vom 20.12.2026); die Bildvergleiche des Organigramms und der Einstellungsseiten bleiben unverändert.

- **Popup:** Schleier `scrim`, Karte `surface-overlay` mit `shadow-overlay` und `radius-lg`, höchstens 1120px breit, Höhe 100vh − 48px mit eigenem Scrollen; darin der Inhalt der Einstellungsseite mit ihrem Seitenkopf; Knopf „Schließen“ (sekundär, klein, `X`) oben rechts, bleibt beim Scrollen stehen. Unter 768px füllt das Popup den Bildschirm.
- **Einstellung als Knoten:** 200×52 wie ein Modulknoten mit Symbol der Einstellung, Titel und Unterzeile des Unternehmensknotens; Linien punktiert (2/4) in `accent`, 70 % Deckkraft.

### Umsetzung Task_42: Organigramm als Hauptseite

Ohne eigenen Entwurf (Auftrag des Nutzers vom 20.12.2026: „Das ist meine Hauptseite“, geschlechterneutral). **Abweichung vom abgenommenen Navigationsentwurf aus Task_02, begründet mit dem Auftrag des Nutzers:** Die Seitennavigation hat nur noch Organigramm, Projekträume und Leitstand (ohne Abschnitt „Firma“), die untere Leiste am Smartphone dieselben drei mit dem Organigramm vorn. Übersicht, Aufgaben, Freigaben, Chat und Postfach liegen auf der Fläche.

- **Leiste „Arbeit“:** oben links über der Fläche wie die Zoomleiste (`surface-raised`, `shadow-raised`), Knöpfe ghost klein mit Symbol; Zähler bei Aufgaben neutral, bei Freigaben in Akzentfarbe (wie bisher in der Navigation). Beim Einpassen beginnt das Organigramm unter der Leiste.
- **Popup:** dasselbe wie die Einstellungen (Task_41), Name des Dialogs = Ziel („Aufgaben“, „Freigaben“ …); unter 768px als Vollbild-Blatt.
- **Fläche:** Höhe wächst mit dem Fenster (Desktop mindestens 560px, `100vh − 272px`, die Hauptseite scrollt bei 900px Fensterhöhe nicht; Smartphone mindestens 420px), auch in einer leeren Firma (die frühere 320px-Fläche entfällt, der Hinweis steht darunter). Ein Knoten, der am Ort des Klicks entsteht, lässt die Ansicht stehen (kein erneutes Einpassen); ein frei platziertes Ziel wird beim Auswählen dort gezeigt, wo es steht. Die Fläche schneidet mit `overflow: clip` ab: Fokus scrollt ihren Inhalt nie nativ, sie schwenkt nur über die eigene Transformation.
- **Bezeichnungen:** Teamleitung, Projektleitung, Fertigungsleitung, Instandhaltung, Mitarbeitende, Management, Verfahrensentwicklung, Unternehmensberatung. Hinweis über der Fläche nennt den Rechtsklick.
- **Bildvergleiche:** die des Organigramms aus der Anwendung neu erzeugt; die übrigen Screens zeigen weiter die alte Navigation im Entwurf und waren schon vorher abweichend (184 bekannte Abweichungen vor diesem Task, siehe Notizen in `Roadmap/Archiv/Task_42.md`).

## Kontraste (gemessen, WCAG 2.1)

Text mindestens 4,5:1, Bedienelemente, Fokusrahmen und Symbole mindestens 3:1. Alle Paare erfüllen AA in beiden Schemata.

| Paar | Vordergrund / Hintergrund | Hell | Dunkel | Mindestens |
|---|---|---:|---:|---:|
| Text Haupt auf Seite | `text-primary` / `canvas` | 16,05 | 15,84 | 4,5 |
| Text Haupt auf Karte | `text-primary` / `surface-base` | 17,51 | 14,59 | 4,5 |
| Text Haupt auf vertiefter Fläche | `text-primary` / `surface-sunken` | 15,06 | 16,40 | 4,5 |
| Text Haupt auf Dialog | `text-primary` / `surface-overlay` | 17,51 | 12,22 | 4,5 |
| Text Haupt auf Zeile unter Zeiger | `text-primary` / `surface-hover` | 15,60 | 12,72 | 4,5 |
| Text Haupt auf ausgewählter Zeile | `text-primary` / `surface-selected` | 15,02 | 11,16 | 4,5 |
| Text Neben auf Seite | `text-secondary` / `canvas` | 7,40 | 9,88 | 4,5 |
| Text Neben auf Karte | `text-secondary` / `surface-base` | 8,08 | 9,10 | 4,5 |
| Text Neben auf vertiefter Fläche | `text-secondary` / `surface-sunken` | 6,95 | 10,23 | 4,5 |
| Text leise auf Seite | `text-muted` / `canvas` | 5,20 | 6,74 | 4,5 |
| Text leise auf Karte | `text-muted` / `surface-base` | 5,67 | 6,21 | 4,5 |
| Text leise auf Zeile unter Zeiger | `text-muted` / `surface-hover` | 5,05 | 5,41 | 4,5 |
| Text leise auf Dialog | `text-muted` / `surface-overlay` | 5,67 | 5,20 | 4,5 |
| Text leise auf erhobener Fläche | `text-muted` / `surface-raised` | 5,67 | 5,68 | 4,5 |
| Link auf Karte | `accent-text` / `surface-base` | 7,35 | 9,41 | 4,5 |
| Link auf Seite | `accent-text` / `canvas` | 6,74 | 10,22 | 4,5 |
| Akzenttext auf aktivem Punkt | `accent-text` / `surface-selected` | 6,30 | 7,20 | 4,5 |
| Schrift auf Hauptaktion | `on-accent` / `accent` | 6,20 | 7,46 | 4,5 |
| Schrift auf Hauptaktion (Zeiger) | `on-accent` / `accent-hover` | 7,89 | 9,12 | 4,5 |
| Schrift auf Hauptaktion (gedrückt) | `on-accent` / `accent-pressed` | 9,94 | 10,81 | 4,5 |
| Schrift auf zerstörender Aktion | `on-danger` / `action-danger` | 6,54 | 8,35 | 4,5 |
| Schrift auf zerstörender Aktion (Zeiger) | `on-danger` / `action-danger-hover` | 8,53 | 10,62 | 4,5 |
| Tooltip | `text-inverse` / `surface-inverse` | 14,86 | 14,48 | 4,5 |
| Status in Ordnung, Kennzeichen | `status-ok-fg` / `status-ok-bg` | 5,69 | 7,85 | 4,5 |
| Status Warnung, Kennzeichen | `status-warning-fg` / `status-warning-bg` | 5,85 | 8,01 | 4,5 |
| Status Störung, Kennzeichen | `status-error-fg` / `status-error-bg` | 5,42 | 7,27 | 4,5 |
| Status Information, Kennzeichen | `status-info-fg` / `status-info-bg` | 5,46 | 7,12 | 4,5 |
| Status neutral, Kennzeichen | `status-neutral-fg` / `status-neutral-bg` | 6,95 | 7,52 | 4,5 |
| Status in Ordnung auf Karte | `status-ok-fg` / `surface-base` | 6,55 | 9,18 | 4,5 |
| Status Warnung auf Karte | `status-warning-fg` / `surface-base` | 6,61 | 9,56 | 4,5 |
| Status Störung auf Karte | `status-error-fg` / `surface-base` | 6,54 | 7,86 | 4,5 |
| Status Information auf Karte | `status-info-fg` / `surface-base` | 6,50 | 8,39 | 4,5 |
| Text Haupt in Warnhinweis | `text-primary` / `status-warning-bg` | 15,49 | 12,23 | 4,5 |
| Text Haupt in Störungshinweis | `text-primary` / `status-error-bg` | 14,52 | 13,49 | 4,5 |
| Avatar Mensch | `actor-human-fg` / `actor-human-bg` | 7,54 | 8,02 | 4,5 |
| Avatar KI-Agent | `actor-agent-fg` / `actor-agent-bg` | 6,42 | 7,70 | 4,5 |
| Kennzeichen „KI“ | `on-actor-agent-tag` / `actor-agent-tag-bg` | 7,81 | 9,10 | 4,5 |
| Avatar System | `actor-system-fg` / `actor-system-bg` | 6,95 | 7,52 | 4,5 |
| Rand Bedienelement auf Karte | `border-control` / `surface-base` | 3,80 | 3,86 | 3 |
| Rand Bedienelement auf Seite | `border-control` / `canvas` | 3,48 | 4,19 | 3 |
| Rand Bedienelement auf Dialog | `border-control` / `surface-overlay` | 3,80 | 3,23 | 3 |
| Fokusrahmen auf Seite | `focus-ring` / `canvas` | 5,29 | 8,43 | 3 |
| Fokusrahmen auf Karte | `focus-ring` / `surface-base` | 5,77 | 7,76 | 3 |
| Fokusrahmen auf vertiefter Fläche | `focus-ring` / `surface-sunken` | 4,96 | 8,73 | 3 |
| Hauptaktion als Fläche auf Karte | `accent` / `surface-base` | 6,20 | 7,18 | 3 |
| Fortschritt auf Spur | `accent` / `surface-sunken` | 5,33 | 8,07 | 3 |
| Schalter an: Knopf auf Spur | `on-accent` / `accent` | 6,20 | 7,46 | 3 |
| Symbol Agent-Rand auf Karte | `actor-agent-fg` / `surface-base` | 7,81 | 9,05 | 3 |
| Deaktivierter Text auf Karte (Info) | `text-disabled` / `surface-base` | 2,61 | 2,79 | ausgenommen |

## Lizenzen und Quellen

| Baustein | Quelle | Lizenz | Einbindung im Code |
|---|---|---|---|
| Schrift Inter | rsms.me/inter, github.com/rsms/inter | SIL Open Font License 1.1 (kommerziell, Einbetten erlaubt; Lizenztext beilegen; Schrift nicht einzeln verkaufen) | WOFF2-Datei im Projekt, nicht von fremdem Server; Lizenztext daneben. Zulässig über die Ausnahme für Schriften unter SIL OFL 1.1 in `docs/architecture.md` (entschieden am 08.12.2026). |
| Symbole Lucide | lucide.dev, github.com/lucide-icons/lucide | ISC (einzelne Symbole aus Feather: MIT) | npm-Paket `lucide-react` (ISC). Die Symbole im Entwurf sind nachgezeichnet; maßgeblich sind die Originale aus dem Paket. |
| Wortmarke „IndustryFour“ | eigener Schriftzug (Inter Bold, Laufweite −2 %, „Four“ in `accent-text`) | Projekt | Als Text gesetzt, kein Bild. Arbeitstitel. |

Keine fremden Marken oder Logos; alle Namen in Beispielen sind erfunden.
