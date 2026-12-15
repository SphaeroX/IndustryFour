import type { Translator } from '../i18n/translator.ts';

/**
 * The text of a key built from a server code, or the fallback when this version
 * has none. `t` throws on an unknown key; a code from the server must not.
 */
export function textOr(i18n: Pick<Translator, 't' | 'has'>, key: string, fallback: string): string {
  return i18n.has(key) ? i18n.t(key) : fallback;
}
