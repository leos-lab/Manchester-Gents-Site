// The numbers on the analytics page: visits, joining and members
// (lib/analytics/sums/visits.js and members.js). Rows in, plain objects out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/site.mjs';

const { visitSums } = await load('lib/analytics/sums/visits.js');
const { joiningSums, memberSums } = await load('lib/analytics/sums/members.js');

const date = (day) => new Date(`${day}T00:00:00Z`);
const visit = (visitor, rest = {}) => ({
  day: date('2027-01-10'), visitor, page: '/', referrer: null, source: null, medium: null, campaign: null, content: null,
  country: 'GB', region: 'England', city: 'Manchester', device: 'phone', ...rest
});
const join = (rest = {}) => ({ day: date('2027-01-10'), referrer: null, source: null, medium: null, campaign: null, ...rest });
// `batches`: whole days of visits, one lot after another.
function sums({ visits = [], batches = [visits], joins = [], nights = [], from = date('2027-01-10'), to = date('2027-01-10') } = {}) {
  const totals = visitSums({ nights, from, to });
  for (const batch of batches) totals.add(batch);
  return totals.finish({ joins });
}
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// Visitors and days

test('no rows: zeros and empty lists, with every day still listed', () => {
  assert.deepEqual(sums({ to: date('2027-01-11') }), {
    visitors: 0,
    days: [{ day: '2027-01-10', visitors: 0, pages: 0 }, { day: '2027-01-11', visitors: 0, pages: 0 }],
    sources: [], campaigns: [], pages: [], countries: [], towns: [], devices: []
  });
});

test('one code on two days is two visitors, and five pages are one', () => {
  const visits = [...times(5, () => visit('a')), visit('a', { day: date('2027-01-12') })];
  const out = sums({ visits, to: date('2027-01-12') });
  assert.equal(out.visitors, 2);
  assert.deepEqual(out.days, [
    { day: '2027-01-10', visitors: 1, pages: 5 },
    { day: '2027-01-11', visitors: 0, pages: 0 },
    { day: '2027-01-12', visitors: 1, pages: 1 }
  ]);
  assert.deepEqual(out.countries, [{ country: 'United Kingdom', visitors: 2 }]);
});

test('a range across either clock change has every day once', () => {
  for (const [from, to, days] of [
    ['2027-03-27', '2027-03-29', ['2027-03-27', '2027-03-28', '2027-03-29']],
    ['2027-10-30', '2027-11-01', ['2027-10-30', '2027-10-31', '2027-11-01']]
  ]) {
    assert.deepEqual(sums({ from: date(from), to: date(to) }).days.map((d) => d.day), days);
  }
});

test('rows outside the range aren’t counted', () => {
  const out = sums({ visits: [visit('a', { day: date('2027-01-09') })], joins: [join({ day: date('2027-01-11') })] });
  assert.equal(out.visitors, 0);
  assert.deepEqual(out.sources, []);
});

test('whole days a batch at a time give the same answer as all at once', () => {
  let seed = 1; // the same "random" rows every run
  const upTo = (n) => (seed = (seed * 16807) % 2147483647) % n;
  const any = (...values) => values[upTo(values.length)];
  const days = times(9, (d) =>
    times(60, () =>
      visit(`v${upTo(40)}`, {
        day: date(`2027-01-${10 + d}`),
        page: any('/', '/events/spring', '/events/made-up', 'other', '/privacy'),
        source: any(null, 'instagram', `tag ${upTo(30)}`),
        referrer: any(null, 'google.com', `site${upTo(30)}.example`),
        medium: any(null, 'story'),
        campaign: any(null, 'spring', `c${upTo(30)}`),
        city: any(null, 'Leeds', `Town ${upTo(30)}`),
        country: any('GB', 'IE', null),
        device: any('phone', 'computer')
      })
    )
  );
  const rest = { joins: [join({ source: 'tag 3', campaign: 'c5' }), join({ day: date('2027-01-12') })], nights: [{ slug: 'spring', title: 'Spring' }], to: date('2027-01-18') };
  const whole = sums({ visits: days.flat(), ...rest });
  assert.deepEqual([whole.sources, whole.campaigns, whole.towns].map((list) => list.length), [21, 21, 21]);
  for (const batches of [days, [...days].reverse(), [days.slice(0, 4).flat(), [], days.slice(4).flat()]]) {
    assert.deepEqual(sums({ batches, ...rest }), whole);
  }
});

