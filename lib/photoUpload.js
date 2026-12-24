// Which files count as photos, and sending ones chosen for a gallery to the
// photo service (Pinstripe). It checks what each file really is and turns iPhone (HEIC)
// photos into JPEGs, one at a time, so a big upload goes in several requests:
// each one has 90 seconds.
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];
const UNKNOWN = ['', 'application/octet-stream']; // Windows, for HEIC

export const PHOTO_ACCEPT = [...TYPES, '.heic', '.heif'].join(',');
export const PHOTO_WORDS = 'Use JPG, PNG, WebP, GIF, AVIF or iPhone (HEIC) photos under 20 MB.';
export const isPhoto = (file) => TYPES.includes(file.type) || (UNKNOWN.includes(file.type) && /\.hei[cf]$/i.test(file.name));

// For chats, profile pictures and testers' screenshots: a GIF would stop moving.
export const STILL_ACCEPT = PHOTO_ACCEPT.replace('image/gif,', '');
export const STILL_WORDS = 'Use a JPG, PNG, WebP, AVIF or iPhone (HEIC) photo.';
export const isStillPhoto = (file) => file.type !== 'image/gif' && isPhoto(file);

const AT_A_TIME = 12;
const pause = () => new Promise((resolve) => setTimeout(resolve, 10_000));

async function send({ url, token, uploaderName }, files) {
  const form = new FormData();
  files.forEach((file) => form.append('images[]', file));
  form.append('uploaderName', uploaderName);
  form.append('source', 'website');
  let res;
  // The service takes a few uploads at once, then one every ten seconds.
  for (let tries = 0; tries < 4; tries += 1) {
    res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    if (res.status !== 429) break;
    await pause();
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) throw new Error(json?.error || 'The upload didn’t work. Try again.');
  return (json?.data?.failed || []).map(({ index, error }) => ({ name: files[index]?.name || 'a photo', error }));
}

// Resolves { saved, failed: [{ name, error }] }; throws if none were added, or
// if it had to stop part-way. onProgress(0 to 1) after each request.
export async function sendPhotos({ files, onProgress, ...to }) {
  const failed = [];
  for (let at = 0; at < files.length; at += AT_A_TIME) {
    try {
      failed.push(...(await send(to, files.slice(at, at + AT_A_TIME))));
    } catch (error) {
      const saved = at - failed.length;
      if (!saved) throw error;
      throw new Error(`Only ${saved} of ${files.length} photos were added, then the upload stopped. Please add the rest again.`);
    }
    onProgress?.(Math.min(1, (at + AT_A_TIME) / files.length));
  }
  const saved = files.length - failed.length;
  if (!saved && failed.length) throw new Error(failed[0].error);
  return { saved, failed };
}

export function uploadedWords({ saved, failed }) {
  const added = `${saved} ${saved === 1 ? 'photo' : 'photos'} added.`;
  return failed.length ? `${added} ${failed.length} couldn’t be added: ${failed.map((f) => f.name).join(', ')}.` : added;
}
