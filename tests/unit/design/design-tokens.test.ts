import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseCssTokens, parseDesignTokens } from '../../../tools/design/design-tokens.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const designMd = readFileSync(ROOT + 'docs/design.md', 'utf8');
const tokensCss = readFileSync(ROOT + 'apps/web/src/styles/tokens.css', 'utf8');

describe('design tokens in the code (apps/web/src/styles/tokens.css)', () => {
  const design = parseDesignTokens(designMd);
  const css = parseCssTokens(tokensCss);

  it('reads the token tables of docs/design.md', () => {
    expect(Object.keys(design.light)).toContain('canvas');
    expect(Object.keys(design.light)).toContain('shadow-overlay');
    expect(Object.keys(design.light).length).toBeGreaterThanOrEqual(51);
    expect(Object.keys(design.light)).toEqual(Object.keys(design.dark));
    expect(design.shared['space-12']).toBe('48px');
    expect(design.shared['control-height-compact']).toBe('32px');
    expect(design.shared['display']).toBeUndefined();
  });

  it('contains every light value of docs/design.md', () => {
    expect(css.light).toMatchObject(design.light);
  });

  it('contains every dark value of docs/design.md', () => {
    expect(css.dark).toMatchObject(design.dark);
  });

  it('contains spacing, radii and both density levels', () => {
    expect(css.shared).toMatchObject(design.shared);
  });

  it('notices a token that is missing or differs (counter-test)', () => {
    const broken = parseCssTokens(tokensCss.replace('--canvas: #0e1215;', '--canvas: #000000;'));
    expect(broken.dark).not.toMatchObject(design.dark);
    const missing = parseCssTokens(tokensCss.replace(/--space-12:[^;]+;/, ''));
    expect(missing.shared).not.toMatchObject(design.shared);
  });
});
