// An in-memory stand-in for R2 (the storage interface in src/r2.js), and a
// server on a random port.
import http from 'node:http';
import { createApp } from '../src/app.js';

export function fakeStorage({ streams = false } = {}) {
  const objects = new Map();
  const calls = { get: 0, head: 0, put: 0, delete: 0, list: 0 };
  const body = (bytes) =>
    streams
      ? new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(bytes));
            c.close();
          }
        })
      : new Uint8Array(bytes);
  return {
    objects,
    calls,
    set(key, value, { contentType = 'application/octet-stream', lastModified = new Date() } = {}) {
      objects.set(key, { bytes: Buffer.from(typeof value === 'string' ? value : value), contentType, lastModified });
    },
    async get(key) {
      calls.get++;
      const o = objects.get(key);
      return o ? { body: body(o.bytes), contentType: o.contentType, contentLength: o.bytes.length } : null;
    },
    async head(key) {
      calls.head++;
      const o = objects.get(key);
      return o ? { contentType: o.contentType, contentLength: o.bytes.length } : null;
    },
    async put(key, bytes, { contentType = 'application/octet-stream' } = {}) {
      calls.put++;
      objects.set(key, { bytes: Buffer.from(bytes), contentType, lastModified: new Date() });
    },
    async delete(key) {
      calls.delete++;
      objects.delete(key);
    },
    async list(prefix) {
      calls.list++;
      return [...objects.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, o]) => ({ key, lastModified: o.lastModified, size: o.bytes.length }));
    }
  };
}

export async function startServer(options) {
  const server = http.createServer(createApp({ log: { error() {} }, ...options }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

export const RUNTIME = 'aa748112b5094a1e8baebffed0c3f09826837a23';

export const updateHeaders = (over = {}) => ({
  'expo-platform': 'ios',
  'expo-runtime-version': RUNTIME,
  'expo-channel-name': 'production',
  'expo-protocol-version': '1',
  accept: 'multipart/mixed,application/expo+json,application/json',
  ...over
});

// Splits a multipart/mixed body into parts: [{ headers, body }].
export function parseMultipart(contentType, text) {
  const boundary = /boundary=([^;]+)/.exec(contentType)[1];
  const chunks = text.split(`--${boundary}`);
  if (chunks.at(-1).trim() !== '--') throw new Error('no closing boundary');
  return chunks.slice(1, -1).map((chunk) => {
    const c = chunk.replace(/^\r\n/, '').replace(/\r\n$/, '');
    const split = c.indexOf('\r\n\r\n');
    const headers = Object.fromEntries(
      c
        .slice(0, split)
        .split('\r\n')
        .map((l) => {
          const i = l.indexOf(':');
          return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()];
        })
    );
    return { headers, body: c.slice(split + 4) };
  });
}
