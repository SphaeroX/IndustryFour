/**
 * Hints on regulations of a venture (Task_23, concept 5.5 and 9): a list of
 * requirements from the simulated catalogue of the scenario that may apply,
 * never a statement whether the product meets them. A human confirms.
 */

/** A requirement of the simulated catalogue (scenario `ventures.regulations`). */
export interface RegulatoryRequirement {
  key: string;
  title: string;
  /** Where it stands in the simulated catalogue. */
  source: string;
  /** Applies only when the property has one of these values. */
  when?: { property: string; values: string[] };
  /** Applies only to these product kinds. */
  productKinds?: string[];
}

/** The requirements that may apply to a product of this kind with these properties. */
export function applicableRequirements(
  catalog: readonly RegulatoryRequirement[],
  productKind: string,
  properties: Readonly<Record<string, string>>,
): RegulatoryRequirement[] {
  return catalog.filter(
    (entry) =>
      (!entry.productKinds || entry.productKinds.includes(productKind)) &&
      (!entry.when || entry.when.values.includes(properties[entry.when.property] ?? '')),
  );
}

// Words of a statement about meeting a requirement, in German and English and
// in any form ("erfüllt", "zulässige", "konform", "compliant", "conforms" ...).
const BANNED =
  /(?<![\p{L}\p{N}])(erfüll\p{L}*|zulässig\p{L}*|konform\p{L}*|complian\p{L}*|conform\p{L}*|fulfil\p{L}*|permitted|permissible)(?![\p{L}\p{N}])/giu;

/** The words of a statement in a text, as written; empty when there are none. */
export function bannedWordsIn(text: string): string[] {
  return [...text.matchAll(BANNED)].map((match) => match[0]);
}

/** The notice every document of the stage carries, set by the system. */
export const REGULATORY_DISCLAIMER = {
  de: 'Keine Rechtsberatung. Diese Liste nennt Anforderungen aus dem simulierten Anforderungskatalog, die für das Produkt möglicherweise einschlägig sind. Ob und wie das Produkt ihnen genügt, prüft und bestätigt ein Mensch.',
  en: 'No legal advice. This list names requirements from the simulated catalogue that may apply to the product. Whether and how the product meets them is checked and confirmed by a human.',
} as const;
