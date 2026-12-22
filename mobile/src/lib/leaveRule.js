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
