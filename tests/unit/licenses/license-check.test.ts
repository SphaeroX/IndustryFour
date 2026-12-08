import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkLicenses,
  isLicenseAllowed,
  readLockfilePackages,
  renderThirdPartyNotices,
  writeThirdPartyNotices,
  type PackageRecord,
  type VendoredAsset,
} from '../../../tools/licenses/license-check.ts';
import { LICENSE_POLICY, VENDORED_ASSETS } from '../../../tools/licenses/policy.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function pkg(overrides: Partial<PackageRecord>): PackageRecord {
  return {
    name: 'some-package',
    version: '1.0.0',
    license: 'MIT',
    dev: false,
    direct: false,
    path: 'node_modules/some-package',
    ...overrides,
  };
}

const font: VendoredAsset = {
  name: 'Inter',
  version: '4.1',
  license: 'OFL-1.1',
  kind: 'font',
  path: 'apps/web/public/fonts/inter/InterVariable.woff2',
  licenseFile: 'apps/web/public/fonts/inter/LICENSE.txt',
  source: 'https://github.com/rsms/inter/releases/tag/v4.1',
};

describe('isLicenseAllowed', () => {
  const allowed = ['MIT', 'ISC', 'Apache-2.0'];
  it('evaluates SPDX expressions with OR, AND and parentheses', () => {
    expect(isLicenseAllowed('MIT', allowed)).toBe(true);
    expect(isLicenseAllowed('(MIT OR GPL-3.0-only)', allowed)).toBe(true);
    expect(isLicenseAllowed('MIT AND ISC', allowed)).toBe(true);
    expect(isLicenseAllowed('MIT AND GPL-3.0-only', allowed)).toBe(false);
    expect(isLicenseAllowed('(GPL-2.0 OR LGPL-3.0) AND MIT', allowed)).toBe(false);
    expect(isLicenseAllowed('GPL-3.0-only', allowed)).toBe(false);
    expect(isLicenseAllowed(undefined, allowed)).toBe(false);
    expect(isLicenseAllowed('', allowed)).toBe(false);
  });
});

describe('checkLicenses (counter-tests: the check must fire)', () => {
  it('fails on a dependency under a license that is not allowed', () => {
    const violations = checkLicenses([pkg({ name: 'copyleft-lib', license: 'GPL-3.0-only' })], []);
    expect(violations).toEqual([
      expect.objectContaining({ name: 'copyleft-lib', license: 'GPL-3.0-only' }),
    ]);
  });

  it('also finds indirect dependencies deep in the tree', () => {
    const violations = checkLicenses(
      [
        pkg({ name: 'harmless', direct: true }),
        pkg({
          name: 'hidden',
          license: 'AGPL-3.0-only',
          path: 'node_modules/harmless/node_modules/hidden',
        }),
      ],
      [],
    );
    expect(violations.map((v) => v.name)).toEqual(['hidden']);
  });

  it('fails on a dependency without a license', () => {
    expect(checkLicenses([pkg({ license: undefined })], [])).toHaveLength(1);
  });

  it('fails on a non-commercial or source-available license', () => {
    for (const license of ['CC-BY-NC-4.0', 'BUSL-1.1', 'SSPL-1.0', 'UNLICENSED']) {
      expect(checkLicenses([pkg({ license })], []), license).toHaveLength(1);
    }
  });

  it('accepts a documented exception only for development tools', () => {
    const exception = LICENSE_POLICY.devOnlyExceptions[0]!;
    const asDevTool = pkg({ name: exception.names[0]!, license: exception.license, dev: true });
    expect(checkLicenses([asDevTool], [])).toEqual([]);
    expect(checkLicenses([{ ...asDevTool, dev: false }], [])).toHaveLength(1);
    expect(checkLicenses([{ ...asDevTool, name: 'other-tool' }], [])).toHaveLength(1);
  });

  it('allows SIL OFL 1.1 for font files but not for code', () => {
    expect(checkLicenses([], [font])).toEqual([]);
    expect(checkLicenses([pkg({ license: 'OFL-1.1' })], [])).toHaveLength(1);
    expect(checkLicenses([], [{ ...font, kind: 'image' as 'font' }])).toHaveLength(1);
  });
});

describe('real inventory', () => {
  const lockfile = JSON.parse(readFileSync(ROOT + 'package-lock.json', 'utf8'));
  const packages = readLockfilePackages(lockfile);

  it('reads all packages of the lockfile including indirect ones', () => {
    expect(packages.length).toBeGreaterThan(100);
    expect(packages.find((p) => p.name === 'fastify')).toMatchObject({ direct: true, dev: false });
    expect(packages.find((p) => p.name === 'vite')).toMatchObject({ direct: true, dev: true });
    expect(packages.some((p) => !p.direct && !p.dev)).toBe(true);
    expect(packages.some((p) => p.name.startsWith('@industryfour/'))).toBe(false);
  });

  it('passes the license check', () => {
    expect(checkLicenses(packages, VENDORED_ASSETS)).toEqual([]);
  });

  it('ships every vendored asset together with its license text', () => {
    expect(VENDORED_ASSETS.length).toBeGreaterThan(0);
    for (const asset of VENDORED_ASSETS) {
      expect(existsSync(ROOT + asset.path), asset.path).toBe(true);
      expect(existsSync(ROOT + asset.licenseFile), asset.licenseFile).toBe(true);
    }
  });

  it('writes the directory of third-party components with name, version and license', () => {
    const file = writeThirdPartyNotices(ROOT, packages, VENDORED_ASSETS);
    const written = readFileSync(file, 'utf8');
    expect(written).toBe(renderThirdPartyNotices(packages, VENDORED_ASSETS));
    for (const p of packages) {
      expect(written).toContain(`| ${p.name} | ${p.version} | ${p.license} |`);
    }
    expect(written).toContain('| Inter | 4.1 | OFL-1.1 |');
  });
});
