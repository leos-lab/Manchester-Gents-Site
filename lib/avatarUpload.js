// A member's public photo, set from the browser (their profile and the "what's
// new" story). Each throws an Error with words to show.
async function json(res) {
  const data = await res.json().catch(() => null);
  if (res.status >= 500) throw new Error('That didn’t save. Please try again.');
  if (!res.ok || data?.success === false) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

export const AVATAR_TYPES = 'image/jpeg,image/png,image/webp,image/heic';

// Straight to Pinstripe with a short-lived upload token, then set it.
export async function uploadAvatar(file) {
  const { upload: target } = await json(await fetch('/api/v1/me/avatar', { method: 'POST' }));
  const form = new FormData();
  form.append('kind', target.kind);
  form.append(target.field || 'file', file);
  const { data: photo } = await json(await fetch(target.url, { method: 'POST', headers: { Authorization: `Bearer ${target.token}` }, body: form }));
  await json(
    await fetch('/api/v1/me/avatar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photoId: photo.id })
    })
  );
}

// Their reference photo, copied: the private one stays private.
export const copyReference = async () => json(await fetch('/api/v1/me/avatar/from-reference', { method: 'POST' }));

export const removeAvatar = async () => json(await fetch('/api/v1/me/avatar', { method: 'DELETE' }));
