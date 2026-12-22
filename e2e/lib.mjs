// Shared helpers for the end-to-end tests: settings, HTTP calls to /api/v1 and
// a small chat WebSocket client. Node 22+ (global fetch and WebSocket).
import { readFileSync, existsSync } from 'node:fs';

const DEFAULT_ENV_FILE = '/Volumes/claude/tests/mg-dev-e2e.env';

// Settings come from the environment, then from the e2e env file (KEY=value
// lines; not in git). See e2e/README.md.
export function loadSettings() {
  const file = process.env.E2E_ENV_FILE || DEFAULT_ENV_FILE;
  const fromFile = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) fromFile[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
    }
  }
  const get = (k, d) => process.env[k] ?? fromFile[k] ?? d;
  const s = {
    baseUrl: get('E2E_BASE_URL', 'https://dev.manchestergents.com').replace(/\/$/, ''),
    eventSlug: get('E2E_EVENT_SLUG', 'e2e-test-event'),
    a: { email: get('E2E_A_EMAIL'), handle: get('E2E_A_HANDLE'), password: get('E2E_A_PASSWORD') },
    b: { email: get('E2E_B_EMAIL'), handle: get('E2E_B_HANDLE'), password: get('E2E_B_PASSWORD') },
    admin: { email: get('E2E_ADMIN_EMAIL'), handle: get('E2E_ADMIN_HANDLE'), password: get('E2E_ADMIN_PASSWORD') }
  };
  // Never against the live site: it has real members and real pushes.
  const host = new URL(s.baseUrl).hostname;
  if (host === 'manchestergents.com' || host === 'www.manchestergents.com') {
    throw new Error('E2E tests never run against prod. Use dev, UAT or localhost.');
  }
  return {
    ...s,
    file,
    ready: Boolean(s.a.email && s.a.password && s.b.email && s.b.password),
    adminReady: Boolean(s.admin.email && s.admin.password)
  };
}

export function api(baseUrl, token) {
  return async (method, path, body) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  };
}

export async function login(baseUrl, identifier, password) {
  const { status, json } = await api(baseUrl)('POST', '/api/v1/auth/login', { identifier, password });
  if (status !== 200) throw new Error(`login ${identifier} → ${status} ${json?.error || ''}`);
  // Like the app: chat takes a 1-hour chat token, not the sign-in token.
  const chat = await api(baseUrl, json.token)('GET', '/api/v1/chat/token');
  json.chatToken = chat.json?.token || null;
  return json; // { token, chatToken, user, chatUrl }
}

// A website sign-in (NextAuth cookie), as the login form does it.
export async function webSignIn(baseUrl, identifier, password) {
  const jar = new Map();
  const keep = (res) => {
    for (const line of res.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  keep(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const res = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie: cookie() },
    body: new URLSearchParams({ csrfToken, identifier, password, json: 'true' }),
    redirect: 'manual'
  });
  keep(res);
  // With json=true NextAuth answers { url } (the error is in its query) rather than redirecting.
  const body = await res.json().catch(() => null);
  return { cookie: cookie(), location: res.headers.get('location') || body?.url || '' };
}

// Minimal chat client: every reply/push is kept in `inbox`; `waitFor` resolves
// on the first message matching a predicate (already received or future).
export class ChatSocket {
  constructor(url) {
    this.url = url;
    this.inbox = [];
    this.waiters = [];
    this.nextRef = 1;
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(new Error(`chat socket error: ${e.message || 'connect failed'}`));
      this.ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        this.inbox.push(msg);
        this.waiters = this.waiters.filter((w) => (w.match(msg) ? (w.resolve(msg), false) : true));
      };
    });
  }

  waitFor(match, ms = 8000, label = 'chat message') {
    const found = this.inbox.find(match);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { match, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error(`timed out waiting for ${label}`));
      }, ms);
    });
  }

  // Send a request and wait for the reply carrying the same ref (or an error).
  request(payload, ms) {
    const ref = `r${this.nextRef++}`;
    this.ws.send(JSON.stringify({ ...payload, ref }));
    return this.waitFor((m) => m.ref === ref, ms, `reply to ${payload.type}`);
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

export async function connectChat(chatUrl, token) {
  const sock = new ChatSocket(chatUrl);
  await sock.open();
  const ready = await sock.request({ type: 'auth', token });
  if (ready.type !== 'ready') throw new Error(`chat auth failed: ${ready.message || ready.code}`);
  sock.user = ready.user;
  return sock;
}

export const clientId = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
