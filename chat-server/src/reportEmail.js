// Asks the website to email the club about a report (this server can't send
// email). Only which report it is goes across: no message, name or reason.
import { parseWebsiteUrl } from './previewClient.js';

const TIMEOUT_MS = 15_000;

// ({ messageId, reporterId }) => true once it's sent. Never throws: admins have
// had their notification either way. The secret is never logged.
export function createReportEmailer({ websiteUrl, secret, fetch = globalThis.fetch, log = console, timeoutMs = TIMEOUT_MS }) {
  const endpoint = `${parseWebsiteUrl(websiteUrl)}/api/internal/report-email`;
  return async function emailReport({ messageId, reporterId }) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ messageId, reporterId }),
        // A redirect would carry the secret somewhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status !== 200) log.warn?.(`report email: the website answered ${res.status}`);
      return res.status === 200;
    } catch (error) {
      log.warn?.(`report email: no answer from the website (${error?.name || 'Error'})`);
      return false;
    }
  };
}
