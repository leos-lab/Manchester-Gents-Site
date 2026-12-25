// Something the app asks for once and shares between screens. Asked for again
// once it's `keepMs` old (if that fails, what we have will do), or when
// `about()` isn't what it was: a photo has been hidden since, say, which may
// be in it. Then the old one is never handed out. Plain JS, tested in Node.
export function kept({ load, keepMs, about = () => null, now = Date.now }) {
  let have = null; // { value, at, about }
  let pending = null; // { promise, about }

  const good = () => have !== null && Object.is(have.about, about());

  const get = () => {
    if (good() && now() - have.at < keepMs) return Promise.resolve(have.value);
    if (pending && Object.is(pending.about, about())) return pending.promise;
    const mine = { about: about() };
    mine.promise = load()
      .then(
        (value) => {
          if (!Object.is(mine.about, about())) return get();
          have = { value, at: now(), about: mine.about };
          return value;
        },
        (error) => {
          if (good()) return have.value;
          throw error;
        }
      )
      .finally(() => {
        if (pending === mine) pending = null;
      });
    pending = mine;
    return mine.promise;
  };

  // now(): what we have at the moment, or null.
  return { get, now: () => (good() ? have.value : null) };
}
