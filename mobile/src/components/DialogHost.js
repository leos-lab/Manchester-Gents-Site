import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { setAlertHost } from '../lib/alert';
import { colors, motion, ripple, space, type } from '../theme';

const EASE_OUT = Easing.bezier(...motion.easeOut);

// Android's alerts (src/lib/alert.js): a navy card with gold, sentence-case
// buttons. Alerts asked for while one is showing wait their turn. Mounted
// once, in app/_layout.js; iOS uses the system alert.
export function DialogHost() {
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    setAlertHost((dialog) => setQueue((q) => [...q, dialog]));
    return () => setAlertHost(null);
  }, []);
  const dialog = queue[0];

  // A small settle as each dialog arrives (none with Reduce Motion on).
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!dialog) return;
    scale.set(0.94);
    scale.set(withTiming(1, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [dialog, scale]);
  const settle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  // Each is answered once: a second tap lands while it's still fading, and
  // would act again and take the next one in the queue with it.
  const answered = useRef(null);
  const next = () => {
    if (answered.current === dialog) return false;
    answered.current = dialog;
    setQueue((q) => q.slice(1));
    return true;
  };
  const press = (button) => {
    if (!next()) return;
    // After this dialog has gone, so one the button opens isn't lost with it.
    if (button?.onPress) setTimeout(() => button.onPress(), 0);
  };
  // Back, or a tap outside: the Cancel button if there is one, the only
  // button if there's one; otherwise only when the alert said it may be
  // dismissed (as Android's own alert does).
  const dismiss = () => {
    if (!dialog) return;
    const cancel = dialog.buttons.find((b) => b.style === 'cancel') || (dialog.buttons.length === 1 ? dialog.buttons[0] : null);
    if (cancel) return press(cancel);
    if (dialog.options.cancelable && next()) dialog.options.onDismiss?.();
  };

  const buttons = dialog ? orderButtons(dialog.buttons) : [];
  // Side by side when they fit; one above another when there are three or
  // more, or a long one.
  const stacked = buttons.length > 2 || buttons.some((b) => String(b.text || '').length > 14);

  return (
    <Modal visible={Boolean(dialog)} transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessible={false} />
        {dialog ? (
          <Animated.View style={[styles.card, settle]} accessibilityViewIsModal accessibilityLiveRegion="polite">
            {dialog.title ? (
              <Text style={styles.title} accessibilityRole="header">
                {dialog.title}
              </Text>
            ) : null}
            {dialog.message ? <Text style={[styles.message, !dialog.title && styles.messageAlone]}>{dialog.message}</Text> : null}
            <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
              {buttons.map((b, i) => (
                <Pressable key={`${i}-${b.text}`} onPress={() => press(b)} android_ripple={ripple} style={styles.button} accessibilityRole="button">
                  <Text style={[styles.buttonText, b.style === 'destructive' && styles.destructive, b.style === 'cancel' && styles.cancel]}>
                    {b.text || 'OK'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

// Cancel first when side by side (on the left, as Android and iOS both put
// it), last when stacked; the rest keep their order.
function orderButtons(buttons) {
  const cancel = buttons.filter((b) => b.style === 'cancel');
  const rest = buttons.filter((b) => b.style !== 'cancel');
  return buttons.length > 2 ? [...rest, ...cancel] : [...cancel, ...rest];
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)', justifyContent: 'center', alignItems: 'center', padding: space.xl },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.steel,
    borderRadius: 28,
    borderCurve: 'continuous',
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    boxShadow: `inset 0 0 0 1px ${colors.goldEdge}`
  },
  title: { ...type.title2, fontSize: 20, lineHeight: 26, color: colors.text },
  message: { ...type.callout, color: colors.textSoft, marginTop: space.sm },
  messageAlone: { marginTop: 0, color: colors.text },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.xs, marginTop: space.lg, marginRight: -space.sm },
  buttonsStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-end', gap: 0 },
  button: { minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: 999, overflow: 'hidden' },
  buttonText: { ...type.subhead, fontWeight: '600', color: colors.gold },
  destructive: { color: colors.danger },
  cancel: { fontWeight: '500' }
});
