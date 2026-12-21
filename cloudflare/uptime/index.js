// Manchester Gents uptime monitor (Cloudflare Worker, cron every 5 minutes).
// Checks each site, the photo API and the chat servers. Emails ALERT_TO when a
// check fails twice in a row, and again when it recovers. State lives in KV.
// GET / on the Worker shows the latest results (no secrets).
// Secrets: ALERT_TO, SMTP_USER, SMTP_PASS. Vars: SMTP_HOST, SMTP_PORT, ALERT_FROM.
import { connect } from 'cloudflare:sockets';
import { WorkerMailer } from 'worker-mailer/dist/index.mjs';

const CHECKS = [
  { name: 'Prod website', url: 'https://www.manchestergents.com/' },
  { name: 'UAT website', url: 'https://uat.manchestergents.com/' },
  { name: 'Dev website', url: 'https://dev.manchestergents.com/api/health', json: true },
  { name: 'Photos (Pinstripe API)', url: 'https://api.pinstripehq.com/api/sites' },
  { name: 'Chat (dev)', url: 'https://chat-dev.manchestergents.com/health' },
  { name: 'Chat (UAT)', url: 'https://chat-uat.manchestergents.com/health' },
  // PinstripeHQ DB pooler (PgBouncer). After the cloud switch this host is the Hetzner server,
  // so this one check covers the cloud database too (KB plans/cloud-switch-over.md).
  { name: 'Database (db.pinstripehq.com)', tcp: { hostname: 'db.pinstripehq.com', port: 6432 }, url: 'postgres://db.pinstripehq.com:6432' }
];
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

async function sendEmail(env, subject, text) {
  if (!env.ALERT_TO || !env.SMTP_USER || !env.SMTP_PASS) return;
  await WorkerMailer.send(
    {
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT),
      secure: Number(env.SMTP_PORT) === 465,
      credentials: { username: env.SMTP_USER, password: env.SMTP_PASS },
      authType: ['plain', 'login']
    },
    { from: { name: 'MG uptime', email: env.ALERT_FROM }, to: env.ALERT_TO, subject, text }
  );
}

async function sweep(env) {
  const previous = (await env.STATE.get('state', 'json')) || {};
  const results = await Promise.all(CHECKS.map(async (c) => ({ ...c, ...(await runCheck(c)) })));
  const next = {};
  const changes = [];
  for (const r of results) {
    const before = previous[r.name] || { fails: 0, alerted: false };
    const fails = r.ok ? 0 : before.fails + 1;
    let alerted = before.alerted;
    if (!r.ok && fails >= FAILS_BEFORE_ALERT && !before.alerted) {
      changes.push(`DOWN: ${r.name} (${r.detail}) ${r.url}`);
      alerted = true;
    }
    if (r.ok && before.alerted) {
      changes.push(`BACK UP: ${r.name} (${r.ms} ms)`);
      alerted = false;
    }
    next[r.name] = { ok: r.ok, fails, alerted, detail: r.detail, ms: r.ms, at: new Date().toISOString() };
  }
  await env.STATE.put('state', JSON.stringify(next));
  if (changes.length) {
    const down = changes.filter((c) => c.startsWith('DOWN')).length;
    await sendEmail(
      env,
      down ? `Manchester Gents: ${down} check${down > 1 ? 's' : ''} down` : 'Manchester Gents: back up',
      `${changes.join('\n')}\n\nAll checks:\n${results.map((r) => `${r.ok ? 'ok  ' : 'FAIL'} ${r.name}: ${r.detail}`).join('\n')}`
    );
  }
  return next;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sweep(env));
  },
  async fetch(request, env) {
    const state = (await env.STATE.get('state', 'json')) || {};
    return Response.json(
      Object.fromEntries(Object.entries(state).map(([k, v]) => [k, { ok: v.ok, detail: v.detail, ms: v.ms, at: v.at }])),
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
};
