// Asking who to credit before photos go into a night's gallery: the gallery
// opens the "Add photos" sheet (app/upload-credit.js) and waits for its
// answer. A name, or null if the sheet was closed.
let pending = null; // { count, resolve }

export function askUploaderName(router, count) {
  pending?.resolve(null);
  return new Promise((resolve) => {
    pending = { count, resolve };
    router.push('/upload-credit');
  });
}

export function uploadRequest() {
  return pending;
}

export function answerUploader(name) {
  const request = pending;
  pending = null;
  request?.resolve(name || null);
}
