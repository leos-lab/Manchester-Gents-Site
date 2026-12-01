// A path on this site to go to after signing in (or agreeing to something).
// Anything else — another origin, a protocol-relative URL ("//evil.example"),
// a backslash trick ("/\evil.example") or control characters — falls back.
export function safeNext(value, fallback = '/') {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'https://placeholder.invalid');
    if (url.origin !== 'https://placeholder.invalid') return fallback;
  } catch {
    return fallback;
  }
  return value;
}

// The first of ?redirect=, ?from=, ?callbackUrl= or ?next= that is safe.
export function redirectTarget(searchParams, fallback = '/') {
  for (const key of ['redirect', 'from', 'callbackUrl', 'next']) {
    const v = searchParams?.[key];
    if (typeof v === 'string' && v) return safeNext(v, fallback);
  }
  return fallback;
}
