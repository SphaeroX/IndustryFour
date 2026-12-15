import { de, type MessageKey } from './messages.de.ts';
import { en } from './messages.en.ts';
import { format, type Language, type Params } from './translate.ts';

const MESSAGES: Record<Language, Record<MessageKey, string>> = { de, en };

export interface Translator {
  /** The text of a key. A key without a text is a programming error and throws. */
  t: (key: MessageKey, params?: Params) => string;
  /** The text with its placeholders still in it (for rich text, see lib/event-text.ts). */
  template: (key: MessageKey) => string;
  /** Whether a key built from data (an event name, a state) has a text. */
  has: (key: string) => key is MessageKey;
}

/** The texts of one language, without React (used by the provider and by tests). */
export function translatorFor(language: Language): Translator {
  const messages = MESSAGES[language];
  return {
    t: (key, params) => {
      const text = messages[key];
      if (text === undefined) throw new Error(`No text for key ${key}`);
      return format(text, params);
    },
    template: (key) => messages[key],
    has: (key): key is MessageKey => Object.hasOwn(messages, key),
  };
}
