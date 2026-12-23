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

function createImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });
}
