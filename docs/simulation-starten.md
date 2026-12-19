# Kurzanleitung: Simulation starten

In wenigen Schritten zu einem laufenden Szenario: eine fiktive Schraubenfabrik mit Spielgeld, in der Agenten und Menschen im selben Organigramm arbeiten. Kein Geld, keine Mail und keine Bestellung verlässt das System.

## Voraussetzungen

- Node.js ab Version 26 und Docker Desktop (für PostgreSQL).
- Optional: ein Schlüssel für Claude (`ANTHROPIC_API_KEY`), für DeepSeek (`DEEPSEEK_API_KEY`, z. B. mit dem günstigen `deepseek-flash`) oder die Adresse eines lokalen Modells (`LOCAL_MODEL_URL`). Ohne all das antworten die Agenten mit dem kostenlosen Testmodell. DeepSeek muss die Firma auf der Seite „KI-Modelle“ erst freischalten (Datenklasse und Modellnamen).

## 1. Einrichten und starten

Alles aus dem Hauptverzeichnis des Projekts:

```bash
cp .env.example .env    # Werte für die lokale Entwicklung; Schlüssel nur hier eintragen
npm install
npm run db:up           # PostgreSQL im Container (Docker Desktop muss laufen)
npm run dev             # spielt die Migrationen ein, startet Server (Port 3000) und Oberfläche (Port 5173)
```

Dann im Browser `http://localhost:5173` öffnen.

## 2. Szenario-Firma anlegen

Auf der Anmeldeseite **Firma anlegen**, im **Leitstand** dann **Szenario-Firma anlegen** (Szenario „Schraubenhersteller“: drei Maschinen, Lieferanten, Kunden, acht Agenten, 50.000 € Startkapital). Wer schon eine Firma hat, findet den Leitstand in der Navigation. Zwei Firmen ohne KI laufen immer mit: eine **Regel-Firma** und eine Firma, in der **niemand handelt**, beide aus demselben Szenario und Startwert.

Die Demo-Firma (Zugänge stehen auf der Anmeldeseite) eignet sich zum Umsehen, nicht als Szenario.

## 3. KI-Modelle und Kostengrenze

- Seite **KI-Modelle**: Festlegen, welches Modell welche Daten sehen darf (Obergrenze der Datenklasse je Anbieter) und welche Modelle Entscheidungen und Arbeit übernehmen. Ohne Schlüssel bleibt nur das Testmodell; es kostet nichts und antwortet nach festem Muster.
- Seite **KI-Kosten**: Die Kostengrenze der Firma gilt je Monat (im Szenario 20 US-Dollar). Ist sie erreicht, hält die Simulationsuhr von selbst an. Jeder Agent hat zusätzlich ein eigenes Betriebsbudget.

Echte Modelle kosten echtes Geld. Im Handlauf mit Claude Sonnet 5.5 kosteten acht simulierte Tage 0,9 bis 3,5 US-Dollar je Firma, mehr, je weiter das neue Produkt kommt (Messung in `docs/bericht-handlauf-v1.md`). Die Vergleichsfirmen rufen kein Modell auf.

## 4. Uhr starten

Im **Leitstand** auf **Simulation starten**. Das Tempo (1 Tag = 10 min, 2 min oder 30 s) lässt sich jederzeit ändern; **Ein Schritt** rückt die Uhr um eine simulierte Stunde vor. Kacheln zeigen Kontostand, Lager, Auftragsbestand, Maschinen, Gesamtanlageneffektivität, die Tätigkeit der Agenten und die Gegenüberstellung der drei Firmen.

## 5. Mitspielen

- **Freigaben**: Geld und Personal entscheidet immer ein Mensch. Angebote, Bestellungen und Zahlungen der Agenten warten unter **Freigaben**, bis jemand entscheidet, oder laufen im Rahmen einer **Dauerfreigabe** (Betrag je Vorgang und Zeitraum, Gegenpartei, Zweck).
- **Vorhaben**: Eine Produktidee unter **Vorhaben** anlegen; der Marktforschungs-Agent schreibt den Marktbericht, Konstruktion, Kalkulation und Marketing folgen, jede Stufe gibt ein Mensch frei.
- **Aufgaben** und **Postfach**: Kundenanfragen und Meldungen (etwa verdächtige Mails) landen hier, wenn kein Agent sie erledigt.
- **Not-Aus** im Organigramm hält alle Agenten sofort an.

## 6. Neu beginnen

Im Leitstand **Neuen Lauf starten**: Das Szenario beginnt als neue Firma von vorn, auf Wunsch mit anderem Startwert; der alte Lauf bleibt lesbar. Mit dem Testmodell und gleichem Startwert wiederholt sich ein Lauf genau.

## Weiter

- Fachliche Grundlage: [`Konzept.md`](Konzept.md), Abschnitt 6.
- Szenario-Format und Aufbau: [`architecture.md`](architecture.md), Abschnitte zu Task_17 bis Task_29.
- Wie gut die Agenten wirklich arbeiten: [`bericht-handlauf-v1.md`](bericht-handlauf-v1.md).
