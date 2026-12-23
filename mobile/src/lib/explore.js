// The Members tab's rows and searches (src/screens/MembersWall.js). Plain
// functions, no React (test/explore.test.mjs).
import { nightName } from './tonight.js';

export const SHELVES = ['going', 'met', 'new'];
export const SHELF_SIZE = 12;

export function listTitle(filter, nextNight) {
  if (filter === 'going') return `Going to ${nightName(nextNight?.title)}`;
  if (filter === 'met') return 'Gents you’ve met';
  if (filter === 'new') return 'New members';
  return 'Everyone';
}

// The rows above everyone, in order, from GET /api/v1/members replies by
// filter ({ going, met, new }). The first follows whichever night is next.
// One with nobody in it, or that couldn't load, isn't shown.
export function exploreShelves(replies) {
  return SHELVES.map((filter) => ({ filter, reply: replies?.[filter] }))
    .filter(({ filter, reply }) => reply?.members?.length && (filter !== 'going' || reply.nextNight))
    .map(({ filter, reply }) => ({ filter, title: listTitle(filter, reply.nextNight), members: reply.members, total: reply.total }));
}

// What a search looks through: every member, also from a "See all" list.
export const searchedFilter = (filter, search) => (search ? 'everyone' : filter);
