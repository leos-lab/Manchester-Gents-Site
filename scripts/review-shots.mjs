// Screenshot website pages as a reviewer would see them, signed out or signed
// in as an e2e test member / admin (dev or UAT only — never prod).
//
//   node scripts/review-shots.mjs --as member|admin|guest --out <dir> \
//        [--base https://dev.manchestergents.com] [--widths 1280,390] /path1 /path2 ...
//
// Signs in through NextAuth like e2e/web-pages.e2e.test.mjs (credentials from
// the e2e env file; never printed), then drives headless Chrome over the
// DevTools protocol: one full-page JPEG per path and width, plus a .txt with
// the page's visible text. Prints the file names it wrote.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSettings } from '../e2e/lib.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const role = opt('as', 'member');
const out = opt('out', join(tmpdir(), 'review-shots'));
const widths = opt('widths', '1280,390').split(',').map(Number);
const s = loadSettings();
const base = (opt('base', s.baseUrl) || s.baseUrl).replace(/\/$/, '');
const host = new URL(base).hostname;
if (host === 'manchestergents.com' || host === 'www.manchestergents.com') throw new Error('Never against prod.');
const paths = args.length ? args : ['/'];
mkdirSync(out, { recursive: true });

const jar = new Map();
const keep = (r) => {
  for (const line of r.headers.getSetCookie?.() || []) {
    const [pair] = line.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
  }
};
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

if (role !== 'guest') {
  const who = role === 'admin' ? s.admin : s.a;
  if (!who?.email || !who?.password) throw new Error(`No ${role} credentials in the e2e env file.`);
  let r = await fetch(`${base}/api/auth/csrf`);
  keep(r);
  const { csrfToken } = await r.json();
  r = await fetch(`${base}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie: cookieHeader() },
    body: new URLSearchParams({ csrfToken, identifier: who.handle || who.email, password: who.password, json: 'true' }),
    redirect: 'manual'
  });
  keep(r);
}

const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rs-'))}`, '--hide-scrollbars', 'about:blank'],
  { stdio: 'ignore' }
);
let target;
for (let i = 0; i < 60 && !target; i++) {
  await new Promise((x) => setTimeout(x, 200));
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((x) => (ws.onopen = x));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m.result || m);
    pending.delete(m.id);
  }
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
await send('Network.enable');
for (const [name, value] of jar) await send('Network.setCookie', { name, value, domain: host, path: '/', secure: true, httpOnly: true });

for (const path of paths) {
  for (const w of widths) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 500 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 500 });
    if (w < 500) await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    await send('Page.navigate', { url: base + path });
    await new Promise((x) => setTimeout(x, 6000));
    const name = `${role}${path.replace(/[^a-z0-9]+/gi, '_')}_${w}`;
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(shot.data, 'base64'));
    const text = await send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true });
    writeFileSync(join(out, `${name}.txt`), String(text?.result?.value || ''));
    console.log(join(out, `${name}.jpg`));
  }
}
ws.close();
chrome.kill();
