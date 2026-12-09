import type { GlossaryEntry, PlaceholderKind } from '@industryfour/core';

/**
 * Test oracle of Task_10 (docs/research/Task_10-platzhalter-verfahren.md,
 * section 9), written before the implementation. The company of the scenario
 * (concept, section 12): Schraubenwerk Lindner GmbH, a screw maker with three
 * machines. Every marked item must not reach the model in plain text; every
 * counter example must pass unchanged. Items marked `expectedLeak` are known
 * gaps of the method (no named entity recognition): they count in the leak rate
 * so that the figure stays honest.
 */

/** Master data of the company: staff, customers, suppliers, articles, sites. */
export const GLOSSARY: GlossaryEntry[] = [
  { id: 'p-lang', kind: 'PERSON', name: 'Petra Lang' },
  { id: 'p-krueger', kind: 'PERSON', name: 'Jonas Krüger' },
  { id: 'p-hoffmann', kind: 'PERSON', name: 'Sabine Hoffmann' },
  { id: 'p-yilmaz', kind: 'PERSON', name: 'Murat Yilmaz' },
  { id: 'c-mueller', kind: 'KUNDE', name: 'Müller Maschinenbau GmbH', aliases: ['Müller'] },
  { id: 'c-weber', kind: 'KUNDE', name: 'Weber Fahrzeugtechnik AG' },
  { id: 'c-kessler', kind: 'KUNDE', name: 'Kessler & Söhne GmbH & Co. KG', aliases: ['Kessler'] },
  { id: 'c-nordwind', kind: 'KUNDE', name: 'Nordwind Anlagenbau GmbH', aliases: ['Nordwind'] },
  {
    id: 's-ostermann',
    kind: 'LIEFERANT',
    name: 'Stahlhandel Ostermann GmbH',
    aliases: ['Ostermann'],
  },
  { id: 's-sieber', kind: 'LIEFERANT', name: 'Drahtwerk Sieber AG', aliases: ['Sieber'] },
  { id: 's-vogt', kind: 'LIEFERANT', name: 'Härterei Vogt e.K.', aliases: ['Härterei Vogt'] },
  { id: 'a-m8', kind: 'ARTIKEL', name: 'SR-M8-40' },
  { id: 'a-m10', kind: 'ARTIKEL', name: 'SR-M10-60' },
  { id: 'a-nut', kind: 'ARTIKEL', name: 'MU-M8-ZN' },
  { id: 'd-0815', kind: 'ARTIKEL', name: 'Z-2026-0815' },
  { id: 'l-talheim', kind: 'ORT', name: 'Werk Talheim', aliases: ['Talheim'] },
  { id: 'l-hn', kind: 'ORT', name: 'Lager Heilbronn-Süd', aliases: ['Heilbronn-Süd'] },
  { id: 'own', kind: 'FIRMA', name: 'Schraubenwerk Lindner GmbH', aliases: ['Lindner'] },
];

export type ItemSource = 'glossary' | 'pattern' | 'rule';

export interface CorpusItem {
  /** Exactly as it stands in the text. */
  text: string;
  kind: PlaceholderKind;
  source: ItemSource;
  /** A known gap: the method is not expected to find it. */
  expectedLeak?: true;
}

export interface CorpusCase {
  id: string;
  lang: 'de' | 'en';
  text: string;
  items: CorpusItem[];
}

const g = (text: string, kind: PlaceholderKind): CorpusItem => ({ text, kind, source: 'glossary' });
const p = (text: string, kind: PlaceholderKind): CorpusItem => ({ text, kind, source: 'pattern' });
const r = (text: string, kind: PlaceholderKind): CorpusItem => ({ text, kind, source: 'rule' });
const gap = (text: string, kind: PlaceholderKind): CorpusItem => ({
  text,
  kind,
  source: 'rule',
  expectedLeak: true,
});

