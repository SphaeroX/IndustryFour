import { writeFileSync } from 'node:fs';
import { LICENSE_POLICY } from './policy.ts';

export interface PackageRecord {
  name: string;
  version: string;
  /** SPDX expression from the lockfile; undefined when the package declares none. */
  license: string | undefined;
  /** Only needed for development (build, tests), not shipped. */
  dev: boolean;
  /** Named in a package.json of this repository (otherwise pulled in indirectly). */
  direct: boolean;
  /** Location in node_modules, shows how an indirect package came in. */
  path: string;
}

export interface VendoredAsset {
  name: string;
  version: string;
  license: string;
  kind: 'font';
  path: string;
  licenseFile: string;
  source: string;
}

export interface LicenseViolation {
  name: string;
  version: string;
  license: string;
  path: string;
  reason: string;
}

type Policy = typeof LICENSE_POLICY;

interface LockfileEntry {
  name?: string;
  version?: string;
  license?: string | { type?: string };
  dev?: boolean;
  link?: boolean;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/**
 * Lists every installed or installable package of package-lock.json (lockfile
 * version 2 or 3), including indirect ones. Workspace packages of this
 * repository are skipped.
 */
export function readLockfilePackages(lockfile: unknown): PackageRecord[] {
  const entries = (lockfile as { packages?: Record<string, LockfileEntry> }).packages ?? {};
  const directNames = new Set<string>();
  for (const [path, entry] of Object.entries(entries)) {
    if (path.includes('node_modules/')) continue;
    for (const deps of [
      entry.dependencies,
      entry.devDependencies,
      entry.optionalDependencies,
      entry.peerDependencies,
    ]) {
      for (const name of Object.keys(deps ?? {})) directNames.add(name);
    }
  }

  const packages: PackageRecord[] = [];
  for (const [path, entry] of Object.entries(entries)) {
    if (!path.includes('node_modules/') || entry.link) continue;
    const name =
      entry.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    if (name.startsWith('@industryfour/')) continue;
    const license = typeof entry.license === 'object' ? entry.license.type : entry.license;
    packages.push({
      name,
      version: entry.version ?? 'unknown',
      license: license || undefined,
      dev: entry.dev === true,
      direct: directNames.has(name) && path === `node_modules/${name}`,
      path,
    });
  }
  return packages.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

/**
 * Evaluates an SPDX license expression: `OR` needs one allowed side, `AND`
 * needs both. Anything unknown or missing is not allowed.
 */
export function isLicenseAllowed(
  expression: string | undefined,
  allowed: readonly string[],
): boolean {
  if (!expression) return false;
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;

  function parseOr(): boolean {
    let result = parseAnd();
    while (tokens[position]?.toUpperCase() === 'OR') {
      position += 1;
      const right = parseAnd();
      result = result || right;
    }
    return result;
  }
  function parseAnd(): boolean {
    let result = parseAtom();
    while (tokens[position]?.toUpperCase() === 'AND') {
      position += 1;
      const right = parseAtom();
      result = result && right;
    }
    return result;
  }
  function parseAtom(): boolean {
    const token = tokens[position++];
    if (token === '(') {
      const inner = parseOr();
      if (tokens[position++] !== ')') throw new Error(`Malformed license: ${expression}`);
      return inner;
    }
    return token !== undefined && allowed.includes(token);
  }

  try {
    const result = parseOr();
    return position === tokens.length && result;
  } catch {
    return false;
  }
}

export function checkLicenses(
  packages: readonly PackageRecord[],
  assets: readonly VendoredAsset[],
  policy: Policy = LICENSE_POLICY,
): LicenseViolation[] {
  const violations: LicenseViolation[] = [];
  for (const p of packages) {
    if (isLicenseAllowed(p.license, policy.allowed)) continue;
    const exception = policy.devOnlyExceptions.find(
      (e) => (e.names as readonly string[]).includes(p.name) && e.license === p.license,
    );
    if (exception && p.dev) continue;
    violations.push({
      name: p.name,
      version: p.version,
      license: p.license ?? 'none',
      path: p.path,
      reason: exception
        ? 'Exception applies to development tools only, but this package is shipped'
        : 'License is not on the allowed list (docs/Konzept.md, section 13.1)',
    });
  }
  for (const asset of assets) {
    const allowed =
      asset.kind === 'font' ? [...policy.allowed, ...policy.fontLicenses] : [...policy.allowed];
    if (!isLicenseAllowed(asset.license, allowed)) {
      violations.push({
        name: asset.name,
        version: asset.version,
        license: asset.license,
        path: asset.path,
        reason: 'License is not allowed for this kind of file',
      });
    }
  }
  return violations;
}

export const THIRD_PARTY_NOTICES_FILE = 'THIRD-PARTY-NOTICES.md';

/** Directory of all third-party components (Konzept, section 13.4). Deterministic output. */
export function renderThirdPartyNotices(
  packages: readonly PackageRecord[],
  assets: readonly VendoredAsset[],
): string {
  const lines = [
    '# Fremdbausteine (Third-party components)',
    '',
    'Automatisch erzeugt bei jedem Testlauf (`npm test`, Lizenzprüfung in `tools/licenses/`). Nicht von Hand ändern.',
    '',
    'Generated automatically by the test run. Do not edit by hand.',
    '',
    '## Dateien im Repository',
    '',
    '| Name | Version | Lizenz | Art | Datei | Quelle |',
    '|---|---|---|---|---|---|',
    ...assets.map(
      (a) =>
        `| ${a.name} | ${a.version} | ${a.license} | ${a.kind} | \`${a.path}\` (Lizenz: \`${a.licenseFile}\`) | ${a.source} |`,
    ),
    '',
    '## npm-Pakete',
    '',
    `${packages.length} Pakete. „Laufzeit“ wird mit der Anwendung ausgeliefert, „Entwicklung“ nur zum Bauen und Testen verwendet.`,
    '',
    '| Name | Version | Lizenz | Verwendung | Einbindung |',
    '|---|---|---|---|---|',
    ...packages.map(
      (p) =>
        `| ${p.name} | ${p.version} | ${p.license ?? 'none'} | ${p.dev ? 'Entwicklung' : 'Laufzeit'} | ${p.direct ? 'direkt' : 'indirekt'} |`,
    ),
    '',
  ];
  return lines.join('\n');
}

export function writeThirdPartyNotices(
  root: string,
  packages: readonly PackageRecord[],
  assets: readonly VendoredAsset[],
): string {
  const file = root + THIRD_PARTY_NOTICES_FILE;
  writeFileSync(file, renderThirdPartyNotices(packages, assets));
  return file;
}
