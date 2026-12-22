// Photos on their way into chats: shown in the chat at once, uploaded one
// after another (so they arrive in the order they were picked), then sent as
// messages. It outlives the chat screen, so going back to the list or folding
// an iPhone Duo doesn't lose one. Plain JS, tested in Node
// (test/photoQueue.test.mjs); the app's one queue is in photoSends.js.
//   upload  (asset, { onProgress(0 to 1), signal }) => Promise of { imageUrl }
export function createPhotoQueue({ upload }) {
  const jobs = new Map(); // clientId -> { asset, payload, message, state, offline, progress, abort }
  // clientId -> the picture on this phone, kept so the bubble doesn't blink
  // while the server's copy loads.
  const pictures = new Map();
  const listeners = new Set();
  const watchers = new Set();
  let client = null;
  let busy = false;

  const tell = (type, job, extra) => listeners.forEach((fn) => fn({ type, roomId: job.payload.roomId, clientId: job.payload.clientId, message: job.message, ...extra }));
  const setProgress = (job, value) => {
    job.progress = value;
    watchers.forEach((fn) => fn());
  };
  const show = (job, status) => {
    job.message = { ...job.message, status };
    tell('changed', job);
  };

  const next = async () => {
    if (busy) return;
    const job = [...jobs.values()].find((j) => j.state === 'waiting');
    if (!job || !client) return;
    busy = true;
    job.state = 'uploading';
    job.abort = new AbortController();
    try {
      const { imageUrl } = await upload(job.asset, { signal: job.abort.signal, onProgress: (value) => jobs.has(job.payload.clientId) && setProgress(job, value) });
      if (jobs.get(job.payload.clientId) === job) {
        job.state = 'sending';
        job.payload.imageUrl = imageUrl;
        job.message = { ...job.message, imageUrl };
        tell('changed', job);
        client.dispatch(job.payload);
      }
    } catch (error) {
      // Cancelled: it's gone already.
      if (jobs.get(job.payload.clientId) === job) {
        job.state = 'failed';
        job.offline = error?.status === 0;
        setProgress(job, 0);
        show(job, 'failed');
        // Without a connection the bubble says enough, and it goes by itself
        // once there's one again.
        if (!job.offline) tell('problem', job, { error });
      }
    }
    busy = false;
    next();
  };

  const again = (job) => {
    job.state = 'waiting';
    job.offline = false;
    show(job, 'pending');
  };

  return {
    // events: { type, roomId, clientId, message }. added: new ones, a chat
    // shows them; changed: their status; removed: cancelled; problem: { error }.
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    // Progress, for useSyncExternalStore: 0 to 1, null once it isn't uploading.
    watch(fn) {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    progress(clientId) {
      const job = jobs.get(clientId);
      return job && (job.state === 'waiting' || job.state === 'uploading') ? job.progress : null;
    },
    picture: (clientId) => pictures.get(clientId) ?? null,

    // The words go under the last photo and a reply's quote on the first.
    add(roomId, assets, { body, mentions, replyToMessage } = {}) {
      const at = Date.now();
      const added = assets.map((asset, i) => {
        const last = i === assets.length - 1;
        const { payload, optimistic } = client.prepare(roomId, {
          body: last ? body || undefined : undefined,
          mentions: last ? mentions : undefined,
          replyToMessage: i === 0 ? replyToMessage : undefined,
          photo: true,
          at: at + i
        });
        const job = { asset, payload, message: { ...optimistic, localUri: asset.uri }, state: 'waiting', offline: false, progress: 0, abort: null };
        jobs.set(payload.clientId, job);
        pictures.set(payload.clientId, asset.uri);
        return job;
      });
      added.forEach((job, i) => tell('added', job, { last: i === added.length - 1 }));
      next();
      return added.map((job) => job.message);
    },
    // A chat's photos that haven't been sent yet, for a screen opening it.
    unsent: (roomId) => [...jobs.values()].filter((j) => j.payload.roomId === roomId).map((j) => j.message),
    busy: () => jobs.size > 0,

    // Resolves whether it was one of these.
    retry(clientId) {
      const job = jobs.get(clientId);
      if (!job) return false;
      if (job.state === 'refused') {
        job.state = 'sending';
        show(job, 'pending');
        client.retry(clientId);
      } else if (job.state === 'failed') {
        again(job);
        next();
      }
      return true;
    },
    // Not once it's been handed over: it may have arrived.
    cancel(clientId) {
      const job = jobs.get(clientId);
      if (!job || job.state === 'sending') return false;
      jobs.delete(clientId);
      pictures.delete(clientId);
      job.abort?.abort();
      tell('removed', job);
      return true;
    },

    // From the connection.
    connected(now) {
      client = now;
      for (const job of jobs.values()) if (job.state === 'failed' && job.offline) again(job);
      next();
    },
    sent(clientId) {
      jobs.delete(clientId);
    },
    refused(clientId) {
      const job = jobs.get(clientId);
      if (!job) return;
      job.state = 'refused';
      job.message = { ...job.message, status: 'failed' };
    },
    // Signed out.
    clear() {
      const all = [...jobs.values()];
      jobs.clear();
      pictures.clear();
      all.forEach((job) => job.abort?.abort());
      client = null;
    }
  };
}