export const CASES: CorpusCase[] = [
  {
    id: 'de-01',
    lang: 'de',
    text: 'Die Müller Maschinenbau GmbH bestellt 20.000 Stück SR-M8-40 zum Stückpreis von 0,12 €.',
    items: [
      g('Müller Maschinenbau GmbH', 'KUNDE'),
      g('SR-M8-40', 'ARTIKEL'),
      p('0,12 €', 'BETRAG'),
    ],
  },
  {
    id: 'de-02',
    lang: 'de',
    text: 'Bitte das Angebot der Fa. Müller bis Freitag an Sabine Hoffmann weiterleiten.',
    items: [g('Müller', 'KUNDE'), g('Sabine Hoffmann', 'PERSON')],
  },
  {
    id: 'de-03',
    lang: 'de',
    text: 'Müllers Reklamation betrifft die Charge vom Werk Talheim.',
    items: [g('Müller', 'KUNDE'), g('Werk Talheim', 'ORT')],
  },
  {
    id: 'de-04',
    lang: 'de',
    text: 'Herr Krüger meldet: Maschine 2 steht, Ersatzteil bei Drahtwerk Sieber AG bestellen.',
    items: [g('Krüger', 'PERSON'), g('Drahtwerk Sieber AG', 'LIEFERANT')],
  },
  {
    id: 'de-05',
    lang: 'de',
    text: 'Kontakt bei Weber Fahrzeugtechnik AG: einkauf@weber-fahrzeugtechnik.de, Tel. 07131 98765-12.',
    items: [
      g('Weber Fahrzeugtechnik AG', 'KUNDE'),
      p('einkauf@weber-fahrzeugtechnik.de', 'EMAIL'),
      p('07131 98765-12', 'TELEFON'),
    ],
  },
  {
    id: 'de-06',
    lang: 'de',
    text: 'Bankverbindung Stahlhandel Ostermann GmbH: IBAN DE89 3704 0044 0532 0130 00, BIC COBADEFFXXX.',
    items: [
      g('Stahlhandel Ostermann GmbH', 'LIEFERANT'),
      p('DE89 3704 0044 0532 0130 00', 'IBAN'),
      p('COBADEFFXXX', 'BIC'),
    ],
  },
  {
    id: 'de-07',
    lang: 'de',
    text: 'Rechnungsbetrag 14.280,00 EUR netto, zahlbar innerhalb von 30 Tagen.',
    items: [p('14.280,00 EUR', 'BETRAG')],
  },
  {
    id: 'de-08',
    lang: 'de',
    text: 'Lieferadresse: Industriestraße 12, 74074 Heilbronn.',
    items: [p('Industriestraße 12', 'ADRESSE'), p('74074 Heilbronn', 'ADRESSE')],
  },
  {
    id: 'de-09',
    lang: 'de',
    text: 'Kundennummer K-10023, Bestellnummer 4500012345, Zeichnungsnummer Z-2026-0815.',
    items: [p('K-10023', 'NUMMER'), p('4500012345', 'NUMMER'), g('Z-2026-0815', 'ARTIKEL')],
  },
  {
    id: 'de-10',
    lang: 'de',
    text: 'Sehr geehrte Frau Dr. Albrecht, anbei unser Angebot über 3.450,00 € für SR-M10-60.',
    items: [r('Albrecht', 'PERSON'), p('3.450,00 €', 'BETRAG'), g('SR-M10-60', 'ARTIKEL')],
  },
  {
    id: 'de-11',
    lang: 'de',
    text: 'Mit freundlichen Grüßen\nKatrin Seidel\nEinkauf',
    items: [r('Katrin Seidel', 'PERSON')],
  },
  {
    id: 'de-12',
    lang: 'de',
    text: 'Die Präzisionsteile Hahn GmbH fragt 5.000 Muttern MU-M8-ZN an.',
    items: [r('Präzisionsteile Hahn GmbH', 'FIRMA'), g('MU-M8-ZN', 'ARTIKEL')],
  },
  {
    id: 'de-13',
    lang: 'de',
    text: 'Kessler & Söhne GmbH & Co. KG möchte den Rahmenvertrag verlängern; Kessler zahlt immer pünktlich.',
    items: [g('Kessler & Söhne GmbH & Co. KG', 'KUNDE'), g('Kessler', 'KUNDE')],
  },
  {
    id: 'de-14',
    lang: 'de',
    text: 'Petra Lang hat den Preis für Nordwind auf 0,098 EUR je Stück gesenkt.',
    items: [g('Petra Lang', 'PERSON'), g('Nordwind', 'KUNDE'), p('0,098 EUR', 'BETRAG')],
  },
  {
    id: 'de-15',
    lang: 'de',
    text: 'Murat Yilmaz besucht morgen die MUELLER MASCHINENBAU GMBH.',
    items: [g('Murat Yilmaz', 'PERSON'), g('MUELLER MASCHINENBAU GMBH', 'KUNDE')],
  },
  {
    id: 'de-16',
    lang: 'de',
    text: 'Härten übernimmt wie immer die Härterei Vogt, Lieferung ins Lager Heilbronn-Süd.',
    items: [g('Härterei Vogt', 'LIEFERANT'), g('Lager Heilbronn-Süd', 'ORT')],
  },
  {
    id: 'de-17',
    lang: 'de',
    text: 'Mobil erreichen Sie mich unter +49 171 2345678 oder per Mail an k.seidel@hahn-praezision.de.',
    items: [p('+49 171 2345678', 'TELEFON'), p('k.seidel@hahn-praezision.de', 'EMAIL')],
  },
  {
    id: 'de-18',
    lang: 'de',
    text: 'Art.-Nr. 7781-204 ist ausverkauft; Ersatz ist Artikelnummer 7781-205.',
    items: [p('7781-204', 'ARTIKEL'), p('7781-205', 'ARTIKEL')],
  },
  {
    id: 'de-19',
    lang: 'de',
    text: 'Ansprechpartner: Thomas Berger, Qualitätssicherung.',
    items: [r('Thomas Berger', 'PERSON')],
  },
  {
    id: 'de-20',
    lang: 'de',
    text: 'Ich habe gestern mit Thomas über die Liefertermine gesprochen.',
    items: [gap('Thomas', 'PERSON')],
  },
  {
    id: 'de-21',
    lang: 'de',
    text: 'Der neue Kunde aus Ludwigsburg will 40.000 Schrauben im Monat.',
    items: [gap('Ludwigsburg', 'ORT')],
  },
  {
    id: 'de-22',
    lang: 'de',
    text: 'Gesamtpreis laut Angebot: 2.317,50 Euro inklusive Verpackung.',
    items: [p('2.317,50 Euro', 'BETRAG')],
  },
  {
    id: 'de-23',
    lang: 'de',
    text: 'Bitte überweisen Sie auf DE02120300000000202051.',
    items: [p('DE02120300000000202051', 'IBAN')],
  },
  {
    id: 'de-24',
    lang: 'de',
    text: 'Telefon (0711) 123 45-0, Fax 0711 12345-99.',
    items: [p('(0711) 123 45-0', 'TELEFON'), p('0711 12345-99', 'TELEFON')],
  },
  {
    id: 'de-25',
    lang: 'de',
    text: 'Weber Fahrzeugtechniks Abrufe sind im November um 15 % gestiegen.',
    items: [g('Weber Fahrzeugtechnik', 'KUNDE')],
  },
  {
    id: 'de-26',
    lang: 'de',
    text: 'Die Ostermann-Lieferung kam zwei Tage zu spät; Frau Hoffmann klärt das.',
    items: [g('Ostermann', 'LIEFERANT'), g('Hoffmann', 'PERSON')],
  },
  {
    id: 'de-27',
    lang: 'de',
    text: 'Firma Brenner liefert die Paletten; Lieferantennummer L-5531.',
    items: [r('Brenner', 'FIRMA'), p('L-5531', 'NUMMER')],
  },
  {
    id: 'de-28',
    lang: 'de',
    text: 'Anschrift: Am Mühlbach 7, D-74348 Lauffen am Neckar.',
    items: [p('Am Mühlbach 7', 'ADRESSE'), p('D-74348 Lauffen', 'ADRESSE')],
  },
  {
    id: 'de-29',
    lang: 'de',
    text: 'Die Stahlpreise bei Sieber steigen ab Januar um 8 Cent je Kilo.',
    items: [g('Sieber', 'LIEFERANT')],
  },
  {
    id: 'de-30',
    lang: 'de',
    text: 'Jonas hat die Wartung an Maschine 3 dokumentiert.',
    items: [g('Jonas', 'PERSON')],
  },
  {
    id: 'de-31',
    lang: 'de',
    text: 'Unsere Steuernummer steht auf der Rechnung, USt-IdNr. DE123456789.',
    items: [p('DE123456789', 'NUMMER')],
  },
  {
    id: 'de-32',
    lang: 'de',
    text: 'Die Mueller Maschinenbau hat 1.200,- € Skonto abgezogen.',
    items: [g('Mueller Maschinenbau', 'KUNDE'), p('1.200,- €', 'BETRAG')],
  },
  {
    id: 'de-33',
    lang: 'de',
    text: 'Angebotsnummer AN-2026-1187 an die Nordwind Anlagenbau GmbH, Wert EUR 48.900.',
    items: [
      p('AN-2026-1187', 'NUMMER'),
      g('Nordwind Anlagenbau GmbH', 'KUNDE'),
      p('EUR 48.900', 'BETRAG'),
    ],
  },
  {
    id: 'de-34',
    lang: 'de',
    text: 'Die Schraubenwerk Lindner GmbH ist nach ISO 9001 zertifiziert.',
    items: [g('Schraubenwerk Lindner GmbH', 'FIRMA')],
  },
  {
    id: 'de-35',
    lang: 'de',
    text: 'Der Einkäufer von Kesler hat schon zweimal angerufen.',
    items: [gap('Kesler', 'KUNDE')],
  },
  {
    id: 'de-36',
    lang: 'de',
    text: 'Die Maschinenbau Müler GmbH hat geschrieben.',
    items: [r('Maschinenbau Müler GmbH', 'FIRMA')],
  },
  {
    id: 'de-37',
    lang: 'de',
    text: 'Grüße an Herrn Kowalski aus der Qualität, Durchwahl 0711 98765-433.',
    items: [r('Kowalski', 'PERSON'), p('0711 98765-433', 'TELEFON')],
  },
  {
    id: 'de-38',
    lang: 'de',
    text: 'Der Preis liegt bei zwölftausend Euro.',
    items: [gap('zwölftausend Euro', 'BETRAG')],
  },
  {
    id: 'en-01',
    lang: 'en',
    text: 'Weber Fahrzeugtechnik AG ordered 15,000 pcs of SR-M8-40 at a unit price of EUR 0.11.',
    items: [
      g('Weber Fahrzeugtechnik AG', 'KUNDE'),
      g('SR-M8-40', 'ARTIKEL'),
      p('EUR 0.11', 'BETRAG'),
    ],
  },
  {
    id: 'en-02',
    lang: 'en',
    text: 'Dear Mr Thompson, please find attached our quote for $12,450.00.',
    items: [r('Thompson', 'PERSON'), p('$12,450.00', 'BETRAG')],
  },
  {
    id: 'en-03',
    lang: 'en',
    text: 'Please call Jonas Krüger on +49 7131 555-210 about the delay at Werk Talheim.',
    items: [
      g('Jonas Krüger', 'PERSON'),
      p('+49 7131 555-210', 'TELEFON'),
      g('Werk Talheim', 'ORT'),
    ],
  },
  {
    id: 'en-04',
    lang: 'en',
    text: 'Best regards\nEmily Carter\nPurchasing, Brightline Components Ltd.',
    items: [r('Emily Carter', 'PERSON'), r('Brightline Components Ltd.', 'FIRMA')],
  },
  {
    id: 'en-05',
    lang: 'en',
    text: 'Invoice no. INV-88231 for Kessler, total 9,870.40 EUR, IBAN AT61 1904 3002 3457 3201.',
    items: [
      p('INV-88231', 'NUMMER'),
      g('Kessler', 'KUNDE'),
      p('9,870.40 EUR', 'BETRAG'),
      p('AT61 1904 3002 3457 3201', 'IBAN'),
    ],
  },
  {
    id: 'en-06',
    lang: 'en',
    text: 'Drawing no. Z-2026-0815 was sent to Ostermann by s.hoffmann@lindner-schrauben.de.',
    items: [
      g('Z-2026-0815', 'ARTIKEL'),
      g('Ostermann', 'LIEFERANT'),
      p('s.hoffmann@lindner-schrauben.de', 'EMAIL'),
    ],
  },
  {
    id: 'en-07',
    lang: 'en',
    text: 'Contact: Daniel Novak, Fasteners Direct Inc., 221 Baker Street.',
    items: [
      r('Daniel Novak', 'PERSON'),
      r('Fasteners Direct Inc.', 'FIRMA'),
      gap('221 Baker Street', 'ADRESSE'),
    ],
  },
  {
    id: 'en-08',
    lang: 'en',
    text: "Müller's new order is due on Monday; customer no. 10023.",
    items: [g('Müller', 'KUNDE'), p('10023', 'NUMMER')],
  },
  {
    id: 'en-09',
    lang: 'en',
    text: 'I spoke to Sarah yesterday; she will check the price.',
    items: [gap('Sarah', 'PERSON')],
  },
  {
    id: 'en-10',
    lang: 'en',
    text: 'Sabine Hoffmann approved the purchase of GBP 3,200 from Drahtwerk Sieber AG.',
    items: [
      g('Sabine Hoffmann', 'PERSON'),
      p('GBP 3,200', 'BETRAG'),
      g('Drahtwerk Sieber AG', 'LIEFERANT'),
    ],
  },
];

