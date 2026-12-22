// Finding members by what's typed in a search box, shared by the website's
// /members page, GET /api/v1/members (the app, and New message / New group on
// both) and the admin directory. Pure, so it's unit tested
// (test/memberSearch.test.mjs).
//
// Every word has to match somewhere, not the whole text in one field: "Bertie
// Smith" is Bertie in the first name and Smith in the surname.
const MAX_WORDS = 6;

export function searchWords(q) {
  return String(q || '')
    .split(/\s+/)
    .map((word) => word.replace(/^@/, ''))
    .filter(Boolean)
    .slice(0, MAX_WORDS);
}

// Something was typed, but nothing to look for ("@ @"): nobody, not everyone.
const NOBODY = [{ id: { in: [] } }];
const search = (q, condition) => {
  const words = searchWords(q);
  return words.length || !String(q || '').trim() ? words.map(condition) : NOBODY;
};

const has = (field, word) => ({ [field]: { contains: word, mode: 'insensitive' } });

// Prisma conditions, one per word, to go in an AND: none for an empty box.
export function memberSearch(q) {
  return search(q, (word) => ({
    OR: [
      has('instagramHandle', word),
      has('preferredName', word),
      has('firstName', word),
      // Surnames are only searchable for members who share them.
      { AND: [{ shareFirstName: true }, has('lastName', word)] }
    ]
  }));
}

// The same for admins, who can search every name, and email.
const ADMIN_FIELDS = ['firstName', 'lastName', 'preferredName', 'name', 'instagramHandle', 'email'];
export function adminMemberSearch(q) {
  return search(q, (word) => ({ OR: ADMIN_FIELDS.map((field) => has(field, word)) }));
}
