import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP_STYLE_DIR, DESIGN_CSS, renderAppStyles } from './split-design-css.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const styles = renderAppStyles(readFileSync(root + DESIGN_CSS, 'utf8'));
for (const [file, content] of Object.entries(styles)) {
  writeFileSync(root + APP_STYLE_DIR + file, content);
  console.log(`Wrote ${APP_STYLE_DIR}${file}`);
}
