// Asking for the profile again (src/context/AuthContext.js). The reply can carry
// a new token, and can arrive after signing out or changing the password:
// storing it then would sign the member back in, or sign them out. So nothing is
// stored unless the token held is still the one it was asked with.
//   heldToken  () => the session's token now; null while signing out
// Resolves with the reply's `me` either way.
export async function refreshProfile({ fetchMe, heldToken, replaceToken, keepUser }) {
  const sent = heldToken();
  const { me, refreshedToken } = await fetchMe();
  if (!sent || heldToken() !== sent) return me;
  if (refreshedToken) await replaceToken(refreshedToken);
  await keepUser(me);
  return me;
}
