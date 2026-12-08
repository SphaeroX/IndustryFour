import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_STYLE_DIR, renderAppStyles } from '../../../tools/design/split-design-css.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const screensCss = readFileSync(ROOT + 'docs/design/screens/screens.css', 'utf8');

describe('app styles follow the approved design CSS', () => {
  const expected = renderAppStyles(screensCss);

  it('splits the design CSS into tokens, components and layout', () => {
    expect(Object.keys(expected).sort()).toEqual(['components.css', 'layout.css', 'tokens.css']);
    expect(expected['tokens.css']).toContain('[data-theme="dark"] {');
    expect(expected['tokens.css']).not.toContain('.btn');
    expect(expected['components.css']).toContain('.btn {');
    expect(expected['components.css']).not.toContain('--canvas:');
    expect(expected['layout.css']).toContain('.shell {');
    expect(expected['layout.css']).not.toContain('.state-block');
  });

  for (const file of ['tokens.css', 'components.css', 'layout.css']) {
    it(`${file} is up to date (otherwise run npm run design:sync)`, () => {
      const actual = readFileSync(ROOT + APP_STYLE_DIR + file, 'utf8');
      expect(actual).toBe(expected[file]);
    });
  }
});
