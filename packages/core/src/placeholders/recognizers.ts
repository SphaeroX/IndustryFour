import { fold } from './fold.ts';
import type { Detection, PlaceholderKind } from './kinds.ts';

/**
 * Patterns and simple rules (Task_10, research sections 3.2 and 3.3). Each
 * recognizer finds one kind of item in the original text. They work on their
 * own; overlaps are resolved by the detector.
 */
export type Recognizer = (text: string) => Detection[];

const pattern = (
  start: number,
  end: number,
  kind: PlaceholderKind,
  key: string,
  text: string,
): Detection => ({ start, end, kind, key, value: text.slice(start, end), source: 'pattern' });

const rule = (start: number, end: number, kind: PlaceholderKind, text: string): Detection => ({
  start,
  end,
  kind,
  key: `${kind}:${fold(text.slice(start, end))}`,
  value: text.slice(start, end),
  source: 'rule',
});

// ---------------------------------------------------------------- e-mail

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;

export const emailRecognizer: Recognizer = (text) =>
  [...text.matchAll(EMAIL)].map((match) =>
    pattern(
      match.index,
      match.index + match[0].length,
      'EMAIL',
      `EMAIL:${match[0].toLowerCase()}`,
      text,
    ),
  );

/** Names hidden in e-mail addresses (`s.hoffmann@…`) are searched elsewhere in the text. */
export const emailNameRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const match of text.matchAll(EMAIL)) {
    const local = match[0].split('@')[0]!;
    const parts = local.split(/[._-]/).filter((part) => /^\p{L}+$/u.test(part));
    if (parts.length < 2) continue;
    const last = parts.at(-1)!;
    if (last.length < 4 || isStopWord(last)) continue;
    const name = last[0]!.toUpperCase() + last.slice(1).toLowerCase();
    const word = new RegExp(`(?<![\\p{L}@.])${name}(?![\\p{L}])`, 'gu');
    for (const hit of text.matchAll(word)) {
      found.push(rule(hit.index, hit.index + name.length, 'PERSON', text));
    }
  }
  return found;
};

// ---------------------------------------------------------------- IBAN, BIC

/** IBAN length per country (ISO 13616 registry, the countries of the SEPA area). */
const IBAN_LENGTH: Record<string, number> = {
  AD: 24,
  AT: 20,
  BE: 16,
  BG: 22,
  CH: 21,
  CY: 28,
  CZ: 24,
  DE: 22,
  DK: 18,
  EE: 20,
  ES: 24,
  FI: 18,
  FR: 27,
  GB: 22,
  GI: 23,
  GR: 27,
  HR: 21,
  HU: 28,
  IE: 22,
  IS: 26,
  IT: 27,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  MC: 27,
  MT: 31,
  NL: 18,
  NO: 15,
  PL: 28,
  PT: 25,
  RO: 24,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  VA: 22,
};

/** ISO 7064 MOD 97-10: country and check digits to the end, letters as 10..35, remainder 1. */
export function isValidIban(iban: string): boolean {
  const compact = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;
  if (IBAN_LENGTH[compact.slice(0, 2)] !== compact.length) return false;
  const moved = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const digits = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

const IBAN_START = /(?<![A-Za-z0-9])([A-Z]{2})\d{2}(?=\s?[A-Z0-9])/g;

export const ibanRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const match of text.matchAll(IBAN_START)) {
    const length = IBAN_LENGTH[match[1]!];
    if (!length) continue;
    // Walk on over alphanumerics and single blanks until the country length is reached.
    let count = 0;
    let end = match.index;
    let position = match.index;
    while (position < text.length && count < length) {
      const char = text[position]!;
      if (/[A-Z0-9]/.test(char)) {
        count += 1;
        end = position + 1;
      } else if (!(char === ' ' && /[A-Z0-9]/.test(text[position + 1] ?? ''))) {
        break;
      }
      position += 1;
    }
    if (count !== length || /[A-Za-z0-9]/.test(text[end] ?? '')) continue;
    // A wrong check digit is still replaced: a mistyped IBAN gives away almost all digits.
    const compact = text.slice(match.index, end).replace(/\s/g, '');
    found.push(pattern(match.index, end, 'IBAN', `IBAN:${compact}`, text));
  }
  return found;
};

