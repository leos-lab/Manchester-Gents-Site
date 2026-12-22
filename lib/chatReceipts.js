// A copy of the app's mobile/src/lib/receipts.js, shared by the website chat.
// test/chatReceipts.test.mjs runs the app's cases against both copies: change both together.
//
// Read receipts: the line under your latest message ("Read 9.41pm", "Read by
// 3", "Seen by 42", "Sent") and the times in Message info. Plain JS, tested
// in Node (test/receipts.test.mjs).
//
// The chat server sends, on join: `readStates` (where the others have read
// up to, newest first; [] when you have receipts off), `audience` (how many
// could read a message of yours: 1 in a DM, 0 in a DM with someone blocked
// either way, null in the community chat) and `readReceiptsFrom` (the launch
// time; null while receipts aren't live). A member has read a message when
// their read position is at or after it was sent.
//
// Dates are London days and times, as everywhere else in the app
// (src/lib/format.js): "9.41pm", "yesterday", "Tuesday", "3 Jan".
import { clockTime, londonParts } from './tonight.js';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const time = (value) => {
  if (value == null || value === '') return NaN;
  return new Date(value).getTime();
};

// Whether a message of yours gets a receipt at all: it's yours, sent (not
// pending or failed), not deleted or a system line, from after the launch,
// you have receipts on, and someone could read it (not a blocked DM).
export function receiptsApply({ message, myId, readReceiptsFrom, audience, receiptsOn = true }) {
  if (!message || !myId || !receiptsOn || !readReceiptsFrom) return false;
  if (audience === 0) return false;
  if (message.sender?.id !== myId || message.status || message.deleted || message.kind === 'SYSTEM') return false;
  const sent = time(message.createdAt);
  const from = time(readReceiptsFrom);
  if (Number.isNaN(sent) || Number.isNaN(from)) return false;
  return sent >= from;
}

// The newest message of yours that the line can go under (messages are
// oldest first): sent, not deleted, not a system line.
export function latestOwnMessage(messages, myId) {
  if (!myId || !messages?.length) return null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.sender?.id === myId && !m.status && !m.deleted && m.kind !== 'SYSTEM') return m;
  }
  return null;
}

// When, after "Read": "9.41pm" today ("at midnight", "at midday" on the
// hour), "yesterday", the weekday within the last six days, then "3 Jan"
// (with the year when it isn't this year).
export function readWhen(at, now = new Date()) {
  const p = londonParts(at);
  const today = londonParts(now);
  if (!p || !today) return null;
  const days = today.dayNumber - p.dayNumber;
  if (days <= 0) {
    const clock = clockTime(at);
    return clock === 'midnight' || clock === 'midday' ? `at ${clock}` : clock;
  }
  if (days === 1) return 'yesterday';
  if (days <= 6) return p.weekday;
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}${p.year !== today.year ? ` ${p.year}` : ''}`;
}

// A reader's time in Message info: "Today, 9.41pm", "Yesterday, 9.41pm",
// "Tuesday, 8am", "14 Dec, 8am" (with the year when it isn't this year).
export function readAtLabel(at, now = new Date()) {
  const p = londonParts(at);
  const today = londonParts(now);
  if (!p || !today) return '';
  const clock = clockTime(at);
  const days = today.dayNumber - p.dayNumber;
  const day =
    days <= 0
      ? 'Today'
      : days === 1
        ? 'Yesterday'
        : days <= 6
          ? p.weekday
          : `${p.day} ${MONTHS_SHORT[p.month - 1]}${p.year !== today.year ? ` ${p.year}` : ''}`;
  return `${day}, ${clock}`;
}

// The line under your latest message, or null for none:
//   DIRECT           "Read 9.41pm" / "Read yesterday" / "Read Tuesday" / "Read 3 Jan", else "Sent"
//   GROUP and EVENT  "Read by N", "Read by everyone" once N reaches the audience, else "Sent"
//   COMMUNITY        "Seen by N", else "Sent"
// `readers` is how many others have read it (your own read never counts).
// With your own receipts off it's only ever "Sent".
export function receiptLine({ message, roomKind, readStates, audience, myId, readReceiptsFrom, receiptsOn = true, now = new Date() }) {
  if (!receiptsApply({ message, myId, readReceiptsFrom, audience })) return null;
  // Your receipts are off: nobody's reading is shown, but you still see it went.
  if (!receiptsOn) return { text: 'Sent', readers: 0 };
  const sent = time(message.createdAt);
  const readers = (readStates || []).filter((s) => s.userId !== myId && time(s.at) >= sent);
  const n = readers.length;
  if (roomKind === 'DIRECT') {
    if (!n) return { text: 'Sent', readers: 0 };
    const latest = readers.reduce((a, b) => (time(b.at) > time(a.at) ? b : a));
    return { text: `Read ${readWhen(latest.at, now)}`, readers: n };
  }
  if (roomKind === 'GROUP' || roomKind === 'EVENT') {
    if (!n) return { text: 'Sent', readers: 0 };
    return { text: audience > 0 && n >= audience ? 'Read by everyone' : `Read by ${n}`, readers: n };
  }
  if (roomKind === 'COMMUNITY') return n ? { text: `Seen by ${n}`, readers: n } : { text: 'Sent', readers: 0 };
  return null;
}

// What the one-time note's Done sends (PATCH /api/v1/me). The note is always
// marked seen; read receipts only if the member changed the switch and it
// now differs from the latest known setting (`current`, which follows `me`),
// so a choice made on another device while the note was open stands.
export function noteUpdate({ touched, chosen, current }) {
  const update = { readReceiptsNoteSeen: true };
  if (touched && typeof chosen === 'boolean' && chosen !== current) return { readReceipts: chosen, ...update };
  return update;
}
