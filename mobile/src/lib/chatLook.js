import { seenNow, unseen } from './chatBelow.js';

// A look at the app's (inverted) list: how many new messages are below what's
// on screen, and whether the chat has just been read (chatBelow.js). Plain JS,
// so it can be tested in Node.

// How near the newest end the list is for the newest message to be on screen,
// and for a new one to scroll in by itself.
export const AT_END = 40;
export const FOLLOWS = 80;

//   w, seen, myId  as in chatBelow.js
//   below      the count from the last look
//   following  the list scrolls to new messages by itself
//   offset     how far it is from its newest end, as last reported
//   viewable   the ids it last reported on screen (a Set)
//   arrived    looking because messages came, not because it was scrolled
// Gives { seen, below, read }: `read` once the last new one has been seen.
//
// Just after the last page of newer messages goes in, the list isn't
// following yet, and says where it was before: at the end of what was loaded,
// which isn't the end now. Nothing counts as seen until it's settled; it's
// looked at again then.
export function lookBelow({ w, seen, below, myId, following, offset, viewable, arrived = false }) {
  const before = below || unseen(w, seen, myId);
  const settled = following || w.hasNewer;
  const atEnd = !w.hasNewer && offset <= (arrived ? FOLLOWS : AT_END);
  const now = settled ? seenNow(w, seen, (m) => atEnd || viewable.has(m.id)) : seen;
  const left = unseen(w, now, myId);
  return { seen: now, below: left, read: before > 0 && left === 0 };
}
