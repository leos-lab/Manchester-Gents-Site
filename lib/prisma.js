// Prisma for both runtimes, through the node-pg driver adapter (no native
// query engine: see engineType in prisma/schema.prisma).
//
// - Node (next dev, next start, scripts, tests): one shared client on
//   DATABASE_URL.
// - Cloudflare Workers: one client per request on the Hyperdrive binding.
//   Workers can't reuse a database connection across requests, and Hyperdrive
//   does the pooling.
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const LOG = process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'];

// node-pg options from a Postgres URL. node-pg treats sslmode=require as
// "verify the certificate", but PinstripeHQ DB has a self-signed one: encrypt
// without verifying, as Prisma's own engine did. Prisma-only parameters
// (pgbouncer, connection_limit) are dropped; connection_limit becomes `max`.
export function pgOptions(connectionString) {
  const url = new URL(connectionString);
  const sslmode = url.searchParams.get('sslmode');
  const max = Number(url.searchParams.get('connection_limit')) || undefined;
  for (const key of ['sslmode', 'pgbouncer', 'connection_limit', 'pool_timeout', 'sslaccept']) {
    url.searchParams.delete(key);
  }
  return {
    connectionString: url.toString(),
    ...(sslmode && sslmode !== 'disable' ? { ssl: { rejectUnauthorized: false } } : {}),
    ...(max ? { max } : {})
  };
}

export function createPrismaClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set.');
  return new PrismaClient({ adapter: new PrismaPg(pgOptions(connectionString)), log: LOG });
}

const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

function nodeClient() {
  const g = globalThis;
  if (!g.__mgPrisma) g.__mgPrisma = createPrismaClient();
  return g.__mgPrisma;
}

// One client per request, keyed by the request's ExecutionContext.
const perRequest = new WeakMap();
function workersClient() {
  const { env, ctx } = getCloudflareContext();
  let client = perRequest.get(ctx);
  if (!client) {
    const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
    client = new PrismaClient({
      // max 3: one page can't take PgBouncer's whole pool of 10.
      adapter: new PrismaPg({ ...pgOptions(connectionString), maxUses: 1, max: 3 }),
      log: LOG
    });
    perRequest.set(ctx, client);
  }
  return client;
}

// `prisma.user.findMany(...)` etc. resolve the right client on each use.
const prisma = onWorkers
  ? new Proxy(
      {},
      {
        get(_, prop) {
          const client = workersClient();
          const value = client[prop];
          return typeof value === 'function' ? value.bind(client) : value;
        }
      }
    )
  : nodeClient();

export default prisma;
