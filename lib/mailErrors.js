// The mail server refused the recipient outright (an SMTP 55x answer to
// RCPT TO: no such mailbox, a blocked domain such as test.com). Sending again
// won't help, unlike a timeout or a 4xx "try later".
export function isRefusedAddress(error) {
  const message = String(error?.message || '');
  return /RCPT TO/i.test(message) && /\b55\d\b/.test(message);
}
