// A copy of the app's mobile/src/lib/passFetch.js, for the website's pages.
// test/passFetch.test.mjs runs the app's cases against both copies: change both together.
//
// Photo galleries are for members: Pinstripe wants a pass from our server with
// each request for one, and answers 401 with this code without a good one. A
// pass lasts about 12 hours, so for a screen left open longer this gets a new
// one and tries again, once.
// Plain JS with no React Native imports so it can be tested in Node.
export const GALLERY_PASS_REQUIRED = 'gallery_pass_required';
export const NO_PASS = 'This gallery couldn’t be opened just now. Try again in a moment.';

// A `fetch` for one gallery.
//   pass   the pass that came with the gallery's details, if any
//   renew  () => Promise<pass>: a new one from our server. An error it throws
//          is shown to the member as it is.
export function passFetch(pass, renew) {
  let current = pass || null;
  let renewing = null;

  // The reply, or null if it was refused for want of a pass.
  async function ask(url, init) {
    const res = await fetch(url, current ? { ...init, headers: { ...init?.headers, Authorization: `Bearer ${current}` } } : init);
    if (res.status !== 401) return res;
    const body = await res.json().catch(() => null);
    return body?.code === GALLERY_PASS_REQUIRED ? null : { ok: false, status: 401, json: async () => body };
  }

  return async function send(url, init) {
    const used = current;
    const res = await ask(url, init);
    if (res) return res;
    // Requests refused together share one new pass.
    if (current === used) {
      renewing ||= Promise.resolve()
        .then(renew)
        .finally(() => {
          renewing = null;
        });
      current = (await renewing) || null;
    }
    const again = current ? await ask(url, init) : null;
    if (!again) throw new Error(NO_PASS);
    return again;
  };
}
