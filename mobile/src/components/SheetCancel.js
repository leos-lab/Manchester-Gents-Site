import { Pressable, StyleSheet, Text } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { colors, space, type } from '../theme';

// Closes a sheet. A link can start the app on one, with nothing under it to go
// back to.
export function useCloseSheet() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace('/'));
}

// A Cancel button at the top left of a sheet (New message, Edit profile,
// Delete account…), so it can be closed without knowing to drag it down.
// `onPress` replaces closing (e.g. to ask about unsaved changes). `done`
// adds the sheet's main action at the top right: { label, onPress, disabled }.
// On iOS both are `prominent` toolbar buttons with the navy header tint, as
// the bell is (NotificationBell.js): the glass is filled navy with a light
// label, instead of the default glass, which went light grey over navy and
// left gold text at about 1.5:1.
export function SheetCancel({ onPress, label = 'Cancel', done }) {
  const leave = useCloseSheet();
  const close = onPress || leave;
  if (process.env.EXPO_OS === 'ios') {
    return (
      <>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={close} variant="prominent" tintColor={colors.headerTint}>
            {label}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        {done ? (
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button onPress={done.onPress} disabled={done.disabled} variant="prominent" tintColor={colors.headerTint}>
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
            <Text style={[styles.label, styles.start]}>{label}</Text>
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
  // The header puts its title straight after this.
  start: { marginRight: space.lg },
  done: { fontWeight: '600' },
  disabled: { opacity: 0.4 }
});
