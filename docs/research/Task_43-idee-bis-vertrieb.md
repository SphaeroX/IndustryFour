# Task_43: Von der Idee bis zum Vertrieb über das Organigramm

Aufarbeitung vor dem Code (Roadmap-Regel „Research vorab“). Gegenstand ist kein neues Fachmodell, sondern die Frage, welche Schritte des Ablaufs des Nutzers (20.12.2026) die vorhandenen Bausteine schon tragen und wo sie brechen. Quellen sind das Konzept und die Aufarbeitungen der früheren Tasks; jede Aussage über den Code hat eine Belegstelle (Stand nach Task_42).

## Quellen

- `docs/Konzept.md` 5.1 (Rollen und Rechte), 7.6 (Vertrieb), 7.7 und **8.5 (Einstellung: „Bedarf → Stellenvorschlag mit Rolle, Gehalt oder Agentenbudget → Freigabe durch einen Menschen → Akteur wird angelegt“)**, **8.1 (Produktentstehung: Stufen Idee, Marktanalyse, Projektstart, Konstruktion, Vorschriften, Kalkulation, Marktauftritt)**, 9 (KI im Personalbereich: Einstellungen entscheidet ein Mensch).
- `docs/research/Task_36-beauftragungswege.md` (Wege zwischen Rollen, Sonderwege je Person, HR-Agent mit `actor.create` über Freigabe).
- `docs/research/Task_12-agenten-laufzeit.md` (Weckrufe, Werkzeuge, Budgets), `Task_20-markt-nachfrage.md` (Kundenanfragen als Voraussetzung eines Angebots).
- Archiv: Task_15 (Katalog-Einstellung), Task_22 bis Task_26 (Vorhaben, Angebote), Task_29 (Gesamtdurchlauf mit Testmodell, `tests/integration/simulation/full-run.test.ts`).

## Ablauf und Befund je Schritt

| # | Schritt des Nutzers | Befund | Belegstelle |
|---|---|---|---|
| 1 | Firma anlegen, man ist CEO | geht | `tenants/actions/create-tenant.ts`; Rolle `ceo` mit `venture.*`, `offer.*` (`core/permissions/role-templates.ts`) |
| 2 | Teamleitung HR einstellen (Agent aus dem Katalog) | **Lücke L1**: keine Vorlage für eine Teamleitung HR | `apps/server/agent-templates/` (9 Vorlagen, keine mit Rolle `hr`) |
| 3 | HR ohne Mitarbeitende erledigt eine Aufgabe selbst | geht | Zuweisung weckt den Agenten (`tasks/actions/assign-task.ts`), Lauf in `agents/agent-runtime.ts` |
| 4 | HR stellt sich jemanden ein | **Lücke L2**: ein Agent kann nur das nackte `actor.create` beantragen; der neue Agent hat dann weder Auftrag noch Werkzeuge noch Budget. Die Katalog-Einstellung ist nur für Menschen (`agent_hiring.file`: `humans_only`), weil ihre Folgeschritte (`agent.configure`, `operating_budget.set`, `permission.grant`) Agenten verboten sind (`AGENT_FORBIDDEN_TOOLS`) | `agent-catalog/actions/hiring.ts`, `agent-catalog/hiring.ts` |
| 5 | Teamleitung Marktforschung fragt bei der HR an | geht mit Sonderweg je Person (`commission_path.create` mit `fromActorId`); **Lücke L1**: Vorlagen Marktforschung und Projektleitung bringen `task.commission`/`message.commission` nicht mit | `tasks/actions/commission-actions.ts` |
| 6 | Idee → Marktbericht → Entscheidung des CEO | geht (Vorhaben, Marktbericht aus `market_data.read`, `venture.decide`); **Lücke L3**: Aufgaben einer Stufe gehen nur an Stellen mit genau dem Titel des Aufgabentyps („Marktforschung“); eine „Teamleitung Marktforschung“ bekommt sie nie | `tasks/task-repository.ts` (Vergleich `roleTitle === Typ`), `scenarios/schraubenhersteller.json` `ventures.taskTypes` |
| 7 | Teamleitung Produktion, Projektleitung; IT, Konstruktion, Fertigung über die HR | Projektleitung und Konstruktion gibt es als Vorlage; **Lücke L1**: keine Vorlagen Teamleitung Produktion, IT, Fertigung. Bis zum Marktauftritt braucht das Vorhaben außerdem Buchhaltung (Kalkulation) und Marketing; deren Vorlagen gibt es | `stage-models/product-development.json`, `ventures/actions/venture-actions.ts` (`launchProduct`) |
| 8 | Vertriebsleitung organisiert den Vertrieb bis zum ersten Angebot | Vorlage „Vertrieb“ mit `offer.*` gibt es; **Lücke L1**: keine Vertriebsleitung. Ein Angebot braucht eine Kundenanfrage aus dem simulierten Markt (`requestOfTask`) | `sales/actions/offer-actions.ts` |
| – | Vorhaben und Markt | Grenze **G1** (kein Bau in diesem Task): Vorhaben und Kundenanfragen gibt es nur in einer Firma mit Szenario (Simulation); `venture.setup` läuft aus der Simulation. Version 1 ist eine Simulation, die Registrierung legt Firmen im Simulationsmodus an | `simulation/simulation-service.ts` |

