/**
 * Wraps a loader so that only the answer of the most recent request is applied.
 * Polled requests can overtake each other under load; an older answer that
 * arrives late is dropped instead of overwriting a newer one.
 */
export function latestOnly<T>(
  fetch: () => Promise<T>,
  apply: (value: T) => void,
): () => Promise<void> {
  let latest = 0;
  return async () => {
    const mine = ++latest;
    const value = await fetch();
    if (mine === latest) apply(value);
  };
}
