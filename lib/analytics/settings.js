// What's switched on. Read on each call: Workers set the environment after
// modules load.
export const countingOn = () => process.env.ANALYTICS_OFF !== '1';

// The apps' counting waits for the stores' answers and the live builds.
export const appCountingOn = () => countingOn() && process.env.COUNT_APPS === '1';
