// Unit tests for lib/support/money.js and costs.js (npm run test:unit): the
// amounts a supporter can give, the total members see, and the running costs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, cash, netPence, supportSummary } from '../lib/support/money.js';
import { runningCosts } from '../lib/support/costs.js';

test('typed amounts', () => {
  for (const [text, pence] of [['5', 500], ['£7.50', 750], [' 7.5 ', 750], ['4.99', 499], ['2', 200], ['100', 10000]]) assert.equal(parseAmount(text), pence, text);
  for (const text of ['', '1.99', '100.01', '7.505', '7,50', '1e2', '-5', 'five', '0x10', null]) assert.equal(parseAmount(text), null, String(text));
});
test('cash', () => assert.deepEqual([499, 1000, 750].map(cash), ['£4.99', '£10', '£7.50']));
test('fees', () => assert.deepEqual([200, 300, 499, 1000].map((p) => Math.round(netPence(p))), [176, 273, 468, 958]));

const during = runningCosts(new Date('2027-06-01'));
const after = runningCosts(new Date('2028-02-02'));
test('costs add up, and the admin line drops out by itself', () => {
  assert.deepEqual(during.rows.map((r) => r.pounds), [11, 8, 7, 4, 17]);
  assert.deepEqual([during.pounds, during.laterPounds, during.firstYear], [47, 30, true]);
  assert.deepEqual([after.rows.length, after.pounds, after.firstYear], [4, 30, false]);
});

const sum = (paying, count = paying.length) => supportSummary({ count, paying, running: during.pence });
test('the total is the real mix of amounts', () => {
  assert.equal(sum([499, 300, 1000, 200]).line, 'Together that’s about £19 of the £47 a month it costs to run.');
  assert.equal(sum([499, 300, 1000, 200, 499, 500, 499, 750, 300, 499, 600, 499]).line, 'That covers the £47 a month it costs to run. The other £11 goes on extras for the club.');
});
test('just under never reads as reached; just over leaves out “the other £0”', () => {
  assert.match(sum([...Array(9).fill(499), 478]).line, /about £46 of the £47/);
  assert.equal(sum(Array(10).fill(499)).line, 'That covers the £47 a month it costs to run.');
});
test('fewer than three paying: no total', () => {
  for (const s of [sum([]), sum([750]), sum([750, 499]), sum([750, 499], 3)]) {
    assert.equal(s.showTotal, false);
    assert.equal(s.line, 'It costs about £47 a month to run.');
  }
});
test('the bar: our share so far, then the costs’ share of what’s given', () => {
  const [under, over] = [sum([499, 499, 499]), sum(Array(20).fill(499))];
  assert.deepEqual([under.covered, over.covered], [false, true]);
  assert.equal(under.fraction.toFixed(2), '0.30');
  assert.equal(over.fraction.toFixed(2), '0.50');
  assert.equal(during.rows.at(-1).part, 1);
});
