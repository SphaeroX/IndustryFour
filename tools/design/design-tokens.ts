/** Token values per scheme: light/dark swap values, shared ones apply to both. */
export interface TokenSet {
  light: Record<string, string>;
  dark: Record<string, string>;
  shared: Record<string, string>;
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function section(markdown: string, title: string): string {
  const start = markdown.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`docs/design.md has no section "${title}"`);
  const end = markdown.indexOf('\n## ', start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

/** Reads the token tables of docs/design.md (colors, shadows, spacing, radii, density). */
export function parseDesignTokens(markdown: string): TokenSet {
  const tokens: TokenSet = { light: {}, dark: {}, shared: {} };
  const twoValues = /^\|\s*`([a-z0-9-]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|/gm;
  for (const title of ['Farben', 'Abstände, Radien, Schatten']) {
    for (const [, name, light, dark] of section(markdown, title).matchAll(twoValues)) {
      tokens.light[name!] = normalize(light!);
      tokens.dark[name!] = normalize(dark!);
    }
  }
  const single = /^\|\s*`((?:space|radius)-[a-z0-9]+)`\s*\|\s*([0-9]+px)\s*\|/gm;
  for (const [, name, value] of section(markdown, 'Abstände, Radien, Schatten').matchAll(single)) {
    tokens.shared[name!] = value!;
  }
  const density = /^\|\s*`([a-z-]+)`\s*\|\s*([0-9]+px)\s*\|\s*([0-9]+px)\s*\|/gm;
  for (const [, name, comfortable, compact] of section(markdown, 'Dichtestufen').matchAll(
    density,
  )) {
    tokens.shared[`${name}-comfortable`] = comfortable!;
    tokens.shared[`${name}-compact`] = compact!;
  }
  return tokens;
}

function declarations(block: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    result[name!] = normalize(value!);
  }
  return result;
}

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return '';
  return css.slice(start, css.indexOf('}', start));
}

/** Reads the custom properties of the token file, grouped like the design. */
export function parseCssTokens(css: string): TokenSet {
  const shared: Record<string, string> = {};
  // Every plain `:root {` block holds scheme-independent tokens.
  for (const match of css.matchAll(/(^|\n):root \{([^}]*)\}/g)) {
    Object.assign(shared, declarations(match[2]!));
  }
  return {
    light: declarations(block(css, ':root, [data-theme="light"]')),
    dark: declarations(block(css, '[data-theme="dark"]')),
    shared,
  };
}
