import { describe, expect, it } from 'vitest';
import { SUBJECT_TYPES } from '../../../apps/web/src/lib/event-text.ts';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { en } from '../../../apps/web/src/i18n/messages.en.ts';

// Bugfix (found in Task_22): the filter "Objekt" of the audit trail draws one
// option per object type; a type without text breaks the whole page.
describe('filter texts of the audit trail', () => {
  it('names every object type of the filter in both languages', () => {
    const missing = SUBJECT_TYPES.filter(
      (type) =>
        !(`auditTrail.filter.object.${type}` in de) || !(`auditTrail.filter.object.${type}` in en),
    );
    expect(missing).toEqual([]);
  });
});