## Varianten für L2 (Einstellung durch einen Agenten)

1. **Agenten die Katalog-Einstellung selbst ausführen lassen.** Scheitert an der Regel, dass Agenten keine Rechte vergeben und keine Budgets setzen (`AGENT_FORBIDDEN_TOOLS`); jede Lockerung wäre eine Abkürzung am Menschen vorbei. Verworfen.
2. **Nacktes `actor.create` beantragen, Mensch richtet danach von Hand ein.** Geht heute, verteilt aber eine Entscheidung auf mehrere Schritte und lässt Agenten ohne Budget stehen (stumm). Verworfen als Zielbild.
3. **Stellenvorschlag aus dem Katalog (gewählt).** Neue Aktion `agent_hiring.request` (Werkzeug für Agenten): Vorlage, Name, vorgesetzte Stelle, Bereich, Budget. Sie ist immer freigabepflichtig für Agenten (`for_agents`, Klasse Personal) und zeigt der entscheidenden Person Vorlage, Name und Budget. Erst nach der Zustimmung läuft die Katalog-Einstellung – **mit den Rechten der Person, die zugestimmt hat**, als wäre sie selbst im Katalog gewesen (oben sofort, darunter mit ihren eigenen Freigaben). Das ist Konzept 8.5 wörtlich: Vorschlag mit Agentenbudget → Freigabe durch einen Menschen → Akteur wird angelegt. Kein Schritt läuft mit Rechten des Agenten, keiner ohne Menschen.

## Varianten für L3 (Stufenaufgaben an Teamleitungen)

1. Titel der Aufgabentypen ändern („Teamleitung Marktforschung“). Bindet das Szenario an Führungstitel; Mitarbeitende „Marktforschung“ bekämen nichts mehr. Verworfen.
2. **Genaue Treffer zuerst, sonst Wort-Treffer (gewählt).** Wer genau „Marktforschung“ heißt, bekommt die Aufgabe wie bisher; gibt es niemanden, kommt eine Stelle in Frage, deren Titel das Wort „Marktforschung“ als ganzes Wort enthält („Teamleitung Marktforschung“). Das bildet den Ablauf des Nutzers ab: Am Anfang hat die Teamleitung keine Mitarbeitenden und macht die Arbeit selbst; sobald jemand eingestellt ist, geht die Arbeit an ihn.

## L1: Vorlagen (geschlechterneutral)

| Vorlage (Code) | Titel | Rollenvorlage | Besonderes |
|---|---|---|---|
| `hr-lead` | Teamleitung HR | `hr` | `agent_hiring.request`, `task.commission`, `message.commission` |
| `production-lead` | Teamleitung Produktion | `teamLead` | Beauftragung, Unterlagen, Helfer |
| `it` | IT | `employee` | Projektraum und Unterlagen (Software) |
| `manufacturing` | Fertigung | `employee` | Projektraum und Unterlagen |
| `sales-lead` | Vertriebsleitung | `sales` | `offer.*`, Beauftragung |
| `market-research`, `project-lead` (vorhanden) | – | – | zusätzlich `task.commission`, `message.commission` |

