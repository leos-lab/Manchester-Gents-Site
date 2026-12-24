// Visitors, where they came from and what they looked at. Pure sums: no
// database here.
//
// A visitor is one code on one day (the code changes daily), and every visitor
// count uses that unit. Where one visitor-day has two of something (sources,
// places, devices), origin.js's rule picks one.
import { PAGES } from '../clean';
import { byName, campaignOf, dayOrigin, mostSeen, nameOfSource } from '../origin';

const TOP = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const REGIONS = new Intl.DisplayNames(['en-GB'], { type: 'region' });
// Stored as two letters. T1 (Tor) and XX (unknown) are Cloudflare's own.
const countryName = (code) => (/^[A-Z]{2}$/.test(code || '') && code !== 'XX' ? REGIONS.of(code) : 'Unknown');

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

// One visitor-day's source, campaign, place and device.
function oneOfEach(rows) {
  const { source, campaign } = dayOrigin(rows);
  // A visit with a town beats one with only a country, which beats neither.
  const places = rows.map((row) => [row.country || null, row.region || null, row.city || null]);
  const withTown = places.filter(([, , city]) => city);
  const withCountry = places.filter(([country]) => countryName(country) !== 'Unknown');
  const known = withTown.length ? withTown : withCountry.length ? withCountry : places;
  const [country, region, town] = JSON.parse(mostSeen(known.map((place) => JSON.stringify(place))));
  return { source, campaign, country: countryName(country), region, town, device: mostSeen(rows.map((row) => row.device)) };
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
