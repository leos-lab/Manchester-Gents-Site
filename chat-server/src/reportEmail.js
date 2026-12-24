// Asks the website to email the club about a report (this server can't send
// email), and to remind admins about ones still open (the website has no
// clock). Only which report it is goes across: no message, name or reason.
import { parseWebsiteUrl } from './previewClient.js';

const TIMEOUT_MS = 15_000;
// A reminder is marked as sent before its email goes, so give it time to finish.
const REMINDER_TIMEOUT_MS = 60_000;

// (body) => true once the website has done it. Never throws. The secret is
// never logged.
function createAsker({ websiteUrl, secret, path, label, fetch = globalThis.fetch, log = console, timeoutMs = TIMEOUT_MS }) {
  const endpoint = `${parseWebsiteUrl(websiteUrl)}${path}`;
  return async function ask(body) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
        body: JSON.stringify(body),
        // A redirect would carry the secret somewhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status !== 200) log.warn?.(`${label}: the website answered ${res.status}`);
      return res.status === 200;
    } catch (error) {
      log.warn?.(`${label}: no answer from the website (${error?.name || 'Error'})`);
      return false;
    }
  };
}

// ({ messageId, reporterId }) => true once it's sent. Admins have had their
// notification either way.
export function createReportEmailer(options) {
  const ask = createAsker({ ...options, path: '/api/internal/report-email', label: 'report email' });
  return ({ messageId, reporterId }) => ask({ messageId, reporterId });
}

// () => true once the website has checked. Never two checks at once.
export function createReportReminder(options) {
  const ask = createAsker({ timeoutMs: REMINDER_TIMEOUT_MS, ...options, path: '/api/internal/report-reminders', label: 'report reminders' });
  let asking = false;
  return async function remind() {
    if (asking) return false;
    asking = true;
    try {
      return await ask({});
    } finally {
      asking = false;
    }
  };
}
