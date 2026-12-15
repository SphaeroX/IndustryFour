/** One piece of a listing sentence: an entry or the text between two entries. */
export type ListSegment = { item: string } | { text: string };

/**
 * Nacharbeit Demo-Firma: joins entries like a sentence ("a, b und c"), so the
 * login hint can show each account address in its own (monospaced) element.
 */
export function listSegments(items: readonly string[], and: string): ListSegment[] {
  return items.flatMap((item, index): ListSegment[] => {
    if (index === 0) return [{ item }];
    const separator = index === items.length - 1 ? ` ${and} ` : ', ';
    return [{ text: separator }, { item }];
  });
}
