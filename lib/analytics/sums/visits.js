// Visitors, where they came from and what they looked at. Pure sums: no
// database here.
//
// A visitor is one code on one day (the code changes daily), and every visitor
// count uses that unit. Where one visitor-day has two of something (sources,
// places, devices), origin.js's rule picks one.
import { PAGES } from '../clean';
import { byName, campaignOf, dayOrigin, mostSeen, nameOfSource } from '../origin';

const TOP = 20;
// Anyone can send a visit with any tag, so a list that would pass this many is
// cut back to its largest half. Real visits don't come near it.
const MOST_LINES = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const REGIONS = new Intl.DisplayNames(['en-GB'], { type: 'region' });
// Stored as two letters. T1 (Tor) and XX (unknown) are Cloudflare's own.
const countryName = (code) => (/^[A-Z]{2}$/.test(code || '') && code !== 'XX' ? REGIONS.of(code) : 'Unknown');

// Largest first, ties by name.
function sorted(lines, names, count) {
  return [...lines].sort((a, b) => b[count] - a[count] || names.reduce((order, name) => order || byName(String(a[name]), String(b[name])), 0));
}

// One list's running totals: a line for each set of names, with its counts.
// `other` is the line the smaller ones are added up into.
function tally(names, counts, other) {
  let lines = new Map();
  const rest = Object.fromEntries(counts.map((count) => [count, 0]));
  const drop = (line) => counts.forEach((count) => { rest[count] += line[count]; });
  function cutBack() {
    const largest = [...lines].sort(([, a], [, b]) => b[counts[0]] - a[counts[0]]);
    for (const [, line] of largest.splice(MOST_LINES / 2)) drop(line);
    lines = new Map(largest);
  }
  return {
    add(line, count) {
      const key = JSON.stringify(names.map((name) => line[name]));
      if (!lines.has(key)) {
        if (lines.size >= MOST_LINES) cutBack();
        lines.set(key, { ...line, ...Object.fromEntries(counts.map((each) => [each, 0])) });
      }
      lines.get(key)[count] += 1;
    },
    // The first 20, and the rest added up into one line.
    top() {
      const all = sorted(lines.values(), names, counts[0]);
      all.splice(TOP).forEach(drop);
      return counts.some((count) => rest[count]) ? [...all, { ...other, ...rest }] : all;
    }
  };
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
function pageViews(nights) {
  const titles = new Map(nights.map((night) => [night.slug, night.title]));
  const lines = new Map();
  let other = 0;
  return {
    add(page) {
      const [, first, slug] = page.split('/');
      const isNight = first === 'events' && !PAGES.includes(page);
      if (page === 'other' || (isNight && !titles.has(slug))) {
        other += 1;
        return;
      }
      if (!lines.has(page)) lines.set(page, { page, title: isNight ? titles.get(slug) : null, views: 0 });
      lines.get(page).views += 1;
    },
    // The "other" line is also where the rest past 20 go, so it's last.
    top() {
      const all = sorted(lines.values(), ['page'], 'views');
      const views = all.splice(TOP).reduce((sum, row) => sum + row.views, other);
      return [...all, ...(views ? [{ page: 'other', title: null, views }] : [])];
    }
  };
}

// Running totals, so that a year of visits is never in memory at once: `add`
// takes some of the rows, in any order, but always all of a day's together (a
// visitor is only a visitor for a day), and `finish` gives the numbers.
// `from` and `to` are the first and last UK days, as dates at UTC midnight (so
// a clock change can't lose or double one).
export function visitSums({ nights, from, to }) {
  const days = new Map();
  for (let at = from.getTime(); at <= to.getTime(); at += DAY_MS) {
    const day = new Date(at).toISOString().slice(0, 10);
    days.set(day, { day, visitors: 0, pages: 0 });
  }
  const dayOf = (row) => days.get(row.day.toISOString().slice(0, 10)); // none outside the range

  let visitors = 0;
  const pages = pageViews(nights);
  const sources = tally(['name'], ['visitors', 'joined'], { name: 'Other' });
  const campaigns = tally(['campaign', 'source', 'medium'], ['visitors', 'joined'], { campaign: 'Other', source: null, medium: null });
  const countries = tally(['country'], ['visitors'], { country: 'Other' });
  const towns = tally(['town', 'region', 'country'], ['visitors'], { town: 'Other', region: null, country: null });
  const devices = tally(['device'], ['visitors'], { device: 'Other' });

  return {
    add(visits) {
      const visitorDays = new Map();
      for (const row of visits) {
        const day = dayOf(row);
        if (!day) continue;
        day.pages += 1;
        pages.add(row.page);
        const key = `${day.day} ${row.visitor}`;
        if (!visitorDays.has(key)) {
          visitorDays.set(key, []);
          day.visitors += 1;
        }
        visitorDays.get(key).push(row);
      }
      visitors += visitorDays.size;
      for (const theirs of visitorDays.values()) {
        const { source, campaign, country, region, town, device } = oneOfEach(theirs);
        sources.add({ name: source }, 'visitors');
        if (campaign) campaigns.add(campaign, 'visitors');
        countries.add({ country }, 'visitors');
        if (town) towns.add({ town, region, country }, 'visitors');
        devices.add({ device }, 'visitors');
      }
    },
    finish({ joins }) {
      for (const join of joins.filter(dayOf)) {
        sources.add({ name: nameOfSource(join) }, 'joined');
        if (join.campaign) campaigns.add(campaignOf(join), 'joined');
      }
      return {
        visitors,
        days: [...days.values()],
        sources: sources.top(),
        campaigns: campaigns.top(),
        pages: pages.top(),
        countries: countries.top(),
        towns: towns.top(),
        devices: devices.top()
      };
    }
  };
}
