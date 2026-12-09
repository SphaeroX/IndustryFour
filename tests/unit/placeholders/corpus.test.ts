import { describe, expect, it } from 'vitest';
import { createDetector, pseudonymizeText } from '@industryfour/core';
import {
  CASES,
  COUNTER_EXAMPLES,
  GLOSSARY,
  type CorpusItem,
} from '../../fixtures/placeholders/corpus.ts';
import {
  HOLDOUT_CASES,
  HOLDOUT_COUNTER_EXAMPLES,
} from '../../fixtures/placeholders/holdout-corpus.ts';

// Task_10: measured, not estimated. The thresholds were fixed in
// docs/research/Task_10-platzhalter-verfahren.md (section 9) before the first
// measurement. Every run prints the figures.

/** Leak rate of items from master data and patterns: at most 2 %. */
const MAX_LEAK_KNOWN = 0.02;
/** Leak rate of all items, rules and known gaps included: at most 15 %. */
const MAX_LEAK_ALL = 0.15;
/** Counter examples changed by mistake: at most 5 %. */
const MAX_FALSE_ALARMS = 0.05;

const detector = createDetector(GLOSSARY);

interface Leak {
  id: string;
  item: CorpusItem;
}

function measure() {
  const leaks: Leak[] = [];
  let items = 0;
  for (const corpusCase of CASES) {
    // One conversation per case: the table starts empty.
    const { text } = pseudonymizeText(corpusCase.text, detector, []);
    for (const item of corpusCase.items) {
      items += 1;
      if (text.includes(item.text)) leaks.push({ id: corpusCase.id, item });
    }
  }
  const changed = COUNTER_EXAMPLES.filter(
    (example) => pseudonymizeText(example.text, detector, []).text !== example.text,
  );
  return { leaks, items, changed };
}

describe('placeholders: hit rate on the test corpus', () => {
  const { leaks, items, changed } = measure();
  const all = CASES.flatMap((corpusCase) => corpusCase.items);
  const known = all.filter((item) => item.source !== 'rule');
  const knownLeaks = leaks.filter(({ item }) => item.source !== 'rule');
  const ruleItems = all.filter((item) => item.source === 'rule' && !item.expectedLeak);
  const ruleLeaks = leaks.filter(({ item }) => item.source === 'rule' && !item.expectedLeak);
  const gaps = all.filter((item) => item.expectedLeak);
  const gapLeaks = leaks.filter(({ item }) => item.expectedLeak);
  const rate = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);
  const percent = (value: number) => `${(value * 100).toFixed(1)} %`;

  console.info(
    [
      'Task_10 placeholder corpus:',
      `  cases ${CASES.length}, marked items ${items}, counter examples ${COUNTER_EXAMPLES.length}`,
      `  master data and patterns: ${knownLeaks.length}/${known.length} leaked (${percent(rate(knownLeaks.length, known.length))}, threshold ${percent(MAX_LEAK_KNOWN)})`,
      `  rules: ${ruleLeaks.length}/${ruleItems.length} leaked`,
      `  known gaps: ${gapLeaks.length}/${gaps.length} leaked`,
      `  all items: ${leaks.length}/${items} leaked (${percent(rate(leaks.length, items))}, threshold ${percent(MAX_LEAK_ALL)})`,
      `  counter examples changed: ${changed.length}/${COUNTER_EXAMPLES.length} (${percent(rate(changed.length, COUNTER_EXAMPLES.length))}, threshold ${percent(MAX_FALSE_ALARMS)})`,
      ...leaks.map(({ id, item }) => `  leak ${id}: ${item.kind} (${item.source})`),
      ...changed.map((example) => `  false alarm ${example.id}`),
    ].join('\n'),
  );

  it('lets at most 2 % of the items from master data and patterns through', () => {
    expect(rate(knownLeaks.length, known.length)).toBeLessThanOrEqual(MAX_LEAK_KNOWN);
  });

  it('lets at most 15 % of all items through, rules and known gaps included', () => {
    expect(rate(leaks.length, items)).toBeLessThanOrEqual(MAX_LEAK_ALL);
  });

  it('changes at most 5 % of the counter examples', () => {
    expect(rate(changed.length, COUNTER_EXAMPLES.length)).toBeLessThanOrEqual(MAX_FALSE_ALARMS);
  });

  it('marks every item with text that really stands in its case', () => {
    for (const corpusCase of CASES) {
      for (const item of corpusCase.items) expect(corpusCase.text).toContain(item.text);
    }
  });
});

describe('placeholders: held-out corpus (written blind, without the code)', () => {
  // A second corpus written by an agent that never saw the detection code.
  // It is reported, not tuned against; the figures stand in the research file.
  const run = () => {
    const leaks: { id: string; item: CorpusItem }[] = [];
    let items = 0;
    for (const corpusCase of HOLDOUT_CASES) {
      const { text } = pseudonymizeText(corpusCase.text, detector, []);
      for (const item of corpusCase.items) {
        items += 1;
        if (text.includes(item.text)) leaks.push({ id: corpusCase.id, item });
      }
    }
    const changed = HOLDOUT_COUNTER_EXAMPLES.filter(
      (example) => pseudonymizeText(example.text, detector, []).text !== example.text,
    );
    return { leaks, items, changed };
  };
  const { leaks, items, changed } = run();
  const bySource = (source: string) => {
    const all = HOLDOUT_CASES.flatMap((corpusCase) => corpusCase.items).filter(
      (item) => item.source === source,
    );
    return `${leaks.filter(({ item }) => item.source === source).length}/${all.length}`;
  };
  console.info(
    [
      'Task_10 held-out corpus:',
      `  cases ${HOLDOUT_CASES.length}, marked items ${items}, counter examples ${HOLDOUT_COUNTER_EXAMPLES.length}`,
      `  leaked: glossary ${bySource('glossary')}, patterns ${bySource('pattern')}, rules ${bySource('rule')}`,
      `  all items: ${leaks.length}/${items} leaked`,
      `  counter examples changed: ${changed.length}/${HOLDOUT_COUNTER_EXAMPLES.length}`,
      ...leaks.map(
        ({ id, item }) =>
          `  leak ${id}: ${item.kind} (${item.source}) ${JSON.stringify(item.text)}`,
      ),
      ...changed.map((example) => `  false alarm ${example.id}`),
    ].join('\n'),
  );

  it('marks every item with text that really stands in its case', () => {
    for (const corpusCase of HOLDOUT_CASES) {
      for (const item of corpusCase.items) expect(corpusCase.text).toContain(item.text);
    }
  });
});
