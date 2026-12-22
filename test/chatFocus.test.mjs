// Where focus goes when Escape closes a chat panel (lib/chatFocus.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusStaysOnEscape } from '../lib/chatFocus.js';

const PANEL = '.panel';
const body = { closest: () => null };
const html = { closest: () => null };
const doc = { body, documentElement: html };
const el = (inPanel) => ({ closest: (selector) => (selector === PANEL && inPanel ? {} : null) });

test('Escape in the composer (or anywhere outside the panel) keeps focus there', () => {
  assert.equal(focusStaysOnEscape(el(false), { panelSelector: PANEL, doc }), true);
});

test('Escape from inside the panel being closed gives focus back to what opened it', () => {
  assert.equal(focusStaysOnEscape(el(true), { panelSelector: PANEL, doc }), false, 'chat info, new chat, new group (their heading)');
  assert.equal(focusStaysOnEscape(body, { panelSelector: PANEL, doc }), false, 'nothing focused');
  assert.equal(focusStaysOnEscape(html, { panelSelector: PANEL, doc }), false);
  assert.equal(focusStaysOnEscape(null, { panelSelector: PANEL, doc }), false);
});
