import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkLicenses, readLockfilePackages, writeThirdPartyNotices } from './license-check.ts';
import { VENDORED_ASSETS } from './policy.ts';

// npm run licenses: check all licenses and regenerate THIRD-PARTY-NOTICES.md.
const root = fileURLToPath(new URL('../../', import.meta.url));
const packages = readLockfilePackages(JSON.parse(readFileSync(root + 'package-lock.json', 'utf8')));
const violations = checkLicenses(packages, VENDORED_ASSETS);
const file = writeThirdPartyNotices(root, packages, VENDORED_ASSETS);
console.log(`${packages.length} packages, ${VENDORED_ASSETS.length} files. Directory: ${file}`);
if (violations.length > 0) {
  console.error('License violations:');
  for (const v of violations)
    console.error(`  ${v.name}@${v.version} (${v.license}) ${v.path}: ${v.reason}`);
  process.exitCode = 1;
}
