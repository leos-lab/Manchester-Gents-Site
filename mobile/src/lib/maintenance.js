// Maintenance mode: the website answers 503 { maintenance: true } when its
// database is down or MAINTENANCE_MODE is on. The app then shows
// MaintenanceScreen over everything and polls /api/health until it's back.
import { useSyncExternalStore } from 'react';
import { API_URL } from '../config';

let active = false;
let message = null;
// Counts recoveries, so the app can reload its screens (and their data) once
// the site is back.
let recoveries = 0;
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

export function enterMaintenance(text) {
  if (text) message = text;
  if (active) return;
  active = true;
  emit();
}

export function leaveMaintenance() {
  if (!active) return;
  active = false;
  message = null;
  recoveries += 1;
  emit();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isMaintenance() {
  return active;
}

export function useMaintenance() {
  const on = useSyncExternalStore(subscribe, () => active, () => active);
  return { active: on, message };
}

// Changes each time maintenance ends; used as a key to remount the navigator.
export function useMaintenanceRecoveries() {
  return useSyncExternalStore(subscribe, () => recoveries, () => recoveries);
}

// Asks the website whether it's serving members again. Returns true (back),
// false (still in maintenance) or null (can't tell, e.g. the phone is offline).
export async function checkHealth({ fetchImpl = fetch, signal } = {}) {
  try {
    const res = await fetchImpl(`${API_URL}/api/health`, {
      headers: { Accept: 'application/json', 'X-MG-Client': 'app' },
      signal
    });
    if (res.ok) return true;
    const json = await res.json().catch(() => ({}));
    if (res.status === 503 || json.maintenance) return false;
    return null;
  } catch {
    return null;
  }
}

// After a server error that wasn't marked as maintenance (e.g. a non-v1 route
// whose database call failed), check health once in the background.
let probing = false;
export async function probeAfterServerError(fetchImpl) {
  if (probing || active) return;
  probing = true;
  try {
    if ((await checkHealth({ fetchImpl })) === false) enterMaintenance();
  } finally {
    probing = false;
  }
}
