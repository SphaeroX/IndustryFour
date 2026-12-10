import { describe, expect, it } from 'vitest';
import {
  resolveRoleTemplate,
  ROLE_TEMPLATE_CODES,
  roleTemplateNeedsUnit,
} from '@industryfour/core';

// Nacharbeiten zum Agentenkern (B4): the hiring form knows before the server
// whether a template needs a unit; both must agree for every template.

describe('roleTemplateNeedsUnit', () => {
  it('agrees with resolveRoleTemplate for every template, human and agent', () => {
    for (const code of ROLE_TEMPLATE_CODES) {
      for (const kind of ['human', 'agent'] as const) {
        const refused = resolveRoleTemplate(code, null, kind);
        const needs = !refused.ok && refused.code === 'required';
        expect(roleTemplateNeedsUnit(code, kind), `${code} ${kind}`).toBe(needs);
      }
    }
  });

  it('counter-check: the accounting template needs a unit, an unknown one does not', () => {
    expect(roleTemplateNeedsUnit('accounting', 'agent')).toBe(true);
    expect(roleTemplateNeedsUnit('no-such-template', 'agent')).toBe(false);
  });
});
