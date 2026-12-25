import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, { Easing, FadeIn, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useGutter } from '../../lib/layout';
import { firstAt, sure, unanswered } from '../../lib/story';
import { colors, radius, space, type, DISPLAY_MAX_SCALE } from '../../theme';
import { Letter } from '../Avatar';
import { Button } from '../Button';
import { ClubMark } from '../ClubMark';
import { Icon } from '../Icon';
import { Lights } from './Lights';

// A tap this short turns the page; longer is a hold, which pauses.
const TAP_MS = 260;
const STAGE_MAX = 620;
// Above this (the phone's accessibility sizes) a slide can need scrolling, so it
// mustn't move on by itself.
const LARGE_TEXT = 1.5;
// The slides with two answers: the button, and the quiet one under it.
const ANSWERS = {
  age: ['I’m 18 or over', 'I’m under 18'],
  sure: ['Go back', 'Yes, I’m under 18'],
  adults: ['Email the club', 'Close'],
  guidelines: ['Read the guidelines', 'Not now'],
  news: ['Yes, email me', 'No thanks']
};
const NIGHT = 'radial-gradient(90% 60% at 70% 38%, rgba(62,88,123,0.62), transparent 70%), linear-gradient(180deg, #141d29, #1a2636 46%, #1c2837)';

function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

function useInFront() {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setFront(state === 'active'));
    return () => sub.remove();
  }, []);
  return front;
}

