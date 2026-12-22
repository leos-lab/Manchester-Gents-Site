import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Icon } from './Icon';
import { colors, space, type } from '../theme';

// A screen's buttons at the top right, in the one style every header action
// uses (N1): on iOS native toolbar buttons, `prominent` with the navy header
// tint like the bell (NotificationBell.js), so their Liquid Glass is filled
// navy with a light label instead of going light grey over a navy screen.
// Android draws them as plain header buttons.
//   actions  [{ key, label, icon?, onPress, disabled?, hidden?, busy? }]
//            `label` is the words (and what VoiceOver reads); with `icon`
//            (an SF Symbol) iOS shows the symbol and keeps the label for
//            the folded iPhone Duo's overflow menu.
export function HeaderActions({ actions }) {
  const shown = (actions || []).filter(Boolean);
  if (process.env.EXPO_OS === 'ios') {
    return (
      <Stack.Toolbar placement="right">
        {shown.map((a) => (
          <Stack.Toolbar.Button
            key={a.key}
            icon={a.icon}
            onPress={a.onPress}
            disabled={a.disabled || a.busy}
            hidden={a.hidden}
            variant="prominent"
            tintColor={colors.headerTint}
            accessibilityLabel={a.label}
          >
            {a.label}
          </Stack.Toolbar.Button>
        ))}
      </Stack.Toolbar>
    );
  }
  const visible = shown.filter((a) => !a.hidden);
  return (
    <Stack.Screen
      options={{
        headerRight: visible.length
          ? () => (
              <View style={styles.row}>
                {visible.map((a) => (
                  <Pressable
                    key={a.key}
                    onPress={a.onPress}
                    disabled={a.disabled || a.busy}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={a.label}
                  >
                    {a.busy ? (
                      <ActivityIndicator color={colors.gold} />
                    ) : a.icon ? (
                      <Icon name={a.icon} size={22} color={colors.gold} />
                    ) : (
                      <Text style={[styles.label, a.disabled && styles.disabled]}>{a.label}</Text>
                    )}
                  </Pressable>
                ))}
              </View>
            )
          : undefined
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lgx },
  label: { ...type.body, color: colors.gold },
  disabled: { opacity: 0.4 }
});
