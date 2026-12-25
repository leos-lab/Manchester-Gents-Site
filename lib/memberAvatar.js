import prisma from './prisma';
import { choseAnother, deleteUnlessHeld } from './heldPhotos';
import { memberPhotoFileUrl, uploadMemberPhoto } from './pinstripeMedia';

// Make a copy of one of a member's private photos (their reference photo, or
// one uploaded at sign-up) their public avatar. The private photo itself stays
// private. Pinstripe crops avatars to a square.
//   originalId  the whole photo this one was cropped from, if there is one.
// Crops used to be saved as see-through circles, which come back as PNGs and
// would get black corners as an avatar, so those use the whole photo.
const read = (photoId) => fetch(memberPhotoFileUrl(photoId, 'display', 60), { cache: 'no-store' });
const isSeeThrough = (res) => (res.headers.get('content-type') || '').startsWith('image/png');

export async function avatarFromPhoto(userId, photoId, { originalId = null } = {}) {
  let source = await read(photoId);
  if (source.ok && isSeeThrough(source) && originalId && originalId !== photoId) {
    const whole = await read(originalId).catch(() => null);
    if (whole?.ok) {
      source.body?.cancel().catch(() => {}); // not waited for: Next keeps a second copy open
      source = whole;
    }
  }
  if (!source.ok) {
    const error = new Error('Couldn’t read that photo. Try again.');
    error.status = 502;
    throw error;
  }
  const avatar = await uploadMemberPhoto(userId, 'avatar', {
    buffer: Buffer.from(await source.arrayBuffer()),
    filename: 'avatar.jpg',
    mimeType: source.headers.get('content-type')?.split(';')[0] || 'image/jpeg'
  });
  const previous = await prisma.user.findUnique({ where: { id: userId }, select: { avatarPhotoId: true } });
  await prisma.user.update({ where: { id: userId }, data: { avatarUrl: avatar.url, avatarPhotoId: avatar.id } });
  await choseAnother('PROFILE', userId);
  if (previous?.avatarPhotoId !== avatar.id) await deleteUnlessHeld(previous?.avatarPhotoId);
  return avatar;
}