// The "what's new" story (documentation/mockups/whats-new-story.html). Slides
// move on by themselves; tap right or left to turn, hold to pause. With Reduce
// Motion, a screen reader or very large text, it waits, with Back and Next
// buttons instead. Skip, and Android's Back button, stop at each question (18 or
// over, new community guidelines, news emails, their photo) until it's answered.
//   slides   src/lib/story.js; the photo question, if it's there, is the last
//   mine, referencePhoto   what the pictures show (Lights.js)
//   onAdult, onUnder18   their answer about being 18 or over, the second once
//            they've said they're sure
//   onEmail  on app/adults-only.js, where the second leads
//   onGuidelines   opens the new ones (app/info/[page].js), where they agree at
//            the end; onNotNow, if they'd rather leave it
//   agreed   they have, so that slide is done as this comes back into view
//   onNews   with true or false, their answer about news emails
//   busy     which answer is being saved ('under18', or a photo's), or null
export function Story({ slides: story, mine, referencePhoto, busy, onClose, onAdult, onUnder18, onEmail, onGuidelines, onNotNow, agreed = false, onNews, onUseReference, onChoose, onNoPhoto }) {
  const [checking, setChecking] = useState(false); // they've said they're under 18: sure?
  const slides = checking ? sure : story;
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState([]); // the questions they've answered
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const inFront = useInFront();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const gutter = useGutter(space.gutter);
  const [view, setView] = useState(null); // the room for the picture

  const slide = slides[at];
  const last = at === slides.length - 1;
  const first = firstAt(slides, answers);
  const byHand = reduced || reader || fontScale > LARGE_TEXT;
  const waits = last || slide.secs === 0;
  const question = unanswered(slides, answers);
  const asking = question === at;
  const running = !waits && !byHand && !paused && !held && inFront;

  const turn = (by) => {
    if (by < 0 || !asking) setAt(Math.max(first, Math.min(slides.length - 1, at + by)));
  };
  // To the next question, or out if there are none left.
  const skip = useCallback(() => {
    if (question < 0) onClose();
    else setAt(question);
  }, [onClose, question]);
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!checking) skip();
        else if (!busy) setChecking(false);
        return true;
      });
      return () => back.remove();
    }, [busy, checking, skip])
  );
  // From the clock: only if it's still the slide it was timing.
  const timeUp = useCallback((from) => setAt((now) => (now === from ? now + 1 : now)), []);

  // The clock fills this slide's bar, then turns the page. Stopped, it keeps
  // its place.
  // How far it had got is kept here, with its slide: the bar itself still says
  // the last slide's just after a turn.
  const filled = useSharedValue(0);
  const clock = useRef({ at: 0, done: 0 });
  useEffect(() => {
    if (clock.current.at !== at) clock.current = { at, done: 0 };
    const { done } = clock.current;
    filled.set(waits || byHand ? 1 : done);
    if (!running) return undefined;
    const length = slide.secs * 1000;
    const began = performance.now();
    filled.set(
      withTiming(1, { duration: (1 - done) * length, easing: Easing.linear }, (finished) => {
        'worklet';
        if (finished) scheduleOnRN(timeUp, at);
      })
    );
    return () => {
      cancelAnimation(filled);
      clock.current = { at, done: Math.min(1, done + (performance.now() - began) / length) };
    };
  }, [at, byHand, filled, running, slide.secs, timeUp, waits]);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: filled.get() }] }));

  useEffect(() => {
    if (reader) AccessibilityInfo.announceForAccessibility(`${slide.title} ${slide.text}`);
  }, [reader, slide]);

  // Side by side on an open iPhone Duo, a tablet or a phone on its side.
  const wide = width > height && width >= 600;
  // Upright, the words are under the picture: a question's answers must fit too.
  const short = height < (wide ? 640 : 720);
  // Of the height, in per cent: the longest slide's, so the picture never changes
  // size. "Adults only" is longer, and always on its own.
  const wordsRoom = short ? 58 : slide.key === 'adults' ? 52 : 47;
  const big = wide && !short;
  const titleSize = big ? type.displayL : short ? type.displayS : DISPLAY_M;
  // Titles keep to about 17 letters a line, so no word is left on its own; these
  // two need 19 for that.
  const titleRoom = titleSize.fontSize * (['sure', 'adults'].includes(slide.key) ? 6.3 : 5.7) * Math.min(fontScale, DISPLAY_MAX_SCALE);
  const size = view ? Math.floor(Math.min(view.width, view.height, STAGE_MAX)) : 0;

  const tap = {
    accessible: false,
    onPress: (event) => turn(event.nativeEvent.pageX < width * 0.32 ? -1 : 1),
    onPressIn: () => setHeld(true),
    onPressOut: () => setHeld(false),
    // Long enough to be a hold: letting go doesn't turn the page.
    delayLongPress: TAP_MS,
    onLongPress: () => {},
    disabled: Boolean(busy)
  };

  // They've answered: on to the next slide, or out after the last.
  const answered = useCallback(() => {
    if (last) onClose();
    else {
      setAnswers((now) => [...now, slide.key]);
      setAt(at + 1);
    }
  }, [at, last, onClose, slide.key]);
  useFocusEffect(
    useCallback(() => {
      if (agreed && slide.key === 'guidelines') answered();
    }, [agreed, answered, slide.key])
  );
  const answer = (tell) => () => {
    tell();
    answered();
  };
  // What each of ANSWERS does.
  const pick = {
    age: [answer(onAdult), () => setChecking(true)],
    sure: [() => setChecking(false), onUnder18],
    adults: [onEmail, onClose],
    guidelines: [onGuidelines, answer(onNotNow)],
    news: [answer(() => onNews(true)), answer(() => onNews(false))]
  };

  return (
    <View style={styles.story} accessibilityViewIsModal>
      <View style={[styles.top, gutter, { paddingTop: insets.top + space.md }]}>
        {slides.length > 1 ? (
          <View style={styles.bars} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {slides.map(({ key }, n) => (
              <View key={key} style={styles.bar}>
                {n === at ? <Animated.View style={[styles.fill, fill]} /> : n < at ? <View style={styles.fill} /> : null}
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.tools}>
          <ClubMark size={28} />
          <Text style={styles.name} maxFontSizeMultiplier={DISPLAY_MAX_SCALE} numberOfLines={1}>
            Manchester Gents
          </Text>
          {waits || byHand ? null : (
            <Pressable onPress={() => setPaused(!paused)} style={styles.tool} accessibilityRole="button" accessibilityLabel={paused ? 'Play' : 'Pause'}>
              <Icon name={paused ? 'play.fill' : 'pause.fill'} size={18} color={colors.cream} />
            </Pressable>
          )}
          {last || asking ? null : (
            <Pressable onPress={skip} style={styles.tool} accessibilityRole="button">
              <Text style={styles.skip} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
                Skip
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={wide ? styles.sides : styles.stacked}>
        <Pressable {...tap} style={[styles.view, wide ? { paddingRight: gutter.paddingRight, paddingBottom: insets.bottom + space.lg } : gutter]}>
          <View style={styles.room} onLayout={({ nativeEvent: { layout } }) => setView({ width: layout.width, height: layout.height })}>
            {size ? <Lights scene={slide.scene} size={size} mine={mine} referencePhoto={referencePhoto} still={reduced} /> : null}
          </View>
        </Pressable>
        <ScrollView
          // More for large text.
          style={wide ? styles.wordsBeside : { flexGrow: 0, height: `${Math.min(74, wordsRoom * Math.max(1, fontScale * 0.9))}%` }}
          contentContainerStyle={styles.wordsRoom}
          alwaysBounceVertical={false}
          key={slide.key}
        >
          <Pressable
            {...tap}
            style={[
              styles.words,
              wide && styles.wordsMiddle,
              { paddingLeft: gutter.paddingLeft + (big ? space.xl : 0), paddingRight: wide ? space.xl : gutter.paddingRight, paddingBottom: insets.bottom + space.lg }
            ]}
          >
            <Animated.View entering={at || byHand ? FadeIn.duration(350).delay(reduced ? 0 : 150) : undefined} style={{ gap: short ? space.sm : space.md }}>
              <Text accessibilityRole="header" style={[titleSize, styles.title, { maxWidth: titleRoom }]} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
                {slide.title}
              </Text>
              <Text style={[short ? type.subhead : type.body, styles.text]}>{slide.text}</Text>
              {slide.key === 'photo' ? (
                <View style={[styles.act, { marginTop: short ? space.xs : space.sm }]}>
                  {referencePhoto ? (
                    <Button title="Use this photo" size="sm" onPress={onUseReference} loading={busy === 'reference'} disabled={Boolean(busy)} />
                  ) : null}
                  <Button
                    title={referencePhoto ? 'Choose another' : 'Choose a photo'}
                    size="sm"
                    variant={referencePhoto ? 'outline' : 'primary'}
                    onPress={onChoose}
                    loading={busy === 'upload'}
                    disabled={Boolean(busy)}
                  />
                  <Pressable
                    onPress={onNoPhoto}
                    disabled={Boolean(busy)}
                    style={({ pressed }) => [styles.quiet, (pressed || busy) && styles.dimmed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Not now, show my initial, ${mine.initial}`}
                    accessibilityState={{ disabled: Boolean(busy) }}
                  >
                    <View style={styles.initial}>
                      <Letter text={mine.initial} size={INITIAL} style={styles.letter} />
                    </View>
                    <Text style={styles.quietText}>Not now, show my initial</Text>
                  </Pressable>
                </View>
              ) : ANSWERS[slide.key] ? (
                <View style={[styles.act, styles.answers, { marginTop: short ? space.xs : space.sm }]}>
                  <Button title={ANSWERS[slide.key][0]} size="sm" onPress={pick[slide.key][0]} disabled={Boolean(busy)} />
                  <Pressable
                    onPress={pick[slide.key][1]}
                    disabled={Boolean(busy)}
                    style={({ pressed }) => [styles.quiet, (pressed || busy) && styles.dimmed]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: Boolean(busy) }}
                  >
                    <Text style={styles.quietText}>{busy === 'under18' ? 'Saving…' : ANSWERS[slide.key][1]}</Text>
                  </Pressable>
                </View>
              ) : last ? (
                <View style={styles.act}>
                  <Button title="Have a look round" size="sm" onPress={onClose} />
                </View>
              ) : byHand ? (
                <View style={styles.act}>
                  <Button title="Next" size="sm" onPress={() => turn(1)} />
                  {at > first ? <Button title="Back" size="sm" variant="outline" onPress={() => turn(-1)} /> : null}
                </View>
              ) : null}
            </Animated.View>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

// The initial beside "Not now". Thelorin's letters are slim, so at this size
// the letter fills more of its circle than on a portrait.
const INITIAL = 42;
// Between the ramp's displayM and displayL: the mock-up's size on a phone.
const DISPLAY_M = { ...type.displayM, fontSize: 38, lineHeight: 39 };

const styles = StyleSheet.create({
  story: { flex: 1, backgroundColor: colors.navyDeep, backgroundImage: NIGHT },
  top: { gap: space.xs },
  bars: { flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 3, borderRadius: radius.xxs, backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { flex: 1, backgroundColor: colors.gold, transformOrigin: 'left' },
  tools: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  name: { ...type.displayS, flex: 1, fontSize: 18, lineHeight: 22, marginLeft: space.sm, color: colors.gold },
  tool: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skip: { ...type.subhead, fontWeight: '600', color: colors.cream },
  stacked: { flex: 1 },
  sides: { flex: 1, flexDirection: 'row-reverse' },
  view: { flex: 1 },
  room: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wordsBeside: { width: '46%', flexGrow: 0, flexShrink: 0 },
  wordsRoom: { flexGrow: 1 },
  words: { flexGrow: 1, paddingTop: space.md, justifyContent: 'flex-start' },
  wordsMiddle: { justifyContent: 'center', paddingTop: 0 },
  title: { color: colors.cream },
  text: { color: colors.textSoft, maxWidth: 480 },
  act: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  // The quiet answer on its own line, even where there's room beside.
  answers: { flexDirection: 'column', alignItems: 'flex-start', gap: space.sm },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingRight: space.sm },
  quietText: { ...type.callout, fontWeight: '600', color: colors.cream, flexShrink: 1 },
  dimmed: { opacity: 0.5 },
  letter: { fontSize: 28, lineHeight: 31, paddingTop: 3 },
  initial: { width: INITIAL, height: INITIAL, borderRadius: radius.pill, backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 0 1.5px ${colors.goldRing}` }
});
