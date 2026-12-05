import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const assets = resolve(root, 'assets') + sep;
const pages = new Map([
  ['/menu.html', 'menu.html'],
  ['/happy-customers.html', 'happy-customers.html'],
]);
const port = Number(process.env.PORT || 4174);
const host = process.env.HOST || '0.0.0.0';
const useHttps = process.env.HTTPS === '1' || process.argv.includes('--https');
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

const handler = async (request, response) => {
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
  const page = pages.get(pathname);
  const file = entry
    ? resolve(root, 'index.html')
    : page
      ? resolve(root, page)
      : resolve(root, '.' + pathname);
  if (!entry && !page && !file.startsWith(assets)) {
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
};

function getHttpsOptions() {
  const certDir = resolve(root, '.cert');
  const keyPath = resolve(certDir, 'key.pem');
  const certPath = resolve(certDir, 'cert.pem');
  if (!existsSync(keyPath) || !existsSync(certPath)) {
    mkdirSync(certDir, { recursive: true });
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', keyPath, '-out', certPath,
      '-days', '365', '-subj', '/CN=PepperBee-Local',
    ], { stdio: 'ignore' });
  }
  return { key: readFileSync(keyPath), cert: readFileSync(certPath) };
}

const protocol = useHttps ? 'https' : 'http';
const createServer = () => useHttps
  ? createHttpsServer(getHttpsOptions(), handler)
  : createHttpServer(handler);

const listen = (currentPort, attemptsLeft = 10) => {
  const server = createServer();
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
      const nextPort = currentPort + 1;
      console.log(`Port ${currentPort} is busy; trying ${nextPort}...`);
      listen(nextPort, attemptsLeft - 1);
      return;
    }
    throw error;
  });

  server.listen(currentPort, host, () => {
    console.log(`PepperBee preview at ${protocol}://${host === '0.0.0.0' ? '127.0.0.1' : host}:${currentPort}`);
    if (host === '0.0.0.0') {
      for (const group of Object.values(networkInterfaces())) {
        for (const iface of group || []) {
          if (iface.family === 'IPv4' && !iface.internal) {
            console.log(`Network:            ${protocol}://${iface.address}:${currentPort}`);
          }
        }
      }
    }
  });
};

listen(port);
