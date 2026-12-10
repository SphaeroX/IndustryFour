import { describe, expect, it } from 'vitest';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { noticeFix } from '../../../apps/web/src/lib/chat.ts';

// Nacharbeiten zum Agentenkern (B6): a refusal in the chat leads to the page
// that fixes it, but only for someone who may change it there.

describe('noticeFix', () => {
  it('no model allowed: the AI models page, with the right to change them', () => {
    const fix = noticeFix('no_model', ['model_settings.update']);
    expect(fix).toEqual({ href: '/settings/models', label: 'chat.notice.fix.models' });
    expect(Object.keys(de)).toContain(fix?.label);
  });

  it('no budget or budget used up: the AI costs page, with the right to set budgets', () => {
    expect(noticeFix('no_budget', ['operating_budget.set'])?.href).toBe('/costs');
    expect(noticeFix('budget_exhausted', ['operating_budget.set'])?.href).toBe('/costs');
    expect(Object.keys(de)).toContain(noticeFix('no_budget', ['operating_budget.set'])?.label);
  });

  it('no price: the AI costs page, with the right to enter prices', () => {
    expect(noticeFix('price_missing', ['model_price.set'])?.href).toBe('/costs');
    expect(noticeFix('price_missing', ['operating_budget.set'])).toBeNull();
  });

  it('without the right, or for reasons no page fixes, no link', () => {
    expect(noticeFix('no_model', ['cost.read'])).toBeNull();
    expect(noticeFix('no_budget', ['cost.read'])).toBeNull();
    expect(noticeFix('guard', ['model_settings.update'])).toBeNull();
    expect(noticeFix('failed', ['model_settings.update', 'operating_budget.set'])).toBeNull();
  });
});
