// Runs the site's real route handlers and middleware in plain Node, for tests
// of what a request gets back. A loader hook resolves "@/…" and imports
// without an extension (Next does that at build time) and puts stand-ins in
// for the outside world: an in-memory database (`db`), SMTP (`mail`), the
// NextAuth cookie (`cookie`) and Cloudflare. Nothing real is ever contacted.
import { register } from 'node:module';
import { existsSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).href;
const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;

const STANDINS = {
  [`${ROOT}lib/prisma.js`]: stand('export default globalThis.__site.db;'),
  [`${ROOT}lib/auth.js`]: stand('export const authOptions = {}; export const requireAuth = async () => null;'),
  [`${ROOT}lib/adminAlerts.js`]: stand('export const notifyAdmins = async () => {};'),
  [`${ROOT}lib/makeWebhook.js`]: stand(
    'export const sendMakeWebhook = async () => {}; export const buildMemberSignupPayload = () => ({}); export const buildEventSignupPayload = () => ({});'
  ),
  [`${ROOT}lib/chatNotify.js`]: stand('export const notifyChat = async () => {};'),
  [`${ROOT}lib/memberPhotoClaims.js`]: stand(
    'export class PhotoRefError extends Error {} export const assertRegistrationPhotos = async () => {}; export const claimRegistrationPhotos = async () => {};' +
      'export const assertProfilePhotos = async () => {}; export const deleteReplacedPhotos = async () => {};'
  ),
  'next-auth': stand('export const getServerSession = async () => globalThis.__site.cookie.session;'),
  'next-auth/jwt': stand('export const getToken = async () => globalThis.__site.cookie.token;'),
  nodemailer: stand('export default { createTransport: () => ({ sendMail: async (m) => { globalThis.__site.sendMail(m); return { messageId: "1" }; } }) };'),
  '@opennextjs/cloudflare': stand('export const getCloudflareContext = () => ({ env: {}, ctx: {} });')
};

register(
  stand(`
    const ROOT = ${JSON.stringify(ROOT)}, STANDINS = ${JSON.stringify(STANDINS)};
    import { existsSync } from 'node:fs';
    export async function resolve(specifier, context, next) {
      if (STANDINS[specifier]) return { url: STANDINS[specifier], shortCircuit: true };
      if (specifier === 'next/server') specifier = 'next/server.js';
      let url = null;
      if (specifier.startsWith('@/')) url = new URL(specifier.slice(2), ROOT);
      else if (specifier.startsWith('.') && context.parentURL?.startsWith(ROOT) && !context.parentURL.includes('/node_modules/')) url = new URL(specifier, context.parentURL);
      if (!url) return next(specifier, context);
      if (!existsSync(url)) url = new URL(url.href + '.js');
      if (STANDINS[url.href]) return { url: STANDINS[url.href], shortCircuit: true };
      return next(url.href, context);
    }`),
  import.meta.url
);

process.env.APP_TOKEN_SECRET = 'test-app-secret';
process.env.CHAT_TOKEN_SECRET = 'test-chat-secret';
process.env.NEXTAUTH_SECRET = 'test-nextauth-secret';
process.env.NEXTAUTH_URL = 'https://www.manchestergents.com';
process.env.MCR_BASE_URL = 'https://www.manchestergents.com';
delete process.env.EMAIL_REDIRECT_TO;
Object.assign(process.env, { SMTP_HOST: 'smtp.invalid', SMTP_PORT: '465', SMTP_USER: 'u', SMTP_PASS: 'p' });

// A table with the few Prisma calls these routes make: equality filters only.
function table(defaults = () => ({})) {
  const rows = [];
  let n = 0;
  const matches = (row, where = {}) => Object.entries(where).every(([k, v]) => (row[k] ?? null) === v);
  const find = (where) => rows.find((row) => matches(row, where)) || null;
  return {
    rows,
    findUnique: async ({ where }) => find(where),
    findFirst: async ({ where, orderBy } = {}) => {
      const found = rows.filter((row) => matches(row, where));
      if (orderBy?.createdAt === 'desc') found.sort((a, b) => b.createdAt - a.createdAt);
      return found[0] || null;
    },
    create: async ({ data }) => {
      const row = { id: `row${(n += 1)}`, createdAt: new Date(), ...defaults(), ...data };
      rows.push(row);
      return row;
    },
    update: async ({ where, data }) => Object.assign(find(where), data),
    updateMany: async ({ where, data }) => {
      const found = rows.filter((row) => matches(row, where));
      found.forEach((row) => Object.assign(row, data));
      return { count: found.length };
    },
    deleteMany: async ({ where }) => {
      const kept = rows.filter((row) => !matches(row, where));
      const count = rows.length - kept.length;
      rows.splice(0, rows.length, ...kept);
      return { count };
    }
  };
}

export const db = {
  user: table(() => ({ sessionVersion: 0, role: 'MEMBER', isPlaceholder: false })),
  emailVerificationToken: table(),
  passwordResetToken: table(),
  globalSetting: table(),
  $transaction: async (work) => (typeof work === 'function' ? work(db) : Promise.all(work)),
  // Only getMemberSessionState (lib/sessionVersion.js) uses raw SQL here: its
  // last value is the member's id.
  $queryRaw: async (strings, ...values) => {
    const user = db.user.rows.find((row) => row.id === values.at(-1));
    return user ? [{ ...user, userVersion: user.sessionVersion, globalVersion: null }] : [];
  }
};
// A link comes with its member, as the queries ask (`include: { user }`).
const plainFind = db.emailVerificationToken.findUnique;
db.emailVerificationToken.findUnique = async (query) => {
  const row = await plainFind(query);
  return row && { ...row, user: { ...db.user.rows.find((u) => u.id === row.userId) } };
};

export const mail = []; // what was sent: { to, subject, text, html }
export const cookie = { session: null, token: null };
const site = { db, cookie, mailFails: false, sendMail: (m) => {
  if (site.mailFails) throw new Error('SMTP is down');
  mail.push(m);
} };
globalThis.__site = site;
export const setMailFails = (fails) => { site.mailFails = fails; };

export function reset() {
  for (const t of [db.user, db.emailVerificationToken, db.passwordResetToken, db.globalSetting]) t.rows.length = 0;
  mail.length = 0;
  site.mailFails = false;
  cookie.session = null;
  cookie.token = null;
}

export const load = (path) => {
  const url = new URL(path, ROOT);
  if (!existsSync(url)) throw new Error(`No such file: ${path}`);
  return import(url.href);
};

// Signed in as this member, as the app is.
export async function appToken(user) {
  const { signAppToken } = await load('lib/appToken.js');
  return signAppToken({ sub: user.id, sv: '1', uv: user.sessionVersion });
}

export async function call(handler, { method = 'POST', body, token, params = {}, url = 'https://www.manchestergents.com/api/x', headers = {} } = {}) {
  const request = new Request(url, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
  });
  const res = await handler(request, { params: Promise.resolve(params) });
  return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) };
}
