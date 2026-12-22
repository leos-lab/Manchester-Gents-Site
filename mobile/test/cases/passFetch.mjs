// The cases for passFetch.js, run on the app's copy (../passFetch.test.mjs)
// and on the website's (test/passFetch.test.mjs at the repo's root).
import assert from 'node:assert/strict';

const REFUSED = { success: false, error: 'These photos are for members.', code: 'gallery_pass_required' };

// A stand-in photo service that takes only the passes in `good`.
export function photoService(t, good) {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const auth = init?.headers?.Authorization || null;
    seen.push({ url, auth, init });
    return good.has(auth?.replace('Bearer ', '')) ? Response.json({ success: true, data: 'photos' }) : Response.json(REFUSED, { status: 401 });
  });
  return seen;
}

export function passFetchCases({ passFetch, GALLERY_PASS_REQUIRED, NO_PASS }, test) {
  const URL_ = 'https://photos.invalid/api/sites/mg/events/night/photos';
  const never = () => assert.fail('no new pass is needed');

  test('the code is the photo service’s', () => assert.equal(GALLERY_PASS_REQUIRED, 'gallery_pass_required'));

  test('sends the pass in a header, never the address, and keeps the request’s own', async (t) => {
    const seen = photoService(t, new Set(['one']));
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    const res = await passFetch('one', never)(URL_, init);
    assert.deepEqual([res.status, (await res.json()).data], [200, 'photos']);
    assert.deepEqual(seen[0].init, { ...init, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer one' } });
    assert.equal(seen[0].url, URL_);
    assert.deepEqual(init.headers, { 'Content-Type': 'application/json' }, 'the caller’s own is left alone');
  });

  test('no pass (an older website): asks without one, as before', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url, init) => Response.json({ success: true, auth: init?.headers?.Authorization ?? null }));
    assert.equal((await (await passFetch(undefined, never)(URL_)).json()).auth, null);
  });

  test('a pass that has run out: one new one, one more try, and it’s kept', async (t) => {
    const seen = photoService(t, new Set(['two']));
    let renewed = 0;
    const send = passFetch('one', async () => ((renewed += 1), 'two'));
    assert.equal((await send(URL_)).status, 200);
    assert.equal((await send(URL_)).status, 200);
    assert.equal(renewed, 1);
    assert.deepEqual(seen.map((s) => s.auth), ['Bearer one', 'Bearer two', 'Bearer two']);
  });

  test('requests refused together share one new pass', async (t) => {
    photoService(t, new Set(['two']));
    let renewed = 0;
    const send = passFetch('one', async () => ((renewed += 1), 'two'));
    const replies = await Promise.all([send(URL_), send(URL_), send(URL_)]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 200]);
    assert.equal(renewed, 1);
  });

  test('still refused, or no new pass: a clear message, and no more tries', async (t) => {
    const seen = photoService(t, new Set());
    await assert.rejects(passFetch('one', async () => 'two')(URL_), { message: NO_PASS });
    assert.equal(seen.length, 2);
    await assert.rejects(passFetch('one', async () => null)(URL_), { message: NO_PASS });
    assert.equal(seen.length, 3);
  });

  test('the website says no: its own words, and the next request asks again', async (t) => {
    photoService(t, new Set(['two']));
    let answer = async () => {
      throw new Error('Confirm your email address first.');
    };
    const send = passFetch('one', () => answer());
    await assert.rejects(send(URL_), { message: 'Confirm your email address first.' });
    answer = async () => 'two';
    assert.equal((await send(URL_)).status, 200);
  });

  test('any other reply is passed on as it is, another 401 included', async (t) => {
    for (const status of [401, 404, 429, 503]) {
      t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false, error: 'Something else' }, { status }));
      const res = await passFetch('one', never)(URL_);
      assert.deepEqual([res.ok, res.status, (await res.json()).error], [false, status, 'Something else']);
    }
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(passFetch('one', never)(URL_), { message: 'Failed to fetch' });
  });
}
