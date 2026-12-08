import { LOGIN_NAME_MAX_LENGTH } from '../tenants/mail-domain.ts';

/** Local part when a name contains nothing usable (only signs or other scripts). */
export const FALLBACK_LOCAL_PART = 'akteur';

/** Room left for a counter (`.999`), so that the unique form still fits. */
const COUNTER_ROOM = 4;

const SPELLED_OUT: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  ß: 'ss',
  å: 'a',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  þ: 'th',
};

/**
 * Local part of the address of an actor, from its name: lower case, umlauts
 * spelled out (ü → ue), accents dropped, words joined by a dot, hyphens kept.
 * Always matches LOGIN_NAME_PATTERN.
 */
export function addressLocalPartOf(displayName: string): string {
  const spelled = [...displayName.toLowerCase()]
    .map((char) => SPELLED_OUT[char] ?? char)
    .join('')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    // Apostrophes join: O'Brien → obrien.
    .replace(/['’`´]/g, '');
  const local = spelled
    .replace(/[^a-z0-9]+/g, (separator) => (separator.includes('-') ? '-' : '.'))
    .slice(0, LOGIN_NAME_MAX_LENGTH - COUNTER_ROOM)
    .replace(/^[.-]+|[.-]+$/g, '');
  return local === '' ? FALLBACK_LOCAL_PART : local;
}

/**
 * The first free form of `base`: `base`, `base.2`, `base.3` … Addresses are
 * never handed out twice: `taken` holds every address ever given in the
 * tenant, deactivated actors included (actors are never deleted).
 */
export function uniqueLocalPart(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let counter = 2; ; counter += 1) {
    const candidate = `${base}.${counter}`;
    if (!taken.has(candidate)) return candidate;
  }
}
