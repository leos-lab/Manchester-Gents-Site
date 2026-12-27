// Someone who's told us they're under 18 (User.under18At) is blocked while an
// admin finds out: signed out, hidden from other members, off the door lists and
// without the club's emails. Nothing is deleted: an admin unblocks them, or
// removes them. The website and the app show the same words, from here.
// Pure: no database.
import { londonDateLabel } from './adminTime.js';
import { ENDED } from './support/rules.js';
import { clockTime, nightPhase } from './tonight.js';

// For a Prisma `where`: members that other members can see, find and message.
export const SEEN_BY_MEMBERS = { isPlaceholder: false, under18At: null };

// Their place is kept, and still counts, but they aren't on the door list: at
// every night that wasn't over when they said so. One they'd arrived at stays as
// it is.
//   signup  { status, checkedInAt, event: { startTime, … } }
export function isPlaceHeld({ status, checkedInAt, event }, under18At) {
  if (!under18At || status !== 'CONFIRMED' || checkedInAt) return false;
  return !isNightOver(event, new Date(under18At));
}
export const PLACE_HELD = 'Place held';
// A signup's status for the admins' lists. HELD is only ever worked out, never
// stored: whatever only knows CONFIRMED, like an older app's door list, leaves
// them out.
export const guestStatus = (signup, under18At) => (isPlaceHeld(signup, under18At) ? 'HELD' : signup.status);
// To an admin who tries to add, move, tick off or remind them.
export const ACCOUNT_BLOCKED = 'Their account is blocked. Unblock them on their page first.';

// A night lasts until 6 in the morning (nightPhase), or until it ends, if later.
export function isNightOver(event, now = new Date()) {
  if (event?.endTime && new Date(event.endTime) > now) return false;
  return !['announced', 'thisWeek', 'tonight'].includes(nightPhase(event, now));
}

export const PAYMENT_SELECT = { select: { status: true, paidUntil: true, endsAt: true } };
// Their support payment won't be taken again, as our copy of it has it
// (Supporter). One that was over before they said so isn't news.
export function paymentStopped(row, under18At) {
  if (!row?.status) return false;
  return ENDED.includes(row.status) ? row.paidUntil >= under18At : Boolean(row.endsAt);
}

const DAYS_TO_CHECK = 30;
const dayMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' });
const londonDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' });
// Counted in days of the calendar, at noon, so the clocks changing can't move it.
function checkBy(under18At) {
  const date = new Date(`${londonDay.format(under18At)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + DAYS_TO_CHECK);
  return dayMonth.format(date);
}

// The box for a member read with their nights and payment, or null if they aren't
// blocked.
export function boxFor({ under18At, eventsSignedUp, supporter }, firstName) {
  if (!under18At) return null;
  return under18Box({
    firstName,
    under18At,
    placesHeld: eventsSignedUp.some((signup) => isPlaceHeld(signup, under18At)),
    paymentStopped: paymentStopped(supporter, under18At)
  });
}

// What the admin's page for them says. Each line is only there if it's so.
export function under18Box({ firstName: n, under18At, placesHeld, paymentStopped: stopped }) {
  const at = new Date(under18At);
  return {
    at: at.toISOString(),
    title: `${n} told us they’re under 18`,
    lead: `On ${londonDateLabel(at, at)} at ${clockTime(at)}. Nothing has been deleted. While you check:`,
    points: [
      'They’re signed out, and can’t sign in.',
      'They’re hidden from other members.',
      placesHeld ? 'Their places at nights are held, and they’re off the door list.' : null,
      stopped ? 'Club emails have stopped, and their support payment won’t renew.' : 'Club emails have stopped.'
    ].filter(Boolean),
    mistake: 'If it was a mistake, you can unblock them.',
    remove: `If they are under 18, or you can’t tell by ${checkBy(at)}, remove them.`,
    unblock: {
      label: `Unblock ${n}`,
      title: `Unblock ${n}?`,
      body: `Only if you’re sure ${n} is 18 or over. ${n} can sign in again, and is asked again when they do. Their profile comes back, and so do their places at any night that isn’t full.`
    }
  };
}
