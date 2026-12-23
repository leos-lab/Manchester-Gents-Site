import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as site from '../lib/reportReasons.js';
import * as app from '../mobile/src/lib/report.js';
import * as chat from '../chat-server/src/reports.js';

test('the website, the app and the chat server agree on the reasons and the words', () => {
  assert.deepEqual(app.REPORT_REASONS, site.REPORT_REASONS);
  for (const name of ['UNDER_18', 'UNDER_18_NOTE', 'UNDER_18_STEPS', 'PHOTO_HIDDEN_NOTE']) assert.deepEqual(app[name], site[name], name);
  assert.equal(chat.UNDER_18, site.UNDER_18, 'or a photo would be reported without being locked');
  assert.ok(site.REPORT_REASONS.includes(site.UNDER_18));
});

test('under 18, with or without a note', () => {
  for (const { isUnder18 } of [site, chat]) {
    assert.ok(isUnder18(app.reportReason(app.UNDER_18)));
    assert.ok(isUnder18(app.reportReason(app.UNDER_18, 'looks 15')));
    assert.ok(!isUnder18('Something else: someone may be under 18?'));
    assert.ok(!isUnder18(null));
  }
});
