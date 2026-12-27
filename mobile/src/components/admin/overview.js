// The words on the app's admin screens, as the website admin writes them
// (app/admin/page.js, components/admin/NightHeader.js): the night at the top,
// "Needs you" and "Coming up". Plain functions with no React or native
// imports, so test/admin.test.mjs can run them in Node.
import { clockTime, currentNight, londonParts, nightPhase, nightSentence, numberWords, venueShortName } from '../../lib/tonight.js';

const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);
const lowerFirst = (text) => (text ? text.charAt(0).toLowerCase() + text.slice(1) : text);

// Lines of a row's subtitle, without the " · " joins the house rules ban.
export function lines(...parts) {
  return parts.flat().filter(Boolean).join('\n');
}

// "one" to "twelve" in words, then digits (as lib/adminTime.js countWords).
export function countWords(n, { capital = false } = {}) {
  const word = n <= 12 ? numberWords(n) : String(n);
  return capital ? capitalise(word) : word;
}

// "Thursday 16 January" (with the year when it isn't this year).
export function dayLabel(value, now = new Date()) {
  const p = londonParts(value);
  if (!p) return '';
  const year = p.year !== londonParts(now)?.year ? ` ${p.year}` : '';
  return `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}${year}`;
}

// "Thursday 16 January, 7pm, at The Lodge".
export function nightWhenLine(event, now = new Date()) {
  const short = venueShortName(event?.location);
  return `${dayLabel(event.startTime, now)}, ${clockTime(event.startTime)}${short ? `, at ${short}` : ''}`;
}

// How someone stands at a night, on the guest list and on their own page. HELD (or
// `held`, on their page): they've said they're under 18, and an admin is checking.
const PLACE = { CONFIRMED: 'Going', HELD: 'Place held', WAITLISTED: 'On the waiting list', CANCELLED: 'Gave his place back' };
export const placeWords = ({ status, held = false }) => PLACE[held ? 'HELD' : status] || status;

// "1 going", "34 of 40 going" (the admin events list's `confirmed`), or
// "Nobody going yet" rather than a bare 0.
export function goingLabel(event) {
  const going = event?.confirmed ?? 0;
  if (!going) return 'Nobody going yet';
  return event?.capacity ? `${going} of ${event.capacity} going` : `${going} going`;
}

// What a night without its own cover shows meanwhile, as the website admin
// says it (app/admin/page.js). `cover` is src/lib/cover.js's result for it.
export function coverNote(event, cover) {
  if (event?.coverImageUrl) return null;
  if (cover?.source === 'venue' && cover.from?.title) return `Using the cover from ${cover.from.title} until you choose one.`;
  if (cover?.source === 'club') return 'Using the home page photo until you choose one.';
  if (cover?.source === 'featured') return 'Using a featured photo until you choose one.';
  return 'No cover yet.';
}

// Whether a night is over, for the Nights list: a night in progress stays
// under Coming up until its end time, or without one until 06:00 London time
// the morning after (the same rule as "tonight" in src/lib/tonight.js).
export function nightOver(event, now = new Date()) {
  const start = new Date(event?.startTime);
  const at = new Date(now);
  if (Number.isNaN(start.getTime()) || start >= at) return false;
  const end = event.endTime ? new Date(event.endTime) : null;
  if (end && !Number.isNaN(end.getTime())) return end < at;
  const phase = nightPhase(event, at);
  return phase !== 'tonight' && phase !== 'thisWeek';
}

const isPast = (event, now) => nightOver(event, now);

// A row in the Nights list: when and where, then how it stands.
//   cover  the night's resolved cover (src/lib/cover.js), for what it shows
//          until one is chosen
export function nightRowLines(event, now = new Date(), cover = null) {
  const going = event.confirmed ?? 0;
  const waiting = event.waitlisted ?? 0;
  let status;
  if (!event.published) status = 'A draft, so only admins can see it.';
  else if (isPast(event, now)) status = `${going} ${going === 1 ? 'was' : 'were'} going.`;
  else status = `${goingLabel(event)}${waiting ? `, ${countWords(waiting)} waiting` : ''}.${event.coverImageUrl ? '' : ` ${coverNote(event, cover)}`}`;
  return lines(nightWhenLine(event, now), status);
}

// The night the overview leads with (published nights only, as on the
// website): { event, phase } or null.
export function adminNight(events, now = new Date()) {
  return currentNight(
    (events || []).filter((e) => e.published),
    now
  );
}

// The big sentence for that night.
export function adminSentence(night, now = new Date()) {
  return night ? nightSentence(night.event, now)?.sentence || night.event.title : null;
}

