// Test members (User.isTest): the e2e accounts. The admin APIs send the flag
// on a guest's `member` (/api/v1/admin/events/:id), on a `user`, or on the
// person itself (members, overview). Read defensively: a server that doesn't
// send it yet counts as real.
export function isTestMember(person) {
  return Boolean(person?.member?.isTest ?? person?.user?.isTest ?? person?.isTest);
}

// True only for a non-empty list in which everyone is a test member.
export function onlyTestMembers(people) {
  return Array.isArray(people) && people.length > 0 && people.every(isTestMember);
}
