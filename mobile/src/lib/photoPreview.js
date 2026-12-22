// Looking over photos before they're sent: the chat opens the preview
// (app/send-photos.js) and waits for its answer, { assets, body, mentions },
// or null if it was closed.
let pending = null; // { assets, draft, to, resolve }

export function askPhotos(router, { assets, draft, to }) {
  pending?.resolve(null);
  return new Promise((resolve) => {
    pending = { assets, draft, to, resolve };
    router.push('/send-photos');
  });
}

export const photosAsked = () => pending;

export function answerPhotos(answer) {
  const asked = pending;
  pending = null;
  asked?.resolve(answer || null);
}
