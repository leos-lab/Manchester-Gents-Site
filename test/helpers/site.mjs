// Runs the site's real route handlers, pages and middleware in plain Node, for
// tests of what a request gets back. A loader hook resolves "@/…" and imports
// without an extension (Next does that at build time) and puts stand-ins in
// for the outside world: an in-memory database (`db`), SMTP (`mail`), the
// NextAuth cookie (`cookie`), Stripe (`stripe`) and Cloudflare. Nothing real is
// ever contacted.
// JSX goes through esbuild (a dev dependency for this).
import { createRequire, register } from 'node:module';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';

const ROOT = new URL('../../', import.meta.url).href;
const resolved = (name) => pathToFileURL(createRequire(import.meta.url).resolve(name)).href;
const ESBUILD = resolved('esbuild');
const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;

const STANDINS = {
  [`${ROOT}lib/prisma.js`]: stand('export default globalThis.__site.db;'),
  [`${ROOT}lib/auth.js`]: stand('export const authOptions = {}; export const requireAuth = async () => globalThis.__site.cookie.admin || Response.json({ error: "Not authenticated" }, { status: 401 });'),
  [`${ROOT}lib/adminAlerts.js`]: stand('export const notifyAdmins = async (alert) => { globalThis.__site.alerts.push(alert); }; export const isTestMember = async (id) => Boolean((await globalThis.__site.db.user.findUnique({ where: { id } }))?.isTest);'),
  [`${ROOT}lib/makeWebhook.js`]: stand(
    'export const sendMakeWebhook = async () => {}; export const buildMemberSignupPayload = () => ({}); export const buildEventSignupPayload = () => ({});'
  ),
  [`${ROOT}lib/chatNotify.js`]: stand('export const notifyChat = async (notice) => { globalThis.__site.notices.push(notice); };'),
  [`${ROOT}lib/memberPhotoClaims.js`]: stand(
    'export class PhotoRefError extends Error {} export const assertRegistrationPhotos = async () => {}; export const claimRegistrationPhotos = async () => {};' +
      'export const assertProfilePhotos = async () => {}; export const deleteReplacedPhotos = async () => {};'
  ),
  // Needs a key set, like the real one.
  [`${ROOT}lib/support/stripe.js`]: stand(
    'export const getStripe = ({ quick = false } = {}) => { if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY isn’t set."); const { stripe } = globalThis.__site; return quick ? stripe.quick : stripe; };'
  ),
  'next-auth': stand('export const getServerSession = async () => globalThis.__site.cookie.session;'),
  // The real one, which only a bundler imports cleanly.
  'next-auth/providers/credentials': stand(`import provider from ${JSON.stringify(resolved('next-auth/providers/credentials'))}; export default provider.default;`),
  'next-auth/jwt': stand('export const getToken = async () => globalThis.__site.cookie.token;'),
  'next/navigation': stand(
    'export const redirect = (url) => { throw Object.assign(new Error(`redirect to ${url}`), { redirect: url }); };' +
      'export const notFound = () => { throw new Error("not found"); };' +
      'export const useRouter = () => ({}); export const usePathname = () => "/"; export const useSearchParams = () => new URLSearchParams();'
  ),
  'next/link': stand('export default ({ children, prefetch, ...props }) => globalThis.__site.createElement("a", props, children);'),
  'next/font/local': stand('export default () => ({ className: "", variable: "" });'),
  'next/headers': stand('export const headers = async () => new Headers({ host: globalThis.__site.host, ...globalThis.__site.headers }); export const cookies = async () => new Map();'),
  'next-auth/react': stand('export const useSession = () => ({ data: globalThis.__site.cookie.session, status: "authenticated", update: async () => {} }); export const getCsrfToken = async () => ""; export const signOut = async () => {}; export const signIn = async () => {};'),
  // The picture itself isn't drawn: `element` and `options` say what would be.
  'next/og': stand('export class ImageResponse extends Response { constructor(element, options = {}) { super("png", { headers: options.headers }); Object.assign(this, { element, options }); } }'),
  nodemailer: stand('export default { createTransport: ({ host }) => ({ sendMail: async (m) => { globalThis.__site.sendMail(m, host); return { messageId: "1" }; } }) };'),
  '@opennextjs/cloudflare': stand('export const getCloudflareContext = () => ({ env: globalThis.__site.workerEnv, ctx: {}, cf: globalThis.__site.cf });')
};

