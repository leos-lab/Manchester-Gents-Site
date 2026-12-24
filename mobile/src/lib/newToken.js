// A new token for the session (src/context/AuthContext.js replaceToken), after a
// password change or a refresh. The reply can land while signing out, and a
// token left in the keychain would sign the member back in at the next launch.
//   getToken      () => the session's token now; null when there's none
//   isSigningOut  () => true while signing out
//   hold          (token) => use it from now on
//   save          (token) => write the session to the keychain
//   clear         () => take the session out of the keychain
// Resolves true when the member is signed in with it.
export async function replaceSessionToken(token, { getToken, isSigningOut, hold, save, clear }) {
  const over = () => isSigningOut() || !getToken();
  if (!token || over()) return false;
  hold(token);
  // A keychain that can't be written: still signed in until the app closes.
  await save(token).catch(() => {});
  if (!over()) return true;
  // Signed out while it was being written.
  await clear().catch(() => {});
  return false;
}