// Anyone can send any tag, so a flood of them mustn't fill the memory.
test('a flood of made-up sources goes into "Other"; the real one stays, and it all adds up', () => {
  const batches = times(4, (d) => [
    ...times(9000, (i) => visit(`x${i}`, { day: date(`2027-01-${10 + d}`), source: `made up ${d} ${i}`, campaign: `c ${d} ${i}` })),
    ...times(5, (i) => visit(`real${i}`, { day: date(`2027-01-${10 + d}`), source: 'instagram', campaign: 'spring' }))
  ]);
  const { visitors, sources, campaigns } = sums({ batches, to: date('2027-01-13'), joins: [join({ source: 'instagram', campaign: 'spring' })] });
  assert.equal(visitors, 36020);
  assert.deepEqual(sources[0], { name: 'Instagram', visitors: 20, joined: 1 });
  assert.deepEqual(campaigns[0], { campaign: 'spring', source: 'Instagram', medium: null, visitors: 20, joined: 1 });
  for (const list of [sources, campaigns]) {
    assert.equal(list.length, 21);
    assert.equal(list.reduce((sum, line) => sum + line.visitors, 0), visitors);
  }
});

// Sources and campaigns

test('a source is the tagged one, else the referrer, else direct', () => {
  const out = sums({
    visits: [
      visit('a', { referrer: 'google.com' }), visit('a', { source: 'instagram' }),
      visit('b', { referrer: 'instagram.com' }),
      visit('c', { referrer: 'com.instagram.android' }),
      visit('d'),
      visit('e', { referrer: 'notinstagram.com' }),
      visit('f', { referrer: 'www.example.org' })
    ]
  });
  assert.deepEqual(out.sources, [
    { name: 'Instagram', visitors: 3, joined: 0 },
    { name: 'Direct or unknown', visitors: 1, joined: 0 },
    { name: 'example.org', visitors: 1, joined: 0 },
    { name: 'notinstagram.com', visitors: 1, joined: 0 }
  ]);
});

test('two tagged sources in a day: the most used, then the first by name, whatever the order', () => {
  const visits = [
    visit('a', { source: 'poster' }), visit('a', { source: 'facebook' }), visit('a', { source: 'poster' }),
    visit('b', { source: 'poster' }), visit('b', { source: 'facebook' })
  ];
  const expected = [{ name: 'Facebook', visitors: 1, joined: 0 }, { name: 'Poster', visitors: 1, joined: 0 }];
  assert.deepEqual(sums({ visits }).sources, expected);
  assert.deepEqual(sums({ visits: [...visits].reverse() }).sources, expected);
});

test('joins count under their source, with or without visitors', () => {
  const out = sums({ visits: [visit('a', { source: 'instagram' })], joins: [join({ source: 'ig' }), join({ referrer: 'google.co.uk' }), join()] });
  assert.deepEqual(out.sources, [
    { name: 'Instagram', visitors: 1, joined: 1 },
    { name: 'Direct or unknown', visitors: 0, joined: 1 },
    { name: 'Google', visitors: 0, joined: 1 }
  ]);
});

test('a campaign is a line for each source and medium, and a visitor-day is in one', () => {
  const tag = (source, medium = null) => ({ source, medium, campaign: 'april-drinks' });
  const out = sums({
    visits: [
      visit('a', tag('instagram', 'story')), visit('a', tag('instagram', 'story')), visit('a', { campaign: 'other-one' }),
      visit('b', tag('instagram', 'bio')), visit('c', tag('news')), visit('d')
    ],
    joins: [join(tag('instagram.com', 'story')), join(tag('news'))]
  });
  assert.deepEqual(out.campaigns, [
    { campaign: 'april-drinks', source: 'Instagram', medium: 'bio', visitors: 1, joined: 0 },
    { campaign: 'april-drinks', source: 'Instagram', medium: 'story', visitors: 1, joined: 1 },
    { campaign: 'april-drinks', source: 'News email', medium: null, visitors: 1, joined: 1 }
  ]);
});

