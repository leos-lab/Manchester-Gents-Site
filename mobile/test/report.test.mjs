import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REPORT_REASONS, reportHref, reportReason } from '../src/lib/report.js';

test('seven reasons, in the agreed words', () => {
  assert.deepEqual(REPORT_REASONS, [
    'Harassment or bullying',
    'Sexual or explicit content',
    'Someone may be under 18',
    'Hate or abuse',
    'Spam or scam',
    'Someone’s privacy',
    'Something else'
  ]);
});

test('the note follows the reason', () => {
  assert.equal(reportReason('Spam or scam'), 'Spam or scam');
  assert.equal(reportReason('Spam or scam', '  sells watches '), 'Spam or scam: sells watches');
});

test('report sheet links', () => {
  assert.deepEqual(reportHref({ kind: 'photo', targetId: 12, eventId: 'e1' }), {
    pathname: '/report',
    params: { kind: 'photo', targetId: '12', eventId: 'e1' }
  });
  assert.deepEqual(reportHref({ kind: 'member', targetId: 'm1', name: 'Bertie' }).params, { kind: 'member', targetId: 'm1', name: 'Bertie' });
  const picture = 'https://cdn.example/avatars/av1.jpg';
  assert.equal(reportHref({ kind: 'member', targetId: 'm1', picture }).params.picture, picture, 'so a newer one isn’t taken for it');
  assert.ok(!('picture' in reportHref({ kind: 'member', targetId: 'm1', picture: null }).params));
});

test('the admin reports screen knows a report’s kind as the website sends it: in lower case', () => {
  const screen = readFileSync(new URL('../app/(tabs)/home/admin/reports.js', import.meta.url), 'utf8');
  const kinds = [...screen.matchAll(/\b(?:r|report)\.kind === '(\w+)'/g)].map(([, kind]) => kind);
  assert.ok(kinds.length > 2);
  assert.deepEqual([...new Set(kinds)].filter((kind) => !['member', 'photo', 'room'].includes(kind)), []);
});