const BIC =
  /(?<![\p{L}])(?:BIC|SWIFT|Swift|SWIFT-Code|Swift-Code)\s*:?\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)(?![A-Za-z0-9])/gu;

export const bicRecognizer: Recognizer = (text) =>
  [...text.matchAll(BIC)].map((match) => {
    const code = match[1]!;
    const start = match.index + match[0].length - code.length;
    return pattern(start, start + code.length, 'BIC', `BIC:${code}`, text);
  });

// ---------------------------------------------------------------- phone

const PHONE_INTERNATIONAL =
  /(?<![\p{L}\p{N}+])(?:\+|00)[1-9]\d{0,3}(?:(?:\s?[-/]\s?|\p{Zs})?\(?\d+\)?)+/gu;
const PHONE_NATIONAL = /(?<![\p{L}\p{N}\-/.,+])\(?0\d{2,5}\)?(?:(?:\s?[-/]\s?|\p{Zs})\(?\d+\)?)+/gu;

function phoneKey(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (raw.trim().startsWith('+')) return `TELEFON:+${digits}`;
  if (digits.startsWith('00')) return `TELEFON:+${digits.slice(2)}`;
  return `TELEFON:+49${digits.slice(1)}`;
}

export const phoneRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const regex of [PHONE_INTERNATIONAL, PHONE_NATIONAL]) {
    for (const match of text.matchAll(regex)) {
      const raw = match[0].replace(/[\s\-/]+$/u, '');
      const digits = raw.replace(/\D/g, '').length;
      if (digits < 7 || digits > 15) continue;
      found.push(pattern(match.index, match.index + raw.length, 'TELEFON', phoneKey(raw), text));
    }
  }
  return found;
};

// ---------------------------------------------------------------- amounts

const NUMBER = String.raw`\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,3})?|\d+(?:[.,]\d{1,3})?`;
const CURRENCY_BEFORE = String.raw`€|EUR|USD|CHF|GBP|£|\$`;
const CURRENCY_AFTER = String.raw`(?:k|T|Tsd\.?\s?|Mio\.?\s?|Mrd\.?\s?)(?:€|EUR(?![\p{L}]))|€|EUR(?![\p{L}])|[Ee]uros?(?![\p{L}])|Cent(?![\p{L}])|ct(?![\p{L}])|USD(?![\p{L}])|CHF(?![\p{L}])|GBP(?![\p{L}])|£|\$`;
const AMOUNT_BEFORE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${CURRENCY_BEFORE})\s?(${NUMBER})(?![\p{N}])`,
  'gu',
);
const AMOUNT_AFTER = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])(${NUMBER})(,-|,–)?\s?(${CURRENCY_AFTER})`,
  'gu',
);
const AMOUNT_KEYWORD = new RegExp(
  String.raw`(?<![\p{L}])(?:Stückpreis|Einzelpreis|Gesamtpreis|Angebotspreis|Nettopreis|Listenpreis|Kaufpreis|Preis|unit price|price|total)\s*(?::|von|of|bei|liegt bei)?\s*(${NUMBER})(?![\p{N}])`,
  'giu',
);

const CURRENCY_CODE: Record<string, string> = { '€': 'EUR', euro: 'EUR', $: 'USD', '£': 'GBP' };

/** A decimal string such as `1200.00`; the method needs a stable key, not the value. */
export function normalizeAmount(raw: string): string {
  const number = raw.replace(/,[-–]$/u, '');
  const separators = [...number.matchAll(/[.,]/g)].map((match) => match[0]);
  if (separators.length === 0) return number;
  let decimal: string | null;
  if (new Set(separators).size === 2) decimal = separators.at(-1)!;
  else if (separators.length > 1) decimal = null;
  else {
    const [whole, fraction] = number.split(separators[0]!);
    decimal = fraction!.length === 3 && whole !== '0' ? null : separators[0]!;
  }
  if (decimal === null) return number.replace(/[.,]/g, '');
  const at = number.lastIndexOf(decimal);
  return `${number.slice(0, at).replace(/[.,]/g, '')}.${number.slice(at + 1)}`;
}

function currencyCode(raw: string): string {
  return CURRENCY_CODE[raw.toLowerCase()] ?? raw.toUpperCase();
}