test('a campaign’s source and medium come from the same visit', () => {
  // Instagram and "bio" are each seen most, but never on the same visit.
  const tag = (source, medium) => visit('a', { source, medium, campaign: 'april-drinks' });
  const visits = [tag('instagram', 'post'), tag('instagram', 'story'), tag('poster', 'bio'), tag('poster', 'bio'), tag('instagram', 'story')];
  for (const rows of [visits, [...visits].reverse()]) {
    assert.deepEqual(sums({ visits: rows }).campaigns, [{ campaign: 'april-drinks', source: 'Instagram', medium: 'story', visitors: 1, joined: 0 }]);
  }
});

test('a visitor and their join are on the same lines', () => {
  const rows = [
    visit('a', { source: 'facebook', campaign: 'x' }),
    visit('a', { source: 'poster' }),
    visit('a', { source: 'poster' })
  ];
  const out = sums({ visits: rows, joins: [join({ source: 'poster' })] });
  assert.deepEqual(out.sources, [{ name: 'Poster', visitors: 1, joined: 1 }]);
  assert.deepEqual(out.campaigns, []);
});

test('a campaign counts only among the visits with the day’s source', () => {
  const out = sums({
    visits: [
      // Instagram by its tag; the poster campaign is on a visit that only Google referred.
      visit('a', { source: 'instagram' }), visit('a', { referrer: 'google.com', campaign: 'y' }),
      // A campaign with nothing to say where from is direct.
      visit('b', { campaign: 'z' })
    ]
  });
  assert.deepEqual(out.campaigns, [{ campaign: 'z', source: 'Direct or unknown', medium: null, visitors: 1, joined: 0 }]);
});

// Pages

test('a night’s pages take its title, and unknown nights count as other', () => {
  const views = (page, n) => times(n, () => visit('a', { page }));
  const out = sums({
    nights: [{ slug: 'april-drinks', title: 'April Drinks' }],
    visits: [
      ...views('/events/april-drinks', 3), ...views('/events/april-drinks/photos', 2), ...views('/events/latest', 1),
      ...views('/events/made-up', 2), ...views('/events/made-up/photos', 1), ...views('other', 1)
    ]
  });
  assert.deepEqual(out.pages, [
    { page: '/events/april-drinks', title: 'April Drinks', views: 3 },
    { page: '/events/april-drinks/photos', title: 'April Drinks', views: 2 },
    { page: '/events/latest', title: null, views: 1 },
    { page: 'other', title: null, views: 4 }
  ]);
});

test('past 20 pages the rest join other, which is last', () => {
  const nights = times(22, (i) => ({ slug: `night-${i + 10}`, title: `Night ${i + 10}` }));
  const visits = [...nights.map(({ slug }) => visit('a', { page: `/events/${slug}` })), visit('a', { page: 'other' })];
  const { pages } = sums({ nights, visits });
  assert.equal(pages.length, 21);
  assert.equal(pages[0].page, '/events/night-10');
  assert.equal(pages[19].page, '/events/night-29');
  assert.deepEqual(pages[20], { page: 'other', title: null, views: 3 });
});

// Places and devices

test('countries are named, and the unnameable ones are unknown', () => {
  const out = sums({ visits: ['IE', 'IE', null, 'T1', 'XX'].map((country, i) => visit(`v${i}`, { country, city: null })) });
  assert.deepEqual(out.countries, [{ country: 'Unknown', visitors: 3 }, { country: 'Ireland', visitors: 2 }]);
  assert.deepEqual(out.towns, []);
});

test('the same town name in two places is two lines', () => {
  const out = sums({ visits: [visit('a'), visit('b', { country: 'US', region: 'New Hampshire' })] });
  assert.deepEqual(out.towns, [
    { town: 'Manchester', region: 'England', country: 'United Kingdom', visitors: 1 },
    { town: 'Manchester', region: 'New Hampshire', country: 'United States', visitors: 1 }
  ]);
});

test('a visitor-day has one place and one device: a known town first, then the most seen, then by name', () => {
  const visits = [
    // Unknown is seen more, but a known town wins.
    visit('a', { city: null, country: 'IE' }), visit('a', { city: null, country: 'IE' }), visit('a', { city: 'Leeds', device: 'phone' }),
    visit('b', { city: 'York', device: 'tablet' }), visit('b', { city: 'Bolton', device: 'computer' })
  ];
  for (const rows of [visits, [...visits].reverse()]) {
    const out = sums({ visits: rows });
    assert.deepEqual(out.countries, [{ country: 'United Kingdom', visitors: 2 }]);
    assert.deepEqual(out.towns.map((t) => t.town), ['Bolton', 'Leeds']);
    assert.deepEqual(out.devices, [{ device: 'computer', visitors: 1 }, { device: 'phone', visitors: 1 }]);
  }
});

