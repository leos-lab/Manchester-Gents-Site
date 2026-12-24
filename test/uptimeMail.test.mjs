import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendAlert } from '../cloudflare/uptime/mail.js';

const env = {
  ALERT_TO: 'a@x.test', ALERT_FROM: 'uptime@alerts.x.test', ALERT_TENANT: 'x-alerts',
  SES_SMTP_HOST: 'ses.test', SES_SMTP_PORT: '465', SES_SMTP_USER: 'su', SES_SMTP_PASS: 'sp',
  SMTP_HOST: 'old.test', SMTP_PORT: '465', SMTP_USER: 'ou', SMTP_PASS: 'op', FALLBACK_FROM: 'info@x.test'
};
const mail = { subject: 's', text: 't', html: 'h' };
const recorder = (failing = []) => {
  const tried = [];
  return { tried, send: async (server, message) => { tried.push([server, message]); if (failing.includes(server.host)) throw new Error('no'); } };
};

test('an alert goes through Amazon, from the alerts address, as its tenant', async () => {
  const { tried, send } = recorder();
  await sendAlert(env, mail, send);
  assert.equal(tried.length, 1);
  const [server, message] = tried[0];
  assert.deepEqual([server.host, server.port, server.secure, server.credentials], ['ses.test', 465, true, { username: 'su', password: 'sp' }]);
  assert.equal(message.from.email, 'uptime@alerts.x.test');
  assert.equal(message.to, 'a@x.test');
  assert.deepEqual(message.headers, { 'X-SES-TENANT': 'x-alerts', 'X-SES-CONFIGURATION-SET': 'x-alerts' });
});

test('if Amazon fails, the old mailbox sends it, from its own address', async () => {
  const { tried, send } = recorder(['ses.test']);
  await sendAlert(env, mail, send);
  assert.deepEqual(tried.map(([s, m]) => [s.host, m.from.email]), [['ses.test', 'uptime@alerts.x.test'], ['old.test', 'info@x.test']]);
  assert.equal(tried[1][1].headers, undefined);
});

test('without the Amazon login, the old mailbox sends it', async () => {
  const { tried, send } = recorder();
  await sendAlert({ ...env, SES_SMTP_PASS: undefined }, mail, send);
  assert.deepEqual(tried.map(([s]) => s.host), ['old.test']);
});

test('if both fail it says so, and with nobody to write to it sends nothing', async () => {
  await assert.rejects(sendAlert(env, mail, recorder(['ses.test', 'old.test']).send));
  const { tried, send } = recorder();
  await sendAlert({ ...env, ALERT_TO: '' }, mail, send);
  assert.equal(tried.length, 0);
});
