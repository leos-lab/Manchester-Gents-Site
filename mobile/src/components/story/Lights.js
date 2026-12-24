import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { DEPTH, SCENES, STAND_INS, facesFor } from '../../lib/storyScenes';
import { colors, fonts } from '../../theme';
import { Icon } from '../Icon';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
const EASE = cubicBezier(0.22, 0.8, 0.24, 1);
const MOVE_MS = 950;
const STAGGER_MS = 34;
// Bar lights behind the words on a card: [x%, y%, radius (% of the stage), colour].
const orbs = (u, list) => list.map(([x, y, r, colour]) => `radial-gradient(circle ${r * u}px at ${x}% ${y}%, ${colour} 82%, transparent)`).join(', ');
const AMBER = 'rgba(255,187,110,0.45)';
const GOLD = 'rgba(255,207,92,0.45)';
const BLUE = 'rgba(200,215,255,0.32)';
const nightCard = (u) =>
  `linear-gradient(180deg, rgba(20,29,41,0.15), rgba(20,29,41,0.3) 40%, rgba(20,29,41,0.9)), ${orbs(u, [
    [20, 26, 6.6, AMBER],
    [36, 14, 5, BLUE],
    [60, 30, 7.8, GOLD],
    [80, 15, 5.8, AMBER],
    [88, 40, 7, BLUE]
  ])}`;
const phoneScreen = (u) =>
  `linear-gradient(180deg, rgba(20,29,41,0.1), rgba(20,29,41,0.86) 82%), ${orbs(u, [
    [24, 30, 5.6, AMBER],
    [66, 22, 6.8, GOLD],
    [82, 42, 5, BLUE]
  ])}`;
// A gallery tile until its photo is there: evening lights.
const TILES = [
  [28, 30, 74, 48],
  [70, 60, 40, 26],
  [50, 34, 22, 74],
  [30, 28, 68, 62],
  [66, 44, 28, 26]
];
const tile = (u, [ax, ay, bx, by]) =>
  `linear-gradient(180deg, transparent 40%, rgba(20,29,41,0.5)), ${orbs(u, [
    [ax, ay, 8.8, AMBER],
    [bx, by, 7.5, BLUE]
  ])}`;

// Out of focus: no blur here, so its edge fades out instead.
const haze = (colour) => `radial-gradient(50% 50% at 50% 50%, ${colour} 74%, transparent 100%)`;