/** Texts without anything to protect: they must reach the model unchanged. */
export const COUNTER_EXAMPLES: { id: string; lang: 'de' | 'en'; text: string }[] = [
  {
    id: 'cx-01',
    lang: 'de',
    text: 'Bitte 500 Stück Sechskantschrauben M8x40 nach DIN 933, Festigkeitsklasse 8.8, verzinkt.',
  },
  { id: 'cx-02', lang: 'de', text: 'Maschine 2 steht seit 14:30 Uhr still, Anzugsmoment 25 Nm.' },
  { id: 'cx-03', lang: 'de', text: 'Das ISO-9001-Audit ist am 12.03.2027 geplant.' },
  { id: 'cx-04', lang: 'de', text: 'Lieferzeit 3 Wochen, Mindestmenge 10000 Schrauben.' },
  { id: 'cx-05', lang: 'de', text: 'Toleranz ±0,05 mm, Gewinde M10x1,25.' },
  { id: 'cx-06', lang: 'de', text: 'Der Kunde wünscht eine schnellere Lieferung.' },
  { id: 'cx-07', lang: 'de', text: 'Bitte prüfen Sie den Lagerbestand bis Freitag.' },
  { id: 'cx-08', lang: 'de', text: 'Version 2.4.1 der Steuerung ist installiert.' },
  { id: 'cx-09', lang: 'de', text: 'Ausschussquote 2,3 % in KW 12.' },
  { id: 'cx-10', lang: 'de', text: 'Temperatur 850 °C im Härteofen, Haltezeit 45 min.' },
  { id: 'cx-11', lang: 'de', text: 'Wir brauchen 3 neue Paletten für Halle B.' },
  { id: 'cx-12', lang: 'de', text: 'Die Schicht beginnt um 06:00 Uhr.' },
  { id: 'cx-13', lang: 'de', text: 'Bestand: 12.500 Stück, Meldebestand 5.000 Stück.' },
  { id: 'cx-14', lang: 'de', text: 'Prüfmaß 7,95 mm statt 8,00 mm.' },
  {
    id: 'cx-15',
    lang: 'de',
    text: 'Sehr geehrte Damen und Herren,\nbitte bestätigen Sie den Liefertermin.',
  },
  { id: 'cx-16', lang: 'de', text: 'Mit freundlichen Grüßen\nIhr Einkauf' },
  { id: 'cx-17', lang: 'de', text: 'Charge 2026-48 ist freigegeben, Losgröße 25000.' },
  {
    id: 'cx-18',
    lang: 'de',
    text: 'Der Auftrag hat Priorität 1, die Rüstzeit beträgt 2,5 Stunden.',
  },
  { id: 'cx-19', lang: 'de', text: 'Im Werk laufen drei Maschinen im Zweischichtbetrieb.' },
  { id: 'cx-20', lang: 'de', text: 'Wir liefern 20000 Muttern und 15000 Unterlegscheiben.' },
  { id: 'cx-21', lang: 'en', text: 'Please ship 2,000 pcs of M6 nuts by Monday.' },
  { id: 'cx-22', lang: 'en', text: 'Torque setting 40 Nm, cycle time 12 s.' },
  { id: 'cx-23', lang: 'en', text: 'The meeting is in room 3.14 at 10:00.' },
  { id: 'cx-24', lang: 'en', text: 'Order quantity: 5,000 pieces, delivery week 49.' },
  { id: 'cx-25', lang: 'en', text: 'Use grade 10.9 bolts for the flange, see ISO 4017.' },
  { id: 'cx-26', lang: 'en', text: 'Dear Sir or Madam,\nplease confirm the delivery date.' },
  { id: 'cx-27', lang: 'en', text: 'Scrap rate dropped to 1.8 % after the tool change.' },
  { id: 'cx-28', lang: 'en', text: 'Kind regards\nThe Purchasing Team' },
];
