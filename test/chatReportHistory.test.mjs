import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportedBody, asReported } from '../lib/chatReportHistory.js';

test('the text as first reported, from reports newest first', () => {
  const reports = [
    { bodyAtReport: 'Something harmless', createdAt: '2026-12-21T21:00:00Z' },
    { bodyAtReport: 'Rude words', createdAt: '2026-12-21T20:00:00Z' },
    { bodyAtReport: null, createdAt: '2026-12-01T20:00:00Z' }
  ];
  assert.equal(reportedBody(reports), 'Rude words');
  assert.equal(reportedBody([{ bodyAtReport: null }]), null, 'reports from before edits existed carry no text');
  assert.equal(reportedBody([]), null);
});

test('"As reported" shows only when the text has changed since', () => {
  assert.equal(asReported('Rude words', 'Something harmless'), 'Rude words');
  assert.equal(asReported('Rude words', 'Rude words'), null);
  assert.equal(asReported(null, 'Anything'), null);
  assert.equal(asReported('Rude words', null), 'Rude words', 'a removed message still shows what was reported');
});
