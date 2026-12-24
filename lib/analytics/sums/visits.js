// Visitors, where they came from and what they looked at. Pure sums: no
// database here.
//
// A visitor is one code on one day (the code changes daily), and every visitor
// count uses that unit. Where one visitor-day has two of something (sources,
// places, devices), the most seen wins, then the first by name: a visit has a
// day but no time, so there is no "first", and row order mustn't matter.
import { PAGES } from '../clean';

const DIRECT = 'Direct or unknown';
const TOP = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

// Each name, then the tag spellings, domains and app referrers that mean it.
// Matched whole, so "notinstagram.com" isn't Instagram.
const SOURCES = new Map(
  Object.entries({
    Instagram: 'instagram ig instagram.com com.instagram.android',
    Facebook: 'facebook fb facebook.com fb.com fb.me com.facebook.katana',
    Messenger: 'messenger messenger.com com.facebook.orca',
    Threads: 'threads threads.net threads.com',
    Google: 'google google.com google.co.uk google.ie com.google.android.googlequicksearchbox',
    Bing: 'bing bing.com',
    DuckDuckGo: 'duckduckgo duckduckgo.com',
    WhatsApp: 'whatsapp whatsapp.com web.whatsapp.com api.whatsapp.com chat.whatsapp.com wa.me com.whatsapp',
    Telegram: 'telegram telegram.org t.me org.telegram.messenger',
    Snapchat: 'snapchat snapchat.com com.snapchat.android',
    X: 'x twitter x.com twitter.com t.co com.twitter.android',
    TikTok: 'tiktok tiktok.com vm.tiktok.com com.zhiliaoapp.musically',
    LinkedIn: 'linkedin linkedin.com lnkd.in com.linkedin.android',
    Linktree: 'linktree linktr.ee',
    YouTube: 'youtube youtube.com youtu.be com.google.android.youtube',
    Reddit: 'reddit reddit.com com.reddit.frontpage',
    Email: 'email e-mail mail.google.com com.google.android.gm outlook.live.com outlook.office.com mail.yahoo.com',
    // What the link maker writes.
    'News email': 'news',
    Poster: 'poster'
  }).flatMap(([name, spellings]) => spellings.split(' ').map((spelling) => [spelling, name]))
);

function sourceName(value) {
  const plain = value.replace(/^www\./, '');
  return SOURCES.get(plain) || plain;
}

// What brought a visit or a join: its tag, else the referring site.
const cameFrom = (row) => row.source || row.referrer;
const nameOfSource = (row) => (cameFrom(row) ? sourceName(cameFrom(row)) : DIRECT);

const REGIONS = new Intl.DisplayNames(['en-GB'], { type: 'region' });
// Stored as two letters. T1 (Tor) and XX (unknown) are Cloudflare's own.
const countryName = (code) => (/^[A-Z]{2}$/.test(code || '') && code !== 'XX' ? REGIONS.of(code) : 'Unknown');

const byName = new Intl.Collator('en-GB', { numeric: true }).compare;

// The most seen, then the first by name. Undefined for an empty list.
function mostSeen(values) {
  const seen = new Map();
  for (const value of values) seen.set(value, (seen.get(value) || 0) + 1);
  return [...seen].sort(([a, m], [b, n]) => n - m || byName(a, b))[0]?.[0];
}

// The line for these names, made with zero counts the first time.
function line(lines, names, counts) {
  const key = JSON.stringify(Object.values(names));
  if (!lines.has(key)) lines.set(key, { ...names, ...Object.fromEntries(counts.map((count) => [count, 0])) });
  return lines.get(key);
}

// Largest first, ties by name.
function sorted(lines, names, count) {
  return [...lines.values()].sort(
    (a, b) => b[count] - a[count] || names.reduce((order, name) => order || byName(String(a[name]), String(b[name])), 0)
  );
}

// The first 20, and the rest added up into one line.
function top(lines, names, counts, other) {
  const all = sorted(lines, names, counts[0]);
  const rest = all.slice(TOP);
  if (!rest.length) return all;
  const total = (count) => rest.reduce((sum, row) => sum + row[count], 0);
  return [...all.slice(0, TOP), { ...other, ...Object.fromEntries(counts.map((count) => [count, total(count)])) }];
}

// What makes a campaign line, for a visit or a join.
const campaignOf = (row) => ({ campaign: row.campaign, source: nameOfSource(row), medium: row.medium || null });

