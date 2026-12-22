// Where things live in the bucket, and what the server accepts. Shared with
// the publish tool (scripts/ota/).
//   assets/<sha256 of the file, base64url>                  one object per file, never changed
//   channels/<channel>/<platform>/<runtimeVersion>.json      the pointer: current update + history

export const CHANNELS = ['development', 'uat', 'production'];
export const PLATFORMS = ['ios', 'android'];

// A fingerprint runtime version is 40 hex characters; allow any plain version
// string, but nothing that could change the key's path.
const RUNTIME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
// sha256 is 32 bytes: 43 base64url characters without padding.
const ASSET_KEY_RE = /^[A-Za-z0-9_-]{43}$/;

export const isRuntimeVersion = (v) => typeof v === 'string' && RUNTIME_RE.test(v) && !v.includes('..');
export const isAssetKey = (k) => typeof k === 'string' && ASSET_KEY_RE.test(k);

export function pointerKey(channel, platform, runtimeVersion) {
  if (!CHANNELS.includes(channel)) throw new Error(`unknown channel ${channel}`);
  if (!PLATFORMS.includes(platform)) throw new Error(`unknown platform ${platform}`);
  if (!isRuntimeVersion(runtimeVersion)) throw new Error(`bad runtime version ${runtimeVersion}`);
  return `channels/${channel}/${platform}/${runtimeVersion}.json`;
}

export function assetObjectKey(key) {
  if (!isAssetKey(key)) throw new Error(`bad asset key ${key}`);
  return `assets/${key}`;
}

// The pointer file:
// { schema: 1, current: Entry | null, history: Entry[] (newest first) }
// Entry: { kind: 'manifest' | 'directive', id, createdAt, body (the exact
// signed JSON text), signature (the expo-signature header value), message, urgent }
export const emptyPointer = () => ({ schema: 1, current: null, history: [] });
