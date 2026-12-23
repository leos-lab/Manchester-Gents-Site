// The sums behind supporting the club, all in whole pence. Safe in the browser:
// the page and the server check a typed amount the same way.

export const USUAL = 499;
export const LEAST = 200;
export const MOST = 10000;
export const CHOICES = [300, USUAL, 1000];
// With fewer paying supporters than this, a total would give away what someone gives.
export const FEWEST = 3;

// What someone typed, in pence, or null if it isn't an amount we take.
export function parseAmount(text) {
  const typed = String(text ?? '').trim();
  if (!/^£?\s*\d+(\.\d{1,2})?$/.test(typed)) return null;
  // Pounds and pence are read apart: multiplying 4.99 by 100 isn't exact.
  const [pounds, part = ''] = typed.replace(/^£\s*/, '').split('.');
  const pence = Number(pounds) * 100 + Number(part.padEnd(2, '0'));
  return pence >= LEAST && pence <= MOST ? pence : null;
}

export function cash(pence) {
  const pounds = pence / 100;
  return `£${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)}`;
}

// What reaches us after the card fee of 2.2% plus 20p. Not rounded, so a total
// is only rounded once.
export function netPence(pence) {
  return pence - (pence * 0.022 + 20);
}

const nearestFive = (pence) => Math.round(pence / 500) * 5; // in pounds
const nearestTenth = (share) => Math.round(share * 10) / 10;

// What members are told about the money. `count` is every supporter, `paying`
// the amounts of those whose payments are going through, `running` the costs in
// pence a month. `fraction` is how much of the bar is solid gold: when the costs
// are covered it's their share of the total. Next to the list of names, anything
// finer than these rounded figures would show what the last to join gives. Until
// there's a total, `line` is null: the costs alone, by the button, read as the price.
export function supportSummary({ count, paying, running }) {
  const total = paying.reduce((sum, pence) => sum + netPence(pence), 0);
  const costs = Math.round(running / 100);

  if (paying.length < FEWEST) {
    return { count, showTotal: false, covered: false, fraction: 0, line: null };
  }
  if (total < running) {
    // Never the full figure, or a full bar, while there's still some way to go.
    const given = Math.min(nearestFive(total), Math.ceil(costs / 5) * 5 - 5);
    const fraction = Math.min(nearestTenth(given / costs), 0.9);
    return { count, showTotal: true, covered: false, fraction, line: `Together that’s about £${given} of the £${costs} a month it costs to run.` };
  }
  const extra = nearestFive(total - running);
  const extras = extra ? ` The other £${extra} goes on extras for the club.` : '';
  // However much there is, some of the bar is the costs.
  const fraction = Math.max(nearestTenth(costs / (costs + extra)), 0.1);
  return { count, showTotal: true, covered: true, fraction, line: `That covers the £${costs} a month it costs to run.${extras}` };
}
