// Manchester Gents chat server: WebSockets + Postgres, built to run on a home server.
import http from 'node:http';
import pg from 'pg';
import { WebSocketServer } from 'ws';
import { ChatHub } from './hub.js';
import { createStore } from './store.js';
import { createPusher } from './push.js';
import { createWebPusher } from './webPush.js';
import { createPreviewClient, parseWebsiteUrl } from './previewClient.js';
import { createReportEmailer, createReportReminder } from './reportEmail.js';

const {
  DATABASE_URL,
  CHAT_TOKEN_SECRET,
  EXPO_ACCESS_TOKEN,
  PORT = '8080',
  ALLOWED_ORIGINS = '',
  WEBSITE_URL,
  LINK_PREVIEW_SECRET,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
} = process.env;

if (!DATABASE_URL || !CHAT_TOKEN_SECRET) {
  console.error('DATABASE_URL and CHAT_TOKEN_SECRET are required.');
  process.exit(1);
}

// Link previews come from the website (WEBSITE_URL, with LINK_PREVIEW_SECRET);
// this server never opens members' links. The website also emails the club
// about reports, asked the same way, and reminds admins about open ones when
// this server's clock asks it to. All off without both, or if
// WEBSITE_URL isn't https (http only for localhost).
let requestPreview = null;
let emailReport = null;
let remindReports = null;
if (!WEBSITE_URL || !LINK_PREVIEW_SECRET) console.log('link previews and report emails off: WEBSITE_URL and LINK_PREVIEW_SECRET are not both set');
else if (!parseWebsiteUrl(WEBSITE_URL)) console.error('link previews and report emails off: WEBSITE_URL must be https (http only for localhost)');
else {
  requestPreview = createPreviewClient({ websiteUrl: WEBSITE_URL, secret: LINK_PREVIEW_SECRET });
  emailReport = createReportEmailer({ websiteUrl: WEBSITE_URL, secret: LINK_PREVIEW_SECRET });
  remindReports = createReportReminder({ websiteUrl: WEBSITE_URL, secret: LINK_PREVIEW_SECRET });
}

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 10 });
// An idle connection drops when the database restarts. Without this, Node ends
// the whole server; the pool itself opens a new connection when next asked.
pool.on('error', (e) => console.error('idle database connection lost', e.message));
const store = createStore(pool);
const expoPush = createPusher({ store, accessToken: EXPO_ACCESS_TOKEN });

// Browser notifications (Web Push): off without both VAPID keys.
let webPush = null;
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) console.log('web push off: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not both set');
else {
  try {
    webPush = createWebPusher({ store, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: 'mailto:hello@manchestergents.com' });
  } catch (e) {
    console.error('web push off: the VAPID keys are not valid', e.message);
  }
}
// Phones and browsers together; each pusher takes its own kind of target.
const sendPush = webPush ? (targets, msg) => Promise.all([expoPush(targets, msg), webPush.sendPush(targets, msg)]) : expoPush;
const hub = new ChatHub({ store, sendPush, secret: CHAT_TOKEN_SECRET, requestPreview, emailReport, sendWebPush: webPush?.toUsers ?? null });
const origins = ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

// Membership changes come from a trigger on EventSignup. LISTEN needs a direct
// (non-pooled) connection; reconnect if it drops. One reconnect per lost
// connection: 'error' and 'end' can both fire, and a failed connect fires
// 'error' too, which used to start two listeners (every message twice).
async function listen() {
  const client = new pg.Client({ connectionString: process.env.DIRECT_DATABASE_URL || DATABASE_URL });
  let retrying = false;
  const retry = (why) => {
    if (retrying) return;
    retrying = true;
    console.error('listen connection lost', why);
    client.end().catch(() => {});
    setTimeout(listen, 3000);
  };
  client.on('error', (e) => retry(e.message));
  client.on('end', () => retry('ended'));
  client.on('notification', (n) => {
    try {
      const payload = JSON.parse(n.payload);
      if (payload.type === 'membership') hub.onMembershipChange(payload);
      else if (payload.type === 'message_deleted') hub.onMessageDeleted(payload).catch((e) => console.error(e));
      else if (payload.type === 'message_created') hub.onMessageCreated(payload).catch((e) => console.error(e));
      else if (payload.type === 'room_changed') hub.onRoomChanged(payload).catch((e) => console.error(e));
      else if (payload.type === 'avatar_gone') hub.onAvatarGone(payload);
      else if (payload.type === 'user_changed') hub.onUserChanged(payload).catch((e) => console.error(e));
      else if (payload.type === 'session_version_changed') hub.onSessionVersionChanged();
      else if (payload.type === 'web_push') hub.onWebPush(payload).catch((e) => console.error('web push failed', e?.message || e));
    } catch (e) {
      console.error('bad notification', e);
    }
  });
  try {
    await client.connect();
    await client.query('LISTEN mg_chat');
    console.log('listening for membership changes');
  } catch (e) {
    retry(`connect failed: ${e.message}`);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    pool.query('SELECT 1')
      .then(() => { res.writeHead(200); res.end('ok'); })
      .catch(() => { res.writeHead(503); res.end('db down'); });
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 64 * 1024,
  // Browsers must be on the allow-list. Native apps send no Origin, except
  // iOS, whose WebSocket sends the chat server's own address; no web page is
  // served from here, so that origin is the app too.
  verifyClient: ({ origin, req }) =>
    !origin ||
    origins.length === 0 ||
    origins.includes(origin) ||
    origin === `https://${req.headers['x-forwarded-host'] || req.headers.host}`
});

wss.on('connection', (socket) => {
  const conn = {
    send: (obj) => socket.readyState === socket.OPEN && socket.send(JSON.stringify(obj)),
    close: () => socket.close()
  };
  hub.attach(conn);
  socket.isAlive = true;
  socket.on('pong', () => { socket.isAlive = true; });
  // Unauthenticated sockets get 10 seconds to send auth.
  const authTimer = setTimeout(() => { if (!conn.state.user) socket.close(4001, 'auth timeout'); }, 10_000);
  socket.on('message', (data) => hub.handle(conn, data.toString()));
  socket.on('close', () => { clearTimeout(authTimer); hub.detach(conn); });
});

// Drop dead connections (phones that lost signal) every 30s.
setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) { socket.terminate(); continue; }
    socket.isAlive = false;
    socket.ping();
  }
}, 30_000);

// The website knows which reports are due a reminder, and sends each once.
if (remindReports) setInterval(remindReports, 5 * 60_000);

listen();
server.listen(Number(PORT), () => console.log(`chat server on :${PORT}`));

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    wss.close();
    server.close(() => pool.end().then(() => process.exit(0)));
  });
}
