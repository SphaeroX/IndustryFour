import { describe, expect, it } from 'vitest';
import { roleMatch, poolByRole } from '@industryfour/core';

// Task_43, oracle E2 (docs/research/Task_43-idee-bis-vertrieb.md): a task of a
// stage goes to exact holders of the title first; only without them a position
// whose title contains the type as a whole word (the team lead does it herself).

describe('role match of a task type', () => {
  it('tells exact, word and no match apart', () => {
    expect(roleMatch('Marktforschung', 'Marktforschung')).toBe('exact');
    expect(roleMatch(' marktforschung ', 'Marktforschung')).toBe('exact');
    expect(roleMatch('Teamleitung Marktforschung', 'Marktforschung')).toBe('word');
    expect(roleMatch('Marktforschung-Nord', 'Marktforschung')).toBe('word');
    expect(roleMatch('Marktforschungsassistenz', 'Marktforschung')).toBeNull();
    expect(roleMatch('Vertrieb', 'Marktforschung')).toBeNull();
  });

  const people = [
    { id: 'lead', roleTitle: 'Teamleitung Marktforschung' },
    { id: 'staff', roleTitle: 'Marktforschung' },
    { id: 'assist', roleTitle: 'Marktforschungsassistenz' },
    { id: 'small', roleTitle: 'marktforschung' },
  ];

  it('takes the exact holders when there are any', () => {
    expect(poolByRole(people, 'Marktforschung').map((p) => p.id)).toEqual(['staff', 'small']);
  });

  it('falls back to the team lead without exact holders', () => {
    const leadOnly = people.filter((p) => p.id === 'lead' || p.id === 'assist');
    expect(poolByRole(leadOnly, 'Marktforschung').map((p) => p.id)).toEqual(['lead']);
  });

  it('finds nobody for a word inside another word', () => {
    expect(poolByRole([people[2]!], 'Marktforschung')).toEqual([]);
  });
});
