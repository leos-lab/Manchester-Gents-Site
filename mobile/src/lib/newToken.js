// A new token for the session (src/context/AuthContext.js replaceToken), after a
// password change or a refresh. The reply can land while signing out, and a
// token left in the keychain would sign the member back in at the next launch.
//   getToken      () => the session's token now; null when there's none
//   isSigningOut  () => true while signing out
//   hold          (token) => use it from now on
//   save          (token) => write the session to the keychain
//   clear         () => take the session out of the keychain
// Resolves true when the member is signed in with it, or a newer one they hold.
export async function replaceSessionToken(token, { getToken, isSigningOut, hold, save, clear }) {
  const over = () => isSigningOut() || !getToken();
  if (!token || over()) return false;
  const next = newerToken(getToken(), token);
  hold(next);
  // A keychain that can't be written: still signed in until the app closes.
  await save(next).catch(() => {});
  if (!over()) return true;
  // Signed out while it was being written.
  await clear().catch(() => {});
  return false;
}

// The password version (`uv`) in an app token; null if it can't be read. Only
// read, never checked: that's the server's job.
function passwordVersion(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { uv } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    return typeof uv === 'number' ? uv : null;
  } catch {
    return null;
  }
}

// Which of the token held and one just arrived to use: replies can come back out
// of order, and the server has ended the one for the earlier password. When that
// can't be told, the one that has just arrived.
export function newerToken(held, arrived) {
  const [a, b] = [passwordVersion(held), passwordVersion(arrived)];
  return a !== null && b !== null && a > b ? held : arrived;
}
