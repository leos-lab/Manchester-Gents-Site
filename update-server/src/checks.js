// Notes which update each copy of the app is on, and posts it in batches to the
// club's site for that channel (docs/ota-updates.md). Best effort only: it runs
// after the phone has its reply, and a batch the site doesn't take is dropped.
import crypto from 'node:crypto';
import { CHANNELS } from './keys.js';

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// One case for all: iPhone sends the install ID in upper case, the rest is lower.
const uuid = (v) => (typeof v === 'string' && UUID_RE.test(v) ? v.toLowerCase() : null);

// The two structured header fields (RFC 8941) that expo-updates sends, only as
// far as it uses them: a list of strings, and a dictionary of strings.
const STRING = String.raw`"((?:[ !#-\[\]-~]|\\["\\])*)"`;
const LIST_MEMBER = STRING;
const DICTIONARY_MEMBER = String.raw`([a-z*][a-z0-9_.*-]*)=${STRING}`;

// The header's members, or null if any of it is something else.
function members(header, member) {
  const re = new RegExp(`${member}(?:[ \\t]*,[ \\t]*(?!$)|$)`, 'y');
  const value = header.trim();
  const out = [];
  while (re.lastIndex < value.length) {
    const match = re.exec(value);
    if (!match) return null;
    out.push(match);
  }
  return out;
}

// The app sets stats="off" when a member turns statistics off: 'off'. A header we
// can't read might be saying that, so such a check isn't noted, but nor is
// anything deleted for it: 'unknown'.
function statsChoice(header) {
  if (header === undefined) return 'on';
  const params = members(header, DICTIONARY_MEMBER);
  if (!params) return 'unknown';
  return params.some(([, key, value]) => key === 'stats' && value !== 'on') ? 'off' : 'on';
}

// The client names five at most.
const failedIds = (header = '') => [...new Set((members(header, LIST_MEMBER) ?? []).map((m) => uuid(m[1])).filter(Boolean))].slice(0, 5);

// The published update as the site keeps it, or null if it isn't fit to send.
function updateOf(published, platform, runtimeVersion) {
  const id = uuid(published.id);
  if (!id || Number.isNaN(Date.parse(published.createdAt))) return null;
  // Cut without leaving half an emoji behind.
  const message = String(published.message ?? '')
    .slice(0, 500)
    .replace(/[\uD800-\uDBFF]$/, '');
  return { id, platform, runtimeVersion, publishedAt: published.createdAt, message };
}

// What a check says, and the update it was answered with.
function entryOf(install, headers, pointer) {
  const platform = headers['expo-platform'];
  const runtimeVersion = headers['expo-runtime-version'];
  const updateId = uuid(headers['expo-current-update-id']);
  const builtIn = updateId !== null && updateId === uuid(headers['expo-embedded-update-id']);
  // With nothing published, or a roll-back, the built-in version is the latest.
  const published = pointer?.current && pointer.current.kind !== 'directive' ? pointer.current : null;
  const onLatest = published ? updateId !== null && updateId === uuid(published.id) : builtIn;
  return {
    check: { install, platform, runtimeVersion, updateId, builtIn, onLatest, failed: failedIds(headers['expo-recent-failed-update-ids']) },
    update: published && updateOf(published, platform, runtimeVersion)
  };
}

const isLocal = (host) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

function isSiteUrl(value) {
  try {
    const u = new URL(value);
    const safe = u.protocol === 'https:' || (u.protocol === 'http:' && isLocal(u.hostname));
    return safe && !u.username && !u.password && !u.search && !u.hash;
  } catch {
    return false;
  }
}

// ANALYTICS_URL_<CHANNEL> and ANALYTICS_SECRET_<CHANNEL>. The log line names the
// channel only: either value might be a secret pasted in the wrong place.
export function targetsFromEnv(env, log = console) {
  const targets = {};
  for (const channel of CHANNELS) {
    const url = env[`ANALYTICS_URL_${channel.toUpperCase()}`];
    const secret = env[`ANALYTICS_SECRET_${channel.toUpperCase()}`];
    if (!url && !secret) continue;
    // A secret that can't go in a header would fail every batch.
    if (isSiteUrl(url) && /^[!-~]+$/.test(secret ?? '')) targets[channel] = { url, secret };
    else log.warn(`app checks: the ${channel} settings are incomplete or not valid, so ${channel} isn't counted`);
  }
  // Each site should have its own, or one site's secret writes to another.
  for (const channels of Map.groupBy(Object.keys(targets), (c) => targets[c].secret).values()) {
    if (channels.length > 1) log.warn(`app checks: ${channels.join(' and ')} share a secret`);
  }
  return targets;
}

