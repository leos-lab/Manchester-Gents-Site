// Manchester Gents uptime monitor (Cloudflare Worker, cron every 5 minutes).
// Checks each site, the photo API and the chat servers. Emails ALERT_TO when a
// check fails twice in a row, and again when it recovers. State lives in KV.
// GET / on the Worker shows the latest results (no secrets).
// Secrets: ALERT_TO, SMTP_USER, SMTP_PASS. Vars: SMTP_HOST, SMTP_PORT, ALERT_FROM,
// STATUS_URL (optional). The email itself: alertEmail.js.
import { connect } from 'cloudflare:sockets';
import { WorkerMailer } from 'worker-mailer/dist/index.mjs';
import { renderAlert } from './alertEmail.js';
import { CHECKS } from './checks.js';

const FAILS_BEFORE_ALERT = 2;
const TIMEOUT_MS = 15_000;

// Postgres/PgBouncer check without credentials: send an SSLRequest and expect 'S'
// (the server is up and offers TLS). Times out like the HTTP checks.
async function runTcpCheck(check, started) {
  const socket = connect(check.tcp);
  try {
    const writer = socket.writable.getWriter();
    await writer.write(new Uint8Array([0, 0, 0, 8, 4, 210, 22, 47]));
    const reader = socket.readable.getReader();
    const { value } = await Promise.race([
      reader.read(),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), TIMEOUT_MS))
    ]);
    const answer = value?.length ? String.fromCharCode(value[0]) : '';
    return { ok: answer === 'S', detail: answer === 'S' ? 'TLS offered' : `answered ${JSON.stringify(answer)}`, ms: Date.now() - started };
  } finally {
    socket.close().catch(() => {});
  }
}

async function runCheck(check) {
  const started = Date.now();
  try {
    if (check.tcp) return await runTcpCheck(check, started);
    const res = await fetch(check.url, {
      headers: { 'User-Agent': 'mg-uptime' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    let ok = res.status < 500 && res.status !== 404;
    let detail = `HTTP ${res.status}`;
    if (check.json) {
      const body = await res.json().catch(() => null);
      ok = res.ok && body?.ok === true;
      if (body?.maintenance) detail += ' (maintenance)';
      if (body?.database && !body.database.ok) detail += ' (database down)';
    }
    return { ok, detail, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, detail: error.name === 'TimeoutError' ? 'timed out' : String(error.message || error), ms: Date.now() - started };
  }
}

async function sendEmail(env, { subject, text, html }) {
  if (!env.ALERT_TO || !env.SMTP_USER || !env.SMTP_PASS) return;
  await WorkerMailer.send(
    {
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT),
      secure: Number(env.SMTP_PORT) === 465,
      credentials: { username: env.SMTP_USER, password: env.SMTP_PASS },
      authType: ['plain', 'login']
    },
    { from: { name: 'MG uptime', email: env.ALERT_FROM }, to: env.ALERT_TO, subject, text, html }
  );
}

async function sweep(env, statusUrl) {
  const previous = (await env.STATE.get('state', 'json')) || {};
  const now = new Date();
  const results = await Promise.all(CHECKS.map(async (c) => ({ ...c, ...(await runCheck(c)) })));
  const next = {};
  const report = [];
  for (const r of results) {
    const before = previous[r.name] || { fails: 0, alerted: false };
    const fails = r.ok ? 0 : before.fails + 1;
    // When this run of failures started (kept across sweeps until it passes).
    const since = r.ok ? null : before.fails && before.since ? before.since : now.toISOString();
    let alerted = before.alerted;
    let change = null;
    let downFor = null;
    if (!r.ok && fails >= FAILS_BEFORE_ALERT && !before.alerted) {
      change = 'down';
      alerted = true;
    }
    if (r.ok && before.alerted) {
      change = 'up';
      alerted = false;
      downFor = before.since ? now - new Date(before.since) : null;
    }
    next[r.name] = { ok: r.ok, fails, alerted, since, detail: r.detail, ms: r.ms, at: now.toISOString() };
    report.push({ ...r, fails, since, alerted, change, downFor });
  }
  await env.STATE.put('state', JSON.stringify(next));
  if (report.some((r) => r.change)) {
    await sendEmail(env, renderAlert({ results: report, now, statusUrl }));
  }
  return next;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sweep(env, env.STATUS_URL || 'https://mg-uptime.leoleung.workers.dev/'));
  },
  async fetch(request, env) {
    const state = (await env.STATE.get('state', 'json')) || {};
    return Response.json(
      Object.fromEntries(Object.entries(state).map(([k, v]) => [k, { ok: v.ok, detail: v.detail, ms: v.ms, at: v.at, since: v.since ?? null }])),
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
};
