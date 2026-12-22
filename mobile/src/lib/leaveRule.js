// What to do when someone tries to close a form (useDiscardGuard.js).
//   'ignore'  a save or send has just started: wait for it
//   'slow'    it's taking so long it may be stuck: let them out, but don't
//             say nothing was sent, because it may still go through
//   'ask'     nothing under way, only unsaved changes
// No React or native imports, so test/leaveRule.test.mjs can run it in Node.
export const STUCK_AFTER = 10000;

export function leaveRule({ busy, since, now }) {
  if (!busy) return 'ask';
  return now - since < STUCK_AFTER ? 'ignore' : 'slow';
}

// One form's question, from the first Back to the form closing. However many
// Backs, taps and answers arrive, and in whatever order: one question at a
// time, the form closes once, and nothing happens after it has gone. (A second
// Back can get in before the question is on screen, and what's repeated then
// would close the screen underneath.)
//   back({ busy, since, now })  'ask' | 'slow' | null (nothing to do)
//   stay()                      they chose to stay
//   leave()                     true once, when the form should close now
//   opened() / gone()           the screen arrived / was closed
// A question that's somehow lost doesn't trap anyone: after a few seconds
// Back asks again.
export const ASK_AGAIN_AFTER = 3000;

export function leaveOnce() {
  let closed = false;
  let asked = null; // when the question on screen was asked
  return {
    opened() {
      closed = false;
      asked = null;
    },
    gone() {
      closed = true;
    },
    back({ busy, since, now }) {
      if (closed || (asked != null && now - asked < ASK_AGAIN_AFTER)) return null;
      const rule = leaveRule({ busy, since, now });
      if (rule === 'ignore') return null;
      asked = now;
      return rule;
    },
    stay() {
      asked = null;
    },
    leave() {
      if (closed) return false;
      closed = true;
      asked = null;
      return true;
    }
  };
}

// The Back to carry on with once they've said yes, tied to the form's own
// screen (`source`, its route's key) in its own stack (`stack`, that stack's
// state). Android's Back says neither, and means "whatever is in front": done
// late or twice, it took away the screen under the form as well. Tied, it
// does nothing once the form has gone. Anything else is left as it was.
export function ownBack(action, { source, stack }) {
  if (action?.type !== 'GO_BACK' || action.target) return action;
  const at = stack?.routes?.findIndex((route) => route.key === source) ?? -1;
  // First in its stack: Back closes something further out.
  if (at < 1) return action;
  return { ...action, source, target: stack.key };
}