test('past 20 sources, campaigns and towns, the rest are one other line', () => {
  const visits = times(23, (i) => visit(`v${i}`, { source: `s${i + 10}`, campaign: `c${i + 10}`, city: `Town ${i + 10}` }));
  const out = sums({ visits, joins: [join({ source: 's32', campaign: 'c32' })] });
  assert.equal(out.sources.length, 21);
  assert.deepEqual(out.sources[20], { name: 'Other', visitors: 3, joined: 1 });
  assert.deepEqual(out.campaigns[20], { campaign: 'Other', source: null, medium: null, visitors: 3, joined: 1 });
  assert.deepEqual(out.towns[20], { town: 'Other', region: null, country: null, visitors: 3 });
});

test('no visitor code comes out, and the rows aren’t changed', () => {
  const visits = [visit('secret-code', { source: 'x' })];
  const joins = [join()];
  const before = structuredClone({ visits, joins });
  assert.ok(!JSON.stringify(sums({ visits, joins })).includes('secret-code'));
  assert.deepEqual({ visits, joins }, before);
});

// Joining

const person = (verified, places = [], welcomed = verified) => ({
  emailVerifiedAt: verified ? date('2027-01-02') : null,
  welcomeEmailSentAt: welcomed ? date('2027-01-02') : null,
  eventsSignedUp: places.map((status) => ({ status }))
});

test('joining: signed up, confirmed, then a confirmed place', () => {
  const members = [person(false), person(true), person(true, ['WAITLISTED']), person(true, ['CANCELLED', 'CONFIRMED'])];
  assert.deepEqual(joiningSums({ members }), { signedUp: 4, confirmed: 3, firstNight: 1 });
  assert.deepEqual(joiningSums({ members: [] }), { signedUp: 0, confirmed: 0, firstNight: 0 });
});

test('joining: someone who has since changed address had confirmed', () => {
  const members = [person(false, [], true), person(false, ['CONFIRMED'], true)];
  assert.deepEqual(joiningSums({ members }), { signedUp: 2, confirmed: 2, firstNight: 1 });
});

test('joining: a place alone confirms nothing (an admin added them, or a claimed account kept it)', () => {
  const added = person(false, ['CONFIRMED']);
  // Claiming clears both dates and leaves the earlier person's places.
  const claimed = { ...person(false, ['CONFIRMED', 'CONFIRMED']), emailVerifiedAt: null, welcomeEmailSentAt: null };
  assert.deepEqual(joiningSums({ members: [added, claimed] }), { signedUp: 2, confirmed: 0, firstNight: 0 });
});

// Members

const now = new Date('2027-01-15T12:00:00Z');
const ago = (days) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
const signIn = (userId, kind, used = 1, rest = {}) => ({ userId, kind, osVersion: null, signedInAt: ago(used + 1), lastUsedAt: ago(used), endedAt: null, ...rest });
const member = (id, rest = {}) => ({ id, firstName: id.toUpperCase(), lastName: 'Gent', preferredName: null, name: null, shareFirstName: true, instagramHandle: `handle_${id}`, ...rest });
const who = (rows = {}) => memberSums({ members: [], signIns: [], activityDays: [], now, ...rows });
const stored = (day, webOnly, appOnly, both) => ({ day: date(day), webOnly, appOnly, both });

test('no members: zeros and empty lists', () => {
  assert.deepEqual(who(), { active: 0, webOnly: 0, appOnly: 0, both: 0, list: [], versions: [], trend: [] });
});

test('the list has members with a sign-in in use, latest first', () => {
  const out = who({
    members: ['a', 'b', 'c', 'd'].map((id) => member(id)),
    signIns: [
      signIn('a', 'IPHONE_APP', 3, { osVersion: 'iOS 27.1' }), signIn('a', 'IPHONE_APP', 2, { osVersion: 'iOS 27.2' }), signIn('a', 'WEB', 5),
      signIn('b', 'ANDROID_APP', 1, { osVersion: 'Android 16' }), signIn('b', 'APP', 4),
      signIn('c', 'WEB', 40), signIn('d', 'WEB', 1, { endedAt: ago(1) }),
      signIn('not-counted', 'IPHONE_APP', 1, { osVersion: 'iOS 27.2' })
    ]
  });
  assert.deepEqual(out.list, [
    { id: 'b', name: 'B Gent', iphone: 0, android: 1, app: 1, web: 0, versions: ['Android 16'], lastUsed: ago(1).toISOString() },
    { id: 'a', name: 'A Gent', iphone: 2, android: 0, app: 0, web: 1, versions: ['iOS 27.2', 'iOS 27.1'], lastUsed: ago(2).toISOString() }
  ]);
  assert.deepEqual([out.active, out.webOnly, out.appOnly, out.both], [2, 0, 1, 1]);
});