// The story's picture (the website's is components/story/Lights.js): nine
// lights that move and change shape as `scene` changes, on the UI thread, and
// what each one holds on that slide, faded in where it lands. Decoration: the
// words beside it say it all, so screen readers skip it.
//   size    the square's side, in points
//   mine    what's theirs: { firstName, initial, night, met, photos }
//   referencePhoto   an expo-image source, or null
//   still   Reduce Motion is on: it changes without moving
export function Lights({ scene, size, mine, referencePhoto, still }) {
  const u = size / 100;
  const at = (place) => ({ left: place.x * u, top: place.y * u, width: place.w * u, height: place.h * u });
  const corner = (place) => (place.r ? place.r : Math.min(place.w, place.h) / 2) * u;
  const moves = (n, properties, duration = MOVE_MS) => ({
    transitionProperty: properties,
    transitionDuration: still ? 0 : duration,
    transitionDelay: still ? 0 : n * STAGGER_MS,
    transitionTimingFunction: EASE
  });
  return (
    <View
      style={{ width: size, height: size }}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SCENES[scene].map((place, n) => (
        <Animated.View
          key={n}
          style={[
            styles.light,
            at(place),
            { zIndex: DEPTH[scene]?.[n] ?? 1 },
            moves(n, ['left', 'top', 'width', 'height']),
            scene === 'hello' && !still
              ? {
                  animationName: { from: { transform: [{ translateX: -1.1 * u }, { translateY: 0.8 * u }] }, to: { transform: [{ translateX: 1.2 * u }, { translateY: -1.4 * u }] } },
                  animationDuration: 7000,
                  animationDelay: n * -1300,
                  animationIterationCount: 'infinite',
                  animationDirection: 'alternate',
                  animationTimingFunction: 'ease-in-out'
                }
              : null
          ]}
        >
          <Animated.View
            style={[
              FILL,
              { borderRadius: corner(place), backgroundColor: place.c, opacity: place.soft ? 0 : (place.o ?? 1) },
              moves(n, ['borderRadius', 'backgroundColor', 'opacity'], 700)
            ]}
          />
          <Animated.View style={[FILL, { backgroundImage: haze(place.c), opacity: place.soft ? place.o : 0 }, moves(n, ['opacity'], 700)]} />
        </Animated.View>
      ))}
      {Object.keys(SCENES).map((name) =>
        contentsOf(name, { ...mine, referencePhoto, u }).map(([n, content]) => (
          <Animated.View
            key={`${name}${n}`}
            style={[
              styles.holds,
              at(SCENES[name][n]),
              { borderRadius: corner(SCENES[name][n]), backgroundColor: SCENES[name][n].c, opacity: name === scene ? 1 : 0 },
              {
                transitionProperty: ['opacity'],
                transitionDuration: still ? 150 : name === scene ? 400 : 180,
                transitionDelay: !still && name === scene ? 640 : 0
              }
            ]}
          >
            {content}
          </Animated.View>
        ))
      )}
    </View>
  );
}

// The words inside it are drawn to its scale, not to the reader's text size:
// they're part of the picture.
const Words = ({ size, style, children }) => (
  <Text allowFontScaling={false} style={[{ fontSize: size, lineHeight: size * 1.35, color: colors.cream }, style]}>
    {children}
  </Text>
);
const Say = ({ size, children }) => (
  <Text allowFontScaling={false} style={{ fontFamily: fonts.heading, fontSize: size, lineHeight: size * 1.02, color: colors.cream }}>
    {children}
  </Text>
);
const Middle = ({ children }) => <View style={styles.middle}>{children}</View>;

