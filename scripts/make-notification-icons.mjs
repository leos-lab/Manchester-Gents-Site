// Draws Android's notification icons for the dev and UAT apps, with their badge.
//   node scripts/make-notification-icons.mjs [output folder]
// Android wants a plain white shape on nothing. The logo and the badge are cut
// out of the badged app icons (icon-dev.png, icon-uat.png), and the badge is
// drawn bigger than there, or it couldn't be read at 24dp.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const images = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mobile', 'assets', 'images');
const out = process.argv[2] || images;
const SIZE = 96; // as notification-icon.png: 24dp at the sharpest density
const NAVY = 28; // red channel of the background and of the gold
const GOLD = 255;

// Where each part sits in the 1024px app icon.
const LOGO = { left: 235, top: 182, width: 554, height: 650 };
const BADGE = { left: 332, top: 836, width: 360, height: 140 };

// Gold becomes white, navy becomes nothing.
async function whiteShape(file, box, resize) {
  const { data, info } = await sharp(file).extract(box).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = Buffer.alloc(info.width * info.height * 4, 255);
  for (let i = 0; i < info.width * info.height; i += 1) {
    const amount = (data[i * info.channels] - NAVY) / (GOLD - NAVY);
    px[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, amount)) * 255);
  }
  return sharp(px, { raw: { width: info.width, height: info.height, channels: 4 } }).trim().png().toBuffer()
    .then((shape) => sharp(shape).resize(resize).png().toBuffer({ resolveWithObject: true }));
}

for (const name of ['dev', 'uat']) {
  const icon = path.join(images, `icon-${name}.png`);
  const badge = await whiteShape(icon, BADGE, { width: SIZE });
  const logo = await whiteShape(icon, LOGO, { height: SIZE - badge.info.height - 3 });
  await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
    .composite([
      { input: logo.data, left: Math.round((SIZE - logo.info.width) / 2), top: 0 },
      { input: badge.data, left: 0, top: SIZE - badge.info.height }
    ])
    .png()
    .toFile(path.join(out, `notification-icon-${name}.png`));
  console.log(`notification-icon-${name}.png`, `logo ${logo.info.width}x${logo.info.height}`, `badge ${badge.info.width}x${badge.info.height}`);
}
