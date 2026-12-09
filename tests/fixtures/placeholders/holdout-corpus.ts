import type { CorpusCase } from './corpus.ts';

/**
 * Held-out corpus of Task_10, written independently of the detection code
 * (only corpus.ts and the list of kinds were known). Same company as corpus.ts:
 * Schraubenwerk Lindner GmbH. No item carries `expectedLeak`: the measured
 * leak rate on this corpus is the honest estimate of the method.
 */
export const HOLDOUT_CASES: CorpusCase[] = [
  {
    id: 'ho-de-01',
    lang: 'de',
    text: 'hab grad mit petra gesprochen, nordwind will nochmal 30k von den sr-m8-40 aber nur wenn wir auf 0,10 runtergehen',
    items: [
      { text: 'petra', kind: 'PERSON', source: 'glossary' },
      { text: 'nordwind', kind: 'KUNDE', source: 'glossary' },
      { text: 'sr-m8-40', kind: 'ARTIKEL', source: 'glossary' },
      { text: '0,10', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-02',
    lang: 'de',
    text: 'Von: Bernd Albers <b.albers@albers-antriebe.de>\nGesendet: Dienstag, 3. November 2026 09:14\nAn: Vertrieb Lindner\nBetreff: AW: Anfrage Gewindestifte\n\nHallo Herr Yilmaz,\nwir benötigen kurzfristig 8.000 Stk. Können Sie bis KW 47 liefern?\n\nGruß\nBernd Albers\nAlbers Antriebstechnik GmbH\nTel. 07062 9184-0',
    items: [
      { text: 'Bernd Albers', kind: 'PERSON', source: 'rule' },
      { text: 'b.albers@albers-antriebe.de', kind: 'EMAIL', source: 'pattern' },
      { text: 'Lindner', kind: 'FIRMA', source: 'glossary' },
      { text: 'Yilmaz', kind: 'PERSON', source: 'glossary' },
      { text: 'Albers Antriebstechnik GmbH', kind: 'FIRMA', source: 'rule' },
      { text: '07062 9184-0', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-03',
    lang: 'de',
    text: 'Wartungsprotokoll Maschine 1, 14.10.2026: Spindellager getauscht, Ersatzteil von Kugellager Brandt KG, Kosten 1.840 € netto. Durchgeführt: M. Yilmaz / abgenommen J. Krüger',
    items: [
      { text: 'Kugellager Brandt KG', kind: 'FIRMA', source: 'rule' },
      { text: '1.840 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'M. Yilmaz', kind: 'PERSON', source: 'glossary' },
      { text: 'J. Krüger', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-04',
    lang: 'de',
    text: 'Auftrag 26-0412 für Weber: 50.000x SR-M10-60, Preis EUR 0,185/Stk, Liefertermin 20.01.2027, Anlieferung Tor 3, Hafenstraße 41, 68159 Mannheim',
    items: [
      { text: '26-0412', kind: 'NUMMER', source: 'pattern' },
      { text: 'Weber', kind: 'KUNDE', source: 'glossary' },
      { text: 'SR-M10-60', kind: 'ARTIKEL', source: 'glossary' },
      { text: 'EUR 0,185', kind: 'BETRAG', source: 'pattern' },
      { text: 'Hafenstraße 41', kind: 'ADRESSE', source: 'pattern' },
      { text: '68159 Mannheim', kind: 'ADRESSE', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-05',
    lang: 'de',
    text: 'kann jemand sabine sagen dass der vogt die charge erst montag zurückschickt',
    items: [
      { text: 'sabine', kind: 'PERSON', source: 'glossary' },
      { text: 'vogt', kind: 'LIEFERANT', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-06',
    lang: 'de',
    text: 'Sehr geehrte Frau Hoffmann,\nbeigefügt erhalten Sie unsere Preisliste 2027. Der Walzdraht 20MnB4 kostet ab 01.01. 1.020,00 €/t statt bisher 965,00 €/t.\n\nMit freundlichen Grüßen\ni. A. Claudia Rehm\nDrahtwerk Sieber AG · Vertrieb Innendienst\nclaudia.rehm@drahtwerk-sieber.de',
    items: [
      { text: 'Hoffmann', kind: 'PERSON', source: 'glossary' },
      { text: '1.020,00 €', kind: 'BETRAG', source: 'pattern' },
      { text: '965,00 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'Claudia Rehm', kind: 'PERSON', source: 'rule' },
      { text: 'Drahtwerk Sieber AG', kind: 'LIEFERANT', source: 'glossary' },
      { text: 'claudia.rehm@drahtwerk-sieber.de', kind: 'EMAIL', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-07',
    lang: 'de',
    text: 'Rechnung Nr. RE-2026-03381\nKunde: Kessler & Söhne\n\nPos  Artikel    Menge    EP      GP\n1    MU-M8-ZN   10.000   0,031   310,00\n\nGesamt brutto 368,90 EUR',
    items: [
      { text: 'RE-2026-03381', kind: 'NUMMER', source: 'pattern' },
      { text: 'Kessler & Söhne', kind: 'KUNDE', source: 'glossary' },
      { text: 'MU-M8-ZN', kind: 'ARTIKEL', source: 'glossary' },
      { text: '0,031', kind: 'BETRAG', source: 'pattern' },
      { text: '310,00', kind: 'BETRAG', source: 'pattern' },
      { text: '368,90 EUR', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-08',
    lang: 'de',
    text: 'jonas bist du noch im werk? die 2 hat wieder öldruck fehler, hab dem service von Hartwig Maschinenservice schon geschrieben, die nummer ist 0171/4432190',
    items: [
      { text: 'jonas', kind: 'PERSON', source: 'glossary' },
      { text: 'Hartwig Maschinenservice', kind: 'FIRMA', source: 'rule' },
      { text: '0171/4432190', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-09',
    lang: 'de',
    text: 'Lieferantenstamm geändert: Stahlhandel Ostermann, neue Bankverbindung IBAN DE44500105175407324931 BIC INGDDEFFXXX – bitte vor der ersten Zahlung telefonisch mit Herrn Pohl aus der Buchhaltung dort bestätigen!',
    items: [
      { text: 'Stahlhandel Ostermann', kind: 'LIEFERANT', source: 'glossary' },
      { text: 'DE44500105175407324931', kind: 'IBAN', source: 'pattern' },
      { text: 'INGDDEFFXXX', kind: 'BIC', source: 'pattern' },
      { text: 'Pohl', kind: 'PERSON', source: 'rule' },
    ],
  },
  {
    id: 'ho-de-10',
    lang: 'de',
    text: 'Notiz Telefonat 11.11.: Frau Brückner (Einkauf Nordwind Anlagenbau) beschwert sich über Gratbildung an Z-2026-0815. Rückruf erbeten unter 040 / 87 66 54-23.',
    items: [
      { text: 'Brückner', kind: 'PERSON', source: 'rule' },
      { text: 'Nordwind Anlagenbau', kind: 'KUNDE', source: 'glossary' },
      { text: 'Z-2026-0815', kind: 'ARTIKEL', source: 'glossary' },
      { text: '040 / 87 66 54-23', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-11',
    lang: 'de',
    text: 'Hi Murat, kannst du morgen die Frühschicht in Talheim übernehmen? Tobias ist krank.',
    items: [
      { text: 'Murat', kind: 'PERSON', source: 'glossary' },
      { text: 'Talheim', kind: 'ORT', source: 'glossary' },
      { text: 'Tobias', kind: 'PERSON', source: 'rule' },
    ],
  },
  {
    id: 'ho-de-12',
    lang: 'de',
    text: 'Angebot an Firma Gerlach Fördertechnik, Zeichnungsnr. GF-4471-B, Stückpreis 2,35 EUR bei 2.000 Stk., Werkzeugkosten einmalig 4.800,- EUR.',
    items: [
      { text: 'Gerlach Fördertechnik', kind: 'FIRMA', source: 'rule' },
      { text: 'GF-4471-B', kind: 'ARTIKEL', source: 'pattern' },
      { text: '2,35 EUR', kind: 'BETRAG', source: 'pattern' },
      { text: '4.800,- EUR', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-13',
    lang: 'de',
    text: 'Reklamation R-26-118: Kunde Müller Maschinenbau meldet 3 % Ausschuss bei Charge 2026-41, Gutschrift von 620 € gefordert. Bearbeiter: Krüger',
    items: [
      { text: 'R-26-118', kind: 'NUMMER', source: 'pattern' },
      { text: 'Müller Maschinenbau', kind: 'KUNDE', source: 'glossary' },
      { text: '620 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'Krüger', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-14',
    lang: 'de',
    text: 'Freundliche Grüße\n\nStefanie Wendt\nTeamleitung Disposition\nWendt & Partner Logistik GmbH\nGewerbepark Nord 7 | 75015 Bretten\nFon +49 (0) 7252 95 33-17',
    items: [
      { text: 'Stefanie Wendt', kind: 'PERSON', source: 'rule' },
      { text: 'Wendt & Partner Logistik GmbH', kind: 'FIRMA', source: 'rule' },
      { text: 'Gewerbepark Nord 7', kind: 'ADRESSE', source: 'pattern' },
      { text: '75015 Bretten', kind: 'ADRESSE', source: 'pattern' },
      { text: '+49 (0) 7252 95 33-17', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-15',
    lang: 'de',
    text: 'Laut Petra haben wir die letzte Ostermann-Rechnung zu spät bezahlt, das Skonto von 2 % ist weg, das sind knapp 900 Euro.',
    items: [
      { text: 'Petra', kind: 'PERSON', source: 'glossary' },
      { text: 'Ostermann', kind: 'LIEFERANT', source: 'glossary' },
      { text: '900 Euro', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-16',
    lang: 'de',
    text: 'Versand an Weber Fahrzeugtechnik, Werk 2, z. Hd. Herrn Dipl.-Ing. Kaya, Lieferschein LS-0093321, 14 Gitterboxen.',
    items: [
      { text: 'Weber Fahrzeugtechnik', kind: 'KUNDE', source: 'glossary' },
      { text: 'Kaya', kind: 'PERSON', source: 'rule' },
      { text: 'LS-0093321', kind: 'NUMMER', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-17',
    lang: 'de',
    text: 'Kurz zur Info: die Rechnung der Härterei Vogt über 3.912,40 € ist doppelt gebucht worden. Bitte stornieren, Beleg 5100288734.',
    items: [
      { text: 'Härterei Vogt', kind: 'LIEFERANT', source: 'glossary' },
      { text: '3.912,40 €', kind: 'BETRAG', source: 'pattern' },
      { text: '5100288734', kind: 'NUMMER', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-18',
    lang: 'de',
    text: 'neuer interessent aus der schweiz: Bühler Präzisionsmechanik AG, 8404 Winterthur, will muster M8 in A4. ansprechpartner hr. Zürcher, +41 52 224 18 90',
    items: [
      { text: 'Bühler Präzisionsmechanik AG', kind: 'FIRMA', source: 'rule' },
      { text: '8404 Winterthur', kind: 'ADRESSE', source: 'pattern' },
      { text: 'Zürcher', kind: 'PERSON', source: 'rule' },
      { text: '+41 52 224 18 90', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-19',
    lang: 'de',
    text: 'Hallo Frau Lang, anbei die Auswertung: Kessler hat 2026 für 184.300 € bestellt, Müller für 251k€.',
    items: [
      { text: 'Lang', kind: 'PERSON', source: 'glossary' },
      { text: 'Kessler', kind: 'KUNDE', source: 'glossary' },
      { text: '184.300 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'Müller', kind: 'KUNDE', source: 'glossary' },
      { text: '251k€', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-20',
    lang: 'de',
    text: 'Lager HN-Süd meldet: Palettenplätze knapp, 12 Paletten SR M8 40 müssen nach Talheim zurück.',
    items: [
      { text: 'HN-Süd', kind: 'ORT', source: 'glossary' },
      { text: 'SR M8 40', kind: 'ARTIKEL', source: 'glossary' },
      { text: 'Talheim', kind: 'ORT', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-21',
    lang: 'de',
    text: 'Bitte die Bestellung 4500098812 bei der Sieber stornieren, wir beziehen den Draht ab Q2 von der Rheinstahl Draht GmbH aus Duisburg.',
    items: [
      { text: '4500098812', kind: 'NUMMER', source: 'pattern' },
      { text: 'Sieber', kind: 'LIEFERANT', source: 'glossary' },
      { text: 'Rheinstahl Draht GmbH', kind: 'FIRMA', source: 'rule' },
      { text: 'Duisburg', kind: 'ORT', source: 'rule' },
    ],
  },
  {
    id: 'ho-de-22',
    lang: 'de',
    text: 'Guten Tag,\nwir haben Ihnen heute 2.450,00 Euro auf das Konto DE75 5121 0800 1245 1261 99 überwiesen (Ausgleich Ihrer Rechnung 2026-1177).\nGruß, Buchhaltung Kessler',
    items: [
      { text: '2.450,00 Euro', kind: 'BETRAG', source: 'pattern' },
      { text: 'DE75 5121 0800 1245 1261 99', kind: 'IBAN', source: 'pattern' },
      { text: '2026-1177', kind: 'NUMMER', source: 'pattern' },
      { text: 'Kessler', kind: 'KUNDE', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-23',
    lang: 'de',
    text: 'Schichtübergabe Spät→Nacht: Masch. 3 läuft SR-M10-60, Werkzeugwechsel um 23 Uhr durch Andrzej. Rückfragen an Schichtleiter Yilmaz.',
    items: [
      { text: 'SR-M10-60', kind: 'ARTIKEL', source: 'glossary' },
      { text: 'Andrzej', kind: 'PERSON', source: 'rule' },
      { text: 'Yilmaz', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-24',
    lang: 'de',
    text: 'Vertraulich: Gehaltserhöhung für Jonas Krueger auf 4.150 € brutto ab 01.03. genehmigt. gez. Hoffmann',
    items: [
      { text: 'Jonas Krueger', kind: 'PERSON', source: 'glossary' },
      { text: '4.150 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'Hoffmann', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-de-25',
    lang: 'de',
    text: 'Termin bei Weber in Wolfsburg: Besuch Lindner am Do 10 Uhr, Treffpunkt Pforte, Berliner Ring 2.',
    items: [
      { text: 'Weber', kind: 'KUNDE', source: 'glossary' },
      { text: 'Wolfsburg', kind: 'ORT', source: 'rule' },
      { text: 'Lindner', kind: 'FIRMA', source: 'glossary' },
      { text: 'Berliner Ring 2', kind: 'ADRESSE', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-26',
    lang: 'de',
    text: 'Preisanfrage Unterlegscheiben: Fa. Kranz bietet 18,90 €/1000 Stk an, Fa. Schober 21,40 €/1000. Nehmen wir Kranz.',
    items: [
      { text: 'Kranz', kind: 'FIRMA', source: 'rule' },
      { text: '18,90 €', kind: 'BETRAG', source: 'pattern' },
      { text: 'Schober', kind: 'FIRMA', source: 'rule' },
      { text: '21,40 €', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-de-27',
    lang: 'de',
    text: 'Murats Handy: 0176-55 23 81 07, falls die Anlage nachts wieder ausfällt.',
    items: [
      { text: 'Murats', kind: 'PERSON', source: 'glossary' },
      { text: '0176-55 23 81 07', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-01',
    lang: 'en',
    text: 'INVOICE #US-40177\nBill to: Kessler & Soehne GmbH & Co. KG\nShip to: 1450 Industrial Pkwy, Greenville, SC 29607\n\n20,000 pcs SR-M8-40\nTotal due: USD 2,840.00',
    items: [
      { text: 'US-40177', kind: 'NUMMER', source: 'pattern' },
      { text: 'Kessler & Soehne GmbH & Co. KG', kind: 'KUNDE', source: 'glossary' },
      { text: '1450 Industrial Pkwy', kind: 'ADRESSE', source: 'pattern' },
      { text: 'Greenville, SC 29607', kind: 'ADRESSE', source: 'pattern' },
      { text: 'SR-M8-40', kind: 'ARTIKEL', source: 'glossary' },
      { text: 'USD 2,840.00', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-02',
    lang: 'en',
    text: "Hi Sabine, quick heads-up: Weber's buyer (Mr. Lukas Brandt) wants to renegotiate the SR-M10-60 price down to €0.17. Can we talk tomorrow? – Petra",
    items: [
      { text: 'Sabine', kind: 'PERSON', source: 'glossary' },
      { text: 'Weber', kind: 'KUNDE', source: 'glossary' },
      { text: 'Lukas Brandt', kind: 'PERSON', source: 'rule' },
      { text: 'SR-M10-60', kind: 'ARTIKEL', source: 'glossary' },
      { text: '€0.17', kind: 'BETRAG', source: 'pattern' },
      { text: 'Petra', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-en-03',
    lang: 'en',
    text: 'Dear Mr Kruger,\nwe regret to inform you that the shipment of wire rod (PO 4500101233) will be delayed by two weeks due to a furnace outage at our Třinec mill.\nKind regards\nTomasz Dvořák\nKovohuť Ostrava a.s.\n+420 596 112 340',
    items: [
      { text: 'Kruger', kind: 'PERSON', source: 'glossary' },
      { text: '4500101233', kind: 'NUMMER', source: 'pattern' },
      { text: 'Třinec', kind: 'ORT', source: 'rule' },
      { text: 'Tomasz Dvořák', kind: 'PERSON', source: 'rule' },
      { text: 'Kovohuť Ostrava a.s.', kind: 'FIRMA', source: 'rule' },
      { text: '+420 596 112 340', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-04',
    lang: 'en',
    text: 'Murat, the hardening at Vogt cost us 2.300 EUR more than quoted. Please check with them before we pay.',
    items: [
      { text: 'Murat', kind: 'PERSON', source: 'glossary' },
      { text: 'Vogt', kind: 'LIEFERANT', source: 'glossary' },
      { text: '2.300 EUR', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-05',
    lang: 'en',
    text: 'Please remit payment to:\nBeneficiary: Schraubenwerk Lindner GmbH\nIBAN: DE12 6205 0000 0012 3456 78\nSWIFT/BIC: HEISDE66XXX\nReference: Invoice 2026-0981',
    items: [
      { text: 'Schraubenwerk Lindner GmbH', kind: 'FIRMA', source: 'glossary' },
      { text: 'DE12 6205 0000 0012 3456 78', kind: 'IBAN', source: 'pattern' },
      { text: 'HEISDE66XXX', kind: 'BIC', source: 'pattern' },
      { text: '2026-0981', kind: 'NUMMER', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-06',
    lang: 'en',
    text: 'Meeting notes 2 Dec: Nordwind (Anja Petersen, Jens Holm) confirmed an annual volume of 1.2m pcs, target price 9.8 ct/pc. Next call with Jonas on Friday.',
    items: [
      { text: 'Nordwind', kind: 'KUNDE', source: 'glossary' },
      { text: 'Anja Petersen', kind: 'PERSON', source: 'rule' },
      { text: 'Jens Holm', kind: 'PERSON', source: 'rule' },
      { text: '9.8 ct', kind: 'BETRAG', source: 'pattern' },
      { text: 'Jonas', kind: 'PERSON', source: 'glossary' },
    ],
  },
  {
    id: 'ho-en-07',
    lang: 'en',
    text: 'From: procurement@hollis-engineering.co.uk\nSent: 25 November 2026 16:02\nTo: sales@lindner-schrauben.de\nSubject: RFQ 7731 – M10 hex bolts\n\nCould you quote 12k pcs to our Sheffield site? Our target is £0.21 each.\n\nThanks,\nGareth Owens\nHollis Engineering Ltd',
    items: [
      { text: 'procurement@hollis-engineering.co.uk', kind: 'EMAIL', source: 'pattern' },
      { text: 'sales@lindner-schrauben.de', kind: 'EMAIL', source: 'pattern' },
      { text: '7731', kind: 'NUMMER', source: 'pattern' },
      { text: 'Sheffield', kind: 'ORT', source: 'rule' },
      { text: '£0.21', kind: 'BETRAG', source: 'pattern' },
      { text: 'Gareth Owens', kind: 'PERSON', source: 'rule' },
      { text: 'Hollis Engineering Ltd', kind: 'FIRMA', source: 'rule' },
    ],
  },
  {
    id: 'ho-en-08',
    lang: 'en',
    text: 'pls ask jonas if the drawing z-2026-0815 rev C went to mueller already',
    items: [
      { text: 'jonas', kind: 'PERSON', source: 'glossary' },
      { text: 'z-2026-0815', kind: 'ARTIKEL', source: 'glossary' },
      { text: 'mueller', kind: 'KUNDE', source: 'glossary' },
    ],
  },
  {
    id: 'ho-en-09',
    lang: 'en',
    text: 'Customer no. 10458, part no. LX-220-17, qty 4,000, unit price 0.27 EUR, total 1,080.00 EUR.',
    items: [
      { text: '10458', kind: 'NUMMER', source: 'pattern' },
      { text: 'LX-220-17', kind: 'ARTIKEL', source: 'pattern' },
      { text: '0.27 EUR', kind: 'BETRAG', source: 'pattern' },
      { text: '1,080.00 EUR', kind: 'BETRAG', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-10',
    lang: 'en',
    text: 'Our new distributor in Poland is Śruby Nowak Sp. z o.o. in Poznań; contact Marta Nowak, m.nowak@sruby-nowak.pl, tel. +48 61 852 44 90.',
    items: [
      { text: 'Śruby Nowak Sp. z o.o.', kind: 'FIRMA', source: 'rule' },
      { text: 'Poznań', kind: 'ORT', source: 'rule' },
      { text: 'Marta Nowak', kind: 'PERSON', source: 'rule' },
      { text: 'm.nowak@sruby-nowak.pl', kind: 'EMAIL', source: 'pattern' },
      { text: '+48 61 852 44 90', kind: 'TELEFON', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-11',
    lang: 'en',
    text: 'Shipping address: Lindner Fasteners, c/o Talheim plant, Gewerbestraße 18, 74388 Talheim, Germany',
    items: [
      { text: 'Lindner', kind: 'FIRMA', source: 'glossary' },
      { text: 'Talheim', kind: 'ORT', source: 'glossary' },
      { text: 'Gewerbestraße 18', kind: 'ADRESSE', source: 'pattern' },
      { text: '74388 Talheim', kind: 'ADRESSE', source: 'pattern' },
    ],
  },
  {
    id: 'ho-en-12',
    lang: 'en',
    text: 'Petra approved a one-off discount of 1,500 euros for Kessler because of the late delivery.',
    items: [
      { text: 'Petra', kind: 'PERSON', source: 'glossary' },
      { text: '1,500 euros', kind: 'BETRAG', source: 'pattern' },
      { text: 'Kessler', kind: 'KUNDE', source: 'glossary' },
    ],
  },
  {
    id: 'ho-en-13',
    lang: 'en',
    text: 'Maintenance ticket: hydraulic pump on press 2 replaced by a Rexford Hydraulics service tech (Kevin Moore). Labour 6 h, parts EUR 2,140.',
    items: [
      { text: 'Rexford Hydraulics', kind: 'FIRMA', source: 'rule' },
      { text: 'Kevin Moore', kind: 'PERSON', source: 'rule' },
      { text: 'EUR 2,140', kind: 'BETRAG', source: 'pattern' },
    ],
  },
];

/** Held-out texts without anything to protect: they must pass unchanged. */
export const HOLDOUT_COUNTER_EXAMPLES: { id: string; lang: 'de' | 'en'; text: string }[] = [
  {
    id: 'ho-cx-01',
    lang: 'de',
    text: 'Hallo zusammen,\nab Montag gilt der neue Schichtplan: Früh 06:00–14:00, Spät 14:00–22:00, Nacht 22:00–06:00.',
  },
  {
    id: 'ho-cx-02',
    lang: 'de',
    text: 'Zylinderschrauben DIN EN ISO 4762 M12x50, 12.9, schwarz brüniert – Bestand reicht noch für 3 Wochen.',
  },
  {
    id: 'ho-cx-03',
    lang: 'de',
    text: 'Härtetemperatur 860 °C, Anlassen bei 420 °C für 90 Minuten, Zielhärte 32–39 HRC.',
  },
  {
    id: 'ho-cx-04',
    lang: 'de',
    text: 'Messprotokoll: Kopfhöhe 5,3 mm (Soll 5,3 ±0,1), Schaftdurchmesser 7,96 mm, Gewinde 6g i. O.',
  },
  {
    id: 'ho-cx-05',
    lang: 'de',
    text: 'Die Wartung an Maschine 2 ist für Mittwoch, den 16. Dezember, ab 07:30 Uhr geplant.',
  },
  {
    id: 'ho-cx-06',
    lang: 'de',
    text: 'OEE im November: 78,4 % (Oktober 74,1 %), Verfügbarkeit 91 %, Leistung 88 %, Qualität 97,5 %.',
  },
  {
    id: 'ho-cx-07',
    lang: 'de',
    text: 'Sehr geehrte Damen und Herren,\nvielen Dank für Ihre Anfrage. Wir melden uns bis Ende der Woche.\nMit freundlichen Grüßen\nIhr Vertriebsteam',
  },
  {
    id: 'ho-cx-08',
    lang: 'de',
    text: 'Bitte 4 Gitterboxen und 2 Europaletten für den Versand am Donnerstag bereitstellen.',
  },
  {
    id: 'ho-cx-09',
    lang: 'de',
    text: 'Gewindewalzmaschine läuft mit 120 Hüben/min, Taktzeit 0,5 s, Werkzeugstandzeit ca. 250.000 Teile.',
  },
  {
    id: 'ho-cx-10',
    lang: 'de',
    text: 'Inventur am 31.12.2026 von 08:00 bis 16:00 Uhr, Halle A und Halle B, Wareneingang geschlossen.',
  },
  {
    id: 'ho-cx-11',
    lang: 'de',
    text: 'Neue Prüfanweisung gilt ab KW 51: Stichprobe 5 Teile je Stunde, Sichtprüfung auf Risse.',
  },
  {
    id: 'ho-cx-12',
    lang: 'de',
    text: 'Schutzbrille und Gehörschutz sind in Halle C ab sofort Pflicht.',
  },
  { id: 'ho-cx-13', lang: 'de', text: 'Drahtverbrauch Januar: 42 t, Februar: 38,5 t, März: 45 t.' },
  {
    id: 'ho-cx-14',
    lang: 'de',
    text: 'Muttern ISO 4032 M8, Festigkeitsklasse 8, galvanisch verzinkt, Schichtdicke 8 µm.',
  },
  {
    id: 'ho-cx-15',
    lang: 'de',
    text: 'Kommt jemand morgen früher? Die Kaffeemaschine in der Werkstatt ist kaputt.',
  },
  {
    id: 'ho-cx-16',
    lang: 'de',
    text: 'Ausschuss heute Frühschicht 1,2 %, Spätschicht 0,8 %, Grund: Gratbildung am Kopf.',
  },
  {
    id: 'ho-cx-17',
    lang: 'de',
    text: 'Das Druckluftnetz wird am Samstag von 10 bis 14 Uhr abgeschaltet.',
  },
  {
    id: 'ho-cx-18',
    lang: 'de',
    text: 'Prüfmittel Bügelmessschraube 0–25 mm, Kalibrierung fällig im Februar 2027.',
  },
  { id: 'ho-cx-19', lang: 'de', text: 'Viele Grüße\nEure Instandhaltung' },
  {
    id: 'ho-cx-20',
    lang: 'en',
    text: 'Hi all,\nthe night shift will run press 1 and press 3 only; press 2 is down for maintenance until Tuesday.',
  },
  {
    id: 'ho-cx-21',
    lang: 'en',
    text: 'Torque spec for M12 class 10.9: 115 Nm ± 5 %, lubricated threads.',
  },
  {
    id: 'ho-cx-22',
    lang: 'en',
    text: 'Dear Sir or Madam,\nthank you for your inquiry. We will get back to you within 2 working days.\nBest regards\nCustomer Service',
  },
  {
    id: 'ho-cx-23',
    lang: 'en',
    text: 'Lead time is 6–8 weeks after drawing approval; minimum order quantity 5,000 pcs.',
  },
  { id: 'ho-cx-24', lang: 'en', text: 'Salt spray test per ISO 9227: no red rust after 480 h.' },
  {
    id: 'ho-cx-25',
    lang: 'en',
    text: 'Stock count on Friday at 2 pm, please clear aisle 4 and aisle 5.',
  },
  {
    id: 'ho-cx-26',
    lang: 'en',
    text: 'Hardness check: 34 HRC average, min 32, max 37, sample size 10.',
  },
];
