import type { I18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';

/** What a kind of machine does (Task_21); a kind this version does not know shows its code. */
export function kindText(i18n: Pick<I18n, 't' | 'has'>, kind: string): string {
  const key = `machines.kind.${kind.replaceAll('-', '_')}`;
  return i18n.has(key) ? i18n.t(key as MessageKey) : kind;
}
