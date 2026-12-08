import { describe, expect, it } from 'vitest';
import {
  internalMailDomain,
  loginEmailFor,
  PASSWORD_MIN_LENGTH,
  SELECTABLE_OPERATING_MODES,
  validateCreateTenantInput,
} from '@industryfour/core';

const valid = {
  tenantName: 'Schraubenwerk Lindner GmbH',
  mailDomainLabel: 'lindner-schrauben',
  operatingMode: 'simulation',
  displayName: 'Petra Lang',
  loginName: 'petra.lang',
  password: 'geheimgeheim1',
};

describe('validateCreateTenantInput', () => {
  it('accepts a complete simulation tenant and trims text fields', () => {
    const result = validateCreateTenantInput({
      ...valid,
      tenantName: '  Schraubenwerk Lindner GmbH ',
      displayName: ' Petra Lang ',
    });
    expect(result).toEqual({
      ok: true,
      value: { ...valid },
    });
  });

  it('reports every missing field as required', () => {
    const result = validateCreateTenantInput({});
    expect(result).toEqual({
      ok: false,
      errors: {
        tenantName: 'required',
        mailDomainLabel: 'required',
        operatingMode: 'required',
        displayName: 'required',
        loginName: 'required',
        password: 'required',
      },
    });
  });

  it('rejects input that is not an object', () => {
    expect(validateCreateTenantInput(null).ok).toBe(false);
    expect(validateCreateTenantInput('x').ok).toBe(false);
  });

  it('rejects a mail domain with spaces or capital letters', () => {
    for (const label of [
      'lindner schrauben',
      'Lindner',
      '-lindner',
      'lindner-',
      'lind_ner',
      'a.b',
    ]) {
      const result = validateCreateTenantInput({ ...valid, mailDomainLabel: label });
      expect(result, label).toEqual({ ok: false, errors: { mailDomainLabel: 'invalid_format' } });
    }
  });

  it('rejects login names that are not lower case letters, digits, dots or hyphens', () => {
    for (const name of ['Petra', 'petra lang', '.petra', 'petra.', 'petra@lang', 'petra..lang']) {
      const result = validateCreateTenantInput({ ...valid, loginName: name });
      expect(result, name).toEqual({ ok: false, errors: { loginName: 'invalid_format' } });
    }
  });

  it('requires a password of at least 12 characters', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    const short = validateCreateTenantInput({ ...valid, password: 'kurz' });
    expect(short).toEqual({ ok: false, errors: { password: 'too_short' } });
    const exact = validateCreateTenantInput({ ...valid, password: 'a'.repeat(12) });
    expect(exact.ok).toBe(true);
  });

  it('rejects overly long values', () => {
    const result = validateCreateTenantInput({
      ...valid,
      tenantName: 'x'.repeat(201),
      password: 'x'.repeat(1025),
    });
    expect(result).toEqual({ ok: false, errors: { tenantName: 'too_long', password: 'too_long' } });
  });

  it('does not allow the live operating mode to be chosen', () => {
    expect(SELECTABLE_OPERATING_MODES).toEqual(['simulation']);
    const live = validateCreateTenantInput({ ...valid, operatingMode: 'live' });
    expect(live).toEqual({ ok: false, errors: { operatingMode: 'not_selectable' } });
    const unknown = validateCreateTenantInput({ ...valid, operatingMode: 'both' });
    expect(unknown).toEqual({ ok: false, errors: { operatingMode: 'invalid_format' } });
  });
});

describe('internal mail addresses', () => {
  it('builds the internal domain of a simulation tenant with the .sim suffix', () => {
    expect(internalMailDomain('lindner-schrauben')).toBe('lindner-schrauben.sim');
  });

  it('builds the login address from login name and domain', () => {
    expect(loginEmailFor('petra.lang', 'lindner-schrauben')).toBe(
      'petra.lang@lindner-schrauben.sim',
    );
  });
});
