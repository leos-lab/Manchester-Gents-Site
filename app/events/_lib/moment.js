// What a night's cover says and offers at this moment, for the viewer: its
// name, one-liner and details (lib/tonight.js), the buttons and the aside.
// Pure (no database), so the home page and What's on say the same thing.
import { nightHeadline, numberWords, londonParts } from '../../../lib/tonight.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function namesLine(names, others) {
  // "Bertie, Archie and 31 others" / "Bertie and Archie" / "Bertie"
  const shown = names.slice(0, 2);
  if (!shown.length) return null;
  if (others > 0) return `${shown.join(', ')} and ${plural(others, 'other', 'others')}`;
  if (shown.length === 2) return `${shown[0]} and ${shown[1]}`;
  return shown[0];
}

// input:
//   event, phase          from currentNight()
//   now
//   viewer                { signedIn, status ('CONFIRMED' | 'WAITLISTED' | null), isAdmin, id }
//   going                 confirmed places taken
//   waiting               waiting-list count (shown to members who are going)
//   placesLeft            number or null (no capacity)
//   bookable              bookings open and places left
//   guests                Faces people the viewer may see, or null
//   photoCount            the night's photo total (after), or null
//   coverSource           cover.source ('own' | 'featured' | 'venue'), or null
//   links                 { night, book, photos, chat, calendar, calendarFile, directions, signIn, join }
// output: { phase, title, tagline, sub, tone, actions: [{ label, href, variant, download? }], aside }
export function nightMoment({
  event,
  phase,
  now = new Date(),
  viewer = {},
  going = 0,
  waiting = 0,
  placesLeft = null,
  bookable = false,
  guests = null,
  photoCount = null,
  coverSource = null,
  links = {}
}) {
  const said = nightHeadline(event, now, { photoCount });
  if (!said) return null;
  const isGoing = viewer.status === 'CONFIRMED';
  const isWaiting = viewer.status === 'WAITLISTED';
  const canChat = Boolean(viewer.signedIn && event.chatEnabled && links.chat && (isGoing || viewer.isAdmin));
  const ahead = (londonParts(event.startTime)?.dayNumber ?? 0) - (londonParts(now)?.dayNumber ?? 0);

  let sub = said.details;
  let actions = [];
  let aside = null;
  const othersGoing = guests ? guests.filter((g) => g.id !== viewer.id) : null;

  if (phase === 'announced' || phase === 'thisWeek') {
    if (isGoing) {
      const names = othersGoing ? namesLine(othersGoing.map((g) => g.name), Math.max(othersGoing.length - 2, 0)) : null;
      if (phase === 'announced') sub = `${sub} ${names ? `You’re going, and so are ${names}.` : 'You’re going.'}`;
      else if (canChat) sub = `${sub} The night’s chat is open, so say hello before you get there.`;
      else sub = `${sub} You’re going.`;
    } else if (isWaiting) {
      sub = `${sub} You’re on the waiting list.`;
    } else if (going > 0) {
      const room =
        placesLeft === null ? '' : placesLeft > 0 ? ` and there’s room for ${numberWords(placesLeft)} more` : ', and every place is taken';
      sub = `${sub} ${going === 1 ? 'One gent is' : `${going} gents are`} coming${room}.`;
    }

    if (isGoing) {
      if (phase === 'thisWeek') {
        if (canChat) actions.push({ label: 'Open the night’s chat', href: links.chat, variant: 'gold' });
        else actions.push({ label: 'See the night', href: links.night, variant: 'gold' });
        if (links.calendar) actions.push({ label: 'Add to calendar', href: links.calendar, download: links.calendarFile, variant: 'ghost' });
      } else {
        actions.push({ label: 'See the night', href: links.night, variant: 'gold' });
        if (canChat) actions.push({ label: 'Open the night’s chat', href: links.chat, variant: 'ghost' });
      }
      aside = {
        title: 'You’re going',
        text: `${going} going${waiting > 0 ? `, ${waiting} on the waiting list` : ''}`
      };
    } else {
      if (bookable && !isWaiting) {
        actions.push({ label: 'Count me in', href: links.book, variant: 'gold' });
        actions.push({ label: 'See the night', href: links.night, variant: 'ghost' });
      } else {
        actions.push({ label: 'See the night', href: links.night, variant: 'gold' });
      }
      if (isWaiting) {
        aside = { title: 'You’re on the waiting list', text: `${going} going` };
      } else if (going > 0) {
        aside = {
          stack: guests?.length ? guests.slice(0, 4) : Array.from({ length: Math.min(4, going) }, (_, i) => ({ id: `anon-${i}` })),
          title: `${going} going`,
          text: placesLeft === null ? null : placesLeft > 0 ? `${plural(placesLeft, 'place', 'places')} left` : 'No places left'
        };
      } else if (placesLeft !== null) {
        aside = { title: `${plural(placesLeft, 'place', 'places')}`, text: 'Be the first to say you’re coming' };
      }
    }
  } else if (phase === 'tonight') {
    if (going > 0) sub = `${sub} ${going === 1 ? 'One gent is on the way.' : `${going} gents are on the way.`}`;
    if (canChat) actions.push({ label: 'Open the chat', href: links.chat, variant: 'gold' });
    else actions.push({ label: 'See the night', href: links.night, variant: 'gold' });
    if (links.directions) actions.push({ label: 'Directions', href: links.directions, variant: 'ghost', external: true });
    aside = isGoing ? { title: 'You’re going', text: going > 1 ? `${going} on their way` : null } : going > 0 ? { title: `${going} on their way` } : null;
  } else if (phase === 'after') {
    // "Thanks for coming" is for the gents who came.
    if (!viewer.signedIn) sub = `${sub} The photos are up for members. Sign in to find yourself in them.`;
    else if (!isGoing) sub = `${sub} Have a look at the photos, and say hello to the gents who were there.`;
    else sub = `${sub} Thanks for coming. Find yourself in the photos, and say hello to the gents you met.`;
    if (viewer.signedIn) {
      actions.push({ label: 'See the photos', href: links.photos, variant: 'gold' });
      if (isGoing && links.met) actions.push({ label: 'People you met', href: links.met, variant: 'ghost' });
      else actions.push({ label: 'See the night', href: links.night, variant: 'ghost' });
    } else {
      actions.push({ label: 'Join the club', href: links.join, variant: 'gold' });
      actions.push({ label: 'Sign in for the photos', href: links.signIn, variant: 'ghost' });
    }
    if (coverSource === 'featured') {
      aside = { title: 'The new cover', text: ahead === -1 ? 'chosen from last night’s photos' : 'chosen from the night’s photos' };
    }
  }

  return {
    phase,
    title: said.title,
    tagline: said.tagline,
    sub,
    tone: phase === 'tonight' ? 'gold' : 'cream',
    actions: actions.filter((a) => a.href),
    aside
  };
}
