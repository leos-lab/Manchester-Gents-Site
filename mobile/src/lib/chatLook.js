import { seenNow, unseen } from './chatBelow.js';
import { AT_END } from './chatFollow.js';

// A look at the app's (inverted) list: how many new messages are below what's
// on screen, and whether the chat has just been read (chatBelow.js). Plain JS,
// so it can be tested in Node.
//
//   w, seen, myId  as in chatBelow.js
//   below      the count from the last look
//   shown      the count on the button
//   following  false just after the last page of newer messages goes in: the
//              list says where it was before, at the end of what was loaded,
//              which isn't the end now
//   coming     messages went in and the list hasn't settled (chatFollow.js)
//   sticks     it keeps to the foot by itself (chatFollow.js)
//   offset     how far it is from its newest end, as last reported
//   viewable   the ids it last reported on screen (a Set)
// Gives { seen, below, shown, read }: `read` once the last new one has been
// seen.
//
// A message is only ever seen from where the list really is, never from where
// it should be going. So nothing counts as seen until it has settled; it's
// looked at again then. Keeping to the foot, it doesn't count what's coming
// on the button meanwhile, or that would flash up with each message.
export function lookBelow({ w, seen, below, shown = below, myId, following, coming, sticks, offset, viewable }) {
  const before = below || unseen(w, seen, myId);
  const settled = (following || w.hasNewer) && !coming;
  const atEnd = !w.hasNewer && offset <= AT_END;
  const now = settled ? seenNow(w, seen, (m) => atEnd || viewable.has(m.id)) : seen;
  const left = unseen(w, now, myId);
  return { seen: now, below: left, shown: coming && sticks ? Math.min(shown, left) : left, read: before > 0 && left === 0 };
}
