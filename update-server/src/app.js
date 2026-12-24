// The Expo Updates protocol (v1) over a storage interface (src/r2.js).
// https://docs.expo.dev/technical-specs/expo-updates-1/
// Signatures are made by the publish tool; this server only passes on the
// exact bytes and signature it finds in the pointer, and never sees the key.
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { CHANNELS, PLATFORMS, assetObjectKey, isAssetKey, isRuntimeVersion, pointerKey } from './keys.js';
import { readBody } from './r2.js';

const PROTOCOL_HEADERS = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };

// A pointer read from storage, kept for ttlMs (misses too, so a channel with
// nothing published doesn't cost a storage read per app launch). Anyone can ask
// about made-up runtime versions, so it holds `max` at most, oldest out first.
export function createPointerCache({ storage, ttlMs = 30_000, now = Date.now, max = 500 }) {
  const cache = new Map();
  return async function getPointer(key) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const obj = await storage.get(key);
    const value = obj ? JSON.parse((await readBody(obj.body)).toString('utf8')) : null;
    cache.delete(key); // read again, so it's the newest
    cache.set(key, { at: now(), value });
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return value;
  };
}

// multipart/mixed with one part, as the protocol wants.
export function multipartBody(name, body, signature, boundary = crypto.randomBytes(16).toString('hex')) {
  const head = [`--${boundary}`, `content-disposition: form-data; name="${name}"`, 'content-type: application/json; charset=utf-8'];
  if (signature) head.push(`expo-signature: ${signature}`);
  const bytes = Buffer.concat([Buffer.from(head.join('\r\n') + '\r\n\r\n'), Buffer.from(body, 'utf8'), Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return { boundary, bytes };
}

export function createApp({ storage, channels = CHANNELS, cacheTtlMs = 30_000, now = Date.now, log = console, checks } = {}) {
  const getPointer = createPointerCache({ storage, ttlMs: cacheTtlMs, now });

  const text = (res, status, msg, extra = {}) => {
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...extra });
    res.end(msg + '\n');
  };

  // Always after the reply has gone, and nothing it does can reach it.
  const note = (headers, pointer) => {
    try {
      checks?.note(headers, pointer);
    } catch (e) {
      log.error('app check not noted', e?.name);
    }
  };

  async function manifest(req, res) {
    const h = req.headers;
    const platform = h['expo-platform'];
    const runtimeVersion = h['expo-runtime-version'];
    const channel = h['expo-channel-name'];
    const protocol = h['expo-protocol-version'];
    if (protocol !== '1') return text(res, 400, 'expo-protocol-version must be 1');
    if (!PLATFORMS.includes(platform)) return text(res, 400, 'expo-platform must be ios or android');
    if (!isRuntimeVersion(runtimeVersion)) return text(res, 400, 'bad or missing expo-runtime-version');
    if (!channels.includes(channel)) return text(res, 400, 'unknown or missing expo-channel-name');

    const pointer = await getPointer(pointerKey(channel, platform, runtimeVersion));
    const current = pointer?.current;
    if (!current) {
      res.writeHead(204, PROTOCOL_HEADERS);
      res.end();
      return note(h, pointer);
    }
    const part = current.kind === 'directive' ? 'directive' : 'manifest';
    const { boundary, bytes } = multipartBody(part, current.body, current.signature);
    res.writeHead(200, { ...PROTOCOL_HEADERS, 'content-type': `multipart/mixed; boundary=${boundary}`, 'content-length': bytes.length });
    res.end(bytes);
    note(h, pointer);
  }

  async function asset(req, res, key) {
    if (!isAssetKey(key)) return text(res, 400, 'bad asset key');
    const obj = await storage.get(assetObjectKey(key));
    if (!obj) return text(res, 404, 'not found');
    const headers = { 'content-type': obj.contentType || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' };
    if (obj.contentLength) headers['content-length'] = obj.contentLength;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      await obj.body?.cancel?.();
      return res.end();
    }
    if (obj.body instanceof Uint8Array) return res.end(obj.body);
    const stream = Readable.fromWeb(obj.body);
    stream.on('error', (e) => {
      log.error('asset stream failed', key, e.message);
      res.destroy(e);
    });
    stream.pipe(res);
  }

  return async function handle(req, res) {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'method not allowed', { allow: 'GET, HEAD' });
      if (pathname === '/health') return text(res, 200, 'ok');
      if (pathname === '/manifest') return await manifest(req, res);
      if (pathname.startsWith('/assets/')) return await asset(req, res, pathname.slice('/assets/'.length));
      return text(res, 404, 'not found');
    } catch (e) {
      log.error('request failed', req.method, req.url, e.message);
      if (!res.headersSent) text(res, 502, 'storage unavailable');
      else res.destroy(e);
    }
  };
}
