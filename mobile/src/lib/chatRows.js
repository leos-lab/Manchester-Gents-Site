// The rows of a conversation: its messages newest first (for the inverted
// list), with a day divider above each day's first, and who and when shown
// once per run: the name above a run of messages from one member, the time
// under its last one. A deleted message keeps its row, which says so. Plain JS, tested in Node (test/chatRows.test.mjs).
import { dayDivider } from './format.js';

const GROUP_GAP_MS = 5 * 60 * 1000;

const together = (a, b) =>
  Boolean(a && b) &&
  a.sender?.id === b.sender?.id &&
  a.kind !== 'ANNOUNCEMENT' &&
  b.kind !== 'ANNOUNCEMENT' &&
  dayDivider(a.createdAt) === dayDivider(b.createdAt) &&
  Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) <= GROUP_GAP_MS;

export function chatRows(messages) {
  const out = [];
  // One of yours keeps its row from sending to sent, when it gets its id: a
  // new row would draw its photo again (iOS, a flash of gold).
  const keyOf = (m) => m.clientId || m.id;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    const prev = messages[i - 1];
    out.push({ type: 'message', key: keyOf(m), message: m, showSender: !together(prev, m), showTime: !together(m, messages[i + 1]) });
    const day = dayDivider(m.createdAt);
    if (!prev || dayDivider(prev.createdAt) !== day) out.push({ type: 'day', key: `day-${keyOf(m)}`, label: day });
  }
  return out;
}