export const amountRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const match of text.matchAll(AMOUNT_BEFORE)) {
    const key = `BETRAG:${currencyCode(match[1]!)}:${normalizeAmount(match[2]!)}`;
    found.push(pattern(match.index, match.index + match[0].length, 'BETRAG', key, text));
  }
  for (const match of text.matchAll(AMOUNT_AFTER)) {
    const key = `BETRAG:${currencyCode(match[3]!)}:${normalizeAmount(match[1]!)}`;
    found.push(pattern(match.index, match.index + match[0].length, 'BETRAG', key, text));
  }
  for (const match of text.matchAll(AMOUNT_KEYWORD)) {
    const number = match[1]!;
    const start = match.index + match[0].length - number.length;
    const key = `BETRAG:?:${normalizeAmount(number)}`;
    found.push(pattern(start, start + number.length, 'BETRAG', key, text));
  }
  return found;
};

// ---------------------------------------------------------------- numbers with keyword

const ID = String.raw`[A-Za-z0-9][A-Za-z0-9./_-]*`;
const ID_WITH_DIGIT = String.raw`(?=[A-Za-z0-9./_-]*\d)[A-Za-z0-9][A-Za-z0-9./_-]*`;
const KEYWORDS: [PlaceholderKind, string][] = [
  [
    'ARTIKEL',
    [
      String.raw`Art\.?-?\s?Nr\.?`,
      String.raw`Artikel-?\s?Nr\.?`,
      'Artikelnummer',
      'Teilenummer',
      String.raw`Teile-Nr\.?`,
      'Sachnummer',
      String.raw`Sach-Nr\.?`,
      'Materialnummer',
      String.raw`Material-?Nr\.?`,
      'Zeichnungsnummer',
      String.raw`Zeichnungs-Nr\.?`,
      String.raw`Zeichn\.-Nr\.?`,
      String.raw`part\s?no\.?`,
      'part number',
      String.raw`item\s?no\.?`,
      'item number',
      String.raw`article\s?no\.?`,
      String.raw`drawing\s?no\.?`,
      'drawing number',
    ].join('|'),
  ],
  [
    'NUMMER',
    [
      'Kundennummer',
      String.raw`Kunden-Nr\.?`,
      String.raw`Kd\.?-Nr\.?`,
      'Lieferantennummer',
      String.raw`Lieferanten-Nr\.?`,
      String.raw`Lief\.-Nr\.?`,
      'Bestellnummer',
      String.raw`Bestell-Nr\.?`,
      'Auftragsnummer',
      String.raw`Auftrags-Nr\.?`,
      'Angebotsnummer',
      String.raw`Angebots-Nr\.?`,
      'Rechnungsnummer',
      String.raw`Rechnungs-Nr\.?`,
      'Lieferscheinnummer',
      String.raw`USt-?IdNr\.?`,
      String.raw`USt\.?-ID`,
      String.raw`VAT\s?(?:ID|no\.?)`,
      String.raw`customer\s?no\.?`,
      'customer number',
      String.raw`supplier\s?no\.?`,
      String.raw`order\s?no\.?`,
      'order number',
      'PO number',
      String.raw`invoice\s?no\.?`,
      'invoice number',
      String.raw`quote\s?no\.?`,
    ].join('|'),
  ],
];
const KEYWORD_PATTERNS = KEYWORDS.map(
  ([kind, words]) =>
    [kind, new RegExp(String.raw`(?<![\p{L}])(?:${words})\s*(?:[:#]\s*)?(${ID})`, 'giu')] as const,
);

/**
 * Business documents named by their kind ("Rechnung RE-2026-03381", "PO
 * 4500101233"). The word alone is common ("Bestellung 500 Stück"), so the
 * identifier must look like one: letters or a dash with digits, or six digits.
 */
const DOCUMENT_WORDS = [
  'Rechnung',
  'Auftrag',
  'Bestellung',
  'Reklamation',
  'Gutschrift',
  'Lieferschein',
  'Angebot',
  'Beleg',
  'Vorgang',
  'Ticket',
  'Zeichnungsnr\\.?',
  'Invoice',
  'Order',
  'PO',
  'RFQ',
  'Quote',
  'Reference',
  'Ref\\.?',
  'Referenz',
].join('|');
const DOCUMENT_NUMBER = new RegExp(
  String.raw`(?<![\p{L}])(?:${DOCUMENT_WORDS})\s*(?:(?:Nr\.?|No\.?|#)\s*)?(?:[:#]\s*)?(${ID_WITH_DIGIT})`,
  'giu',
);
const LOOKS_LIKE_ID = /^(?=.*\d)(?:.*[A-Za-z-].*|\d{6,})$/u;
/** Long digit runs without separators (order numbers of ERP systems). */
const LONG_DIGITS = /(?<![\p{L}\p{N}.,+\-/])\d{8,14}(?![\p{L}\p{N}]|[.,]\d)/gu;

