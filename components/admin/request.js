'use client';

// fetch JSON for the admin pages, throwing the API's own error message.
export async function call(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || 'That didn’t work. Try again.');
  return json;
}

export function cx(...names) {
  return names.filter(Boolean).join(' ');
}
