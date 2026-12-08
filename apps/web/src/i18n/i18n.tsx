import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { readStored, writeStored } from '../lib/storage.ts';
import { de, type MessageKey } from './messages.de.ts';
import { en } from './messages.en.ts';
import {
  format,
  LANGUAGE_STORAGE_KEY,
  pickInitialLanguage,
  type Language,
  type Params,
} from './translate.ts';

const MESSAGES: Record<Language, Record<MessageKey, string>> = { de, en };

export type Translate = (key: MessageKey, params?: Params) => string;

export interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
  /** The text with its placeholders still in it (for rich text, see lib/event-text.ts). */
  template: (key: MessageKey) => string;
  has: (key: string) => key is MessageKey;
}

const I18nContext = createContext<I18n | null>(null);

export function initialLanguage(): Language {
  return pickInitialLanguage(readStored(LANGUAGE_STORAGE_KEY), navigator.languages ?? []);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  const setLanguage = useCallback((next: Language) => {
    writeStored(LANGUAGE_STORAGE_KEY, next);
    document.documentElement.lang = next;
    setLanguageState(next);
  }, []);

  const value = useMemo<I18n>(() => {
    const messages = MESSAGES[language];
    document.documentElement.lang = language;
    return {
      language,
      setLanguage,
      t: (key, params) => format(messages[key], params),
      template: (key) => messages[key],
      has: (key): key is MessageKey => key in messages,
    };
  }, [language, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n needs an I18nProvider');
  return context;
}