function numberDetection(kind: PlaceholderKind, start: number, id: string, text: string) {
  const key = `${kind}:${id.toUpperCase().replace(/[\s./_-]/g, '')}`;
  return pattern(start, start + id.length, kind, key, text);
}

export const keywordNumberRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const [kind, regex] of KEYWORD_PATTERNS) {
    for (const match of text.matchAll(regex)) {
      const id = match[1]!.replace(/[./_-]+$/u, '');
      if (!/\d/.test(id)) continue;
      const start = match.index + match[0].length - match[1]!.length;
      found.push(numberDetection(kind, start, id, text));
    }
  }
  for (const match of text.matchAll(DOCUMENT_NUMBER)) {
    const id = match[1]!.replace(/[./_-]+$/u, '');
    if (!LOOKS_LIKE_ID.test(id)) continue;
    const start = match.index + match[0].length - match[1]!.length;
    found.push(numberDetection('NUMMER', start, id, text));
  }
  for (const match of text.matchAll(LONG_DIGITS)) {
    found.push(numberDetection('NUMMER', match.index, match[0], text));
  }
  return found;
};

// ---------------------------------------------------------------- addresses

const STREET =
  /(?<![\p{L}])[A-ZÄÖÜ][\p{L}-]*(?:straße|strasse|str\.|weg|allee|platz|gasse|ring|damm|ufer|chaussee|pfad|steig|park(?:\s\p{Lu}\p{Ll}+)?)\s+\d{1,4}[a-z]?(?![\p{L}\p{N}])/gu;
/** Two-word streets: "Berliner Ring 2", "Lange Straße 5". */
const STREET_TWO_WORDS =
  /(?<![\p{L}])\p{Lu}\p{Ll}+\s(?:Straße|Strasse|Str\.|Weg|Allee|Platz|Gasse|Ring|Damm|Ufer|Chaussee)\s+\d{1,4}[a-z]?(?![\p{L}\p{N}])/gu;
/** English addresses: "221 Baker Street", "1450 Industrial Pkwy". */
const STREET_ENGLISH =
  /(?<![\p{L}\p{N}])\d{1,5}\s(?:\p{Lu}\p{Ll}+\s){1,3}(?:Street|St\.|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Lane|Way|Parkway|Pkwy\.?|Court)(?![\p{L}])/gu;
/** Town, state and ZIP code in the United States: "Greenville, SC 29607". */
const US_TOWN_ZIP =
  /(?<![\p{L}])\p{Lu}\p{Ll}+(?:\s\p{Lu}\p{Ll}+)?,\s[A-Z]{2}\s\d{5}(?:-\d{4})?(?![\p{N}])/gu;
const STREET_WITH_PREPOSITION =
  /(?<![\p{L}])(?:Am|An der|An den|Im|In der|Zum|Zur|Auf der|Unter den|Hinter der)\s+[A-ZÄÖÜ][\p{L}-]+\s+\d{1,4}[a-z]?(?![\p{L}\p{N}])/gu;
/** Technical words that end like a street. */
const NOT_A_STREET =
  /^(?:Arbeits|Lager|Stell|Park|Dicht|O-|Spreng|Seeger|Sicherungs|Zahn|Kolben|Stütz|Feder)(?:platz|ring)/u;
const POSTCODE_CITY =
  /(?<![\p{L}\p{N}])((?:D|A|CH)-\s?)?\d{4,5}\s+(\p{Lu}[\p{L}]+)(?:(?:\s(?:am|an der|im|bei|ob der)\s|-)[A-ZÄÖÜ][\p{L}]+)?/gu;
/** Words after five digits that are quantities, not towns. */
const NOT_A_TOWN = new Set(
  [
    'stück',
    'stk',
    'schrauben',
    'muttern',
    'teile',
    'scheiben',
    'unterlegscheiben',
    'bolzen',
    'nieten',
    'stunden',
    'minuten',
    'tage',
    'wochen',
    'euro',
    'kilo',
    'tonnen',
    'meter',
    'paletten',
    'kartons',
    'einheiten',
    'pieces',
    'pcs',
    'units',
    'parts',
  ].map(fold),
);

