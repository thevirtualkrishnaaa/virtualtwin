// Copies only the website's own files into public/, ready for Cloudflare.
import { cpSync, rmSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const from = fileURLToPath(new URL('../', import.meta.url));
const to = fileURLToPath(new URL('./public/', import.meta.url));
const allowed = new Set(['.html', '.css', '.js', '.svg', '.png', '.jpg', '.webp', '.pdf', '.woff2']);
rmSync(to, { recursive: true, force: true });
for (const dir of ['', 'hire']) {
  for (const f of readdirSync(join(from, dir), { withFileTypes: true })) {
    if (f.isFile() && allowed.has(extname(f.name))) cpSync(join(from, dir, f.name), join(to, dir, f.name));
  }
}
cpSync(fileURLToPath(new URL('./_headers', import.meta.url)), join(to, '_headers'));
console.log(readdirSync(to, { recursive: true }).join('\n'));