// One visitor-day's source, campaign, place and device. A campaign's source and
// medium come from the same visit as its name.
function oneOfEach(rows) {
  const tagged = rows.filter((row) => row.source);
  const referred = rows.filter((row) => row.referrer);
  const source = mostSeen((tagged.length ? tagged : referred).map(nameOfSource)) || DIRECT;
  const campaign = mostSeen(rows.filter((row) => row.campaign).map((row) => JSON.stringify(campaignOf(row))));
  // A visit with a town beats one with only a country, which beats neither.
  const places = rows.map((row) => [row.country || null, row.region || null, row.city || null]);
  const withTown = places.filter(([, , city]) => city);
  const withCountry = places.filter(([country]) => countryName(country) !== 'Unknown');
  const known = withTown.length ? withTown : withCountry.length ? withCountry : places;
  const [country, region, town] = JSON.parse(mostSeen(known.map((place) => JSON.stringify(place))));
  return {
    source,
    campaign: campaign && JSON.parse(campaign),
    country: countryName(country),
    region,
    town,
    device: mostSeen(rows.map((row) => row.device))
  };
}

// Views of each page. A night's pages carry its title; a night that doesn't
// exist counts as "other", because anyone can send a made-up address.
function pageViews(rows, nights) {
  const titles = new Map(nights.map((night) => [night.slug, night.title]));
  const lines = new Map();
  let other = 0;
  for (const { page } of rows) {
    const [, first, slug] = page.split('/');
    const isNight = first === 'events' && !PAGES.includes(page);
    if (page === 'other' || (isNight && !titles.has(slug))) other += 1;
    else line(lines, { page, title: isNight ? titles.get(slug) : null }, ['views']).views += 1;
  }
  // The "other" line is also where the rest past 20 go, so it's last.
  const all = sorted(lines, ['page'], 'views');
  other += all.slice(TOP).reduce((sum, row) => sum + row.views, 0);
  return [...all.slice(0, TOP), ...(other ? [{ page: 'other', title: null, views: other }] : [])];
}

// `from` and `to` are the first and last UK days, as dates at UTC midnight (so
// a clock change can't lose or double one).
export function visitSums({ visits, joins, nights, from, to }) {
  const days = new Map();
  for (let at = from.getTime(); at <= to.getTime(); at += DAY_MS) {
    const day = new Date(at).toISOString().slice(0, 10);
    days.set(day, { day, visitors: 0, pages: 0 });
  }
  const inRange = (row) => days.has(row.day.toISOString().slice(0, 10));
  const rows = visits.filter(inRange);

  const visitorDays = new Map();
  for (const row of rows) {
    const day = row.day.toISOString().slice(0, 10);
    days.get(day).pages += 1;
    const key = `${day} ${row.visitor}`;
    if (!visitorDays.has(key)) {
      visitorDays.set(key, []);
      days.get(day).visitors += 1;
    }
    visitorDays.get(key).push(row);
  }

  const sources = new Map();
  const campaigns = new Map();
  const countries = new Map();
  const towns = new Map();
  const devices = new Map();
  const counts = ['visitors', 'joined'];
  for (const theirs of visitorDays.values()) {
    const { source, campaign, country, region, town, device } = oneOfEach(theirs);
    line(sources, { name: source }, counts).visitors += 1;
    if (campaign) line(campaigns, campaign, counts).visitors += 1;
    line(countries, { country }, ['visitors']).visitors += 1;
    if (town) line(towns, { town, region, country }, ['visitors']).visitors += 1;
    line(devices, { device }, ['visitors']).visitors += 1;
  }
  for (const join of joins.filter(inRange)) {
    const source = nameOfSource(join);
    line(sources, { name: source }, counts).joined += 1;
    if (join.campaign) line(campaigns, campaignOf(join), counts).joined += 1;
  }

  return {
    visitors: visitorDays.size,
    days: [...days.values()],
    sources: top(sources, ['name'], counts, { name: 'Other' }),
    campaigns: top(campaigns, ['campaign', 'source', 'medium'], counts, { campaign: 'Other', source: null, medium: null }),
    pages: pageViews(rows, nights),
    countries: top(countries, ['country'], ['visitors'], { country: 'Other' }),
    towns: top(towns, ['town', 'region', 'country'], ['visitors'], { town: 'Other', region: null, country: null }),
    devices: top(devices, ['device'], ['visitors'], { device: 'Other' })
  };
}