// What the lights hold on one slide: [[which light, element]].
function contentsOf(scene, { firstName, initial, night, met, photos, referencePhoto, u }) {
  const person = (text, size, photo) => (
    <Middle>
      <Words size={size * u} style={styles.dark}>
        {text}
      </Words>
      {photo ? <Image source={photo} style={FILL} contentFit="cover" transition={150} /> : null}
    </Middle>
  );
  const bubble = (name, text, mineToo) => (
    <View style={[styles.bubble, { paddingHorizontal: 4.4 * u }]}>
      {name ? (
        <Words size={3.2 * u} style={styles.name}>
          {name}
        </Words>
      ) : null}
      <Words size={3.9 * u} style={mineToo && styles.darkText}>
        {text}
      </Words>
    </View>
  );
  const large = (text) => (
    <Middle>
      <Text allowFontScaling={false} style={{ fontFamily: fonts.heading, fontSize: 27 * u, lineHeight: 30 * u, paddingTop: 3 * u, color: colors.cream }}>
        {text}
      </Text>
    </Middle>
  );
  const letter = large(initial);

  if (scene === 'age') return [[0, large('18+')]];

  if (scene === 'night') {
    const next = night || STAND_INS.night(firstName);
    return [
      [
        0,
        <View key="card" style={[styles.foot, { padding: 5 * u, gap: 2 * u, backgroundImage: nightCard(u) }]}>
          <View style={{ maxWidth: 60 * u }}>
            <Say size={9.4 * u}>{next.sentence}</Say>
          </View>
          <Words size={3.5 * u} style={styles.soft}>
            {next.sub}
          </Words>
        </View>
      ],
      ...STAND_INS.going.map((text, i) => [i + 1, person(text, i === 4 ? 4.4 : 5)]),
      [6, person('You’re going', 3.5)]
    ];
  }
  if (scene === 'chat') {
    return [
      [0, bubble('Bertie', 'First one for me. Anyone about early?')],
      [1, person('B', 4.6)],
      [2, bubble(null, 'I’ll be there from seven, come say hi', true)],
      [3, person('S', 4.6)],
      [4, bubble('Sam', 'Same here, I’ll save us a table')],
      [
        5,
        <View key="dots" style={[styles.middle, styles.row, { gap: 1.5 * u }]}>
          {[0, 1, 2].map((dot) => (
            <View key={dot} style={{ width: 1.8 * u, height: 1.8 * u, borderRadius: u, backgroundColor: colors.textMuted }} />
          ))}
        </View>
      ],
      [6, person('J', 4.6)]
    ];
  }
  if (scene === 'photos') {
    return [
      ...TILES.map((lights, i) => [
        i,
        <View key="tile" style={[FILL, { backgroundImage: tile(u, lights) }]}>
          {photos?.[i] ? <Image source={photos[i]} style={FILL} contentFit="cover" transition={150} /> : null}
        </View>
      ]),
      [
        5,
        <Middle key="save">
          <Icon name="square.and.arrow.down" size={8 * u} color={colors.navy} />
        </Middle>
      ]
    ];
  }
  if (scene === 'people') {
    return [
      [0, person('You', 8)],
      ...facesFor(met).flatMap((face, i) => (face ? [[i + 1, person(face.initial, SCENES.people[i + 1].w / 3, face.avatarUrl)]] : []))
    ];
  }
  if (scene === 'app') {
    return [
      [0, null],
      [
        1,
        <View key="screen" style={[styles.foot, { padding: 4.4 * u, gap: 1.6 * u, backgroundImage: phoneScreen(u) }]}>
          <Say size={7.4 * u}>Tonight at The Lodge, from seven.</Say>
          <Words size={2.9 * u} style={styles.soft}>
            Twenty-three are going.
          </Words>
        </View>
      ],
      [
        2,
        <View key="tabs" style={[styles.middle, styles.row, styles.tabs]}>
          {['Home', 'What’s on', 'Chats'].map((tab, i) => (
            <Words key={tab} size={2.5 * u} style={i ? styles.soft : styles.name}>
              {tab}
            </Words>
          ))}
        </View>
      ],
      [
        3,
        <View key="note" style={[styles.bubble, { paddingHorizontal: 3.4 * u }]}>
          <Words size={3.2 * u} style={styles.dark}>
            Sam in Winter Social
          </Words>
          <Words size={3.2 * u} style={styles.darkText}>
            Table by the window, come and find us
          </Words>
        </View>
      ]
    ];
  }
  if (scene === 'photo') {
    return [
      [
        0,
        <View key="me" style={FILL}>
          {letter}
          {referencePhoto ? <Image source={referencePhoto} style={FILL} contentFit="cover" transition={150} /> : null}
        </View>
      ]
    ];
  }
  if (scene === 'initial') {
    return [
      [0, letter],
      [
        1,
        <Middle key="camera">
          <Icon name="camera" size={8.5 * u} color={colors.navy} />
        </Middle>
      ]
    ];
  }
  return [];
}

const styles = StyleSheet.create({
  light: { position: 'absolute' },
  holds: { position: 'absolute', zIndex: 6, overflow: 'hidden' },
  middle: { ...FILL, alignItems: 'center', justifyContent: 'center' },
  foot: { ...FILL, justifyContent: 'flex-end' },
  row: { flexDirection: 'row' },
  tabs: { justifyContent: 'space-around' },
  bubble: { ...FILL, justifyContent: 'center' },
  name: { color: colors.gold, fontWeight: '600' },
  dark: { color: colors.navy, fontWeight: '600' },
  darkText: { color: colors.navy },
  soft: { color: colors.textSoft }
});
