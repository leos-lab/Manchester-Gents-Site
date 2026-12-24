// What the app says about itself (src/lib/appStats.js): the X-MG-App header,
// the switch kept on the phone, and where the header goes. Runs in plain Node: a
// loader hook swaps the Expo modules for stubs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const hooks = `
const STUBS = {
  '../config': 'export const API_URL = "https://mg.test";',
  './filePart': 'export const filePart = (a) => a; export const uploadFile = (...a) => globalThis.phone.upload(...a);',
  'expo': 'export const requireOptionalNativeModule = (name) => globalThis.phone.native[name] ?? null;',
  'expo-constants': 'export default { get expoConfig() { return { version: "1.0.0", extra: { variant: globalThis.phone?.variant } }; }, get platform() { return globalThis.phone.platform; } };',
  'expo-device': 'export const osVersion = "27.2";',
  'expo-secure-store': 'export const getItemAsync = (k) => globalThis.phone.store.get(k); export const setItemAsync = (k, v) => globalThis.phone.store.set(k, v); export const deleteItemAsync = (k) => globalThis.phone.store.delete(k);',
  'expo-updates': 'export const isEnabled = true; export const setExtraParamAsync = (...a) => globalThis.phone.extra(...a);'
};
export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
  return next(specifier.startsWith('.') && !/\\.m?js$/.test(specifier) ? specifier + '.js' : specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

process.env.EXPO_OS = 'ios';

// A phone: its keychain, what it has told the update server, and its build.
function phone({ kept = {}, extra = async () => {}, platform = { ios: { buildNumber: '5' } }, native = {}, variant = 'uat' } = {}) {
  const items = new Map(Object.entries(kept));
  const told = [];
  globalThis.phone = {
    items,
    told,
    platform,
    native,
    variant,
    store: {
      get: async (k) => items.get(k) ?? null,
      set: async (k, v) => void items.set(k, v),
      delete: async (k) => void items.delete(k)
    },
    extra: (...args) => {
      told.push(args);
      return extra();
    }
  };
  return globalThis.phone;
}

// Each test opens the app afresh: a new copy of the module.
let opened = 0;
const openApp = () => import(`../src/lib/appStats.js?${(opened += 1)}`);
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('the three forms the website accepts', async () => {
  const { aboutHeader } = await openApp();
  assert.equal(aboutHeader({ os: 'ios', osVersion: '27.2', version: '1.0.0', build: '5' }), 'ios 27.2; 1.0.0 (5)');
  assert.equal(aboutHeader({ os: 'android', osVersion: '16', version: '1.0.0', build: 5 }), 'android 16; 1.0.0 (5)');
  assert.equal(aboutHeader({ os: 'ios', osVersion: '27.2', version: '1.0.0', build: '5', off: true }), 'off');
});

test('a version is given as the phone gives it, and what isn’t known is left out', async () => {
  const { aboutHeader } = await openApp();
  assert.equal(aboutHeader({ os: 'ios', osVersion: '27.2.1', version: '1.0.0', build: '5' }), 'ios 27.2.1; 1.0.0 (5)');
  assert.equal(aboutHeader({ os: 'ios', osVersion: '27.2', version: '1.0.0', build: null, off: false }), 'ios 27.2');
  assert.equal(aboutHeader({ os: 'android', osVersion: '16', build: '5' }), 'android 16');
  assert.equal(aboutHeader({ os: 'android', osVersion: null, version: '1.0.0', build: '5' }), 'android; 1.0.0 (5)');
});

test('nothing that names the phone gets into the header', async () => {
  const { aboutHeader } = await openApp();
  const about = { os: 'ios', osVersion: '27.2', version: '1.0.0', build: '5', modelName: 'A Phone', deviceName: 'Someone’s phone' };
  assert.equal(aboutHeader(about), 'ios 27.2; 1.0.0 (5)');
});

test('no header until the choice has been read; then this phone’s versions', async () => {
  phone();
  const app = await openApp();
  assert.equal(app.appStatsHeader(), null);
  assert.equal(await app.loadAppStats(), true);
  assert.equal(app.appStatsHeader(), 'ios 27.2; 1.0.0 (5)');
});

test('Android’s build number comes from the app’s own package', async () => {
  phone({ platform: { android: {} }, native: { ExpoApplication: { nativeBuildVersion: '7' } } });
  process.env.EXPO_OS = 'android';
  try {
    const app = await openApp();
    await app.loadAppStats();
    assert.equal(app.appStatsHeader(), 'android 27.2; 1.0.0 (7)');
  } finally {
    process.env.EXPO_OS = 'ios';
  }
});

test('the versions are worked out once, not for each request', async () => {
  let read = 0;
  phone({
    platform: {
      get ios() {
        read += 1;
        return { buildNumber: '5' };
      }
    }
  });
  const app = await openApp();
  await app.loadAppStats();
  app.appStatsHeader();
  app.appStatsHeader();
  assert.equal(read, 1);
});

test('a phone that can’t be asked means no header, never a failed request', async () => {
  const device = phone();
  Object.defineProperty(device, 'platform', {
    configurable: true,
    get() {
      throw new Error('no constants');
    }
  });
  const app = await openApp();
  await app.loadAppStats();
  assert.equal(app.appStatsHeader(), null);
  await app.setAppStats(false);
  assert.equal(app.appStatsHeader(), 'off');
});

test('switched off stays off, on the phone and with the update server', async () => {
  const device = phone();
  const app = await openApp();
  await app.loadAppStats();
  await app.setAppStats(false);
  await tick();
  assert.equal(app.appStatsHeader(), 'off');
  assert.equal(device.items.get('mg.device.noStats'), '1');
  assert.deepEqual(device.told.at(-1), ['stats', 'off']);

  const later = await openApp();
  assert.equal(await later.loadAppStats(), false);
  assert.equal(later.appStatsHeader(), 'off');

  await later.setAppStats(true);
  await tick();
  assert.equal(later.appStatsHeader(), 'ios 27.2; 1.0.0 (5)');
  assert.equal(device.items.has('mg.device.noStats'), false);
  assert.deepEqual(device.told.at(-1), ['stats', null]);
});

test('a keychain that can’t be read: the choice stays unknown, no header, and it’s tried again', async () => {
  const device = phone({ kept: { 'mg.device.noStats': '1' } });
  const read = device.store.get;
  device.store.get = async () => {
    throw new Error('locked');
  };
  const app = await openApp();
  assert.equal(await app.loadAppStats(), null);
  assert.equal(app.appStatsHeader(), null);
  device.store.get = read;
  assert.equal(await app.loadAppStats(), false);
  assert.equal(app.appStatsHeader(), 'off');
});

test('a slow read never undoes a choice made meanwhile', async () => {
  const device = phone();
  let answer;
  device.store.get = () => new Promise((resolve) => (answer = resolve));
  const app = await openApp();
  const loading = app.loadAppStats();
  await app.setAppStats(false);
  answer(null);
  assert.equal(await loading, false);
  assert.equal(app.appStatsHeader(), 'off');
});

test('a choice that can’t be saved changes nothing', async () => {
  const device = phone();
  const app = await openApp();
  await app.loadAppStats();
  await tick();
  const told = device.told.length;
  device.store.set = async () => {
    throw new Error('full');
  };
  await assert.rejects(app.setAppStats(false), /full/);
  await tick();
  assert.equal(app.appStatsHeader(), 'ios 27.2; 1.0.0 (5)');
  assert.equal(device.told.length, told);
});

test('updates that are off, or fail, never hold up the switch', async () => {
  for (const extra of [
    () => {
      throw new Error('disabled');
    },
    () => Promise.reject(new Error('disabled')),
    () => new Promise(() => {})
  ]) {
    phone({ extra });
    const app = await openApp();
    await app.setAppStats(false);
    await tick();
    assert.equal(app.appStatsHeader(), 'off');
  }
});

test('every stage’s app offers it, on until it’s switched off; one that doesn’t know its stage says nothing', async () => {
  for (const variant of ['development', 'uat', 'production']) {
    phone({ variant });
    const app = await openApp();
    assert.equal(app.APP_STATS_OFFERED, true, variant);
    assert.equal(await app.loadAppStats(), true);
    assert.equal(app.appStatsHeader(), 'ios 27.2; 1.0.0 (5)');
  }
  for (const variant of [null, '', 'UAT', 'preview']) {
    for (const kept of [{}, { 'mg.device.noStats': '1' }]) {
      const device = phone({ variant, kept });
      const app = await openApp();
      assert.equal(app.APP_STATS_OFFERED, false, String(variant));
      assert.equal(await app.loadAppStats(), null);
      await tick();
      assert.equal(app.appStatsHeader(), null);
      assert.deepEqual(device.told, []);
    }
  }
});

test('the profile shows the switch only where it’s offered, and says what it covers', () => {
  const screen = readFileSync(new URL('../app/(tabs)/profile/index.js', import.meta.url), 'utf8');
  assert.match(screen, /\{APP_STATS_OFFERED \? \(\s*<View style=\{styles\.setting\}>\s*<NativeSwitch label="Share app statistics"/);
  assert.match(screen, /Your iOS or Android version, the app’s version and which update it’s on, so we know what to support\. Off, we don’t keep them\./);
});

test('app.config.js says which stage each build and update is for', () => {
  const variantOf = (APP_VARIANT) => {
    const env = { ...process.env, APP_VARIANT };
    if (!APP_VARIANT) delete env.APP_VARIANT;
    const code = 'process.stdout.write(require("./app.config.js")({ config: {} }).extra.variant)';
    return execFileSync(process.execPath, ['-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, encoding: 'utf8' });
  };
  assert.deepEqual([undefined, 'development', 'uat'].map(variantOf), ['production', 'development', 'uat']);
});

// Run on its own: app.config.js reads the stage once.
const configOf = (APP_VARIANT) => {
  const env = { ...process.env, APP_VARIANT };
  if (!APP_VARIANT) delete env.APP_VARIANT;
  const code = 'process.stdout.write(JSON.stringify(require("./app.config.js")({ config: {} }).ios))';
  return JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, encoding: 'utf8' }));
};

test('the app’s privacy file says what is counted, and that none of it is tracking', () => {
  const { NSPrivacyTracking, NSPrivacyCollectedDataTypes: types } = configOf().privacyManifests;
  assert.equal(NSPrivacyTracking, false);
  assert.ok(types.every((t) => t.NSPrivacyCollectedDataTypeTracking === false));
  const analytics = types
    .filter((t) => t.NSPrivacyCollectedDataTypePurposes.includes('NSPrivacyCollectedDataTypePurposeAnalytics'))
    .map((t) => [t.NSPrivacyCollectedDataType.replace('NSPrivacyCollectedDataType', ''), t.NSPrivacyCollectedDataTypeLinked]);
  assert.deepEqual(analytics, [['UserID', true], ['ProductInteraction', true], ['OtherDiagnosticData', true], ['DeviceID', false]]);
});

test('report alerts can be marked Time Sensitive on every stage', () => {
  for (const variant of [undefined, 'development', 'uat']) {
    assert.equal(configOf(variant).entitlements['com.apple.developer.usernotifications.time-sensitive'], true);
  }
});

test('the header goes with requests to our own API, and nowhere else', async (t) => {
  let uploaded;
  phone().upload = async (url, asset, { headers }) => {
    uploaded = headers;
    return { status: 200, body: '{}' };
  };
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push({ url: String(url), headers: init.headers });
    return Response.json({ success: true, data: {} });
  });
  const { api, privateImage, setAuthToken, uploadToPinstripe } = await import('../src/lib/api.js');
  const { loadAppStats } = await import('../src/lib/appStats.js');
  setAuthToken('token');

  await api.events();
  assert.equal(sent.at(-1).headers['X-MG-App'], undefined);

  await loadAppStats();
  const about = 'ios 27.2; 1.0.0 (5)';
  await api.events();
  assert.equal(sent.at(-1).headers['X-MG-App'], about);
  await api.uploadChatImage({ uri: 'file:///a.jpg' });
  assert.equal(uploaded['X-MG-App'], about);
  assert.deepEqual(privateImage('/api/member-photos/a?v=medium').headers, { Authorization: 'Bearer token', 'X-MG-App': about });
  // An original is redirected to the photo server, and the header would go too.
  assert.deepEqual(privateImage('/api/member-photos/a?v=original').headers, { Authorization: 'Bearer token' });
  await uploadToPinstripe({ url: 'https://photos.test/up', token: 't', kind: 'avatar' }, { uri: 'file:///a.jpg' }).catch(() => {});
  assert.equal(sent.at(-1).url, 'https://photos.test/up');
  assert.equal(sent.at(-1).headers['X-MG-App'], undefined);

  setAuthToken(null);
  assert.equal(privateImage('/api/member-photos/a').headers, undefined);
});
