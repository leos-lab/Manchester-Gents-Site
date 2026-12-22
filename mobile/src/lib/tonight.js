// keep identical to /lib/tonight.js (this header aside): mobile/test/tonight.test.mjs checks it.
// "Tonight": where a night stands right now, and the one sentence that says it.
// Pure functions, no database: every page and the app share them. All dates
// are worked out in Europe/London time, so DST and midnight are handled the
// way members see them.
//
// Phases of one night (its start time in London):
//   announced  7 or more days before
//   thisWeek   1 to 6 days before, and the morning of the night until 12:00
//   tonight    12:00 on the day until 06:00 the next morning
//   after      06:00 the morning after until 06:00 three days later
//   null       anything later (or no start time)
// Which night a page should lead with when several qualify: currentNight().

export const LONDON = 'Europe/London';

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty', 'twenty-one'
];

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: LONDON,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  weekday: 'long',
  hourCycle: 'h23'
});

function toDate(value) {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// { year, month, day, hour, minute, weekday, dayNumber } in London time.
// dayNumber counts calendar days, so subtracting two gives whole days apart.
export function londonParts(value) {
  const date = toDate(value);
  if (!date) return null;
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: parts.weekday,
    dayNumber: Math.round(Date.UTC(year, month - 1, day) / 86_400_000)
  };
}

// "one" to "twenty-one" in words, then digits.
export function numberWords(n) {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : String(n);
}

const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

// "The Lodge, 3 Hardman Square" -> "The Lodge".
export function venueShortName(location) {
  if (!location || typeof location !== 'string') return null;
  const short = location.split(',')[0].trim();
  return short || null;
}

