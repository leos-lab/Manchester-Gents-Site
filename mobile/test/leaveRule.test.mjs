// Unit tests for src/lib/leaveRule.js: closing a form while it's saving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ASK_AGAIN_AFTER, leaveOnce, leaveRule, ownBack, STUCK_AFTER } from '../src/lib/leaveRule.js';

test('nothing under way: asks about the unsaved changes', () => {
  assert.equal(leaveRule({ busy: false, since: 0, now: 5 }), 'ask');
});

test('a save under way is waited for, then can be left', () => {
  assert.equal(leaveRule({ busy: true, since: 1000, now: 1000 }), 'ignore');
  assert.equal(leaveRule({ busy: true, since: 1000, now: 999 + STUCK_AFTER }), 'ignore');
  assert.equal(leaveRule({ busy: true, since: 1000, now: 1000 + STUCK_AFTER }), 'slow');
});

test('a failed save asks again straight away', () => {
  assert.equal(leaveRule({ busy: false, since: 1000, now: 1001 }), 'ask');
});

const idle = { busy: false, since: 0 };

test('Back twice, then Leave: one question, and the form closes once', () => {
  const form = leaveOnce();
  form.opened();
  assert.equal(form.back({ ...idle, now: 1000 }), 'ask');
  // The second gets in before the question is on screen.
  assert.equal(form.back({ ...idle, now: 1050 }), null);
  assert.equal(form.leave(), true);
  // Leave tapped twice, or Back again while the form is closing.
  assert.equal(form.leave(), false);
  assert.equal(form.back({ ...idle, now: 1100 }), null);
  form.gone();
  assert.equal(form.leave(), false);
});

test('every order of Back, stay, leave and closing closes the form at most once', () => {
  const steps = {
    back: (form, now) => form.back({ ...idle, now }),
    stay: (form) => form.stay(),
    leave: (form) => form.leave(),
    gone: (form) => form.gone()
  };
  const names = Object.keys(steps);
  for (let n = 0; n < names.length ** 6; n++) {
    const form = leaveOnce();
    form.opened();
    const order = Array.from({ length: 6 }, (_, i) => names[Math.floor(n / names.length ** i) % names.length]);
    let closes = 0;
    let over = false;
    order.forEach((name, i) => {
      const result = steps[name](form, 1000 + i * 10);
      if (name === 'leave' && result) {
        assert.equal(over, false, `${order} closed a form that had gone`);
        closes++;
      }
      if (name === 'back' && over) assert.equal(result, null, `${order} asked about a form that had gone`);
      if (name === 'gone' || (name === 'leave' && result)) over = true;
    });
    assert.ok(closes <= 1, `${order} closed it ${closes} times`);
  }
});

test('staying, or a question that never showed: Back asks again', () => {
  const form = leaveOnce();
  form.opened();
  assert.equal(form.back({ ...idle, now: 1000 }), 'ask');
  form.stay();
  assert.equal(form.back({ ...idle, now: 1200 }), 'ask');
  assert.equal(form.back({ ...idle, now: 1200 + ASK_AGAIN_AFTER }), 'ask');
});

test('a form saved while the question is open: Leave does nothing more', () => {
  const form = leaveOnce();
  form.opened();
  assert.equal(form.back({ ...idle, now: 1000 }), 'ask');
  assert.equal(form.leave(), true); // the save closed it
  assert.equal(form.leave(), false); // then Leave was tapped
});

test('a Back repeated late leaves the screen underneath alone', () => {
  // The app's own router, as the root stack uses it.
  const { StackRouter } = createRequire(import.meta.url)('../node_modules/expo-router/build/react-navigation/routers/StackRouter.js');
  const router = StackRouter({});
  const options = { routeNames: ['tabs', 'welcome', 'register'], routeParamList: {}, routeGetIdList: {} };
  const stack = {
    type: 'stack',
    key: 'root',
    stale: false,
    index: 2,
    routeKeySeq: 3,
    routeNames: options.routeNames,
    routes: ['tabs', 'welcome', 'register'].map((name) => ({ name, key: `${name}-1` })),
    preloadedRoutes: []
  };
  const names = (state) => state.routes.map((r) => r.name);
  const system = { type: 'GO_BACK' }; // Android's Back
  const closed = router.getStateForAction(stack, system, options).state;
  assert.deepEqual(names(closed), ['tabs', 'welcome']);

  // As it was: the same Back again takes away the next screen too.
  assert.deepEqual(names(router.getStateForAction(closed, system, options).state), ['tabs']);

  const own = ownBack(system, { source: 'register-1', stack });
  assert.deepEqual(names(router.getStateForAction(stack, own, options).state), ['tabs', 'welcome']);
  assert.equal(router.getStateForAction(closed, own, options)?.state, undefined);
});

test('only a plain Back from a form with something under it is tied to it', () => {
  const stack = { key: 's', routes: [{ key: 'a' }, { key: 'b' }] };
  assert.deepEqual(ownBack({ type: 'GO_BACK' }, { source: 'b', stack }), { type: 'GO_BACK', source: 'b', target: 's' });
  for (const action of [{ type: 'POP', target: 's', source: 'b' }, { type: 'NAVIGATE' }, { type: 'GO_BACK', target: 'x' }]) {
    assert.equal(ownBack(action, { source: 'b', stack }), action);
  }
  const first = { type: 'GO_BACK' };
  assert.equal(ownBack(first, { source: 'a', stack }), first);
  assert.equal(ownBack(first, { source: 'gone', stack }), first);
});
