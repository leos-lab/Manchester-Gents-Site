// What to tell a member when something failed. The website and the chat server
// write their refusals for people ("Only group admins can do that."), so those
// are shown as they are. Everything else is written for developers (the
// phone's own errors, "Timed out."), and gets plain words. Tested in Node
// (test/plainError.test.mjs).
export const TRY_AGAIN = 'Try again in a moment.';
export const NO_CONNECTION = 'Check your connection, then try again.';

// Chat server errors that say something went wrong, not what to do about it.
const NOT_FOR_PEOPLE = new Set(['server_error', 'bad_json', 'unknown_type', 'unauthenticated']);

// `fallback`: better words than TRY_AGAIN for this action, if there are any.
export function plainError(error, fallback = TRY_AGAIN) {
  const { code, status, message } = error || {};
  if (code === 'disconnected' || code === 'timeout') return NO_CONNECTION;
  // The website's (ApiError): 0 is no connection, in our own words.
  if (typeof status === 'number') return status < 500 && message ? message : fallback;
  // The chat server's have codes like `too_long`; the phone's, `ERR_…`.
  if (typeof code === 'string' && /^[a-z]+(_[a-z]+)*$/.test(code) && !NOT_FOR_PEOPLE.has(code) && message) return message;
  return fallback;
}
