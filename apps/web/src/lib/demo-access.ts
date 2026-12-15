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

interface PollOptions {
  /** Tries in all; default 5 (about 10 seconds with the default pause). */
  attempts?: number;
  /** Pause between two tries; default 2 seconds. */
  wait?: () => Promise<void>;
  /** True once the page is left: no further try. */
  stopped?: () => boolean;
}

/**
 * Nachprüfung der Demo-Firma: the demo access, asked again a few times while
 * the server still builds the demo (503), then quiet. No demo (404) or another
 * error ends at once.
 */
export async function loadDemoAccess<T>(
  fetch: () => Promise<{ ok: true; data: T } | { ok: false; status: number }>,
  {
    attempts = 5,
    wait = () => new Promise((resolve) => setTimeout(resolve, 2_000)),
    stopped = () => false,
  }: PollOptions = {},
): Promise<T | null> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const result = await fetch();
    if (result.ok) return result.data;
    if (result.status !== 503 || attempt === attempts) return null;
    await wait();
    if (stopped()) return null;
  }
  return null;
}
