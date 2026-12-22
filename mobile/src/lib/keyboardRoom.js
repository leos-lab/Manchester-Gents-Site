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
