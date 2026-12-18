/**
 * Rules of the stage "construction" of a venture (Task_23, concept 8.1). The
 * system fills in what the model must not make up: the time per piece comes
 * from the capacity of the machine, prices from the supplier catalogue, and
 * properties only from the options of the scenario.
 */

/** A property of a product with the options the construction may choose (scenario). */
export interface VentureProperty {
  key: string;
  name: string;
  options: { key: string; name: string }[];
}

/** Seconds per piece of a machine with this capacity (pieces per hour), three decimals. */
export function secondsPerPiece(capacityPerHour: number): number {
  return Math.round(3_600_000 / capacityPerHour) / 1000;
}

/** Units of the catalogue ("Stk.") and of documents ("Stk") read alike. */
export function sameUnit(a: string, b: string): boolean {
  const norm = (unit: string) => unit.trim().replace(/\.$/, '').toLowerCase();
  return norm(a) === norm(b);
}

/**
 * Checks the chosen properties: each known, each once, each value one of its
 * options, and every property of the scenario chosen. Errors keyed by path.
 */
export function checkProperties(
  properties: readonly VentureProperty[],
  rows: readonly { property: string; value: string }[],
): Record<string, 'not_selectable' | 'taken' | 'required'> {
  const errors: Record<string, 'not_selectable' | 'taken' | 'required'> = {};
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const at = `fields.properties.${index}`;
    const property = properties.find((entry) => entry.key === row.property);
    if (!property) errors[`${at}.property`] = 'not_selectable';
    else if (seen.has(property.key)) errors[`${at}.property`] = 'taken';
    else if (!property.options.some((option) => option.key === row.value)) {
      errors[`${at}.value`] = 'not_selectable';
    }
    seen.add(row.property);
  });
  if (properties.some((property) => !seen.has(property.key))) {
    errors['fields.properties'] = 'required';
  }
  return errors;
}

export interface PackagedDocument {
  typeCode: string;
  version: number;
  contentHash: string;
}

/**
 * What a decision names for the documents a stage hands over together: the
 * newest version among them and one check value over all (the document's own
 * for a single one, so a stage with one document stays as before).
 */
export function packageOf(
  documents: readonly PackagedDocument[],
  hash: (text: string) => string,
): { version: number; contentHash: string } {
  if (documents.length === 0) throw new Error('a package needs a document');
  const version = Math.max(...documents.map((doc) => doc.version));
  if (documents.length === 1) return { version, contentHash: documents[0]!.contentHash };
  const lines = documents.map((doc) => `${doc.typeCode}:${doc.version}:${doc.contentHash}`).sort();
  return { version, contentHash: hash(lines.join('\n')) };
}
