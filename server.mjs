import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const assets = resolve(root, 'assets') + sep;
const port = Number(process.env.PORT || 4174);
const host = process.env.HOST || '0.0.0.0';
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const entry = pathname === '/' || pathname === '/index.html';
  const file = entry ? resolve(root, 'index.html') : resolve(root, '.' + pathname);
  if (!entry && !file.startsWith(assets)) {
    response.writeHead(404).end();
    return;
  }

  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    response.writeHead(404).end();
    return;
  }

  response.writeHead(200, {
    'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
    'Content-Length': info.size,
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
}).listen(port, host, () => {
  console.log(`PepperBee preview at http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`);
  if (host === '0.0.0.0') {
    for (const group of Object.values(networkInterfaces())) {
      for (const iface of group || []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          console.log(`Network:            http://${iface.address}:${port}`);
        }
      }
    }
  }
});
