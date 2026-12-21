import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setActionSheetHost } from '../lib/actionSheet';
import { Icon } from './Icon';
import { colors, ripple, space, type } from '../theme';

// Android's action sheet (src/lib/actionSheet.js): a rounded sheet from the
// bottom with a grab handle, every choice (with its icon, if it has one) and
// Cancel. Drag it down, tap outside or press Back to close it. An Android
// alert shows at most three buttons, so a message's Report and Block could
// go missing. Mounted once, in app/_layout.js; iOS uses the system sheet.
export function ActionSheetHost() {
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState(null);
  const drag = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    setActionSheetHost((next) => {
      drag.setValue(0);
      setSheet(next);
    });
    return () => setActionSheetHost(null);
  }, [drag]);
  const close = () => setSheet(null);
  // Closes the sheet, then runs fn: after the sheet has gone, so an alert or
  // a new screen it opens isn't dismissed with it.
  const dismiss = (fn) => {
    setSheet(null);
    setTimeout(() => fn?.(), 0);
  };
  const choose = (item) => dismiss(item.onPress);

  // Pull down to close: far enough, or flicked, and it goes; otherwise it
  // springs back. Upwards it doesn't move.
  const pan = useRef(
    PanResponder.create({
      // Claimed before the rows can (a tap still reaches them), so a drag
      // that starts on an action moves the sheet too.
      onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.9) setSheet(null);
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start()
    })
  ).current;

  const items = sheet?.items || [];
  const icons = items.some((item) => item.icon);
  return (
    <Modal visible={Boolean(sheet)} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" accessibilityRole="button" />
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.sheet,
          { paddingBottom: insets.bottom + space.sm, paddingLeft: insets.left, paddingRight: insets.right, transform: [{ translateY: drag }] }
        ]}
      >
        <View style={styles.handle} />
        {/* Above the title: e.g. a message's reaction bar (showActions' header). */}
        {sheet?.header ? <View style={styles.header}>{typeof sheet.header === 'function' ? sheet.header(dismiss) : sheet.header}</View> : null}
        {sheet?.title || sheet?.message ? (
          <View style={styles.head}>
            {sheet.title ? (
              <Text style={styles.title} accessibilityRole="header">
                {sheet.title}
              </Text>
            ) : null}
            {sheet.message ? <Text style={styles.message}>{sheet.message}</Text> : null}
          </View>
        ) : null}
        <ScrollView bounces={false} style={styles.list}>
          {items.map((item, i) => (
            <Pressable
              key={item.key || `${i}-${item.label}`}
              onPress={() => choose(item)}
              android_ripple={ripple}
              style={styles.row}
              accessibilityRole="button"
            >
              {icons ? (
                <View style={styles.icon}>{item.icon ? <Icon name={item.icon} size={22} color={item.destructive ? colors.danger : colors.gold} /> : null}</View>
              ) : null}
              <Text style={[styles.label, item.destructive && styles.destructive]}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable onPress={close} android_ripple={ripple} style={[styles.row, styles.cancel]} accessibilityRole="button">
          <Text style={[styles.label, styles.cancelLabel]}>Cancel</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  sheet: {
    backgroundColor: colors.steel,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderCurve: 'continuous',
    maxHeight: '80%',
    overflow: 'hidden'
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(247, 244, 237, 0.4)',
    marginTop: space.sm,
    marginBottom: space.xs
  },
  header: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs },
  head: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md, gap: space.xs },
  title: { ...type.headline, color: colors.text },
  message: { ...type.subhead, color: colors.textSoft },
  list: { flexGrow: 0 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl },
  icon: { width: 24, alignItems: 'center' },
  label: { ...type.body, color: colors.text, flexShrink: 1 },
  destructive: { color: colors.danger },
  cancel: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, marginTop: space.xs },
  cancelLabel: { color: colors.gold, fontWeight: '600' }
});
