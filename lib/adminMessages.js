// Emails for Admin → Messages. Dev and UAT send real emails (EMAIL_REDIRECT_TO
// sends them all to one test inbox instead; lib/email.js handles that), so
// they go out gently: one at a time with a short pause, at most 50 while the
// admin waits, and the rest after the reply (Cloudflare's waitUntil on
// Workers; a background promise on Node).
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { sendAdminMessageEmail } from './email';
import { unsubscribeUrl } from './unsubscribe';

export const EMAILS_PER_REQUEST = 50;
const PAUSE_MS = 150;
const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendSome(recipients, { news = true, ...message }) {
  let sent = 0;
  let failed = 0;
  for (const [i, person] of recipients.entries()) {
    if (i > 0) await pause(PAUSE_MS);
    try {
      const result = await sendAdminMessageEmail({ to: person.email, name: person.name, ...message, unsubscribeUrl: news ? unsubscribeUrl(person.id) : null });
      if (result.sent) sent += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      console.error('Admin message email failed', error?.message || error);
    }
  }
  return { sent, failed };
}

// recipients [{ email, name }]; message { title, body, action, night?, news? }.
// news: false for people going to a night: it's about their booking, so there's
// no "turn them off" link.
// Returns { sent, failed, queued }: queued ones are still on their way.
export async function sendMessageEmails(recipients, message) {
  const list = recipients.filter((r) => r.email);
  const now = list.slice(0, EMAILS_PER_REQUEST);
  const later = list.slice(EMAILS_PER_REQUEST);
  const result = await sendSome(now, message);
  if (later.length) {
    const rest = sendSome(later, message).then(
      (r) => console.log(`Admin message: ${r.sent} queued emails sent, ${r.failed} failed.`),
      (error) => console.error('Queued admin message emails failed', error)
    );
    if (onWorkers) {
      try {
        getCloudflareContext().ctx.waitUntil(rest);
      } catch (error) {
        console.error('Couldn’t queue the rest of the emails', error);
      }
    }
  }
  return { ...result, queued: later.length };
}
