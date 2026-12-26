// Minimal static file server for local development (no dependencies).
// Python's http.server serves .js as text/plain on Windows, which breaks ES modules.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_PORT = 5180;
const PORT = Number(process.env.PORT ?? DEFAULT_PORT);
const HOST = '127.0.0.1';
const ROOT_DIRECTORY = resolve(fileURLToPath(new URL('.', import.meta.url)));
const DEFAULT_DOCUMENT = 'index.html';
const FALLBACK_CONTENT_TYPE = 'application/octet-stream';
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function resolveRequestPath(requestUrl) {
  const pathname = decodeURIComponent(new URL(requestUrl, `http://${HOST}`).pathname);
  const relativePath = pathname.endsWith('/') ? pathname + DEFAULT_DOCUMENT : pathname;
  const absolutePath = resolve(join(ROOT_DIRECTORY, normalize(relativePath)));
  const isInsideRoot = absolutePath === ROOT_DIRECTORY || absolutePath.startsWith(ROOT_DIRECTORY + sep);
  return isInsideRoot ? absolutePath : null;
}

const server = createServer(async (request, response) => {
  const filePath = resolveRequestPath(request.url);
  if (filePath === null) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const body = await readFile(filePath);
    const contentType = CONTENT_TYPES[extname(filePath).toLowerCase()] ?? FALLBACK_CONTENT_TYPE;
    response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }).end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Serving ${ROOT_DIRECTORY} at http://${HOST}:${PORT}`);
});
