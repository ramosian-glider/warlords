import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json' };

// 1. Static syntax checks
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(m[1]);
if (fs.existsSync(path.join(ROOT, 'sw.js'))) new Function(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'));
if (fs.existsSync(path.join(ROOT, 'manifest.json'))) JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
console.log('Syntax checks: OK');

// 2. Local HTTP server
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();

// 3. Launch headless Chrome with CDP
const os = await import('node:os');
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'warlords-chrome-'));
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const chrome = spawn(chromeBin, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--disable-background-networking', `--user-data-dir=${userDataDir}`,
  '--remote-debugging-port=0', 'about:blank'
], { stdio: ['ignore', 'ignore', 'pipe'] });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const timer = setTimeout(() => {
    chrome.kill(); server.close();
    reject(new Error(`Timed out waiting for Chrome DevTools. stderr:\n${buf}`));
  }, 45000);
  chrome.stderr.on('data', (chunk) => {
    buf += chunk.toString();
    const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { clearTimeout(timer); resolve(m[1]); }
  });
  chrome.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome exited early (${code}). stderr:\n${buf}`)); });
});

const dbgPort = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
const pageTarget = targets.find((t) => t.type === 'page');
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

let nextId = 1;
const pending = new Map();
const pageErrors = [];
let onLoadResolve;
const loadPromise = new Promise((r) => { onLoadResolve = r; });

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  } else if (msg.method === 'Page.loadEventFired') {
    onLoadResolve();
  } else if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails.text || 'Uncaught exception');
  }
};

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  await loadPromise;

  const evalRes = await send('Runtime.evaluate', {
    expression: 'JSON.stringify(window.TestRunner.runAll())',
    returnByValue: true
  });
  const results = JSON.parse(evalRes.result.value);
  let failed = 0;
  for (const r of results) {
    if (r.pass) console.log(`  PASS  ${r.name}`);
    else { failed++; console.error(`  FAIL  ${r.name}: ${r.error}`); }
  }
  if (pageErrors.length) {
    failed += pageErrors.length;
    for (const e of pageErrors) console.error(`  ERROR ${e}`);
  }
  console.log(`\n${results.length - failed}/${results.length} tests passed.`);
  process.exitCode = failed ? 1 : 0;
} finally {
  ws.close();
  chrome.kill();
  server.close();
}
