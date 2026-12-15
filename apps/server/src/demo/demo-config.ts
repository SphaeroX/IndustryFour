import { PASSWORD_MIN_LENGTH } from '@industryfour/core';

/**
 * Password of the demo logins outside production (documented in .env.example
 * and docs/architecture.md, "Demo-Firma"). Never valid in production.
 */
export const DEMO_DEV_PASSWORD = 'schraubendemo26';

export type DemoOffReason =
  'off' | 'invalid_switch' | 'password_missing' | 'password_too_short' | 'default_password';

export type DemoConfig =
  | { enabled: true; password: string; testModelOnly: boolean }
  | { enabled: false; reason: DemoOffReason };

/**
 * Reads the switch I4_DEMO_TENANT (unset: on unless NODE_ENV=production; "1" on,
 * "0" off) and the password I4_DEMO_PASSWORD. In production the password must
 * be set, long enough and not the known default. The login page shows it to
 * everybody (Nachtrag des Nutzers, 15.12.2026), so there the demo company may
 * only use the test model.
 */
export function loadDemoConfig(env: Record<string, string | undefined>): DemoConfig {
  const production = env.NODE_ENV === 'production';
  const switchValue = env.I4_DEMO_TENANT ?? '';
  if (switchValue !== '' && switchValue !== '0' && switchValue !== '1') {
    return { enabled: false, reason: 'invalid_switch' };
  }
  const on = switchValue === '' ? !production : switchValue === '1';
  if (!on) return { enabled: false, reason: 'off' };

  const given = env.I4_DEMO_PASSWORD ?? '';
  if (given === '' && production) return { enabled: false, reason: 'password_missing' };
  const password = given === '' ? DEMO_DEV_PASSWORD : given;
  if (password.length < PASSWORD_MIN_LENGTH)
    return { enabled: false, reason: 'password_too_short' };
  if (production && password === DEMO_DEV_PASSWORD) {
    return { enabled: false, reason: 'default_password' };
  }
  return { enabled: true, password, testModelOnly: production };
}

const OFF_MESSAGES: Record<Exclude<DemoOffReason, 'off'>, string> = {
  invalid_switch: 'Demo company off: I4_DEMO_TENANT must be 0 or 1.',
  password_missing:
    'Demo company off: in production it needs its own password in I4_DEMO_PASSWORD.',
  password_too_short: `Demo company off: I4_DEMO_PASSWORD needs at least ${PASSWORD_MIN_LENGTH} characters.`,
  default_password:
    'Demo company off: the default password of the development is not allowed in production.',
};

/** Log line of the server when the demo stays off by mistake; null when switched off. */
export function demoOffMessage(reason: DemoOffReason): string | null {
  return reason === 'off' ? null : OFF_MESSAGES[reason];
}
