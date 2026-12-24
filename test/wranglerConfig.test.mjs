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

test('every stage keeps its daily value for visitor codes in a store of its own', () => {
  const stores = Object.values(stages).map(({ kv_namespaces }) => kv_namespaces.find(({ binding }) => binding === 'VISIT_SALT')?.id);
  assert.ok(stores.every(Boolean));
  assert.equal(new Set(stores).size, stores.length);
});

// Until both stores' privacy answers and the live builds cover it (documentation/ENVIRONMENTS.md).
test('the apps are counted on dev and UAT, not on live', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(stages).map(([stage, { vars }]) => [stage, vars.COUNT_APPS])), { dev: '1', uat: '1', prod: '0' });
});

// The security watcher counts a site that has this off as not answering (documentation/ENVIRONMENTS.md).
test('refused sign-ins are counted on all three', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(stages).map(([stage, { vars }]) => [stage, vars.SECURITY_COUNTS])), { dev: '1', uat: '1', prod: '1' });
});

test('news goes through Amazon on every stage, from an address that says which', () => {
  const news = ({ vars }) => [vars.NEWS_EMAIL_FROM, vars.NEWS_SMTP_HOST, vars.NEWS_SMTP_PORT];
  const amazon = ['email-smtp.eu-west-2.amazonaws.com', '465'];
  assert.deepEqual(news(stages.dev), ['[DEV] Manchester Gents <events+dev@news.manchestergents.com>', ...amazon]);
  assert.deepEqual(news(stages.uat), ['[UAT] Manchester Gents <events+uat@news.manchestergents.com>', ...amazon]);
  assert.deepEqual(news(stages.prod), ['Manchester Gents <events@news.manchestergents.com>', ...amazon]);
});

test('what the club itself is told does too', () => {
  const club = ({ vars }) => [vars.CLUB_EMAIL_FROM, vars.CLUB_SMTP_HOST, vars.CLUB_SMTP_PORT];
  const amazon = ['email-smtp.eu-west-2.amazonaws.com', '465'];
  assert.deepEqual(club(stages.dev), ['[DEV] Manchester Gents <club+dev@alerts.manchestergents.com>', ...amazon]);
  assert.deepEqual(club(stages.uat), ['[UAT] Manchester Gents <club+uat@alerts.manchestergents.com>', ...amazon]);
  assert.deepEqual(club(stages.prod), ['Manchester Gents <club@alerts.manchestergents.com>', ...amazon]);
});

test('and members’ own emails', () => {
  const account = ({ vars }) => [vars.ACCOUNT_EMAIL_FROM, vars.ACCOUNT_SMTP_HOST, vars.ACCOUNT_SMTP_PORT];
  const amazon = ['email-smtp.eu-west-2.amazonaws.com', '465'];
  assert.deepEqual(account(stages.dev), ['[DEV] Manchester Gents <hello+dev@account.manchestergents.com>', ...amazon]);
  assert.deepEqual(account(stages.uat), ['[UAT] Manchester Gents <hello+uat@account.manchestergents.com>', ...amazon]);
  assert.deepEqual(account(stages.prod), ['Manchester Gents <hello@account.manchestergents.com>', ...amazon]);
});

// So nobody takes a test site's email for the club's (Leo, 2026-12-24).
test('every email from dev and UAT says so in the sender’s name, and live’s doesn’t', () => {
  for (const [stage, start] of [['dev', '[DEV] Manchester Gents <'], ['uat', '[UAT] Manchester Gents <'], ['prod', 'Manchester Gents <']]) {
    for (const name of ['EMAIL_FROM', 'NEWS_EMAIL_FROM', 'CLUB_EMAIL_FROM', 'ACCOUNT_EMAIL_FROM']) assert.ok(stages[stage].vars[name].startsWith(start), `${stage} ${name}`);
  }
});