register(
  stand(`
    const ROOT = ${JSON.stringify(ROOT)}, STANDINS = ${JSON.stringify(STANDINS)};
    import { existsSync, readFileSync, statSync } from 'node:fs';
    import { transform } from ${JSON.stringify(ESBUILD)};
    export async function resolve(specifier, context, next) {
      if (STANDINS[specifier]) return { url: STANDINS[specifier], shortCircuit: true };
      if (specifier === 'next/server') specifier = 'next/server.js';
      let url = null;
      if (specifier.startsWith('@/')) url = new URL(specifier.slice(2), ROOT);
      else if (specifier.startsWith('.') && context.parentURL?.startsWith(ROOT) && !context.parentURL.includes('/node_modules/')) url = new URL(specifier, context.parentURL);
      if (!url) return next(specifier, context);
      const file = [url.href, url.href + '.js', url.href + '/index.js'].find((href) => existsSync(new URL(href)) && !statSync(new URL(href)).isDirectory());
      url = new URL(file || url);
      if (STANDINS[url.href]) return { url: STANDINS[url.href], shortCircuit: true };
      return next(url.href, context);
    }
    export async function load(url, context, next) {
      if (!url.startsWith(ROOT) || url.includes('/node_modules/')) return next(url, context);
      if (url.endsWith('.css')) {
        return { format: 'module', shortCircuit: true, source: 'export default new Proxy({}, { get: (_, name) => String(name) });' };
      }
      if (!/\\/(app|components)\\/.*\\.js$/.test(url)) return next(url, context);
      const { code } = await transform(readFileSync(new URL(url), 'utf8'), { loader: 'jsx', jsx: 'automatic', format: 'esm' });
      return { format: 'module', shortCircuit: true, source: code };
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

// Two dates are the same when their times are.
const same = (a, b) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
const sameIn = (mode) => (a, b) => (mode === 'insensitive' ? String(a).toLowerCase() === String(b).toLowerCase() : same(a, b));
// A table with the few Prisma calls these routes make, and the few filters.
const FILTERS = {
  equals: (value, wanted, { mode }) => sameIn(mode)(value, wanted),
  // As in SQL, a missing value is neither side of a limit.
  lt: (value, limit) => value != null && value < limit,
  lte: (value, limit) => value != null && value <= limit,
  gt: (value, limit) => value != null && value > limit,
  gte: (value, limit) => value != null && value >= limit,
  in: (value, list, { mode }) => list.some((each) => sameIn(mode)(value, each)),
  notIn: (value, list, { mode }) => !list.some((each) => sameIn(mode)(value, each)),
  // Nor is it "not" something, only not null.
  not: (value, other) => value != null && !same(value, other),
  startsWith: (value, start) => value != null && String(value).startsWith(start),
  contains: (value, part) => value != null && String(value).includes(part),
  // A list of plain values.
  has: (value, wanted) => (value || []).includes(wanted),
  hasSome: (value, wanted) => (value || []).some((each) => wanted.includes(each)),
  // A list of related rows, on the row itself.
  some: (value, wanted) => (value || []).some((row) => matchesOne(row, wanted)),
  none: (value, wanted) => !FILTERS.some(value, wanted),
  mode: () => true
};
const isFilter = (v) => v !== null && typeof v === 'object' && !(v instanceof Date);
function matchesOne(value, wanted) {
  if (!isFilter(wanted)) return same(value ?? null, wanted);
  return Object.entries(wanted).every(([op, arg]) => {
    // A row holding its relation (`message: { imageUrl }`).
    if (!FILTERS[op] && value && typeof value === 'object') return op === 'OR' ? arg.some((each) => matchesOne(value, each)) : matchesOne(value[op], arg);
    if (!FILTERS[op]) throw new Error(`The test database doesn't know the filter "${op}".`);
    return FILTERS[op](value, arg, wanted);
  });
}
// Columns that are unique together, by their name in Prisma (`kind_targetId_reporterId: { … }`).
const isPair = (row, k, v) => k.includes('_') && !(k in row) && isFilter(v);
const matches = (row, where = {}) => Object.entries(where).every(([k, v]) => (k === 'OR' ? v.some((each) => matches(row, each)) : k === 'AND' ? [v].flat().every((each) => matches(row, each)) : k === 'NOT' ? !matches(row, v) : isPair(row, k, v) ? matches(row, v) : matchesOne(row[k], v)));
const countAll = (list, wanted) => (list || []).filter((row) => matches(row, wanted.where)).length;
// Only the columns asked for, so code that forgot one doesn't pass here. A
// relation is on the row itself, as for the filters.
function pick(row, select) {
  const columns = Object.entries(select).filter(([, wanted]) => wanted);
  return Object.fromEntries(
    columns.map(([name, wanted]) => {
      if (name === '_count') return [name, Object.fromEntries(Object.entries(wanted.select).map(([list, all]) => [list, countAll(row[list], all)]))];
      const value = row[name] ?? null;
      if (wanted === true || !value) return [name, value];
      return [name, Array.isArray(value) ? value.filter((each) => matches(each, wanted.where)).map((each) => pick(each, wanted.select)) : pick(value, wanted.select)];
    })
  );
}
// By plain columns, the first that differs deciding. Missing values are last.
const sorted = (rows, orderBy) => {
  const by = [orderBy || []].flat().flatMap(Object.entries);
  // Or by one of a related row, on the row itself (`event: { startTime: 'asc' }`).
  if (by.some(([, way]) => typeof way === 'object')) {
    const [[relation, [[name, way]]]] = by.map(([relation, inner]) => [relation, Object.entries(inner)]);
    return sorted(rows.map((row) => ({ row, by: row[relation][name] })), { by: way }).map(({ row }) => row);
  }
  if (by.some(([, way]) => way !== 'asc' && way !== 'desc')) throw new Error('The test database only sorts by columns.');
  const compare = (a, b) => (same(a ?? null, b ?? null) ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : 1);
  return [...rows].sort((a, b) => by.reduce((order, [name, way]) => order || (way === 'desc' ? -1 : 1) * compare(a[name], b[name]), 0));
};
// `keys`: what no two rows may share besides `id`, each a list of columns.
function table(defaults = () => ({}), ...keys) {
  const rows = [];
  let n = 0;
  const find = (where) => rows.find((row) => matches(row, where)) || null;
  const clashes = (row, others) =>
    [['id'], ...keys].some((key) => others.some((other) => key.every((column) => row[column] != null && same(row[column], other[column]))));
  const newRow = (data) => ({ id: `row${(n += 1)}`, createdAt: new Date(), ...defaults(), ...data });
  // What's read is a copy, as from a real database: a later update doesn't change it.
  const copy = (row) => row && { ...row };
  const chosen = (row, select) => (row && select ? pick(row, select) : copy(row));
  const duplicate = () => Object.assign(new Error('Unique constraint failed.'), { code: 'P2002' });
  return {
    rows,
    findUnique: async ({ where, select }) => chosen(find(where), select),
    findMany: async ({ where, select, orderBy, take } = {}) =>
      sorted(rows.filter((row) => matches(row, where)), orderBy).slice(0, take).map((row) => (select ? pick(row, select) : copy(row))),
    // Each set of values of these columns, with how many rows or the lowest of a column.
    groupBy: async ({ by, where, _count, _min }) => {
      const groups = new Map();
      for (const row of rows.filter((each) => matches(each, where))) {
        const key = JSON.stringify(by.map((column) => row[column]));
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return [...groups.values()].map((group) => ({
        ...Object.fromEntries(by.map((column) => [column, group[0][column]])),
        ...(_count ? { _count: { _all: group.length } } : {}),
        ...(_min ? { _min: Object.fromEntries(Object.keys(_min).map((column) => [column, sorted(group, { [column]: 'asc' })[0][column]])) } : {})
      }));
    },
    count: async ({ where } = {}) => rows.filter((row) => matches(row, where)).length,
    findFirst: async ({ where, select, orderBy } = {}) => chosen(sorted(rows.filter((row) => matches(row, where)), orderBy)[0] || null, select),
    create: async ({ data }) => {
      const row = newRow(data);
      if (clashes(row, rows)) throw duplicate();
      rows.push(row);
      return row;
    },
    // All or none, unless duplicates are to be skipped.
    createMany: async ({ data, skipDuplicates }) => {
      const added = [];
      for (const each of data) {
        const row = newRow(each);
        if (!clashes(row, rows) && !clashes(row, added)) added.push(row);
        else if (!skipDuplicates) throw duplicate();
      }
      rows.push(...added);
      return { count: added.length };
    },
    update: async ({ where, data }) => {
      const row = find(where);
      if (!row) throw Object.assign(new Error('No row to update.'), { code: 'P2025' });
      const plain = Object.entries(data).map(([k, v]) => [k, v?.increment ? row[k] + v.increment : v]);
      return Object.assign(row, Object.fromEntries(plain));
    },
    // Prisma makes one statement of it only when there's something to update:
    // otherwise another request can get in between.
    upsert: async function ({ where, create, update }) {
      const nothing = !Object.keys(update).length && !find(where);
      if (nothing) await new Promise((resolve) => setImmediate(resolve));
      if (nothing) return this.create({ data: create });
      return find(where) ? this.update({ where, data: update }) : this.create({ data: create });
    },
    delete: async ({ where }) => {
      const row = find(where);
      if (!row) throw new Error('No row to delete.');
      rows.splice(rows.indexOf(row), 1);
      return row;
    },
    updateMany: async ({ where, data }) => {
      const found = rows.filter((row) => matches(row, where));
      for (const row of found) {
        // One more in a list of plain values, or a new value.
        for (const [name, value] of Object.entries(data)) row[name] = value?.push === undefined || Array.isArray(value) ? value : [...(row[name] || []), value.push];
      }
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
  user: table(() => ({ sessionVersion: 0, role: 'MEMBER', isPlaceholder: false, whatsNewSeenAt: null })),
  event: table(() => ({ published: true, isTest: false, endTime: null })),
  eventSignup: table(() => ({ status: 'CONFIRMED', checkedInAt: null })),
  emailVerificationToken: table(),
  passwordResetToken: table(),
  pushToken: table(),
  webPushSubscription: table(),
  globalSetting: table(),
  announcement: table(),
  notification: table(() => ({ readAt: null, path: null })),
  userBlock: table(),
  heldPhoto: table(() => ({ kind: 'CHAT', releasedAt: null, lockedAt: null, hiddenAt: null, reportedAt: null, senderId: null, sentAt: null, keptRef: null, hiddenIds: [], pastRefs: [], wasAt: null, triedAt: new Date(), removedAt: null, returningAt: null, replacedAt: null, stoppedAt: null, saidSexual: false, unchecked: false, wasLocked: false }), ['imageUrl']),
  undoneLock: table(() => ({ undoneAt: new Date() })),
  contentReport: table(() => ({ status: 'OPEN', heldPhotoId: null, reporterId: null, againById: null }), ['kind', 'targetId', 'reporterId']),
  chatRoom: table(() => ({ photoUrl: null, photoSetById: null, photoSetAt: null })),
  linkPreview: table(undefined, ['url']),
  chatMessage: table(() => ({ deletedAt: null })),
  chatReport: table(() => ({ status: 'OPEN' })),
  supporter: table(() => ({ stripeCustomerId: null, subscriptionId: null, status: null, amountPence: null, since: null, paidUntil: null, endsAt: null, shown: true, checkoutAt: null })),
  betaRequest: table(() => ({ status: 'PENDING' })),
  betaTester: table(() => ({ userId: null, email: null, invitedAt: null, googleEmail: null, googleAddedAt: null, lastSeenAt: null })),
  betaTesterTick: table(),
  betaFeedback: table(() => ({ status: 'NEW' })),
  signIn: table(() => ({ signedInAt: new Date(), lastUsedAt: new Date(), endedAt: null, osVersion: null, appVersion: null })),
  signInOptOut: table(undefined, ['userId']),
  activityDay: table(undefined, ['day']),
  pageVisit: table(),
  webJoin: table(),
  appInstall: table(() => ({ failedUpdateIds: [], firstSeenAt: new Date(), lastSeenAt: new Date() })),
  appInstallUpdate: table(() => ({ firstSeenAt: new Date() }), ['installId', 'updateId']),
  appUpdate: table(),
  securityCount: table(),
  $transaction: async (work) => (typeof work === 'function' ? work(db) : Promise.all(work)),
  // Two use raw SQL here: the report's count of earlier visitors, given two days
  // (lib/analytics/report.js), and getMemberSessionState (lib/sessionVersion.js),
  // whose last value is the member's id.
  $queryRaw: async (strings, ...values) => {
    if (strings.join('').includes('"PageVisit"')) {
      const [from, to] = values.map((day) => new Date(`${day}T00:00:00Z`));
      const days = Map.groupBy(db.pageVisit.rows.filter(({ day }) => day >= from && day < to), ({ day }) => day.getTime());
      const each = [...days.values()].map((rows) => ({ visitors: new Set(rows.map((row) => row.visitor)).size, visits: rows.length }));
      return [{ visitors: each.reduce((sum, { visitors }) => sum + visitors, 0), busiest: Math.max(0, ...each.map(({ visits }) => visits)) }];
    }
    const user = db.user.rows.find((row) => row.id === values.at(-1));
    return user ? [{ ...user, userVersion: user.sessionVersion, globalVersion: null }] : [];
  }
};
// Deleting a member takes these with it (onDelete: Cascade).
const deleteUser = db.user.delete;
db.user.delete = async (query) => {
  const user = await deleteUser(query);
  for (const table of [db.signIn, db.signInOptOut]) await table.deleteMany({ where: { userId: user.id } });
  return user;
};
// And a copy of the app takes what it has run.
const deleteInstalls = db.appInstall.deleteMany;
db.appInstall.deleteMany = async (query) => {
  const gone = db.appInstall.rows.filter((row) => matches(row, query.where)).map((row) => row.id);
  await db.appInstallUpdate.deleteMany({ where: { installId: { in: gone } } });
  return deleteInstalls(query);
};
// A link comes with its member, as the queries ask (`include: { user }`).
for (const links of [db.emailVerificationToken, db.passwordResetToken]) {
  const plainFind = links.findUnique;
  links.findUnique = async (query) => {
    const row = await plainFind(query);
    return row && { ...row, user: { ...db.user.rows.find((u) => u.id === row.userId) } };
  };
}

// An error as Stripe's library throws it. `type` is the class's name.
export const stripeError = (type, details = {}) => Object.assign(new Error(details.message || type), { type, ...details });
const missing = (what, param) => stripeError('StripeInvalidRequestError', { code: 'resource_missing', param, message: `No such ${what}` });

// The names each call may be given: the ones we send, each checked against the
// types of the installed version (node_modules/stripe/esm/resources). Anything
// else is refused, as Stripe does, so a name that a new version drops can't go
// unnoticed. Add one only after finding it in the types.
const STRIPE_PARAMS = {
  'customers.create': ['email', 'metadata'],
  'customers.del': [],
  'customers.retrieve': [],
  'customers.update': ['email'],
  'checkout.sessions.create': [
    'allowed_payment_method_types',
    'branding_settings',
    'custom_text',
    'customer',
    'expires_at',
    'line_items',
    'locale',
    'mode',
    'redirect_on_completion',
    'return_url',
    'subscription_data',
    'ui_mode'
  ],
  'checkout.sessions.list': ['customer', 'limit', 'status'],
  'checkout.sessions.retrieve': [],
  'checkout.sessions.expire': [],
  'subscriptions.list': ['customer', 'limit', 'status'],
  'subscriptions.update': ['cancel_at', 'cancel_at_period_end', 'items', 'metadata', 'proration_behavior'],
  'subscriptions.retrieve': ['expand'],
  'subscriptions.cancel': ['cancellation_details', 'invoice_now', 'prorate'],
  'invoices.list': ['customer', 'limit', 'status', 'subscription'],
  'invoices.retrieve': [],
  'invoices.voidInvoice': [],
  'invoicePayments.list': ['invoice', 'status'],
  'refunds.create': ['metadata', 'payment_intent'],
  'billingPortal.sessions.create': ['customer', 'return_url']
};

// A Stripe account in memory. Every call lands in `calls` as [name, ...what was
// passed]. A test sets it up through the `rows` of `subscriptions`, `invoices`
// (oldest first), `invoicePayments` and `checkout.sessions`, deletes a customer
// by adding its id to `deleted`, makes one that the key doesn't know (another
// account's) by adding it to `unknown`, and breaks it with `fail = error` (every call) or `failOn['subscriptions.cancel']
// = error` (that call; a function gets the arguments and returns an error or
// nothing). `quickCalls` has the names of those made by the client that gives up
// soon.
function fakeStripe() {
  const byKey = new Map(); // customers, and what was asked, by idempotency key
  let customers = 0;
  const account = { calls: [], deleted: new Set(), unknown: new Set(), created: {}, emails: {}, quickCalls: [], fail: null, failOn: {} };
  const call = (name, work) => async (...args) => {
    account.calls.push([name, ...structuredClone(args)]);
    // They come first, or after an id.
    const params = typeof args[0] === 'string' ? args[1] : args[0];
    const unknown = Object.keys(params || {}).find((param) => !STRIPE_PARAMS[name].includes(param));
    if (unknown) throw stripeError('StripeInvalidRequestError', { code: 'parameter_unknown', param: unknown, message: `Received unknown parameter: ${unknown}` });
    const planned = account.failOn[name];
    const error = account.fail || (typeof planned === 'function' ? planned(...args) : planned);
    if (error) throw error;
    return structuredClone(work(...args));
  };
  // The same error for both: only customers.retrieve tells them apart.
  const needsCustomer = (id, param = 'customer') => {
    if (account.deleted.has(id) || account.unknown.has(id)) throw missing('customer', param);
  };

  const subs = [];
  const liveSub = (id) => {
    const sub = subs.find((s) => s.id === id && s.status !== 'canceled');
    if (!sub) throw missing('subscription', 'id');
    return sub;
  };
  const invoices = [];
  const findInvoice = (id) => {
    const invoice = invoices.find((i) => i.id === id);
    if (!invoice) throw missing('invoice', 'id');
    return invoice;
  };
  const payments = [];
  const refunds = [];
  const refundAnswers = new Map(); // by idempotency key
  const pages = [];
  const findPage = (id) => {
    const page = pages.find((p) => p.id === id);
    if (!page) throw missing('checkout.session', 'session');
    return page;
  };

  // The same account; it only notes which calls came this way.
  const noting = (part, path = []) =>
    new Proxy(part, {
      get(target, key) {
        const value = target[key];
        if (typeof value === 'function') return (...args) => { account.quickCalls.push([...path, key].join('.')); return value(...args); };
        return value && typeof value === 'object' ? noting(value, [...path, key]) : value;
      }
    });
  account.quick = noting(account);

  return Object.assign(account, {
    customers: {
      create: call('customers.create', (params, { idempotencyKey } = {}) => {
        const asked = JSON.stringify(params);
        if (!byKey.has(idempotencyKey)) byKey.set(idempotencyKey, { asked, customer: { id: `cus_${(customers += 1)}`, ...params } });
        const before = byKey.get(idempotencyKey);
        if (before.asked !== asked) throw stripeError('StripeIdempotencyError', { message: 'Keys can only be used with the same parameters.' });
        return before.customer;
      }),
      update: call('customers.update', (id, params) => {
        needsCustomer(id, 'id');
        return { id, ...params };
      }),
      // A deleted one is still found, as this and nothing more. Made just now,
      // unless `created` says when. `emails` has its address: without one, it's at
      // example.com, where we never write.
      retrieve: call('customers.retrieve', (id) => {
        if (account.unknown.has(id)) throw missing('customer', 'id');
        return { id, object: 'customer', ...(account.deleted.has(id) ? { deleted: true } : { email: account.emails[id] ?? 'member@example.com', created: Math.floor((account.created[id] ?? Date.now()) / 1000) }) };
      }),
      del: call('customers.del', (id) => {
        needsCustomer(id, 'id');
        account.deleted.add(id);
        for (const sub of subs) if (sub.customer === id) sub.status = 'canceled';
        return { id, object: 'customer', deleted: true };
      })
    },
    checkout: {
      sessions: {
        rows: pages,
        create: call('checkout.sessions.create', ({ customer }) => {
          needsCustomer(customer);
          const id = `cs_${pages.length + 1}`;
          pages.push({ id, customer, status: 'open', url: null, client_secret: `${id}_secret_madeup` });
          return pages.at(-1);
        }),
        list: call('checkout.sessions.list', ({ customer, status }) => {
          needsCustomer(customer);
          return { data: pages.filter((p) => p.customer === customer && (!status || p.status === status)) };
        }),
        retrieve: call('checkout.sessions.retrieve', (id) => findPage(id)),
        expire: call('checkout.sessions.expire', (id) => {
          const page = findPage(id);
          if (page.status !== 'open') throw stripeError('StripeInvalidRequestError', { message: 'Only open sessions can be expired.' });
          return Object.assign(page, { status: 'expired' });
        })
      }
    },
    subscriptions: {
      rows: subs,
      list: call('subscriptions.list', ({ customer, status }) => {
        needsCustomer(customer);
        return { data: subs.filter((s) => s.customer === customer && (status === 'all' || s.status !== 'canceled')) };
      }),
      update: call('subscriptions.update', (id, { items = [], cancel_at: endsAt, cancel_at_period_end: atPeriodEnd, metadata }) => {
        const sub = liveSub(id);
        // Only the keys given change, and an empty value takes one away.
        if (metadata) sub.metadata = Object.fromEntries(Object.entries({ ...sub.metadata, ...metadata }).filter(([, value]) => value !== ''));
        for (const { id: itemId, price_data: price } of items) {
          sub.items.data.find((item) => item.id === itemId).price = { unit_amount: price.unit_amount };
        }
        if (endsAt === '') sub.cancel_at = null;
        // Stripe fills in the date as well.
        if (atPeriodEnd !== undefined) Object.assign(sub, { cancel_at_period_end: atPeriodEnd, cancel_at: atPeriodEnd ? sub.items.data[0].current_period_end : null, canceled_at: atPeriodEnd ? Math.floor(Date.now() / 1000) : null });
        return sub;
      }),
      // Unlike the other two, it also finds one that has ended. That always says when.
      retrieve: call('subscriptions.retrieve', (id, { expand = [] } = {}) => {
        const found = subs.find((s) => s.id === id);
        if (!found) throw missing('subscription', 'id');
        const sub = found.status === 'canceled' ? { ended_at: Math.floor(Date.now() / 1000), ...found } : found;
        return expand.includes('latest_invoice') ? { ...sub, latest_invoice: invoices.find((i) => i.id === sub.latest_invoice) || null } : sub;
      }),
      // Its invoices stay as they are: a draft is a draft for good, and an open
      // one can still be paid.
      cancel: call('subscriptions.cancel', (id, { cancellation_details: { comment = null } = {} } = {}) =>
        Object.assign(liveSub(id), { status: 'canceled', canceled_at: Math.floor(Date.now() / 1000), ended_at: Math.floor(Date.now() / 1000), cancellation_details: { comment, feedback: null, reason: 'cancellation_requested' } })
      )
    },
    invoices: {
      rows: invoices,
      list: call('invoices.list', ({ subscription, customer, status, limit }) => {
        needsCustomer(customer);
        const theirs = (i) => (!subscription || i.parent?.subscription_details.subscription === subscription) && (!customer || i.customer === customer);
        return { data: invoices.filter((i) => theirs(i) && (!status || i.status === status)).reverse().slice(0, limit) }; // newest first
      }),
      retrieve: call('invoices.retrieve', (id) => findInvoice(id)),
      // As the sandbox answered on 2026-12-22, without any `code`. A failing
      // subscription that hasn't been cancelled has nothing left unpaid then, so
      // it's active again.
      voidInvoice: call('invoices.voidInvoice', (id) => {
        const invoice = findInvoice(id);
        if (invoice.status === 'paid') throw stripeError('StripeInvalidRequestError', { message: 'Invoices with `paid` payments cannot be voided.' });
        if (!['open', 'uncollectible'].includes(invoice.status)) throw stripeError('StripeInvalidRequestError', { message: 'You can only pass in open invoices. This invoice isn’t open.' });
        const sub = subs.find((s) => s.id === invoice.parent?.subscription_details.subscription);
        if (sub?.status === 'past_due') sub.status = 'active';
        return Object.assign(invoice, { status: 'void' });
      })
    },
    invoicePayments: {
      rows: payments,
      list: call('invoicePayments.list', ({ invoice, status }) => ({ data: payments.filter((p) => p.invoice === invoice && p.status === status) }))
    },
    refunds: {
      rows: refunds,
      // A key's first answer is given again, even a refusal, and the key is
      // refused with anything else asked.
      create: call('refunds.create', (params, { idempotencyKey } = {}) => {
        const asked = JSON.stringify(params);
        const before = refundAnswers.get(idempotencyKey);
        if (before && before.asked !== asked) throw stripeError('StripeIdempotencyError', { message: 'Keys can only be used with the same parameters.' });
        const answer = before || { asked };
        if (!before) {
          if (refunds.some((r) => r.payment_intent === params.payment_intent && r.status !== 'failed')) {
            answer.error = stripeError('StripeInvalidRequestError', { code: 'charge_already_refunded', message: 'This charge has already been refunded.' });
          } else {
            answer.refund = { id: `re_${refunds.length + 1}`, status: 'succeeded', ...params };
            refunds.push(answer.refund);
          }
          if (idempotencyKey) refundAnswers.set(idempotencyKey, answer);
        }
        if (answer.error) throw answer.error;
        return answer.refund;
      })
    },
    billingPortal: {
      sessions: {
        create: call('billingPortal.sessions.create', ({ customer }) => {
          needsCustomer(customer);
          return { url: `https://billing.stripe.test/${customer}` };
        })
      }
    }
  });
}

export const mail = []; // what was sent: { to, subject, text, html }
export const mailHosts = []; // the mail server each of those went through
export const cookie = { session: null, token: null, admin: null }; // admin: for requireAuth('ADMIN')
export const notices = []; // what the chat server was told (lib/chatNotify.js)
export const alerts = []; // what admins were told (lib/adminAlerts.js)
export const workerEnv = {}; // the Worker's bindings, such as a rate limit
export const setCf = (cf) => { site.cf = cf; }; // what Cloudflare knows about a request
export const setHost = (host) => { site.host = host; }; // which copy of the site the pages think they're on
const site = { host: 'www.manchestergents.com', headers: {}, db, cookie, notices, alerts, workerEnv, createElement, mailFails: false, sendMail: (m, host) => {
  if (typeof site.mailFails === 'string' ? site.mailFails === host : site.mailFails) throw site.mailFails instanceof Error ? site.mailFails : new Error('SMTP is down');
  mail.push(m);
  mailHosts.push(host);
} };
globalThis.__site = site;
export let stripe = (site.stripe = fakeStripe()); // a new account after each reset()
// true, an error to fail with, or the one mail server that's down.
export const setMailFails = (fails) => { site.mailFails = fails; };

export function reset() {
  const tables = [db.user, db.event, db.eventSignup, db.emailVerificationToken, db.passwordResetToken, db.pushToken, db.webPushSubscription, db.globalSetting, db.announcement, db.notification, db.userBlock, db.supporter, db.heldPhoto, db.undoneLock, db.contentReport, db.chatRoom, db.linkPreview, db.chatMessage, db.chatReport, db.betaRequest, db.betaTester, db.betaTesterTick, db.betaFeedback,
    db.signIn, db.signInOptOut, db.activityDay, db.pageVisit, db.webJoin, db.appInstall, db.appInstallUpdate, db.appUpdate, db.securityCount];
  // A test file may have put its own in place of one.
  for (const t of tables) if (t.rows) t.rows.length = 0;
  mail.length = 0;
  mailHosts.length = 0;
  notices.length = 0;
  alerts.length = 0;
  for (const name of Object.keys(workerEnv)) delete workerEnv[name];
  site.mailFails = false;
  site.host = 'www.manchestergents.com';
  site.headers = {};
  site.cf = undefined;
  stripe = site.stripe = fakeStripe();
  cookie.session = null;
  cookie.token = null;
  cookie.admin = null;
}

export const load = (path) => {
  const url = new URL(path, ROOT);
  if (!existsSync(url)) throw new Error(`No such file: ${path}`);
  return import(url.href);
};

// Signed in as this member, as the app is. `days`: how long ago; `sid`: the
// sign-in it was noted as.
export async function appToken(user, { days = 0, sid } = {}) {
  const { signAppToken } = await load('lib/appToken.js');
  const { now } = Date;
  Date.now = () => now() - days * 24 * 60 * 60 * 1000;
  try {
    return signAppToken({ sub: user.id, sv: '1', uv: user.sessionVersion, sid });
  } finally {
    Date.now = now;
  }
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