export const addressRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const regex of [
    STREET,
    STREET_TWO_WORDS,
    STREET_ENGLISH,
    US_TOWN_ZIP,
    STREET_WITH_PREPOSITION,
  ]) {
    for (const match of text.matchAll(regex)) {
      if (NOT_A_STREET.test(match[0])) continue;
      const end = match.index + match[0].length;
      found.push(pattern(match.index, end, 'ADRESSE', `ADRESSE:${fold(match[0])}`, text));
    }
  }
  const streetEnds = found.map((item) => item.end);
  for (const match of text.matchAll(POSTCODE_CITY)) {
    if (NOT_A_TOWN.has(fold(match[2]!))) continue;
    const before = text.slice(0, match.index);
    const afterStreet = streetEnds.some((end) => /^[\s,]*$/u.test(text.slice(end, match.index)));
    const atBoundary = /(?:^|[\n,;|])\s*$/u.test(before);
    if (!match[1] && !afterStreet && !atBoundary) continue;
    // Four digits (Switzerland, Austria) only with a country prefix or after a street or comma.
    if (/^\d{4}\s/u.test(match[0]) && !match[1] && !afterStreet && !/,\s*$/u.test(before)) continue;
    const end = match.index + match[0].length;
    found.push(pattern(match.index, end, 'ADRESSE', `ADRESSE:${fold(match[0])}`, text));
  }
  return found;
};

// ---------------------------------------------------------------- people and companies

const NAME = String.raw`\p{Lu}[\p{Ll}ß]+(?:-\p{Lu}[\p{Ll}ß]+)?`;
const TITLES = String.raw`(?:Herrn?|Frau|[Hh]r\.|[Ff]r\.|Dr\.|Prof\.|Dipl\.-Ing\.|Mr\.?|Mrs\.?|Ms\.?)`;

/** Words that follow a salutation or close a letter but are no names. */
const STOP_WORDS = new Set(
  [
    'damen',
    'herren',
    'kollegen',
    'kolleginnen',
    'kunden',
    'kundin',
    'kunde',
    'team',
    'sir',
    'madam',
    'all',
    'everyone',
    'grüße',
    'gruß',
    'einkauf',
    'vertrieb',
    'verkauf',
    'purchasing',
    'sales',
    'ihr',
    'ihre',
    'your',
    'the',
    'unser',
    'unsere',
    'our',
    'geschäftsführung',
    'abteilung',
    'firma',
    'frau',
    'herr',
    'herrn',
    'mr',
    'mrs',
    'ms',
    'dr',
    'service',
    'info',
    'kontakt',
    'support',
    'zusammen',
    'leute',
    'allerseits',
    'management',
    'office',
    'büro',
    'buchhaltung',
    'lager',
    'versand',
    'qualität',
    'regards',
    'thanks',
    'danke',
    'eure',
    'euer',
    'instandhaltung',
    'produktion',
    'fertigung',
    'logistik',
    'disposition',
    'werkstatt',
    'schicht',
    'frühschicht',
    'spätschicht',
    'nachtschicht',
    'department',
    'maintenance',
  ].map(fold),
);

function isStopWord(word: string): boolean {
  return STOP_WORDS.has(fold(word));
}

