// Minimal static server for local use: npm start → http://localhost:8080
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.data': 'application/octet-stream' };
const textual = /^(text\/|application\/(json|manifest))/;
const port = Number(process.env.PORT) || 8080;
createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  if (!path || path.endsWith('/')) path += 'index.html';
  if (path.startsWith('..')) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(join(root, path));
    const type = types[extname(path)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': textual.test(type) ? `${type}; charset=utf-8` : type }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, () => console.log(`PCP app: http://localhost:${port}`));
