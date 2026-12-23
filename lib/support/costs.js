// What the club costs to run. Every cost shown anywhere comes from this list.
// Safe in the browser.

// `year` is pence a year. A line with `ends` drops off on that date by itself.
const COSTS = [
  { name: 'Hosting, photos and email', what: 'Keeping the site, the galleries and chat online', year: 13545 },
  { name: 'Company and data protection fees', what: 'Companies House and the data protection register, paid yearly', year: 9700 },
  { name: 'App Store membership', what: 'Apple’s yearly fee for having an app', year: 7900 },
  { name: 'Web addresses', what: 'manchestergents.com and the others', year: 5039 },
  { name: 'Admin and set-up', what: 'Registering the company and the first app store fees, for the first year only', year: 19838, ends: '2028-02-01' }
];
const CHECKED = 'December 2026';

const monthly = (list) => list.reduce((sum, c) => sum + c.year, 0) / 12;
const pounds = (pence) => Math.round(pence / 100);

export function runningCosts(now = new Date()) {
  const current = COSTS.filter((c) => !c.ends || now < new Date(c.ends));
  const biggest = Math.max(...current.map((c) => c.year));
  const pence = monthly(current);
  return {
    rows: current.map((c) => ({ name: c.name, what: c.what, pounds: pounds(c.year / 12), part: c.year / biggest })),
    pence,
    pounds: pounds(pence),
    laterPounds: pounds(monthly(COSTS.filter((c) => !c.ends))),
    firstYear: current.some((c) => c.ends),
    checked: CHECKED
  };
}