// The line under the sentence: where the night stands, for admins.
//   counts { going, waiting, arrived }
//   lastReminder  when the last "not replied" reminder went out, or null
export function nightLine(event, phase, counts, { lastReminder = null, now = new Date() } = {}) {
  const { going = 0, waiting = 0, arrived = 0 } = counts || {};
  if (phase === 'tonight') {
    const host = going ? `${arrived} of ${going} are here.` : 'Nobody is on the guest list yet.';
    return `${host}${waiting ? ` ${countWords(waiting, { capital: true })} ${waiting === 1 ? 'is' : 'are'} on the waiting list.` : ''}`;
  }
  if (phase === 'after') {
    const came = arrived ? `${arrived} came.` : `${going} ${going === 1 ? 'was' : 'were'} going.`;
    return `${came} Choose the best photos for the gallery and the next cover.`;
  }
  // The sentence above already says the day, so this starts with the place.
  const place = event.location ? `At ${event.location.trim()}. ` : '';
  const taken = event.capacity
    ? `${going} of ${event.capacity} places are taken`
    : going
      ? `${going} ${going === 1 ? 'gent is' : 'gents are'} going`
      : 'No one has said they’re coming yet';
  const waitingText = waiting ? ` and ${countWords(waiting)} ${waiting === 1 ? 'gent is' : 'gents are'} on the waiting list` : '';
  const reminders = lastReminder ? ` Reminders went out on ${dayLabel(lastReminder, now)}.` : ' Reminders haven’t gone out yet.';
  return `${place}${taken}${waitingText}.${reminders}`;
}

// The cover's buttons for the night at the top: one gold button, then a link.
// Reminders only lead in the week of the night.
export function nightActions(event, phase) {
  // focus=guests: the night page opens scrolled to its guest list (M10).
  const guests = { key: 'guests', label: 'Open the guest list', href: `/home/admin/event/${event.id}?focus=guests` };
  if (phase === 'tonight') return [{ key: 'door', label: 'Open the door list', href: `/home/admin/door?eventId=${event.id}` }, guests];
  if (phase === 'after') return [{ key: 'photos', label: 'Choose the photos', href: `/home/admin/photos?eventId=${event.id}` }, guests];
  if (phase === 'thisWeek') return [{ key: 'remind', label: 'Send reminders', href: '/home/admin/reminders' }, guests];
  return [guests];
}

// Where a reported message was: "in the January Social chat".
export function chatPlace(where) {
  if (!where || where === 'Direct message') return 'in a private chat';
  if (where === 'Event chat') return 'in a night’s chat';
  if (/community/i.test(where)) return 'in the community chat';
  return `in the ${where} chat`;
}

// A reported message's text as it was reported, when it has been edited or
// removed since (else null). Reports from before edits existed, and older
// servers, carry no bodyAtReport.
export function reportedText(message) {
  const reported = message?.bodyAtReport;
  return reported != null && reported !== message.body ? reported : null;
}

// What a member, photo or group report is about, mid-sentence.
export function reportSubject(report) {
  const name = report?.target?.name;
  if (report?.kind === 'member') return name ? `${name}${report.target.handle ? ` (@${report.target.handle})` : ''}` : 'a member';
  if (report?.kind === 'photo') return name ? lowerFirst(name) : 'a gallery photo';
  return name ? `the group chat “${name}”` : 'a group chat';
}

const firstWord = (name) => (name || '').trim().split(/\s+/)[0] || '';

