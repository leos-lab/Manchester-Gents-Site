// How much of a view the keyboard covers, in points. `bottom` is where the
// view ends on screen (null until that's been measured: taken as the screen's
// own foot, so nothing typed is ever hidden), `screen` the screen's height
// and `keyboard` how much of it the keyboard takes up now. A worklet, tested
// in Node (test/keyboardRoom.test.mjs).
export function keyboardOverlap({ bottom, screen, keyboard }) {
  'worklet';
  if (!(keyboard > 0)) return 0;
  return Math.max(0, (bottom ?? screen) - (screen - keyboard));
}

// The padding under a bar at the foot of a screen, on top of the room made
// for the keyboard: `rest` (the home indicator or tab bar) less what the
// keyboard already covers of it, and never under `gap`. By the keyboard's
// height, not how far it has opened: one with no height (typing on a
// hardware keyboard, or just after an iPhone Duo folds) counts as fully open
// and covers nothing (Duo 17).
export function footRoom({ rest, keyboard, gap }) {
  'worklet';
  return Math.max(rest - Math.max(0, keyboard), gap);
}
