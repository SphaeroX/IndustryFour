import type { VendoredAsset } from './license-check.ts';

/**
 * License rules of docs/Konzept.md, section 13, and docs/architecture.md.
 * Changing this file changes what may enter the project: only with the user's consent.
 */
export const LICENSE_POLICY = {
  /** Freely allowed for every npm package (runtime and development). */
  allowed: ['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause'],
  /** Exception for fonts only (decided 08.12.2026, docs/architecture.md). */
  fontLicenses: ['OFL-1.1'],
  /**
   * Packages outside the allowed list that are tolerated only as development
   * tools, never in what is shipped. Each entry is open for the user's review.
   */
  devOnlyExceptions: [
    {
      names: [
        'lightningcss',
        'lightningcss-android-arm64',
        'lightningcss-darwin-arm64',
        'lightningcss-darwin-x64',
        'lightningcss-freebsd-x64',
        'lightningcss-linux-arm-gnueabihf',
        'lightningcss-linux-arm64-gnu',
        'lightningcss-linux-arm64-musl',
        'lightningcss-linux-x64-gnu',
        'lightningcss-linux-x64-musl',
        'lightningcss-win32-arm64-msvc',
        'lightningcss-win32-x64-msvc',
      ],
      license: 'MPL-2.0',
      reason:
        'CSS tool required by Vite (build and Vitest). Runs only on the developer machine; ' +
        'no file of it ends up in the shipped application. Pending review by the user.',
    },
    {
      names: ['minimatch', '@isaacs/nonrecursive-glob-match'],
      license: 'BlueOak-1.0.0',
      reason:
        'Permissive license (Blue Oak Model License), pulled in by development tools only. ' +
        'Pending review by the user.',
    },
  ],
} as const;

/** Files copied into the repository (not npm packages). */
export const VENDORED_ASSETS: VendoredAsset[] = [
  {
    name: 'Inter',
    version: '4.1',
    license: 'OFL-1.1',
    kind: 'font',
    path: 'apps/web/public/fonts/inter/InterVariable.woff2',
    licenseFile: 'apps/web/public/fonts/inter/LICENSE.txt',
    source:
      'https://github.com/rsms/inter/releases/tag/v4.1 (Inter-4.1.zip, web/InterVariable.woff2)',
  },
];
