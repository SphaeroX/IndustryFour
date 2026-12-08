import { PASSWORD_MIN_LENGTH, type FieldErrorCode } from '@industryfour/core';
import type { I18n } from '../i18n/i18n.tsx';

/** Field-specific text if there is one (`signup.password.error.too_short`), else the generic one. */
export function fieldErrorText(
  i18n: Pick<I18n, 't' | 'has'>,
  form: string,
  field: string,
  code: FieldErrorCode | undefined,
): string | undefined {
  if (!code) return undefined;
  const specific = `${form}.${field}.error.${code}`;
  const key = i18n.has(specific) ? specific : (`field.error.${code}` as const);
  return i18n.t(key, { min: PASSWORD_MIN_LENGTH });
}
