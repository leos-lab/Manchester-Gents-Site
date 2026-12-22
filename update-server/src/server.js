// Manchester Gents app update server: self-hosted Expo Updates (protocol v1),
// files in Cloudflare R2. See docs/ota-updates.md.
import http from 'node:http';
import { createApp } from './app.js';
import { CHANNELS } from './keys.js';
import { r2FromEnv } from './r2.js';

const { PORT = '8080', POINTER_CACHE_SECONDS = '30' } = process.env;

let storage;
try {
  storage = r2FromEnv(process.env);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const handle = createApp({ storage, channels: CHANNELS, cacheTtlMs: Number(POINTER_CACHE_SECONDS) * 1000 });
const server = http.createServer(handle);
server.keepAliveTimeout = 65_000;
server.listen(Number(PORT), () => console.log(`update server on :${PORT}, bucket ${process.env.R2_BUCKET || 'mg-app-updates'}`));

const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
