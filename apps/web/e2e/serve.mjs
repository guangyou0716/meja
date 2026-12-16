// Serves the production build like the Cloudflare static-assets demo does: the files from
// dist/web/browser plus every header listed for "/*" in public/_headers (CSP included), so the
// browser tests run under the same Content-Security-Policy as the live demo.
// Usage: node e2e/serve.mjs <port>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..', 'dist', 'web', 'browser');
const port = Number(process.argv[2] ?? 4730);

const headers = {};
const lines = (await readFile(join(here, '..', 'public', '_headers'), 'utf8')).split('\n');
for (const line of lines) {
  const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
  if (m) headers[m[1].toLowerCase()] = m[2].trim();
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  let path = decodeURIComponent(url.pathname);
  // Cloudflare's default html_handling sends /index.html to / (307, query kept); the service
  // worker fetches /index.html, so the tests go through the same redirect as the live demo.
  if (path === '/index.html') {
    res.writeHead(307, { ...headers, location: `/${url.search}` }).end();
    return;
  }
  if (path === '/') path = '/index.html';
  const file = normalize(join(root, path));
  // Only files inside the build; _headers is configuration, not content (as on Cloudflare).
  if (!file.startsWith(root + sep) || path === '/_headers') {
    res.writeHead(404, headers).end('Not found');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      ...headers,
      'content-type': types[extname(file)] ?? 'application/octet-stream'
    });
    res.end(body);
  } catch {
    res.writeHead(404, headers).end('Not found');
  }
}).listen(port, '127.0.0.1');
