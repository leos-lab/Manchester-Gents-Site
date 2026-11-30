import { memo, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { ArrangementView, Host, Rectangle } from '@expo/ui/swift-ui';
import { arrangementViewStyle, frame, onGeometryChange } from '@expo/ui/swift-ui/modifiers';

// An invisible SwiftUI ArrangementView (iOS 27.1+, from @expo/ui) laid over a
// split screen, used only to measure. iOS sizes its two areas around the
// iPhone Duo's reserved regions: when the device is partly folded the fold's
// division region sits between them (40pt on the simulator at 110 degrees),
// and their widths follow the system's split. The React Native panes are then
// placed on those frames (see splitPanes in src/lib/duoLayout.js), so nothing
// sits under the fold. SplitView only uses it when the screen is wider than
// tall: a horizontal-only arrangement shows just its primary view otherwise.
// On older iOS there's no arrangement, the frames overlap and the layout falls
// back to an even split.
// `width` and `height` are the split container's: a Host sizes itself from
// its SwiftUI content, so an absolute-fill style alone leaves it 0pt tall.
export const DuoProbe = memo(function DuoProbe({ width, height, onFrames }) {
  const frames = useRef({});
  const modifiers = useMemo(() => {
    const report = (key) =>
      onGeometryChange((rect) => {
        frames.current = { ...frames.current, [key]: rect };
        onFrames(frames.current);
      });
    // Fill the screen both ways: the arrangement only sees the fold's
    // division region where it overlaps it.
    const fill = frame({ maxWidth: Infinity, maxHeight: Infinity });
    return {
      arrangement: [arrangementViewStyle('split', { axes: 'horizontal' }), fill, report('arrangement')],
      primary: [fill, report('primary')],
      secondary: [fill, report('secondary')]
    };
  }, [onFrames]);

  return (
    <Host
      style={[styles.probe, { width, height }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ArrangementView modifiers={modifiers.arrangement}>
        <ArrangementView.Primary>
          <Rectangle modifiers={modifiers.primary} />
        </ArrangementView.Primary>
        <ArrangementView.Secondary>
          <Rectangle modifiers={modifiers.secondary} />
        </ArrangementView.Secondary>
      </ArrangementView>
    </Host>
  );
});

const styles = StyleSheet.create({
  probe: { position: 'absolute', left: 0, top: 0, opacity: 0 }
});
