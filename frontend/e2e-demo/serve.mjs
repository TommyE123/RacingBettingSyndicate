// Serves the built demo (out/) the way GitHub Pages does: under its sub-path, with directories answered by their
// index.html and anything missing answered by 404.html. Used by playwright.demo.config.ts.

import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '/RacingBettingSyndicate';
const port = Number(process.env.DEMO_PORT ?? 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

async function find(pathname) {
  const relative = path.normalize(decodeURIComponent(pathname.slice(base.length))).replace(/^(\.\.[/\\])+/, '');
  const candidates = [path.join(root, relative), path.join(root, relative, 'index.html')];
  for (const candidate of candidates) {
    try {
      const info = await stat(candidate);
      if (info.isFile()) {
        return candidate;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const inside = pathname === base || pathname.startsWith(`${base}/`);
  const file = inside ? await find(pathname) : null;
  const target = file ?? path.join(root, '404.html');
  response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream' });
  response.end(await readFile(target));
}).listen(port, () => {
  console.log(`Demo served at http://localhost:${port}${base}/`);
});
