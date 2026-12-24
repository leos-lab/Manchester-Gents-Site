// Asking for the profile again (src/context/AuthContext.js). The reply can carry
// a new token, and can arrive after signing out or changing the password:
// storing it then would sign the member back in, or sign them out. So the new
// token is only stored if the token held is still the one it was asked with, and
// the profile only while the same member is signed in.
//   getToken      () => the session's token now
//   isSigningOut  () => true while signing out, when that token counts as gone
//   userId        () => the signed-in member's id
// Resolves with the reply's `me` either way.
export async function refreshProfile({ fetchMe, getToken, isSigningOut, userId, replaceToken, keepUser }) {
  const held = () => (isSigningOut() ? null : getToken());
  const sent = held();
  const { me, refreshedToken } = await fetchMe();
  const now = held();
  if (!now) return me;
  if (now === sent && refreshedToken) {
    await replaceToken(refreshedToken);
    // Signing out can start while that's being saved.
    if (!held()) return me;
  }
  // The token can change for the same member: two refreshes at once, say.
  if (now === sent || me?.id === userId()) await keepUser(me);
  return me;
}