Abweichung bei der Umsetzung: Nur die Teamleitung HR schlägt Einstellungen vor; die anderen Teamleitungen beauftragen die HR (so wollte es der Nutzer: „kann bei der HR anfragen“). Die Teamleitung Produktion nutzt `teamLead` statt `manager`: `manager` enthielte `approval.decide` und Rechtevergabe, die einem Agenten ohnehin verboten sind; weniger Rechte sind sicherer.

Neue Rollenvorlagen braucht der Ablauf nicht: Wege zur HR legt der CEO als Sonderweg je Person an (Task_36), so öffnet ein Weg nicht gleich für alle Mitarbeitenden.

## Testorakel (Entscheidungstabellen)

**E1 – Stellenvorschlag eines Agenten (`agent_hiring.request`):**

| Fall | Erwartung |
|---|---|
| Agent schlägt vor | Ergebnis `pending_approval`, Klasse `personnel`; es gibt noch keine neue Stelle und keine Einstellung |
| Mensch lehnt ab | keine Stelle, keine Einstellung |
| CEO stimmt zu | genau eine neue Stelle (Agent) mit Auftrag, Werkzeugen und Budget der Vorlage, vorgesetzt wie vorgeschlagen; Ereignisse `actor.created`, `agent.configured`, `operating_budget.changed` (aus `operating_budget.set`) mit dem CEO als Urheber |
| Mensch ruft die Aktion direkt auf | abgelehnt (`use_catalog`): Menschen stellen über den Katalog ein |
| Agent ohne `actor.create` (auch mit dem Werkzeug) | verweigert, keine Freigabe |
| unbekannte Vorlage | ungültig, keine Freigabe |

**E2 – Zuweisung einer Stufenaufgabe (Typ „Marktforschung“):**

| Stellen mit Titel | erhält die Aufgabe |
|---|---|
| „Marktforschung“ und „Teamleitung Marktforschung“ | „Marktforschung“ |
| nur „Teamleitung Marktforschung“ | „Teamleitung Marktforschung“ |
| nur „Marktforschungsassistenz“ | niemand (kein ganzes Wort) |
| „marktforschung“ (klein) | „marktforschung“ (wie bisher ohne Groß-/Kleinschreibung) |

**E3 – Durchgehender Ablauf (Testmodell, Schnittstelle):** CEO stellt Teamleitung HR ein → HR erledigt eine Aufgabe selbst → HR schlägt eine Einstellung vor, die Stelle gibt es erst nach Zustimmung des CEO → CEO stellt Teamleitung Marktforschung ein, Sonderweg zur HR, Marktforschung beauftragt die HR → Idee als Vorhaben, Teamleitung Marktforschung liefert den Bericht mit Zahlen aus `market_data.read` → CEO entscheidet „Produkt“ mit Projektleitung → Projektleitung beauftragt die HR, die HR schlägt IT, Konstruktion und Fertigung vor, jede erst nach Zustimmung → Vertriebsleitung zeichnet zur ersten Kundenanfrage ein Angebot. Über den ganzen Ablauf gilt: jede neue Stelle hat eine entschiedene Freigabe eines Menschen; kein Ereignis `approval.approved` hat einen Agenten als Urheber.

## Gültigkeitsgrenzen und Fallstricke

- Nur Firmen mit Szenario (G1). Der Browser-Ablauf läuft in einer Simulationsfirma.
- Die Freigabe des Stellenvorschlags umfasst Personal und Budget; eine Ablehnung verwirft beides. Wer zustimmt, ohne selbst einstellen zu dürfen, bekommt die Einstellung als eigenen Antrag weiter oben (gleiche Regeln wie im Katalog).
- Der Wort-Treffer gilt nur für Stellen, deren Titel das Wort ganz enthält; Bindestrich-Komposita („Marktforschung-Nord“) zählen als Wortgrenze.
- Die Vorlagen geben keine Rechte für Geld; Angebote mit Nachlass bleiben `offer.discount` mit Freigabe.
