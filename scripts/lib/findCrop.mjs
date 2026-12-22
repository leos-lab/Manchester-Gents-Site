// Where in a photo a circular crop was cut from. The old cropper saved the
// circle but not its place, so this slides the circle over the photo at every
// likely size (in grey, small first, then finer round the best) and keeps the
// closest match.
import sharp from 'sharp';

// The cropper let you zoom in to a third of the short side.
const SMALLEST = 1 / 3.2;
// How far apart, on average, a match's greys may be (squared, 0 to 255). The
// same picture saved twice as a JPEG is well under this; another picture is
// far over it.
const FAR_OFF = 160;

const upright = (photo) => sharp(photo, { failOn: 'none' }).rotate().flatten({ background: '#808080' }).toColourspace('srgb').png({ compressionLevel: 0 }).toBuffer();
const grey = (photo, width, height) => sharp(photo).resize(width, height, { fit: 'fill' }).greyscale().raw().toBuffer();

// The closest place for the circle, drawn `side` pixels across, at each of
// `sizes` (in the photo's own pixels). `round`: only look near this place.
async function closest({ photo, width, height, crop }, side, sizes, round) {
  const circle = await grey(crop, side, side);
  const points = [];
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      // A little inside the edge, which fades to see-through.
      if ((x - side / 2 + 0.5) ** 2 + (y - side / 2 + 0.5) ** 2 < (side * 0.46) ** 2) points.push([x, y, circle[y * side + x]]);
    }
  }
  let best = null;
  for (const size of sizes) {
    const scale = side / size;
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (w < side || h < side) continue;
    const pixels = await grey(photo, w, h);
    const from = (at) => (round ? Math.max(0, Math.floor(at * scale) - 3) : 0);
    const to = (at, most) => (round ? Math.min(most, Math.ceil(at * scale) + 3) : most);
    for (let y = from(round?.top); y <= to(round?.top, h - side); y += 1) {
      for (let x = from(round?.left); x <= to(round?.left, w - side); x += 1) {
        const limit = best ? best.error * points.length : Infinity;
        let sum = 0;
        for (const [px, py, value] of points) {
          const off = pixels[(y + py) * w + x + px] - value;
          sum += off * off;
          if (sum > limit) break;
        }
        if (sum < limit) best = { error: sum / points.length, size, left: x / scale, top: y / scale };
      }
    }
  }
  return best;
}

// original, crop: image files (Buffers). Returns { left, top, size, error } in
// the pixels of the photo the right way up, or null if it isn't in there.
export async function findCrop(original, crop) {
  const photo = await upright(original);
  const { width, height } = await sharp(photo).metadata();
  const short = Math.min(width, height);
  const look = { photo, width, height, crop: await sharp(crop).flatten({ background: '#808080' }).png().toBuffer() };

  const sizes = [];
  for (let size = short; size > short * SMALLEST; size *= 0.96) sizes.push(size);
  const rough = await closest(look, 24, sizes);
  if (!rough) return null;
  const finer = [];
  for (let by = 0.95; by <= 1.0501; by += 0.005) if (rough.size * by <= short) finer.push(rough.size * by);
  const found = await closest(look, 96, finer, rough);
  if (!found || found.error > FAR_OFF) return null;

  const size = Math.min(Math.round(found.size), short);
  const inside = (at, long) => Math.min(Math.max(0, Math.round(at)), long - size);
  return { left: inside(found.left, width), top: inside(found.top, height), size, error: found.error };
}

// That square, cut from the original: a JPEG, at most 1200 px across.
export async function squareFrom(original, { left, top, size }) {
  return sharp(await upright(original))
    .extract({ left, top, width: size, height: size })
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
}
