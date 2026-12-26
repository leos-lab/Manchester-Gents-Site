// Two requests at the same moment, in every order there is. `first` runs from
// the start, and `second` runs from start to end just before one of the steps
// that `first` takes: each time a different one, until all have been tried. A
// step is a call to the database or to the photo service.
//
// As in Postgres, nothing gets in between the statements of a transaction. (A
// second request that wants the same rows waits for it to end.)
//
//   await atOnce({ db, arrange, first, second, check })
//     arrange  sets the scene, afresh each time. What it resolves is given to
//              the others.
//     check    is given that, and both answers. `step` is for its messages.
// Resolves how many orders were tried.
export async function atOnce({ db, arrange, first, second, check }) {
  for (let step = 0; ; step += 1) {
    const scene = await arrange();
    const plain = { ...db };
    const plainFetch = globalThis.fetch;
    let taken = 0;
    let inside = 0; // a transaction, or the second request itself
    let running = null; // the second request, once it has begun
    const pause = async () => {
      if (inside) return;
      taken += 1;
      if (taken - 1 !== step) return;
      inside += 1;
      running = second(scene);
      await running.finally(() => (inside -= 1));
    };
    // Like Prisma's own, a call does nothing until it's waited for.
    const later = (work) => {
      let started = null;
      const start = () => (started ||= pause().then(work));
      return { then: (...on) => start().then(...on), catch: (on) => start().catch(on), finally: (on) => start().finally(on) };
    };
    for (const [name, table] of Object.entries(plain)) {
      if (typeof table === 'function') continue;
      db[name] = new Proxy(table, {
        get: (target, key) => (typeof target[key] === 'function' ? (...args) => later(() => target[key](...args)) : target[key])
      });
    }
    db.$transaction = async (work) => {
      await pause();
      inside += 1;
      try {
        if (typeof work === 'function') return await work(db);
        const done = [];
        for (const each of work) done.push(await each);
        return done;
      } finally {
        inside -= 1;
      }
    };
    globalThis.fetch = async (...args) => {
      await pause();
      return plainFetch(...args);
    };
    try {
      const its = await first(scene);
      const ran = running !== null; // maybe at a step that `first` took after its reply
      if (!ran) inside += 1; // its own steps aren't ones to come between
      const answer = await (running || second(scene));
      Object.assign(db, plain);
      await check({ scene, first: its, second: answer, step });
      if (!ran) return step;
    } finally {
      Object.assign(db, plain);
      globalThis.fetch = plainFetch;
    }
  }
}
