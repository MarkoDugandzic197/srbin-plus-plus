// Отвара склопљени емулатор на овом рачунару: node alati/posluzi.js [порт]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'gradnja'), port = Number(process.argv[2] ?? 8533);
const VRSTE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
http.createServer((z, o) => {
  const f = path.join(dir, path.normalize(decodeURIComponent(new URL(z.url, 'http://x').pathname)).replace(/^[/\\]+$/, 'index.html'));
  if (!f.startsWith(dir) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { o.writeHead(404).end(); return; }
  o.writeHead(200, { 'content-type': VRSTE[path.extname(f)] ?? 'application/octet-stream', 'content-length': fs.statSync(f).size, 'cache-control': 'no-cache' });
  fs.createReadStream(f).pipe(o);
}).listen(port, '127.0.0.1', () => console.log(`Емулатор је на http://localhost:${port}  (Ctrl+C га гаси)`));
