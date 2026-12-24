// The chat server asking the website to email the club about a report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReportEmailer, createReportReminder } from '../src/reportEmail.js';

const which = { messageId: 'm1', reporterId: 'sam' };
const quiet = { warn() {} };

test('it says only which report, with the secret in the header', async () => {
  const calls = [];
  const send = createReportEmailer({ websiteUrl: 'https://uat.example.com/', secret: 's', log: quiet, fetch: async (url, options) => { calls.push({ url, ...options }); return new Response('{}', { status: 200 }); } });
  assert.equal(await send(which), true);
  assert.equal(calls[0].url, 'https://uat.example.com/api/internal/report-email');
  assert.equal(calls[0].headers.Authorization, 'Bearer s');
  assert.equal(calls[0].redirect, 'error');
  assert.deepEqual(JSON.parse(calls[0].body), which);
});

test('a website that’s down or says no never throws, and the secret isn’t logged', async () => {
  const said = [];
  const log = { warn: (m) => said.push(m) };
  const make = (fetch) => createReportEmailer({ websiteUrl: 'https://x.example', secret: 'top-secret', log, fetch });
  assert.equal(await make(async () => { throw new TypeError('down'); })(which), false);
  assert.equal(await make(async () => new Response('', { status: 500 }))(which), false);
  assert.equal(said.length, 2);
  assert.doesNotMatch(said.join(' '), /top-secret/);
});

test('the reminder check: only asks, and never two at once', async () => {
  const calls = [];
  let answer;
  const remind = createReportReminder({ websiteUrl: 'https://uat.example.com', secret: 's', log: quiet, fetch: (url, options) => { calls.push({ url, ...options }); return new Promise((resolve) => { answer = () => resolve(new Response('{}', { status: 200 })); }); } });
  const first = remind();
  assert.equal(await remind(), false, 'the last one is still going');
  answer();
  assert.equal(await first, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://uat.example.com/api/internal/report-reminders');
  assert.equal(calls[0].headers.Authorization, 'Bearer s');
  const next = remind();
  answer();
  assert.equal(await next, true, 'free again');
});
