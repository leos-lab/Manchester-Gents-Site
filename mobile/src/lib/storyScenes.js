// The "what's new" story's pictures: nine lights that move and change shape
// from slide to slide (documentation/mockups/whats-new-story.html). Out of
// focus they're the lights of a bar; in focus they're a chat, photos, faces.
// The app has this same file (mobile/src/lib/storyScenes.js): change both.
// Everything is a % of the square stage: x, y (top left), w, h, r (corners;
// none given: round). `soft` ones are out of focus; `o` is how strong.
const FAINT = { amber: 'rgba(255,187,110,.62)', gold: 'rgba(255,212,96,.7)', blue: 'rgba(200,215,255,.42)' };
const FULL = { amber: '#ffbb6e', gold: '#ffd460', blue: '#c8d7ff', cream: '#f7f4ed', steel: '#8fa9cc' };
const NIGHT = '#2b3d55';
const PRINT = '#33485f';
const BUBBLE = '#34485f';
const PHONE = '#0e1520';
const DISC = '#2d4059';

const soft = (x, y, size, colour, o = 0.5) => ({ x, y, w: size, h: size, c: FAINT[colour], o, soft: true });
const face = (x, y, size, colour) => ({ x, y, w: size, h: size, c: FULL[colour] });
const box = (x, y, w, h, r, c) => ({ x, y, w, h, r, c });

const RING = [11, 8, 12, 7, 10, 13, 8, 11, 9];

