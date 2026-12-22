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
const TWELVE = [499, 300, 1000, 200, 499, 500, 499, 750, 300, 499, 600, 499]; // £11 over
test('the total is the real mix of amounts, to the nearest £5', () => {
  assert.equal(sum([499, 300, 1000, 200]).line, 'Together that’s about £20 of the £47 a month it costs to run.');
  assert.equal(sum(TWELVE).line, 'That covers the £47 a month it costs to run. The other £10 goes on extras for the club.');
});
test('just under never reads as reached; just over leaves out “the other £0”', () => {
  assert.match(sum([...Array(9).fill(499), 478]).line, /about £45 of the £47/);
  assert.equal(sum(Array(10).fill(499)).line, 'That covers the £47 a month it costs to run.');
  // Costs that are themselves a multiple of £5: these three come to £29, then £30.10.
  for (const last of [1008, 1120]) {
    const { covered, line } = supportSummary({ count: 3, paying: [1008, 1008, last], running: after.pence });
    assert.deepEqual([covered, line], [false, 'Together that’s about £25 of the £30 a month it costs to run.']);
  }
});
test('one more supporter can give the same total, whether they give £3 or £4.99', () => {
  const before = [499, 499, 499, 300];
  assert.deepEqual(sum([...before, 300]), sum([...before, 499]));
  const covered = [...TWELVE, 499];
  assert.deepEqual(sum([...covered, 300]), sum([...covered, 499]));
});
test('nothing finer than the nearest £5 and a tenth of the bar comes out, whatever they give', () => {
  for (const { pence: running, pounds } of [during, after]) {
    const bars = new Map(); // by line: the bar mustn't say more than it does
    for (let last = 200; last <= 10000; last += 1) {
      const { covered, fraction, line, ...rest } = supportSummary({ count: 4, paying: [499, 300, 499, last], running });
      assert.deepEqual(rest, { count: 4, showTotal: true });
      assert.equal(fraction, Math.round(fraction * 10) / 10);
      if (!bars.has(line)) bars.set(line, fraction);
      assert.equal(fraction, bars.get(line), line);
      const [shown] = line.match(/(?<=about £|other £)\d+/) || [0];
      assert.equal(shown % 5, 0, line);
      if (!covered) assert.ok(shown < pounds && fraction <= 0.9, line);
    }
  }
});
test('fewer than three paying: no total', () => {
  for (const s of [sum([]), sum([750]), sum([750, 499]), sum([750, 499], 3)]) {
    assert.equal(s.showTotal, false);
    assert.equal(s.line, 'It costs about £47 a month to run.');
  }
});
test('the bar: our share so far, then the costs’ share of what’s given, to the nearest tenth', () => {
  for (const [paying, covered, fraction] of [
    [[499, 499, 499], false, 0.3],
    [[499, 300, 1000, 200], false, 0.4],
    [[...Array(9).fill(499), 478], false, 0.9],
    [Array(10).fill(499), true, 1],
    [TWELVE, true, 0.8],
    [Array(20).fill(499), true, 0.5],
    [Array(20).fill(10000), true, 0.1] // the costs always show
  ]) {
    const s = sum(paying);
    assert.deepEqual([s.covered, s.fraction], [covered, fraction], String(paying));
  }
  assert.equal(during.rows.at(-1).part, 1);
});
