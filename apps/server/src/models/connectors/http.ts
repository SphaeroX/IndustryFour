import type { ModelError } from '@industryfour/core';

/**
 * Outbound HTTP of the connectors (Task_09). This folder is the only place of
 * the application that talks to a model provider; the architecture test
 * (tests/unit/architecture/model-boundary.test.ts) fails on any provider address
 * or `fetch` elsewhere. Provider texts (error messages) are never passed on:
 * they could repeat a key or company data.
 */

export type HttpOutcome =
  { ok: true; json: unknown } | { ok: false; error: ModelError; retryAfterMs?: number };

export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
  errorFor: (status: number) => ModelError,
): Promise<HttpOutcome> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    return { ok: false, error: signal.aborted ? 'cancelled' : 'unavailable' };
  }
  let text: string;
  try {
    text = await response.text();
  } catch {
    return { ok: false, error: signal.aborted ? 'cancelled' : 'bad_response' };
  }
  if (!response.ok) {
    const retryAfterMs = retryAfter(response.headers.get('retry-after'));
    const error = errorFor(response.status);
    return retryAfterMs === undefined ? { ok: false, error } : { ok: false, error, retryAfterMs };
  }
  try {
    return { ok: true, json: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'bad_response' };
  }
}

/** `retry-after` in seconds (the form both APIs use); dates are ignored. */
function retryAfter(header: string | null): number | undefined {
  if (header === null || !/^\d+(\.\d+)?$/.test(header.trim())) return undefined;
  return Math.round(Number(header) * 1000);
}

/** Common mapping of HTTP status codes; each connector adds its own. */
export function errorForStatus(status: number): ModelError {
  if (status === 401 || status === 403) return 'auth_failed';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 413) return 'too_large';
  if (status === 429) return 'rate_limited';
  if (status === 503 || status === 529) return 'overloaded';
  if (status >= 500) return 'server_error';
  return 'bad_request';
}

/**
 * Tool names travel as action names (`task.accept`); providers allow only
 * `[a-zA-Z0-9_-]{1,64}`. Action names never contain `-`, so the dot becomes a
 * hyphen and back without ambiguity.
 */
export function toWireToolName(name: string): string {
  return name.replaceAll('.', '-');
}

export function fromWireToolName(name: string): string {
  return name.replaceAll('-', '.');
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
