import prisma from './prisma';
import { withoutHeld } from './heldPhotos';
import { cdnPhoto, photoIdOf } from './photoUrls';

// What admins choose for the home page (Admin → Home page), stored as JSON in
// GlobalSetting. Photos are { id, src, srcSet } from Pinstripe event galleries;
// choosing one here is what makes it public (galleries are members-only).
const KEY = 'homeContent';

export const HOME_CONTENT_DEFAULTS = {
  heroCaption: 'From our last night',
  headline: 'Manchester Gents',
  lede: 'A quarterly suited social for gents who like a bit of style. Good drinks, good company, easy conversation.',
  heroPhoto: null,
  showcase: [],
  // App download links on the home page (TestFlight / Play testing for UAT,
  // the App Store / Google Play for launch). A button shows once its link is set.
  iosAppUrl: '',
  androidAppUrl: '',
  // While testing on Android: the testers Google Group to join first.
  androidGroupUrl: '',
  // "How an evening goes": photo (else the latest event cover) and words.
  eveningPhoto: null,
  eveningTitle: 'How an evening goes',
  eveningIntro:
    'We usually meet at The Lodge in Manchester. Grab a drink and talk with gents who like a good night out as much as you do.',
  eveningPoints: [
    { title: 'Unscripted', text: 'No presentations and no agenda, just relaxed conversation in good company.' },
    { title: 'Familiar faces', text: 'Meet the people you know from Instagram, and new gents who share your taste.' },
    { title: 'Optional nightcaps', text: 'Stay till the end, or carry on downstairs at The Eagle afterwards.' }
  ]
};

function read(row) {
  try {
    return row?.value ? JSON.parse(row.value) : {};
  } catch {
    return {};
  }
}

export async function getHomeContent() {
  const saved = read(await prisma.globalSetting.findUnique({ where: { key: KEY } }).catch(() => null));
  const content = { ...HOME_CONTENT_DEFAULTS, ...saved };
  return {
    ...content,
    heroPhoto: cdnPhoto(content.heroPhoto),
    showcase: (content.showcase || []).map((photo) => cdnPhoto(photo))
  };
}

// Every photo that `keep` says no to is left out.
const keepPhotos = (content, keep) => ({
  ...content,
  ...(content.heroPhoto && !keep(content.heroPhoto) ? { heroPhoto: null } : {}),
  ...(content.eveningPhoto && !keep(content.eveningPhoto) ? { eveningPhoto: null } : {}),
  ...(content.showcase ? { showcase: content.showcase.filter(keep) } : {})
});

// A photo that was hidden while the page was open isn't put back.
export async function saveHomeContent(given) {
  const fine = await withoutHeld([given.heroPhoto, given.eveningPhoto, ...(given.showcase || [])].filter(Boolean));
  const content = keepPhotos(given, (photo) => fine.includes(photo));
  const value = JSON.stringify(content);
  await prisma.globalSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  return getHomeContent();
}

const isPhoto = (photoId) => (photo) => Boolean(photo) && (photo.id === photoId || photoIdOf(photo.src) === photoId);

// Where the home page shows a gallery photo, for putting it back: { heroPhoto,
// eveningPhoto, showcase: { at, photo } }, with only the ones it's in. Or null.
export async function onHomePage(photoId) {
  const { heroPhoto, eveningPhoto, showcase = [] } = read(await prisma.globalSetting.findUnique({ where: { key: KEY } }));
  const it = isPhoto(photoId);
  const at = showcase.findIndex(it);
  const places = { ...(it(heroPhoto) && { heroPhoto }), ...(it(eveningPhoto) && { eveningPhoto }), ...(at >= 0 && { showcase: { at, photo: showcase[at] } }) };
  return Object.keys(places).length ? places : null;
}

// A gallery photo is hidden (lib/heldPictures.js): the home page stops using it.
export async function leaveHomePage(photoId) {
  const row = await prisma.globalSetting.findUnique({ where: { key: KEY } });
  const it = isPhoto(photoId);
  const value = JSON.stringify(keepPhotos(read(row), (photo) => !it(photo)));
  await prisma.globalSetting.update({ where: { key: KEY }, data: { value } });
}

// And uses it again, unless something else has been chosen since.
export async function returnToHomePage({ heroPhoto, eveningPhoto, showcase }) {
  const content = read(await prisma.globalSetting.findUnique({ where: { key: KEY } }));
  const value = JSON.stringify({
    ...content,
    ...(heroPhoto && !content.heroPhoto ? { heroPhoto } : {}),
    ...(eveningPhoto && !content.eveningPhoto ? { eveningPhoto } : {}),
    ...(showcase && !content.showcase?.some(isPhoto(showcase.photo.id)) ? { showcase: (content.showcase || []).toSpliced(showcase.at, 0, showcase.photo) } : {})
  });
  await prisma.globalSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

// A Pinstripe gallery photo's asset as the home page shows it: the 1080px
// image with the 2048px one in srcSet.
export function photoForHome(photo) {
  const a = photo.assets?.[0] || {};
  const local = a.provider === 'local';
  const src = local ? a.mediumUrl : a.mediumUrl || a.displayUrl || a.url;
  const srcSet = local && a.displayUrl ? `${a.mediumUrl} 1080w, ${a.displayUrl} 2048w` : undefined;
  return { id: String(photo.id), src, srcSet, width: photo.width || null, height: photo.height || null };
}
