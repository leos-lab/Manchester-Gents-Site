// What the app says about itself with each request to our own API (the website's
// lib/analytics/appAbout.js reads it): iPhone or Android, its iOS or Android
// version and the app's version. Nothing else about the phone is read, never its
// model or name. Members can switch it off (Profile); the choice is about this
// phone, so signing out keeps it.
//
// Runs in plain Node with the Expo modules stubbed (test/appStats.test.mjs).
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';

const KEY = 'mg.device.noStats';

// The stages whose app says these things and has the switch. 'production' waits
// until the live privacy policy, both stores' answers and the solicitor allow it:
// add it here then, and nowhere else (Task 13 in
// docs/superpowers/plans/2026-12-24-analytics.md). The stage is app.config.js's
// `extra.variant`, which each build and each app update carries; an app that
// doesn't know its stage says nothing.
const STAGES = ['development', 'uat'];
export const APP_STATS_OFFERED = STAGES.includes(Constants.expoConfig?.extra?.variant);

// "ios 27.2; 1.0.0 (5)", "android 16; 1.0.0 (5)" or "off". What isn't known is
// left out, and the app's version only goes with its build number.
export function aboutHeader({ os, osVersion, version, build, off }) {
  if (off) return 'off';
  const system = osVersion ? `${os} ${osVersion}` : os;
  return version && build ? `${system}; ${version} (${build})` : system;
}

// The installed app's build number. expo-constants has it on iPhone only (its
// Android `platform` is empty), so Android's comes from ExpoApplication, which
// expo-notifications already builds into the app.
const buildNumber = () => Constants.platform?.ios?.buildNumber ?? requireOptionalNativeModule('ExpoApplication')?.nativeBuildVersion;

let choice = null; // on or off; null until read
let reading = null;

// The update server is told with each check. Never waited for: updates are off in
// development builds, and nothing here depends on it.
function tellUpdates(on) {
  if (!Updates.isEnabled) return;
  Promise.resolve()
    .then(() => Updates.setExtraParamAsync('stats', on ? null : 'off'))
    .catch(() => {});
}

function apply(on) {
  choice = on;
  tellUpdates(on);
}

// Whether the switch is on. A read that fails answers null: the choice stays
// unknown, nothing is sent, and the next call reads again. Null too where it isn't
// offered, and the update server isn't told anything.
export function loadAppStats() {
  if (!APP_STATS_OFFERED) return Promise.resolve(null);
  if (choice !== null) return Promise.resolve(choice);
  reading ??= SecureStore.getItemAsync(KEY)
    .then((off) => {
      // Not over a choice made while this was being read.
      if (choice === null) apply(off !== '1');
      return choice;
    })
    .catch(() => choice)
    .finally(() => {
      reading = null;
    });
  return reading;
}

// Saved first: if that fails, nothing has changed and it rejects.
export async function setAppStats(on) {
  if (on) await SecureStore.deleteItemAsync(KEY);
  else await SecureStore.setItemAsync(KEY, '1');
  apply(on);
}

let versions = null; // worked out once: neither version changes while the app runs

// The X-MG-App header, or null while the choice isn't known or isn't offered. It goes on every
// request, sign-in included, so it never throws.
export function appStatsHeader() {
  if (!APP_STATS_OFFERED || choice === null) return null;
  if (!choice) return aboutHeader({ off: true });
  try {
    versions ??= aboutHeader({
      os: process.env.EXPO_OS,
      osVersion: Device.osVersion,
      version: Constants.expoConfig?.version,
      build: buildNumber()
    });
    return versions;
  } catch {
    return null;
  }
}
