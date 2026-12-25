// Counting is done after the reply, so it never slows or breaks a page or a
// sign-in (Cloudflare's waitUntil on Workers; a background promise on Node).
// Hiding a locked picture carries on this way too (lib/heldPictures.js).
import { getCloudflareContext } from '@opennextjs/cloudflare';

const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
const running = new Set();
// Only the kind of error: its message could hold what was being saved.
const failed = (error) => console.error('Analytics: work after the reply failed', error?.code || error?.name);

export function afterReply(work) {
  const job = Promise.resolve()
    .then(work)
    .catch(failed)
    .finally(() => running.delete(job));
  running.add(job);
  if (onWorkers) {
    try {
      getCloudflareContext().ctx.waitUntil(job);
    } catch (error) {
      failed(error);
    }
  }
}

// For work that has to be done whether or not they wait for the reply, like a
// report: Cloudflare stops a request's work when they close the app or the page.
// Resolves (or throws) what the work does.
export function evenIfTheyLeave(work) {
  const job = work();
  afterReply(() => job.catch(() => {})); // whoever waits for it hears of that
  return job;
}

// For tests: resolves when everything started has finished.
export async function settled() {
  while (running.size) await Promise.all(running);
}