test('a member’s versions are each named once, newest first by number', () => {
  const rows = ['iOS 9.3', 'Android 9', 'iOS 10', 'iOS 10.0.1', 'iOS 10', 'Android 16'].map((osVersion) => signIn('a', 'APP', 1, { osVersion }));
  assert.deepEqual(who({ members: [member('a')], signIns: rows }).list[0].versions, ['iOS 10.0.1', 'iOS 10', 'iOS 9.3', 'Android 16', 'Android 9']);
});

test('version totals are members per major version, with the unknown ones', () => {
  const out = who({
    members: ['a', 'b', 'c'].map((id) => member(id)),
    signIns: [
      signIn('a', 'IPHONE_APP', 1, { osVersion: 'iOS 27.2' }), signIn('a', 'IPHONE_APP', 1, { osVersion: 'iOS 27.1' }),
      signIn('b', 'IPHONE_APP', 1, { osVersion: 'iOS 27.3' }), signIn('b', 'ANDROID_APP', 1, { osVersion: 'Android 16' }),
      signIn('c', 'APP'), signIn('c', 'WEB')
    ]
  });
  assert.deepEqual(out.versions, [
    { name: 'iOS 27', platform: 'ios', members: 2 },
    { name: 'Android 16', platform: 'android', members: 1 },
    { name: 'Unknown', platform: null, members: 1 }
  ]);
});

test('unknown versions are a line for each platform', () => {
  const out = who({
    members: ['a', 'b'].map((id) => member(id)),
    signIns: [signIn('a', 'IPHONE_APP'), signIn('a', 'IPHONE_APP'), signIn('a', 'ANDROID_APP'), signIn('b', 'IPHONE_APP'), signIn('b', 'APP')]
  });
  assert.deepEqual(out.versions, [
    { name: 'Unknown', platform: 'ios', members: 2 },
    { name: 'Unknown', platform: 'android', members: 1 },
    { name: 'Unknown', platform: null, members: 1 }
  ]);
});

test('names follow the site’s rule, and a handle is never one', () => {
  const out = who({
    members: [member('a', { shareFirstName: false }), member('b', { firstName: null, lastName: null })],
    signIns: [signIn('a', 'WEB', 1), signIn('b', 'WEB', 2)]
  });
  assert.deepEqual(out.list.map((m) => m.name), ['A', 'No name']);
  assert.ok(!JSON.stringify(out).includes('handle_'));
});

test('the trend skips days with no data, and works today out from the sign-ins', () => {
  const out = who({
    members: [member('a')],
    signIns: [signIn('a', 'WEB'), signIn('not-counted', 'APP')],
    activityDays: [stored('2027-01-15', 9, 9, 9), stored('2027-01-14', 2, 1, 0), stored('2027-01-12', 0, 0, 0), stored('2027-01-13', 0, 0, 3)]
  });
  assert.deepEqual(out.trend, [
    { day: '2027-01-13', webOnly: 0, appOnly: 0, both: 3 },
    { day: '2027-01-14', webOnly: 2, appOnly: 1, both: 0 },
    { day: '2027-01-15', webOnly: 1, appOnly: 0, both: 0 }
  ]);
});

test('today is the UK day, and members’ rows aren’t changed', () => {
  const rows = {
    members: [member('a')],
    signIns: [signIn('a', 'WEB', 0, { signedInAt: date('2027-07-01'), lastUsedAt: date('2027-07-01') })],
    activityDays: [stored('2027-07-02', 0, 0, 0), stored('2027-07-01', 1, 0, 0)],
    now: new Date('2027-07-01T23:30:00Z') // 00:30 on the 2nd in the UK
  };
  const before = structuredClone(rows);
  assert.deepEqual(who(rows).trend.map((t) => t.day), ['2027-07-01', '2027-07-02']);
  assert.deepEqual(rows, before);
});
