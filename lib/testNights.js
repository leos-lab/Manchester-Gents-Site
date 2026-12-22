// Test nights (Event.isTest): the e2e night and the nights the team makes on
// the dev and UAT copies to try things out. They stay in lists for members and
// admins, but never lead the site: no night sentence, no "next night", no
// cover borrowed from them or lent to them, no 404 suggestion, no sitemap
// entry, no share image.

// A Prisma `where` fragment for nights that may lead.
export const REAL_NIGHT = { isTest: false };

// The nights in a list that may lead (rows without isTest selected count as real).
export function realNights(events) {
  return (events || []).filter((event) => event && !event.isTest);
}