const SALUTATION = new RegExp(
  String.raw`(?<![\p{L}])(?:${TITLES}|Dear|Hallo|Liebe[rs]?|Hi)(?:\s+${TITLES})*\s+(${NAME})(?:\s+(${NAME}))?`,
  'gu',
);
const ROLE = new RegExp(
  String.raw`(?<![\p{L}])(?:Ansprechpartner(?:in)?|Kontaktperson|Kontakt|Sachbearbeiter(?:in)?|Contact person|Contact|Attn\.?|z\.\s?Hd\.?|zu Händen)\s*:?\s+(?:${TITLES}\s+)*(${NAME})(?:\s+(${NAME}))?`,
  'gu',
);
const CLOSING =
  /(?:Mit freundlichen Grüßen|Freundliche Grüße|Viele Grüße|Beste Grüße|Herzliche Grüße|Schöne Grüße|Liebe Grüße|Gruß|MfG|Best regards|Kind regards|Regards|Best wishes|Sincerely|Yours sincerely|Yours faithfully|Cheers)[,.!]?[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*([^\n]+)/giu;
const NAME_ONLY = new RegExp(`^${NAME}$`, 'u');

function namedPerson(text: string, match: RegExpMatchArray): Detection | null {
  const first = match[1]!;
  if (isStopWord(first)) return null;
  const second = match[2];
  const name = second && !isStopWord(second) ? `${first} ${second}` : first;
  const start = match.index! + match[0].lastIndexOf(name);
  return rule(start, start + name.length, 'PERSON', text);
}

export const personRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const regex of [SALUTATION, ROLE]) {
    for (const match of text.matchAll(regex)) {
      const person = namedPerson(text, match);
      if (person) found.push(person);
    }
  }
  for (const match of text.matchAll(CLOSING)) {
    const line = match[1]!.trim();
    const words = line.split(/\s+/);
    if (words.length < 2 || words.length > 3) continue;
    if (!words.every((word) => NAME_ONLY.test(word) && !isStopWord(word))) continue;
    const start = match.index + match[0].lastIndexOf(line);
    found.push(rule(start, start + line.length, 'PERSON', text));
  }
  return found;
};

const WORD = String.raw`[\p{Lu}0-9][\p{L}\p{N}'-]*`;
const LEGAL_FORM = String.raw`(?:GmbH\s?&\s?Co\.?\s?KGaA|GmbH\s?&\s?Co\.?\s?KG|gGmbH|GmbH|KGaA|AG|KG|OHG|GbR|UG(?:\s?\(haftungsbeschränkt\))?|e\.\s?K\.|e\.\s?V\.|SE|mbH|Ltd\.?|Limited|Inc\.?|LLC|Corp\.?|PLC|plc|B\.V\.|S\.A\.|S\.r\.l\.|a\.\s?s\.|s\.\s?r\.\s?o\.|Sp\.\s?z\s?o\.\s?o\.)`;
const COMPANY = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${WORD}(?:\s+(?:&|und|and|${WORD})){0,4})\s+${LEGAL_FORM}(?![\p{L}\p{N}])`,
  'gu',
);
const COMPANY_PREFIX = new RegExp(
  String.raw`(?<![\p{L}])(?:Fa\.|Firma)\s+(${WORD})(?:\s+(${NAME}))?`,
  'gu',
);
/** Leading words that belong to the sentence, not to the company name. */
const LEADING_WORDS = new Set(
  [
    'die',
    'der',
    'das',
    'den',
    'dem',
    'des',
    'eine',
    'einer',
    'the',
    'a',
    'an',
    'bei',
    'von',
    'mit',
    'für',
    'an',
    'fa',
    'firma',
    'unsere',
    'ihre',
    'our',
    'your',
    'kontakt',
    'contact',
    'heute',
    'auch',
    'und',
    'and',
    'from',
    'to',
    'at',
    'by',
    'for',
    'with',
  ].map(fold),
);

export const companyRecognizer: Recognizer = (text) => {
  const found: Detection[] = [];
  for (const match of text.matchAll(COMPANY)) {
    let start = match.index;
    let rest = match[0];
    for (;;) {
      const lead = /^(\S+)\s+/u.exec(rest);
      if (!lead || !LEADING_WORDS.has(fold(lead[1]!.replace(/\.$/, '')))) break;
      start += lead[0].length;
      rest = rest.slice(lead[0].length);
    }
    found.push(rule(start, match.index + match[0].length, 'FIRMA', text));
  }
  for (const match of text.matchAll(COMPANY_PREFIX)) {
    const first = match[1]!;
    if (!/^\p{Lu}/u.test(first) || isStopWord(first)) continue;
    const second = match[2];
    const name = second && !isStopWord(second) ? `${first} ${second}` : first;
    const start = match.index + match[0].indexOf(first);
    found.push(rule(start, start + name.length, 'FIRMA', text));
  }
  return found;
};

export const RECOGNIZERS: readonly Recognizer[] = [
  emailRecognizer,
  ibanRecognizer,
  bicRecognizer,
  phoneRecognizer,
  amountRecognizer,
  keywordNumberRecognizer,
  addressRecognizer,
  personRecognizer,
  emailNameRecognizer,
  companyRecognizer,
];
