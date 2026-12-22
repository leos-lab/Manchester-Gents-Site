import { createContext, use, useCallback, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { paneInsets, splitPanes } from '../lib/duoLayout';
import { colors } from '../theme';
import { DuoProbe } from './DuoProbe';

// The detail pane's size and position, for content that would otherwise use
// the window (hero heights, keyboard offsets). null outside a detail pane.
const PaneContext = createContext(null);
export const usePane = () => use(PaneContext);

// A list screen that becomes list + detail when there's room (iPhone Duo
// unfolded, iPad, wide windows; see useSplit in src/lib/duo.js). Folded, it
// renders just the list, in the same place in the tree, so the list keeps its
// scroll position as the device folds and unfolds.
//
// The list pane runs the full height under the bars, as the list screen does
// on its own. The detail pane sits between the bars: a nested
// SafeAreaProvider measures this screen's own insets (status bar, header, tab
// bar, the Duo's side rail), and each pane gets insets for the edges it
// touches. The split point comes from DuoProbe, so the panes stay either side
// of the Duo's fold when it's partly folded.
//
// `scrolls`: the detail is a page that scrolls, so it runs on under the bars
// at the foot, as the list does, and isn't cut off above them. (A chat has
// its message box there, so it stops short.)
export function SplitView({ split, list, detail, scrolls = false }) {
  const outer = useSafeAreaInsets();
  return (
    <SafeAreaProvider style={styles.fill}>
      <Panes split={split} outer={outer} list={list} detail={detail} scrolls={scrolls} />
    </SafeAreaProvider>
  );
}

function Panes({ split, outer, list, detail, scrolls }) {
  const local = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const ref = useRef(null);
  const [box, setBox] = useState(null); // container, in window coordinates
  const [frames, setFrames] = useState(null);

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      setBox((b) => (b && b.x === x && b.y === y && b.width === width && b.height === height ? b : { x, y, width, height }));
    });
  }, []);

  const onFrames = useCallback((next) => {
    setFrames((prev) => (sameFrames(prev, next) ? prev : next));
  }, []);

  // Until it's measured, assume the screen fills the window (tab screens do).
  const width = box?.width ?? windowSize.width;
  const height = box?.height ?? windowSize.height;
  // An arrangement only splits side by side when it's wider than tall, which
  // is also when the Duo's fold runs down the middle of the screen. Taller
  // than wide (the inner display in portrait) the fold runs across both
  // panes, so an even split needs no measuring.
  const probe = split && width > height;
  const panes = split
    ? splitPanes({ width, left: local.left, right: local.right, containerX: box?.x ?? 0, frames: probe ? frames : null })
    : null;
  const insets = panes ? paneInsets({ outer, local, width, ...panes }) : null;
  const detailTop = local.top;
  const detailBottom = scrolls ? 0 : local.bottom;
  const pane = panes
    ? { width: width - panes.detailStart, height: height - detailTop - detailBottom, top: (box?.y ?? 0) + detailTop, gap: panes.gap, measured: panes.measured }
    : null;

  return (
    <View ref={ref} style={styles.fill} onLayout={measure}>
      {/* A real view either way (collapsable): left out when folded, the list
          was taken off the screen and put back, and the bar lost track of it. */}
      <View collapsable={false} style={panes ? [styles.pane, { left: 0, width: panes.listEnd, top: 0, bottom: 0 }] : styles.fill}>
        <SafeAreaInsetsContext.Provider value={insets ? insets.list : outer}>{list}</SafeAreaInsetsContext.Provider>
      </View>
      {panes ? (
        <>
          {panes.gap < 1 ? (
            <View style={[styles.divider, { left: panes.listEnd, top: detailTop, bottom: detailBottom }]} />
          ) : null}
          <View style={[styles.pane, { left: panes.detailStart, right: 0, top: detailTop, bottom: detailBottom }]}>
            <SafeAreaInsetsContext.Provider value={insets.detail}>
              <PaneContext.Provider value={pane}>{detail}</PaneContext.Provider>
            </SafeAreaInsetsContext.Provider>
          </View>
        </>
      ) : null}
      {/* Keyed by size: a resized probe starts with no frames from before. */}
      {probe ? <DuoProbe key={`${width}x${height}`} width={width} height={height} onFrames={onFrames} /> : null}
    </View>
  );
}

function sameFrames(a, b) {
  if (!a || !b) return a === b;
  return ['arrangement', 'primary', 'secondary'].every((key) => {
    const p = a[key];
    const q = b[key];
    if (!p || !q) return p === q;
    return p.x === q.x && p.y === q.y && p.width === q.width && p.height === q.height;
  });
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pane: { position: 'absolute', overflow: 'hidden' },
  divider: { position: 'absolute', width: StyleSheet.hairlineWidth, marginLeft: -StyleSheet.hairlineWidth / 2, backgroundColor: colors.border }
});