export const SCENES = {
  // At the door: "18+", with the evening's lights round it.
  age: [face(20, 16, 60, 'gold'), soft(74, 66, 20, 'amber', 0.6), soft(4, 6, 19, 'amber', 0.65), soft(78, 4, 15, 'blue', 0.6), soft(-3, 50, 14, 'blue', 0.55), soft(88, 36, 11, 'gold', 0.6), soft(12, 80, 17, 'gold', 0.6), soft(50, 86, 13, 'amber', 0.6), soft(44, 1, 8, 'amber', 0.6)],
  // A page of them, one under another.
  guidelines: [box(20, 6, 60, 86, 3, FULL.cream), face(28, 19, 11, 'gold'), box(44, 22, 28, 5, 2.5, FULL.steel), face(28, 43, 11, 'gold'), box(44, 46, 24, 5, 2.5, FULL.steel), face(28, 67, 11, 'gold'), box(44, 70, 28, 5, 2.5, FULL.steel), soft(2, 24, 14, 'amber', 0.6), soft(86, 54, 13, 'blue', 0.6)],
  hello: [soft(8, 16, 30, 'amber', 0.75), soft(58, 6, 24, 'blue', 0.8), soft(38, 34, 34, 'gold', 0.62), soft(76, 40, 20, 'amber', 0.8), soft(4, 58, 20, 'blue', 0.75), soft(30, 74, 17, 'gold', 0.8), soft(62, 68, 27, 'amber', 0.6), soft(40, 8, 11, 'gold', 0.9), soft(86, 72, 12, 'blue', 0.8)],
  // A night, with who's going under it.
  night: [box(8, 3, 84, 70, 4, NIGHT), face(8, 79, 13, 'amber'), face(18, 79, 13, 'blue'), face(28, 79, 13, 'gold'), face(38, 79, 13, 'steel'), face(48, 79, 13, 'cream'), box(65, 80, 27, 11, 5.5, FULL.gold), soft(-4, 30, 9, 'amber'), soft(95, 56, 8, 'blue')],
  chat: [box(17, 8, 62, 19, 5, BUBBLE), face(4, 16, 11, 'amber'), box(33, 32, 63, 13, 5, FULL.gold), face(4, 57, 11, 'blue'), box(17, 50, 70, 19, 5, BUBBLE), box(17, 75, 19, 11, 5.5, BUBBLE), face(4, 75, 11, 'steel'), soft(86, 4, 12, 'amber', 0.45), soft(70, 80, 17, 'blue', 0.4)],
  photos: [box(3, 4, 58, 45, 1.4, PRINT), box(63, 4, 34, 45, 1.4, PRINT), box(3, 51, 28, 40, 1.4, PRINT), box(33, 51, 28, 40, 1.4, PRINT), box(63, 51, 34, 40, 1.4, PRINT), face(82, 78, 18, 'gold'), soft(-6, 44, 11, 'amber', 0.4), soft(97, 34, 9, 'blue', 0.4), soft(40, 93, 9, 'gold', 0.35)],
  // You in the middle, and the people you've met.
  people: [face(33, 30, 34, 'gold'), face(8, 12, 22, 'amber'), face(42, 2, 18, 'blue'), face(71, 10, 23, 'steel'), face(80, 43, 18, 'amber'), face(67, 68, 23, 'cream'), face(38, 72, 19, 'steel'), face(9, 64, 24, 'blue'), face(4, 41, 16, 'cream')],
  app: [box(26, 1, 48, 98, 8, PHONE), box(28.2, 3.2, 43.6, 84, 6, NIGHT), box(28.2, 87.5, 43.6, 9.2, 5, PHONE), box(13, 15, 67, 13.5, 4, FULL.cream), soft(4, 46, 15, 'amber', 0.6), soft(82, 50, 12, 'gold', 0.6), soft(84, 76, 17, 'blue'), soft(9, 76, 10, 'gold', 0.6), soft(88, 30, 8, 'amber', 0.6)],
  // One of our emails: the night's picture, a few lines, and the gold button.
  news: [box(19, 5, 62, 88, 3, FULL.cream), box(23, 9, 54, 34, 2, NIGHT), box(23, 49, 42, 5.5, 2.75, PRINT), box(23, 59, 54, 3, 1.5, FULL.steel), box(23, 65, 46, 3, 1.5, FULL.steel), box(23, 75, 28, 10, 5, FULL.gold), soft(2, 20, 14, 'amber', 0.6), soft(86, 50, 13, 'gold', 0.55), soft(6, 72, 11, 'blue', 0.6)],
  // They gather round the emblem.
  support: RING.map((size, n) => {
    const turn = (n / 9) * Math.PI * 2 - Math.PI / 2;
    return { x: 50 + Math.cos(turn) * 39 - size / 2, y: 50 + Math.sin(turn) * 39 - size / 2, w: size, h: size, c: n % 3 === 1 ? FULL.amber : FULL.gold, o: 0.88 };
  }),
  // Your own photo, as large as it goes.
  photo: [face(11, 11, 78, 'gold'), soft(86, 66, 9, 'amber', 0.6), soft(-6, 8, 15, 'amber', 0.6), soft(86, 6, 13, 'blue', 0.55), soft(-9, 46, 12, 'blue'), soft(95, 36, 10, 'gold', 0.55), soft(-3, 80, 13, 'gold'), soft(82, 86, 15, 'amber'), soft(46, -3, 8, 'amber', 0.6)],
  // Or your initial, with a camera beside it.
  initial: [face(24, 20, 52, 'gold'), face(62, 57, 18, 'cream'), soft(6, 10, 17, 'amber', 0.6), soft(76, 6, 14, 'blue', 0.55), soft(2, 52, 12, 'blue'), soft(84, 34, 10, 'gold', 0.55), soft(14, 80, 15, 'gold'), soft(80, 80, 17, 'amber'), soft(44, 3, 8, 'amber', 0.6)]
};
SCENES.photo[0].c = DISC;
SCENES.initial[0].c = DISC;
SCENES.age[0].c = DISC;

// Which lights are in front (others: 1).
export const DEPTH = { app: [2, 3, 4, 5] };

// Shown until there's something of the member's own to put there.
export const STAND_INS = {
  going: ['B', 'S', 'J', 'M', '+9'],
  met: ['B', 'S', 'J', 'T', 'M', 'R', 'D', 'L'],
  // One way of saying it that's never about a night that isn't there.
  night: (firstName) => ({ sentence: `Eleven days until your next night${firstName ? `, ${firstName}` : ''}.`, sub: 'Friday, from seven.' })
};

// Their own faces if they've met anyone (the rest stay plain lights), else the
// stand-ins. One for each of the eight lights: { initial, avatarUrl } or null.
export function facesFor(met) {
  return STAND_INS.met.map((initial, n) => (met?.length ? met[n] || null : { initial, avatarUrl: null }));
}
