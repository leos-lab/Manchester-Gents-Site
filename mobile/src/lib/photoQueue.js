// Photos on their way into chats: shown in the chat at once, uploaded one
// after another (so they arrive in the order they were picked), then sent as
// messages. It outlives the chat screen, so going back to the list or folding
// an iPhone Duo doesn't lose one. Plain JS, tested in Node
// (test/photoQueue.test.mjs); the app's one queue is in photoSends.js.
//   upload  (asset, { onProgress(0 to 1), signal }) => Promise of { imageUrl }

// The website couldn't be reached, though the chat server may well be: tried
// again after these, then left for the member (or the next connection).
const RETRY_MS = [3_000, 10_000, 30_000, 60_000, 120_000];

// How full the bar is: the last tenth is the website's answer, which comes
// after everything has left the phone.
export const shownProgress = (progress) => progress * 0.9;

export function createPhotoQueue({ upload, setTimer = (fn, ms) => setTimeout(fn, ms) }) {
  // clientId -> { batch, asset, payload, message, state, offline, tries, progress, abort }
  // state: waiting, uploading, failed (its upload), sending (handed over),
  // refused (by the chat server). In the order they were picked.
  const jobs = new Map();
  // clientId -> the picture on this phone, kept so the bubble doesn't blink
  // while the server's copy loads.
  const pictures = new Map();
  const listeners = new Set();
  const watchers = new Set();
  let client = null; // the last connection: its member is who sends them
  let connected = false;
  let busy = false;
  let batches = 0;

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
    if (!job || !connected) return;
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
        // Between connections: handed over once there's one (connected()).
        if (connected) client.dispatch(job.payload);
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
        else if (job.tries < RETRY_MS.length) {
          setTimer(() => {
            if (jobs.get(job.payload.clientId) !== job || job.state !== 'failed' || !job.offline) return;
            again(job);
            next();
          }, RETRY_MS[job.tries]);
          job.tries += 1;
        }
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

  // Still going, or about to by itself: not one that's been left for the member.
  const onItsWay = (job) => job.state !== 'refused' && (job.state !== 'failed' || (job.offline && job.tries < RETRY_MS.length));

  // Its words, or a reply's quote, go to another of the photos picked with it
  // that hasn't been handed over: the words to the last, the quote to the
  // first. To one still on its way; if they've all failed, to one of those,
  // which says so, rather than nowhere. Never to another chat, whatever the
  // batch says, and never over what a photo already has.
  const passOn = (job) => {
    const left = [...jobs.values()].filter((j) => j.batch === job.batch && j.payload.roomId === job.payload.roomId && j.state !== 'sending');
    const without = (key) => {
      const free = left.filter((j) => !j.payload[key]);
      const going = free.filter(onItsWay);
      return going.length ? going : free;
    };
    const give = (to, payload, message) => {
      if (!to) return;
      Object.assign(to.payload, payload);
      to.message = { ...to.message, ...message };
      tell('changed', to);
    };
    const { body, mentions, replyToId } = job.payload;
    if (body) give(without('body').at(-1), { body, mentions }, { body, mentions: job.message.mentions });
    if (replyToId) give(without('replyToId')[0], { replyToId }, { replyToId, replyTo: job.message.replyTo });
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
    // None if they've signed out meanwhile.
    add(roomId, assets, { body, mentions, replyToMessage } = {}) {
      if (!client) return [];
      const at = Date.now();
      const batch = (batches += 1);
      const added = assets.map((asset, i) => {
        const last = i === assets.length - 1;
        const { payload, optimistic } = client.prepare(roomId, {
          body: last ? body || undefined : undefined,
          mentions: last ? mentions : undefined,
          replyToMessage: i === 0 ? replyToMessage : undefined,
          photo: true,
          at: at + i
        });
        const job = { batch, asset, payload, message: { ...optimistic, localUri: asset.uri }, state: 'waiting', offline: false, tries: 0, progress: 0, abort: null };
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
    // Whether any would be lost by starting the app again now. One that
    // failed and waits for the member doesn't count: it could wait for ever.
    busy: () => [...jobs.values()].some(onItsWay),
    // Failed, so there's a choice: retry() or cancel().
    failed: (clientId) => ['failed', 'refused'].includes(jobs.get(clientId)?.state),

    // The failed ones, as plain data, and back again after the app has started
    // afresh for an update (photoSends.js). They're the member's who sent
    // them: connected() drops them for anyone else.
    keep: () => [...jobs.values()].filter((j) => !onItsWay(j)).map(({ batch, asset, payload, message, state, offline }) => ({ batch, asset, payload, message, state, offline })),
    restore(kept) {
      // Photos picked together still are; the rest stay apart.
      const now = new Map();
      for (const { batch, asset, payload, message, state, offline } of kept) {
        if (batch == null || !now.has(batch)) now.set(batch, (batches += 1));
        jobs.set(payload.clientId, { batch: now.get(batch), asset, payload, message: { ...message, status: 'failed' }, state, offline, tries: RETRY_MS.length, progress: 0, abort: null, restored: true });
        pictures.set(payload.clientId, asset.uri);
      }
    },

    // Resolves whether it was one of these.
    retry(clientId) {
      const job = jobs.get(clientId);
      if (!job) return false;
      if (job.state === 'refused') {
        job.state = 'sending';
        show(job, 'pending');
        // With what it says: a newer connection has never heard of it.
        if (connected) client.retry(clientId, job.payload);
      } else if (job.state === 'failed') {
        // With any before it in the chat that wait for a connection: they'd go
        // by themselves later, and arrive after it.
        for (const other of jobs.values()) {
          if (other !== job && !(other.state === 'failed' && other.offline && other.payload.roomId === job.payload.roomId)) continue;
          other.tries = 0;
          again(other);
          if (other === job) break;
        }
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
      passOn(job);
      return true;
    },

    // From the connection.
    connected(now) {
      const another = now !== client || !connected;
      client = now;
      connected = true;
      for (const [clientId, job] of jobs) {
        if (job.restored && job.message.sender?.id !== now.user?.id) {
          jobs.delete(clientId);
          pictures.delete(clientId);
        } else if (job.state === 'failed' && job.offline) {
          job.tries = 0;
          again(job);
        } else if (job.state === 'sending' && another) {
          // The last connection took its outbox with it. The server ignores
          // one it already has.
          client.dispatch(job.payload);
        }
      }
      next();
    },
    // This connection has closed for good (the chat server moved, say) and
    // another will follow: they wait for it.
    disconnected() {
      connected = false;
    },
    // It's at the server's time now, which is after the times the ones behind
    // it show: they move on too, so photos never change places on the way.
    sent(clientId, { createdAt } = {}) {
      const done = jobs.get(clientId);
      if (!done) return;
      const order = [...jobs.values()];
      jobs.delete(clientId);
      const at = Date.parse(createdAt);
      if (Number.isNaN(at)) return;
      order.slice(order.indexOf(done) + 1).forEach((job, i) => {
        if (job.payload.roomId !== done.payload.roomId || Date.parse(job.message.createdAt) > at) return;
        job.message = { ...job.message, createdAt: new Date(at + 1 + i).toISOString() };
        tell('changed', job);
      });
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
      connected = false;
    }
  };
}
