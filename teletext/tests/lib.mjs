// Shared helpers for the tests and for tools/make-preview.mjs: a tiny static server and a way to find Playwright.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.pdf': 'application/pdf' };

/* serve the project folder on a free port; returns { url, close } */
export function serve(root = ROOT) {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, path.normalize(p));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${srv.address().port}/`, close: () => new Promise((r) => srv.close(r)) })));
}

/* Playwright is a development tool only (the site itself has no dependencies): local install, else global, else a clear message */
export function playwright() {
  const require = createRequire(import.meta.url);
  const tries = [() => require('playwright'), () => require(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright'))];
  for (const t of tries) { try { return t(); } catch { /* next */ } }
  console.error('Playwright is not installed. Run:  npm i --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

/* tiny test runner: ok(cond, what) records, and the process exits 1 if anything failed */
export function checker(title) {
  let n = 0; const fails = [];
  const ok = (cond, what, extra) => { n++; if (!cond) { fails.push(what); console.log('  FAIL', what, extra === undefined ? '' : '→ ' + JSON.stringify(extra)); } };
  const done = () => { console.log(`${title}: ${n - fails.length}/${n} checks passed`); if (fails.length) process.exitCode = 1; return !fails.length; };
  return { ok, done };
}
