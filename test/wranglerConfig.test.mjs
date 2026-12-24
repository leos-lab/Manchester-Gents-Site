// What each stage's Worker is given, as wrangler itself reads wrangler.jsonc: an
// environment inherits some settings from the top level and not others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { unstable_readConfig as readConfig } from 'wrangler';

const config = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));
const stages = Object.fromEntries([['dev', undefined], ['uat', 'uat'], ['prod', 'prod']].map(([stage, env]) => [stage, readConfig({ config, env }, { hideWarnings: true })]));

test('no stage lets Cloudflare log each request, or trace it: either keeps the address and browser', () => {
  for (const [stage, { observability }] of Object.entries(stages)) {
    assert.deepEqual(observability, { enabled: true, logs: { invocation_logs: false }, traces: { enabled: false } }, stage);
  }
});

test('every stage has the same rate limits, each with a counter of its own', () => {
  const limits = ({ ratelimits }) => ratelimits.map(({ name, simple }) => [name, simple.limit, simple.period]);
  for (const [stage, each] of Object.entries(stages)) assert.deepEqual(limits(each), limits(stages.dev), stage);
  const ids = Object.values(stages).flatMap(({ ratelimits }) => ratelimits.map((each) => each.namespace_id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(limits(stages.dev).slice(-2), [['RL_VISIT', 60, 60], ['RL_VISIT_ALL', 600, 60]]);
});
