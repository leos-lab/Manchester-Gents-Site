// Closing a sheet once something has finished (app/change-password.js). Going
// back acts on whatever screen is showing, so after Cancel it could close the one
// someone has moved on to.
export function closeSheet({ mounted, isFocused, back }) {
  if (mounted && isFocused()) back();
}
