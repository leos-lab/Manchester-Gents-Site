import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderAlert, alertSubject, duration } from '../cloudflare/uptime/alertEmail.js';

const now = new Date('2026-12-21T20:15:00Z');
const ok = (name) => ({ name, url: `https://${name}.test/`, ok: true, detail: 'HTTP 200', ms: 120, fails: 0, since: null, alerted: false, change: null });
const chat = {
  name: 'Chat (dev)',
  url: 'https://chat-dev.manchestergents.com/health',
  ok: false,
  detail: 'timed out',
  ms: 15002,
  fails: 2,
  since: '2026-12-21T20:10:00Z',
  alerted: true,
  change: 'down',
  runbook: { where: 'N100 compose project mg-chat', commands: ["ssh leo@192.168.68.27 'docker logs --tail 100 mg-chat-chat-dev-1'"], links: [] }
};

test('durations read like a person would say them', () => {
  assert.equal(duration(42_000), '42s');
  assert.equal(duration(95_000), '1m 35s');
  assert.equal(duration(7_500_000), '2h 5m');
});

test('the subject names what broke or recovered', () => {
  assert.equal(alertSubject([ok('a'), chat]), '🔴 MG uptime: Chat (dev) is down');
  const photos = { ...chat, name: 'Photos', change: 'down' };
  assert.equal(alertSubject([chat, photos]), '🔴 MG uptime: 2 checks down: Chat (dev), Photos');
  const back = { ...ok('Chat (dev)'), name: 'Chat (dev)', change: 'up', downFor: 1_500_000 };
  assert.equal(alertSubject([back]), '🟢 MG uptime: Chat (dev) back up after 25m 0s');
  assert.equal(alertSubject([back, { ...photos, change: null }]), '🟠 MG uptime: Chat (dev) back up, 1 still down');
});

test('a failure shows its error, how long, where it runs and what to run', () => {
  const { html, text } = renderAlert({ results: [ok('a'), chat], now, statusUrl: 'https://mg-uptime.test/' });
  assert.match(html, /Down now/);
  assert.match(html, /timed out/);
  assert.match(html, /20:10:00/); // London time (GMT in December)
  assert.match(html, /5m 0s, 2 checks in a row/);
  assert.match(html, /N100 compose project mg-chat/);
  assert.match(html, /docker logs --tail 100 mg-chat-chat-dev-1/);
  assert.match(html, /href="https:\/\/mg-uptime\.test\/"/);
  assert.match(text, /DOWN Chat \(dev\)\n {2}target: https:\/\/chat-dev\.manchestergents\.com\/health\n {2}result: timed out in 15002 ms/);
  assert.match(text, /first look:\n {4}ssh leo@192\.168\.68\.27/);
});

test('a check that failed once but has not alerted is only in the table', () => {
  const flaky = { ...chat, name: 'Photos', fails: 1, alerted: false, change: null };
  const { html } = renderAlert({ results: [chat, flaky], now });
  assert.doesNotMatch(html, /Still down/);
  assert.match(html, /2 of 2 checks failing/);
});

test('commands are escaped', () => {
  const evil = { ...chat, runbook: { commands: ['echo <b>&'] } };
  assert.match(renderAlert({ results: [evil], now }).html, /echo &lt;b&gt;&amp;/);
});