// "Needs you": the jobs from every admin page, written as sentences, most
// urgent first, each with the one action it needs. Same order as the website.
//   reports   GET /api/v1/admin/reports ({ items, contentReports })
//   beta      GET /api/v1/admin/beta-requests pending list
//   events    GET /api/v1/admin/events
//   night     adminNight() result
//   newMembers  the overview's newMembers (memberSince, referencePhotoUrl)
//   coverOf   event -> its resolved cover, to say what it uses meanwhile
export function needsYou({ reports, beta = [], events = [], night = null, newMembers = [], coverOf = null, now = new Date() }) {
  const todo = [];

  // Chat photos locked because someone in one may be under 18: first, always.
  const locked = (reports?.locked || []).filter((p) => !p.reportedAt).length;
  if (locked) {
    const one = locked === 1;
    todo.push({
      key: 'locked',
      text: `Urgent: ${one ? 'a photo is' : `${countWords(locked)} photos are`} locked, because someone in ${one ? 'it' : 'them'} may be under 18. Report ${one ? 'it' : 'them'} today.`,
      action: 'What to do',
      href: '/home/admin/reports'
    });
  }

  const items = reports?.items || [];
  for (const item of items.slice(0, 3)) {
    const count = item.reports?.length || 1;
    const author = firstWord(item.message?.author?.name) || 'someone';
    todo.push({
      key: `chat-${item.message?.id}`,
      text: `${count === 1 ? 'A member' : `${countWords(count, { capital: true })} members`} reported a ${item.message?.photo ? 'photo' : 'message'} from ${author} ${chatPlace(item.message?.where)}.`,
      action: 'Review',
      href: '/home/admin/reports'
    });
  }
  if (items.length > 3) {
    todo.push({
      key: 'chat-more',
      text: `${countWords(items.length - 3, { capital: true })} more reported messages are waiting.`,
      action: 'See them all',
      href: '/home/admin/reports'
    });
  }

  const open = (reports?.contentReports || []).filter((r) => !r.status || r.status === 'OPEN');
  if (open.length > 2) {
    todo.push({
      key: 'content-reports',
      text: `${countWords(open.length, { capital: true })} reports about members, photos or group chats are waiting.`,
      action: 'Review',
      href: '/home/admin/reports'
    });
  } else {
    for (const r of open) {
      todo.push({
        key: `report-${r.id}`,
        text: `${firstWord(r.reporter?.name) || 'A member'} reported ${reportSubject(r)}.`,
        action: 'Review',
        href: '/home/admin/reports'
      });
    }
  }

  // Requests to test the app (the App access screen, GET /api/v1/admin/beta-requests).
  if (beta.length) {
    const n = beta.length;
    todo.push({
      key: 'beta',
      text: `${countWords(n, { capital: true })} ${n === 1 ? 'gent is' : 'gents are'} waiting for the app.`,
      action: 'Review',
      href: '/home/admin/beta'
    });
  }

  if (night && ['announced', 'thisWeek', 'tonight'].includes(night.phase)) {
    const e = night.event;
    const waiting = e.waitlisted ?? 0;
    const free = e.capacity ? e.capacity - (e.confirmed ?? 0) : 0;
    if (waiting && free > 0) {
      todo.push({
        key: 'waiting',
        text: `${countWords(free, { capital: true })} ${free === 1 ? 'place is' : 'places are'} free for ${e.title}, and ${countWords(waiting)} ${waiting === 1 ? 'gent is' : 'gents are'} waiting.`,
        action: waiting === 1 ? 'Move him' : 'Move them',
        href: `/home/admin/event/${e.id}`
      });
    }
  }

  // Test nights are never a job: they don't lead, so their cover doesn't matter.
  const uncovered = events.filter((e) => e.published && !e.isTest && new Date(e.startTime) > now && !e.coverImageUrl);
  for (const e of uncovered.slice(0, 2)) {
    const fallback = coverOf?.(e);
    const from =
      fallback?.source === 'venue' && fallback.from?.title
        ? ` Until you choose one, it uses the cover from ${fallback.from.title}.`
        : fallback?.source === 'club'
          ? ' Until you choose one, it uses the home page photo.'
          : '';
    todo.push({ key: `cover-${e.id}`, text: `${e.title} doesn’t have a cover yet.${from}`, action: 'Choose a cover', href: `/home/admin/cover?eventId=${e.id}` });
  }

  const weekAgo = now.getTime() - 7 * DAY;
  const joined = newMembers.filter((m) => m.memberSince && new Date(m.memberSince).getTime() >= weekAgo && !m.isPlaceholder);
  if (joined.length) {
    const total = joined.length;
    const noPhoto = joined.filter((m) => !m.referencePhotoUrl).length;
    const photoNote =
      noPhoto === 0
        ? ''
        : noPhoto === total
          ? total === 1
            ? ', and he hasn’t added a reference photo'
            : ', and none of them have added a reference photo'
          : noPhoto === 1
            ? ', and one hasn’t added a reference photo'
            : `, and ${countWords(noPhoto)} haven’t added a reference photo`;
    todo.push({
      key: 'new-members',
      text: `${countWords(total, { capital: true })} ${total === 1 ? 'gent' : 'gents'} joined this week${photoNote}.`,
      action: 'See who',
      href: '/home/admin/members?filter=new'
    });
  }

  return todo;
}

// The line under "Needs you".
export function needsYouSub(count) {
  if (!count) return 'Nothing right now. Reports, app requests and new members will show here.';
  if (count === 1) return 'One thing.';
  return `${countWords(count, { capital: true })} things, most urgent first.`;
}

// "Coming up": nights after the one at the top, drafts included.
export function comingUp(events, night, now = new Date(), limit = 4) {
  return (events || [])
    .filter((e) => e.id !== night?.event?.id && new Date(e.startTime) > now)
    .sort((a, b) => new Date(a.startTime) - new Date(b.startTime))
    .slice(0, limit);
}

export function comingUpLine(event, now = new Date(), cover = null) {
  const short = venueShortName(event.location);
  const when = dayLabel(event.startTime, now);
  if (event.isTest) return `${when}${short ? ` at ${short}` : ''}. A test night: members can see it, but it never leads.`;
  if (!event.published) return `${when}${short ? ` at ${short}` : ''}. A draft, so only admins can see it.`;
  return `${when}${short ? ` at ${short}` : '. No venue yet'}. ${goingLabel(event)}.${event.coverImageUrl ? '' : ` ${coverNote(event, cover)}`}`;
}

// The night page's line under its name (as components/admin/NightHeader.js).
//   counts { going, waiting, arrived }
export function nightHeaderLine(event, counts, now = new Date()) {
  const past = new Date(event.startTime) < now;
  const { going = 0, waiting = 0, arrived = 0 } = counts || {};
  const parts = [];
  if (past) parts.push(arrived ? `${arrived} came` : `${going} ${going === 1 ? 'was' : 'were'} going`);
  else parts.push(event.capacity ? `${going} of ${event.capacity} places taken` : going ? `${going} going` : 'nobody going yet');
  if (waiting && !past) parts.push(`${countWords(waiting)} waiting`);
  return `${nightWhenLine(event, now)}. ${capitalise(parts.join(', '))}.${event.published ? '' : ' A draft, so only admins can see it.'}`;
}
