import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The only file of the web UI that may contain color values. */
export const TOKEN_FILE = 'apps/web/src/styles/tokens.css';

export interface SourceFile {
  path: string;
  content: string;
}

export interface ColorFinding {
  path: string;
  line: number;
  match: string;
}

const HEX = /(?<![\w&-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const COLOR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g;
const NAMED_COLOR_IN_CSS =
  /(?<=(?:^|[\s;{])(?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration-color)\s*:[^;{}]*?)(?<![\w-])(?:red|green|blue|white|black|gray|grey|yellow|orange|purple|pink|brown|silver|gold|navy|teal|maroon|olive|lime|aqua|cyan|magenta|fuchsia)(?![\w-])/gm;

function lineOf(content: string, index: number): number {
  return content.slice(0, index).split('\n').length;
}

export function findHardcodedColors(files: readonly SourceFile[]): ColorFinding[] {
  const findings: ColorFinding[] = [];
  for (const file of files) {
    if (file.path === TOKEN_FILE) continue;
    const patterns = file.path.endsWith('.css')
      ? [HEX, COLOR_FUNCTION, NAMED_COLOR_IN_CSS]
      : [HEX, COLOR_FUNCTION];
    const found: { index: number; match: string }[] = [];
    for (const pattern of patterns) {
      for (const match of file.content.matchAll(pattern)) {
        found.push({ index: match.index, match: match[0] });
      }
    }
    found.sort((a, b) => a.index - b.index);
    for (const { index, match } of found) {
      findings.push({ path: file.path, line: lineOf(file.content, index), match });
    }
  }
  return findings;
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCANNED = /\.(css|ts|tsx|html)$/;

function collect(relativeDir: string, out: SourceFile[]): void {
  for (const entry of readdirSync(ROOT + relativeDir)) {
    const path = `${relativeDir}/${entry}`;
    if (statSync(ROOT + path).isDirectory()) collect(path, out);
    else if (SCANNED.test(entry)) out.push({ path, content: readFileSync(ROOT + path, 'utf8') });
  }
}

/** Scans apps/web/src and apps/web/index.html. */
export function scanWebSources(): { files: number; findings: ColorFinding[] } {
  const files: SourceFile[] = [];
  collect('apps/web/src', files);
  files.push({
    path: 'apps/web/index.html',
    content: readFileSync(ROOT + 'apps/web/index.html', 'utf8'),
  });
  return { files: files.length, findings: findHardcodedColors(files) };
}
