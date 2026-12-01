import { Pressable, StyleSheet, Text } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { colors, type } from '../theme';

// A Cancel button at the top left of a sheet (New message, Edit profile,
// Delete account…), so it can be closed without knowing to drag it down.
// `onPress` replaces closing (e.g. to ask about unsaved changes). `done`
// adds the sheet's main action at the top right: { label, onPress, disabled }.
export function SheetCancel({ onPress, label = 'Cancel', done }) {
  const router = useRouter();
  const close = onPress || (() => router.back());
  if (process.env.EXPO_OS === 'ios') {
    return (
      <>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={close} tintColor={colors.gold}>
            {label}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        {done ? (
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button onPress={done.onPress} disabled={done.disabled} variant="done" tintColor={colors.gold}>
              {done.label}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        ) : null}
      </>
    );
  }
  return (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <Pressable onPress={close} hitSlop={12} accessibilityRole="button">
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        ),
        headerRight: done
          ? () => (
              <Pressable onPress={done.onPress} disabled={done.disabled} hitSlop={12} accessibilityRole="button">
                <Text style={[styles.label, styles.done, done.disabled && styles.disabled]}>{done.label}</Text>
              </Pressable>
            )
          : undefined
      }}
    />
  );
}

const styles = StyleSheet.create({
  label: { ...type.body, color: colors.gold },
  done: { fontWeight: '600' },
  disabled: { opacity: 0.4 }
});
