// Static server for the approved design (docs/design) and the font of the app,
// used by the screenshot comparison in tests/e2e. Usage: node scripts/serve-design.ts <port>
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ROOTS: [prefix: string, dir: string][] = [
  ['/fonts/', join(ROOT, 'apps/web/public/fonts')],
  ['/', join(ROOT, 'docs/design')],
];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const port = Number(process.argv[2] ?? 5175);
createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  const [prefix, dir] = ROOTS.find(([p]) => path.startsWith(p))!;
  const file = normalize(join(dir, path.slice(prefix.length)));
  if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1');