// A night's name in a sentence: "the January Social", but "Burns Night" and
// "Valentine's Drinks" as they are.
const NO_ARTICLE = /^(the|a|an)\s|^\S+['’]s\s|^(burns night|bonfire night|halloween|christmas( eve| day)?|new year['’]s (eve|day)|easter|pride|st\.? \S+['’]s (day|night))$/i;
export function nightName(title) {
  const name = (title || '').trim();
  if (!name) return 'the night';
  return NO_ARTICLE.test(name) ? name : `the ${name}`;
}

const HOUR_WORDS = ['midnight', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'midday'];
const hourWord = (h24) => (h24 % 24 === 0 ? 'midnight' : h24 === 12 ? 'midday' : HOUR_WORDS[h24 % 12]);

// A London clock time in words: "seven", "half past seven", "quarter to
// eight". Other minutes fall back to "7.10pm".
export function timeWords(value) {
  const p = londonParts(value);
  if (!p) return null;
  const { hour, minute } = p;
  if (minute === 0) return hourWord(hour);
  if (minute === 30) return `half past ${hourWord(hour)}`;
  if (minute === 15) return `quarter past ${hourWord(hour)}`;
  if (minute === 45) return `quarter to ${hourWord((hour + 1) % 24)}`;
  return clockTime(value);
}

// "7pm", "7.30pm", "midday", "midnight" in London time.
export function clockTime(value) {
  const p = londonParts(value);
  if (!p) return null;
  // On the hour at twelve: "midnight" and "midday", as people say them
  // ("12am" read as noon to some members).
  if (p.minute === 0 && p.hour === 0) return 'midnight';
  if (p.minute === 0 && p.hour === 12) return 'midday';
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const mins = p.minute ? `.${String(p.minute).padStart(2, '0')}` : '';
  return `${h12}${mins}${p.hour < 12 ? 'am' : 'pm'}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// "Thursday 16 January, from 7pm" (add the year with { year: true }).
export function nightDateLabel(event, { year = false, time = true } = {}) {
  const p = londonParts(event?.startTime);
  if (!p) return '';
  const date = `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}${year ? ` ${p.year}` : ''}`;
  return time ? `${date}, from ${clockTime(event.startTime)}` : date;
}

// Any date in London time, the club's way: "Thursday 16 January", with the
// year when it isn't this year ("Tuesday 1 January 2030"). The weekday never
// takes a comma. With { time: true }: "Thursday 16 January, 7pm".
export function dayLabel(value, { now = new Date(), time = false } = {}) {
  const p = londonParts(value);
  if (!p) return '';
  const year = p.year !== londonParts(now)?.year ? ` ${p.year}` : '';
  const date = `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}${year}`;
  return time ? `${date}, ${clockTime(value)}` : date;
}

// "16 Jan" (covers on a shelf).
export function nightShortDate(event, { year = false } = {}) {
  const p = londonParts(event?.startTime);
  if (!p) return '';
  return `${p.day} ${MONTHS[p.month - 1].slice(0, 3)}${year ? ` ${p.year}` : ''}`;
}

// Whole calendar days from now until the night (negative once it's past).
export function daysUntil(event, now = new Date()) {
  const start = londonParts(event?.startTime);
  const today = londonParts(now);
  if (!start || !today) return null;
  return start.dayNumber - today.dayNumber;
}

export function nightPhase(event, now = new Date()) {
  const start = londonParts(event?.startTime);
  const today = londonParts(now);
  if (!start || !today) return null;
  const ahead = start.dayNumber - today.dayNumber; // days until the night
  const hour = today.hour;
  if (ahead >= 7) return 'announced';
  if (ahead >= 1) return 'thisWeek';
  if (ahead === 0) return hour >= 12 ? 'tonight' : 'thisWeek';
  const since = -ahead; // days since the night
  if (since === 1 && hour < 6) return 'tonight';
  if (since <= 3 || (since === 4 && hour < 6)) return 'after';
  return null;
}

// The night a page leads with, from a list of (published) events: tonight's
// first; then the last night, for three days after it, unless the next night
// was announced since (created after the last one started) or is on tonight;
// then the next night to come. Returns { event, phase } or null.
export function currentNight(events, now = new Date()) {
  const withPhase = (events || [])
    .map((event) => ({ event, phase: nightPhase(event, now), start: toDate(event?.startTime) }))
    // Test nights (event.isTest) never lead: they stay in lists only.
    .filter((n) => n.start && !n.event?.isTest)
    .sort((a, b) => a.start - b.start);
  const tonight = withPhase.find((n) => n.phase === 'tonight');
  if (tonight) return { event: tonight.event, phase: tonight.phase };
  const upcoming = withPhase.find((n) => n.phase === 'announced' || n.phase === 'thisWeek');
  const after = [...withPhase].reverse().find((n) => n.phase === 'after');
  if (after) {
    const created = toDate(upcoming?.event?.createdAt);
    const announcedSince = created && created > after.start;
    if (!upcoming || !announcedSince) return { event: after.event, phase: after.phase };
  }
  return upcoming ? { event: upcoming.event, phase: upcoming.phase } : null;
}

// Beyond this many days, the announced sentence names the date instead of counting.
export const FAR_AHEAD_DAYS = 30;

// The big sentence for a night and the line under it.
//   announced  "Sixteen days until the January Social."  (", Alfie." with firstName)
//              more than 30 days ahead: "Next: the January Social, Thursday 16 January."
//   thisWeek   "This Thursday: the January Social."  ("Tomorrow: …", "Tonight: …" on the morning)
//   tonight    "Tonight at The Lodge, from seven."
//   after      "Last night: the January Social."  ("Last night: 112 photos from the
//              January Social." with photoCount; "On Thursday: …" two or three days on)
// Returns { phase, sentence, sub }, or null when the night has no phase.
export function nightSentence(event, now = new Date(), { firstName, photoCount } = {}) {
  const phase = nightPhase(event, now);
  if (!phase) return null;
  const start = londonParts(event.startTime);
  const today = londonParts(now);
  const name = nightName(event.title);
  const venue = venueShortName(event.location);
  const place = event.location ? event.location.trim() : null;
  const from = timeWords(event.startTime);
  const date = nightDateLabel(event, { time: false, year: start.year !== today.year });
  const ahead = start.dayNumber - today.dayNumber;

  // More than a month ahead a countdown reads oddly ("Ninety-four days…"):
  // name the night and its date instead.
  if (phase === 'announced' && ahead > FAR_AHEAD_DAYS) {
    return {
      phase,
      sentence: `Next: ${name}, ${date}.`,
      sub: place ? `At ${place}, from ${from}.` : `From ${from}.`
    };
  }

  if (phase === 'announced') {
    const who = firstName ? `, ${firstName}` : '';
    return {
      phase,
      sentence: `${capitalise(numberWords(ahead))} days until ${name}${who}.`,
      sub: `${date}${place ? ` at ${place}` : ''}, from ${from}.`
    };
  }

  if (phase === 'thisWeek') {
    const when = ahead === 0 ? 'Tonight' : ahead === 1 ? 'Tomorrow' : `This ${start.weekday}`;
    return {
      phase,
      sentence: `${when}: ${name}.`,
      sub: `Doors at ${from}${venue ? ` at ${venue}` : ''}.`
    };
  }

  if (phase === 'tonight') {
    return {
      phase,
      sentence: venue ? `Tonight at ${venue}, from ${from}.` : `${capitalise(name)} is tonight, from ${from}.`,
      sub: place ? `Doors at ${from}, ${place}.` : `Doors at ${from}.`
    };
  }

  // after
  const lead = ahead === -1 ? 'Last night' : `On ${start.weekday}`;
  const count = Number.isInteger(photoCount) && photoCount > 0 ? photoCount : null;
  return {
    phase,
    sentence: count
      ? `${lead}: ${count} ${count === 1 ? 'photo' : 'photos'} from ${name}.`
      : `${lead}: ${name}.`,
    sub: 'Thanks for coming. Find yourself in the photos, and say hello to the gents you met.'
  };
}

// A night's cover, laid out like its own page: the name, its one-liner, then
// when and where, said for the moment.
//   announced  "Sixteen days to go: Thursday 14 January, from 7pm, at The Lodge, Spinningfields."
//              more than 30 days ahead: "Thursday 14 January, from 7pm, at …"
//   thisWeek   "This Thursday, from 7pm, at …"  ("Tomorrow, …", "Tonight, …" on the morning)
//   tonight    "Tonight, from 7pm, at …"
//   after      "Last night at The Lodge, with 112 photos so far."  ("On Thursday at …" later on)
// Returns { phase, title, tagline, details }, or null when the night has no phase.
export function nightHeadline(event, now = new Date(), { photoCount } = {}) {
  const phase = nightPhase(event, now);
  if (!phase) return null;
  const start = londonParts(event.startTime);
  const today = londonParts(now);
  const ahead = start.dayNumber - today.dayNumber;
  const place = event.location?.trim() || null;
  const rest = `, from ${clockTime(event.startTime)}${place ? `, at ${place}` : ''}.`;

  let details;
  if (phase === 'announced') {
    const date = nightDateLabel(event, { time: false, year: start.year !== today.year });
    details = `${ahead > FAR_AHEAD_DAYS ? '' : `${capitalise(numberWords(ahead))} days to go: `}${date}${rest}`;
  } else if (phase === 'thisWeek') {
    details = `${ahead === 0 ? 'Tonight' : ahead === 1 ? 'Tomorrow' : `This ${start.weekday}`}${rest}`;
  } else if (phase === 'tonight') {
    details = `Tonight${rest}`;
  } else {
    const venue = venueShortName(event.location);
    const count = Number.isInteger(photoCount) && photoCount > 0 ? photoCount : null;
    const photos = count ? `, with ${count} ${count === 1 ? 'photo' : 'photos'} so far` : '';
    details = `${ahead === -1 ? 'Last night' : `On ${start.weekday}`}${venue ? ` at ${venue}` : ''}${photos}.`;
  }
  return { phase, title: event.title?.trim() || 'The night', tagline: event.subtitle?.trim() || null, details };
}
