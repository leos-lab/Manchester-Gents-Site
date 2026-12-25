import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept } from '../src/lib/kept.js';

const setUp = () => {
  const loads = [];
  const at = { now: 0, about: 'a' };
  const content = kept({
    load: () => new Promise((resolve, reject) => loads.push({ resolve, reject })),
    keepMs: 1000,
    about: () => at.about,
    now: () => at.now
  });
  return { content, loads, at };
};

test('kept: asked for once and shared, until it’s old', async () => {
  const { content, loads, at } = setUp();
  assert.equal(content.now(), null);
  const both = [content.get(), content.get()];
  assert.equal(loads.length, 1);
  loads[0].resolve('one');
  assert.deepEqual(await Promise.all(both), ['one', 'one']);
  assert.equal(await content.get(), 'one');
  assert.equal(content.now(), 'one');
  at.now = 1001;
  const later = content.get();
  loads[1].resolve('two');
  assert.equal(await later, 'two');
  assert.equal(loads.length, 2);
});

test('kept: old but offline, what we have will do', async () => {
  const { content, loads, at } = setUp();
  const first = content.get();
  loads[0].resolve('one');
  await first;
  at.now = 1001;
  const later = content.get();
  loads[1].reject(new Error('Offline'));
  assert.equal(await later, 'one');
});

test('kept: a photo hidden since then, it’s asked for again, and the old one is never handed out', async () => {
  const { content, loads, at } = setUp();
  const first = content.get();
  loads[0].resolve('with the photo');
  await first;
  at.about = 'b';
  assert.equal(content.now(), null);
  const next = content.get();
  loads[1].reject(new Error('Offline'));
  await assert.rejects(next, /Offline/);
  // One on its way when it was hidden may have it too.
  const early = content.get();
  at.about = 'c';
  const late = content.get();
  loads[3].resolve('without');
  assert.equal(await late, 'without');
  loads[2].resolve('with the photo');
  assert.equal(await early, 'without');
  assert.equal(content.now(), 'without');
});

test('kept: the first one failing is tried again next time', async () => {
  const { content, loads } = setUp();
  const first = content.get();
  loads[0].reject(new Error('Offline'));
  await assert.rejects(first, /Offline/);
  const next = content.get();
  loads[1].resolve('one');
  assert.equal(await next, 'one');
});