export function createChecks({
  targets = {},
  fetchImpl = fetch,
  everyMs = 30_000,
  most = 200,
  keep = 1000,
  timeoutMs = 5000,
  stopMs = 3000,
  // /manifest is public: made-up checks mustn't flood the site.
  hourly = 2000,
  retryMs = 30_000,
  now = () => performance.now(),
  log = console
} = {}) {
  // One queue a channel: install code -> { check, update }, or { off: true } for
  // one the site is to forget, oldest first.
  // `request` is the one in flight; `noted` counts the hour begun at `since`.
  const queues = new Map();
  for (const [channel, { url, secret } = {}] of Object.entries(targets)) {
    if (url && secret) queues.set(channel, { channel, url: `${url.replace(/\/+$/, '')}/api/internal/app-checks`, secret, waiting: new Map(), sending: null, request: null, retryAt: -Infinity, since: -Infinity, noted: 0 });
  }
  let stopped = false;
  let stopping = null;

  async function sendBatch(q) {
    const batch = [...q.waiting].slice(0, most);
    for (const [install] of batch) q.waiting.delete(install);
    const updates = new Map();
    const checks = batch.flatMap(([, { check }]) => check ?? []);
    // A site from before `off` reads the other two and leaves it.
    const off = batch.filter(([, entry]) => entry.off).map(([install]) => install);
    for (const [, { update }] of batch) if (update) updates.set(`${update.platform} ${update.runtimeVersion} ${update.id}`, update);
    // A controller of its own: a signal joined to one that outlives the batch
    // (AbortSignal.any) is never freed.
    const request = (q.request = new AbortController());
    const limit = setTimeout(() => request.abort(new DOMException('took too long', 'TimeoutError')), timeoutMs);
    limit.unref?.();
    let sent = false;
    try {
      const res = await fetchImpl(q.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${q.secret}`, 'content-type': 'application/json' },
        body: JSON.stringify({ checks, updates: [...updates.values()], off }),
        // Never carry the batch or the secret on to another address.
        redirect: 'error',
        signal: request.signal
      });
      await res.body?.cancel();
      sent = res.ok;
      if (!sent) log.error(`app checks: ${q.channel} batch dropped, HTTP ${res.status}`);
    } catch (e) {
      // The name only: a fetch error's message can quote the address or a header.
      log.error(`app checks: ${q.channel} batch dropped, ${e?.name}`);
    } finally {
      clearTimeout(limit);
      q.request = null;
    }
    if (!sent) q.retryAt = now() + retryMs;
  }

  // Sends while at least `least` are waiting, one request at a time, and not
  // for retryMs after a failure so a broken site isn't hammered.
  function send(q, least) {
    q.sending ??= (async () => {
      while (q.waiting.size >= least && !stopped && now() >= q.retryAt) await sendBatch(q);
    })().finally(() => (q.sending = null));
    return q.sending;
  }

  const flush = async () => {
    await Promise.all(
      [...queues.values()].map(async (q) => {
        await q.sending;
        await send(q, 1);
      })
    );
  };

  const timer = queues.size ? setInterval(() => queues.forEach((q) => send(q, 1)), everyMs) : null;
  timer?.unref();

  return {
    // headers: a /manifest request the server accepted. pointer: what it answered from.
    note(headers, pointer) {
      const q = queues.get(headers['expo-channel-name']);
      const clientId = uuid(headers['eas-client-id']);
      if (!q || !clientId || stopped) return;
      const install = crypto.createHmac('sha256', q.secret).update(clientId).digest('base64url');
      const choice = statsChoice(headers['expo-extra-params']);
      if (choice !== 'on') q.waiting.delete(install);
      if (choice === 'unknown') return;

      if (now() - q.since >= 3_600_000) {
        q.since = now();
        q.noted = 0;
      }
      if (++q.noted > hourly) {
        if (q.noted === hourly + 1) log.warn(`app checks: ${q.channel} is over ${hourly} an hour, the rest aren't counted`);
        return;
      }

      q.waiting.delete(install); // only the latest, at the back of the queue
      // "Off" is said at each check, so one that's lost is said again.
      q.waiting.set(install, choice === 'off' ? { off: true } : entryOf(install, headers, pointer));
      while (q.waiting.size > keep) q.waiting.delete(q.waiting.keys().next().value);
      // Later, so a full batch is never built while a request is being handled.
      if (q.waiting.size >= most) setImmediate(send, q, most);
    },

    flush,

    // Sends what's left, giving up after stopMs: Docker kills after 10 s.
    stop() {
      stopping ??= (async () => {
        clearInterval(timer);
        let deadline;
        await Promise.race([flush(), new Promise((resolve) => (deadline = setTimeout(resolve, stopMs)))]);
        clearTimeout(deadline);
        stopped = true;
        queues.forEach((q) => q.request?.abort());
      })();
      return stopping;
    }
  };
}
