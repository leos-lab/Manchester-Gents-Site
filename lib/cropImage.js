// The part of a photo chosen in the cropper, as a square JPEG at most `most`
// pixels across. Square, not round: wherever it's shown round, CSS does that,
// and as a profile photo it also fills a 4:5 frame.
//   area  { x, y, width, height } in the photo's own pixels
export async function getCroppedImage(imageSrc, area, { most = 800 } = {}) {
  const image = await createImage(imageSrc);
  const side = Math.max(1, Math.min(most, Math.round(area.width)));
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire canvas context');
  ctx.imageSmoothingQuality = 'high';
  // A see-through photo gets the site's navy behind it, not a JPEG's black.
  ctx.fillStyle = '#1c2837';
  ctx.fillRect(0, 0, side, side);
  const scaleX = image.naturalWidth / image.width;
  const scaleY = image.naturalHeight / image.height;
  ctx.drawImage(image, area.x * scaleX, area.y * scaleY, area.width * scaleX, area.height * scaleY, 0, 0, side, side);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas is empty'))), 'image/jpeg', 0.9);
  });
}

// A blob: address to show in the cropper for a chosen photo: the photo itself,
// or our server's JPEG of it when this browser can't draw the file (iPhone
// HEIC, in anything but Safari). The caller revokes it.
export async function pictureToCrop(file) {
  const own = URL.createObjectURL(file);
  if (await createImage(own).then(() => true, () => false)) return own;
  URL.revokeObjectURL(own);
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/profile/photo/preview', { method: 'POST', body: form });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'We couldn’t open that photo. Try again, or use a JPG.');
  return URL.createObjectURL(await res.blob());
}

function createImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });
}
