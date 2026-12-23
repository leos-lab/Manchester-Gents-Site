// Our own calls about supporting the club (app/api/support), from the browser.
// Gives back the reply, or throws with the reply's words as its message, and
// its `code` and `status`.
export async function askSupport(method, path, body, signal) {
  const res = await fetch(`/api/support${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal
  });
  const reply = await res.json().catch(() => null);
  if (res.ok && reply) return reply;
  throw Object.assign(new Error(reply?.error || ''), { code: reply?.code, status: res.status });
}
