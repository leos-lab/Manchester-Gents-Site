// What's switched on. Read on each call: Workers set the environment after
// modules load.
export const countingOn = () => process.env.ANALYTICS_OFF !== '1';

// The apps' counting waits for the stores' answers and the live builds.
export const appCountingOn = () => countingOn() && process.env.COUNT_APPS === '1';

// Anyone can send visits, so a day keeps this many: far more than the club's
// busiest day, and few enough that one bad day leaves the report most of what it
// can add up. It's also how many the report reads at a time (lib/analytics/report.js).
export const MOST_VISITS_A_DAY = 20_000;
