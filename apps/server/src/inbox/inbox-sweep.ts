/**
 * Starts the background inbox run (classification, then anomalies) at the given
 * interval; returns the function that stops it. A tick is skipped while the
 * previous round still works, like the agent tick and the deadline run, so
 * rounds never overlap and a message is never classified twice at once.
 */
export function startInboxSweep(
  round: () => Promise<void>,
  intervalMs: number,
  onError: (error: unknown) => void,
): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    round()
      .catch(onError)
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
