// Cloudflare R2 through its S3 API (path-style, region "auto"), signed with
// SigV4 by hand so the server has no dependencies. The same storage interface
// is faked in memory by the tests (test/fakeStorage.js):
//   get(key)    -> { body, contentType, contentLength } | null   (body: a web ReadableStream or bytes)
//   head(key)   -> { contentType, contentLength } | null
//   put(key, bytes, { contentType, cacheControl })
//   delete(key)
//   list(prefix) -> [{ key, lastModified: Date, size }]
import { signRequest, sha256Hex, uriEncode, EMPTY_SHA256 } from './sigv4.js';

export function createR2Storage({ endpoint, bucket, accessKeyId, secretAccessKey, region = 'auto', fetch = globalThis.fetch }) {
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey)
    throw new Error('R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required');
  const base = endpoint.replace(/\/+$/, '');
  const objectUrl = (key) => `${base}/${uriEncode(bucket)}/${key.split('/').map(uriEncode).join('/')}`;

  async function send(method, url, { body, headers = {} } = {}) {
    const payloadHash = body ? sha256Hex(body) : EMPTY_SHA256;
    const signed = signRequest({ method, url, headers, payloadHash, accessKeyId, secretAccessKey, region });
    delete signed.host; // fetch sets it from the URL
    return fetch(url, { method, headers: signed, body });
  }

  async function fail(res, what) {
    const text = await res.text().catch(() => '');
    const code = /<Code>([^<]+)<\/Code>/.exec(text)?.[1];
    throw new Error(`R2 ${what}: HTTP ${res.status}${code ? ` ${code}` : ''}`);
  }

  return {
    async get(key) {
      const res = await send('GET', objectUrl(key));
      if (res.status === 404) {
        await res.body?.cancel();
        return null;
      }
      if (!res.ok) await fail(res, `GET ${key}`);
      return { body: res.body, contentType: res.headers.get('content-type'), contentLength: Number(res.headers.get('content-length')) || undefined };
    },
    async head(key) {
      const res = await send('HEAD', objectUrl(key));
      if (res.status === 404) return null;
      if (!res.ok) await fail(res, `HEAD ${key}`);
      return { contentType: res.headers.get('content-type'), contentLength: Number(res.headers.get('content-length')) || undefined };
    },
    async put(key, bytes, { contentType = 'application/octet-stream', cacheControl } = {}) {
      const res = await send('PUT', objectUrl(key), { body: bytes, headers: { 'content-type': contentType, 'cache-control': cacheControl } });
      if (!res.ok) await fail(res, `PUT ${key}`);
      await res.body?.cancel();
    },
    async delete(key) {
      const res = await send('DELETE', objectUrl(key));
      if (!res.ok && res.status !== 404) await fail(res, `DELETE ${key}`);
      await res.body?.cancel();
    },
    async list(prefix) {
      const out = [];
      let token = null;
      do {
        const u = new URL(`${base}/${uriEncode(bucket)}`);
        u.searchParams.set('list-type', '2');
        u.searchParams.set('prefix', prefix);
        if (token) u.searchParams.set('continuation-token', token);
        const res = await send('GET', u.toString());
        if (!res.ok) await fail(res, `LIST ${prefix}`);
        const xml = await res.text();
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const field = (name) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(m[1])?.[1];
          out.push({ key: unescapeXml(field('Key')), lastModified: new Date(field('LastModified')), size: Number(field('Size')) });
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
          ? unescapeXml(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '')
          : null;
      } while (token);
      return out;
    }
  };
}

const unescapeXml = (s) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]);

// The whole body of a get() result as a Buffer.
export async function readBody(body) {
  if (body == null) return Buffer.alloc(0);
  if (body instanceof Uint8Array) return Buffer.from(body);
  return Buffer.from(await new Response(body).arrayBuffer());
}

// Storage settings from the environment (R2_ENDPOINT etc.).
export function r2FromEnv(env = process.env, fetchImpl) {
  return createR2Storage({
    endpoint: env.R2_ENDPOINT,
    bucket: env.R2_BUCKET || 'mg-app-updates',
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    fetch: fetchImpl
  });
}
