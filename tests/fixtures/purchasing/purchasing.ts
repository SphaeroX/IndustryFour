// Task_19: worked examples for purchasing, computed by hand.

/** The glove example of the dictation (docs/Konzept.md 5.5 and 7.4). */
export const GLOVES = {
  quantity: 80,
  minQuantity: 40,
  dailyUse: 8,
  unitPriceMinor: 150,
  orderQuantity: 100,
  /** 100 pairs at 1.50 € = 150 €. */
  orderTotalMinor: 15_000,
  /** The frame of the standing approval: consumables at the glove supplier, 200 € a month. */
  frameMinor: 20_000,
} as const;

/** Valid IBANs (ISO 13616 check digits computed by hand, mod 97 = 1). */
export const IBAN = {
  known: 'DE02100500000024290661',
  knownSpaced: 'de02 1005 0000 0024 2906 61',
  forged: 'DE44500105175407324931',
  badCheck: 'DE03100500000024290661',
} as const;
