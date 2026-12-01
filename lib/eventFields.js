// Event fields the app shows on cards and detail screens.
export const EVENT_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  subtitle: true,
  location: true,
  startTime: true,
  endTime: true,
  signupDeadline: true,
  capacity: true,
  coverImageUrl: true,
  coverFocus: true,
  primaryColor: true,
  secondaryColor: true,
  accentColor: true,
  backgroundColor: true,
  textColor: true,
  // When it was announced: currentNight() leads with a new night over the
  // morning after only once it was announced after that night started.
  createdAt: true,
  // A test night (the e2e night, the team's tries on dev and UAT): the app keeps
  // it in lists but never leads with it or borrows its cover (lib/testNights.js).
  isTest: true
};

// What a card's photo count needs (read, never sent): the gallery slug and
// the featured photos (app/events/_lib/nights.js galleryPhotos).
export const EVENT_PHOTO_FIELDS = { galleryUrl: true, featuredPhotoIds: true };

// An event card for the app (GET /api/v1/events and the cards inside other
// replies): the EVENT_CARD_SELECT fields plus attendeeCount, spotsLeft,
// myRsvp and, for past nights when known, photoCount. Pass a row selected
// with EVENT_CARD_SELECT (+ `_count.attendees` of confirmed places).
export function toEventCard(row, { myRsvp = null, photoCount } = {}) {
  const { _count, attendees, galleryUrl, featuredPhotoIds, ...event } = row;
  const going = _count?.attendees ?? 0;
  const card = {
    ...event,
    attendeeCount: going,
    spotsLeft: event.capacity ? Math.max(0, event.capacity - going) : null,
    myRsvp
  };
  if (Number.isInteger(photoCount)) card.photoCount = photoCount;
  return card;
}

// CSS object-position for an event cover cropped around its focus point.
export function coverPosition(event) {
  const f = event?.coverFocus;
  return f && typeof f.x === 'number' && typeof f.y === 'number' ? `${f.x}% ${f.y}%` : undefined;
}
