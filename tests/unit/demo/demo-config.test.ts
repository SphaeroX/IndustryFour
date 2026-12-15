import { describe, expect, it } from 'vitest';
import {
  DEMO_DEV_PASSWORD,
  demoOffMessage,
  loadDemoConfig,
} from '../../../apps/server/src/demo/demo-config.ts';

// Nacharbeit Demo-Firma: switch I4_DEMO_TENANT and password I4_DEMO_PASSWORD.
describe('demo company switch', () => {
  it('is on by default outside production, with the documented default password', () => {
    for (const env of [{}, { NODE_ENV: 'development' }, { I4_DEMO_TENANT: '' }]) {
      expect(loadDemoConfig(env)).toEqual({
        enabled: true,
        password: DEMO_DEV_PASSWORD,
        testModelOnly: false,
      });
    }
    expect(DEMO_DEV_PASSWORD.length).toBeGreaterThanOrEqual(12);
  });

  it('is off by default in production and when switched off', () => {
    expect(loadDemoConfig({ NODE_ENV: 'production' })).toEqual({ enabled: false, reason: 'off' });
    expect(loadDemoConfig({ I4_DEMO_TENANT: '0' })).toEqual({ enabled: false, reason: 'off' });
    expect(loadDemoConfig({ I4_DEMO_TENANT: '0', NODE_ENV: 'production' })).toEqual({
      enabled: false,
      reason: 'off',
    });
  });

  it('takes the password from I4_DEMO_PASSWORD when it is set', () => {
    expect(
      loadDemoConfig({ I4_DEMO_TENANT: '1', I4_DEMO_PASSWORD: 'eigenes-demo-passwort' }),
    ).toEqual({ enabled: true, password: 'eigenes-demo-passwort', testModelOnly: false });
  });

  // Nachtrag des Nutzers (15.12.2026): the password is shown in production too,
  // so a demo there may only use the test model.
  it('needs its own password of the usual length in production and then uses the test model only', () => {
    const on = { NODE_ENV: 'production', I4_DEMO_TENANT: '1' };
    expect(loadDemoConfig(on)).toEqual({ enabled: false, reason: 'password_missing' });
    expect(loadDemoConfig({ ...on, I4_DEMO_PASSWORD: 'kurz' })).toEqual({
      enabled: false,
      reason: 'password_too_short',
    });
    // The known default never protects a production server.
    expect(loadDemoConfig({ ...on, I4_DEMO_PASSWORD: DEMO_DEV_PASSWORD })).toEqual({
      enabled: false,
      reason: 'default_password',
    });
    expect(loadDemoConfig({ ...on, I4_DEMO_PASSWORD: 'lang-genug-und-eigen' })).toEqual({
      enabled: true,
      password: 'lang-genug-und-eigen',
      testModelOnly: true,
    });
  });

  it('refuses a short password outside production too', () => {
    expect(loadDemoConfig({ I4_DEMO_PASSWORD: 'kurz' })).toEqual({
      enabled: false,
      reason: 'password_too_short',
    });
  });

  it('treats an unknown switch value as a mistake and stays off', () => {
    expect(loadDemoConfig({ I4_DEMO_TENANT: 'ja' })).toEqual({
      enabled: false,
      reason: 'invalid_switch',
    });
  });
});

describe('log line when the demo stays off', () => {
  it('names the cause for every mistake and stays silent when it was switched off', () => {
    expect(demoOffMessage('off')).toBeNull();
    expect(demoOffMessage('password_missing')).toContain('I4_DEMO_PASSWORD');
    expect(demoOffMessage('password_too_short')).toContain('12');
    expect(demoOffMessage('default_password')).toContain('production');
    expect(demoOffMessage('invalid_switch')).toContain('I4_DEMO_TENANT');
  });
});
