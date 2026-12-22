import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Host, Switch } from '@expo/ui';
import { colors, radius, space, type } from '../theme';
import { useKeyboardDone } from './KeyboardDone';
import { TextInput } from './TextInput';

// Labelled text field used by the join, profile and admin forms. The label
// stays above the field while typing; `error` replaces the hint in red.
//
// `autoFocus` focuses the field once it's on screen, not as it mounts: a
// field focused before its keyboard Done bar existed came up without the bar,
// and the phone pad then had no way to close (N2).
// Android starts a password with a capital unless it's told not to.
// `ref` is the text field; `boxRef` the whole of it, label and all (to scroll to).
export function Field({ label, hint, error, style, inputStyle, autoFocus, ref, boxRef, ...input }) {
  const keyboard = useKeyboardDone();
  const own = useRef(null);
  const setRef = (node) => {
    own.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(() => own.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [autoFocus]);
  return (
    <View ref={boxRef} style={[styles.field, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        ref={setRef}
        style={[styles.input, input.multiline && styles.multiline, error && styles.inputError, inputStyle]}
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={label}
        {...(input.secureTextEntry && { autoCapitalize: 'none' })}
        {...keyboard.inputProps}
        {...input}
      />
      {keyboard.bar}
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// A switch with a title and optional explanation; the whole row is tappable.
export function ToggleRow({ title, description, value, onValueChange, disabled }) {
  return (
    <Pressable
      style={styles.toggle}
      onPress={() => !disabled && onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={title}
      accessibilityHint={description}
    >
      <View style={styles.toggleText}>
        <Text style={styles.toggleTitle}>{title}</Text>
        {description ? <Text style={styles.toggleDescription}>{description}</Text> : null}
      </View>
      {/* @expo/ui's native switch (SwiftUI on iOS, Compose on Android), in gold. */}
      <Host matchContents ignoreSafeArea="all" colorScheme="dark" seedColor={colors.gold}>
        <Switch value={Boolean(value)} onValueChange={onValueChange} disabled={disabled} />
      </Host>
    </Pressable>
  );
}

export function SectionTitle({ children }) {
  return <Text style={styles.section}>{children}</Text>;
}

const styles = StyleSheet.create({
  field: { gap: space.xs + space.xxs },
  label: { ...type.subhead, color: colors.textMuted, fontWeight: '600' },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.text,
    fontSize: type.callout.fontSize,
    paddingHorizontal: space.lg,
    paddingVertical: 13
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: 13 },
  inputError: { borderColor: colors.danger },
  error: { ...type.footnote, color: colors.danger },
  hint: { ...type.footnote, color: colors.textFaint },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: space.lg
  },
  toggleText: { flex: 1, gap: space.xs },
  toggleTitle: { ...type.callout, color: colors.text, fontWeight: '600' },
  toggleDescription: { ...type.subhead, lineHeight: 20, color: colors.textMuted },
  section: { ...type.subhead, color: colors.gold, fontWeight: '700', marginTop: space.md }
});
