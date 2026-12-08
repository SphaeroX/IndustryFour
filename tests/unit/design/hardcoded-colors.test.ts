import { describe, expect, it } from 'vitest';
import {
  findHardcodedColors,
  scanWebSources,
  TOKEN_FILE,
} from '../../../tools/design/color-check.ts';

describe('no hard-coded colors outside the token file', () => {
  it('finds hex, rgb, hsl and named colors (counter-test)', () => {
    const findings = findHardcodedColors([
      {
        path: 'apps/web/src/a.css',
        content: '.x { color: #fff; }\n.y { background: rgba(0, 0, 0, 0.5); }',
      },
      { path: 'apps/web/src/b.tsx', content: "const style = { color: 'hsl(10 20% 30%)' };" },
      { path: 'apps/web/src/c.css', content: '.z {\n  border-color: red;\n}' },
      { path: 'apps/web/src/d.tsx', content: "<div style={{ background: '#0b6b78' }} />" },
    ]);
    expect(findings.map((f) => `${f.path}:${f.line}:${f.match}`)).toEqual([
      'apps/web/src/a.css:1:#fff',
      'apps/web/src/a.css:2:rgba(',
      'apps/web/src/b.tsx:1:hsl(',
      'apps/web/src/c.css:2:red',
      'apps/web/src/d.tsx:1:#0b6b78',
    ]);
  });

  it('ignores token references, anchors and the token file itself', () => {
    expect(
      findHardcodedColors([
        {
          path: 'apps/web/src/a.css',
          content: '.x { color: var(--accent); background: transparent; }',
        },
        { path: 'apps/web/src/b.tsx', content: '<a href="#main">Skip</a> const id = "#firma";' },
        { path: TOKEN_FILE, content: ':root { --canvas: #f4f5f7; }' },
      ]),
    ).toEqual([]);
  });

  it('finds nothing in the web UI sources', () => {
    const { files, findings } = scanWebSources();
    expect(files).toBeGreaterThan(5);
    expect(findings).toEqual([]);
  });
});
