import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { api } from '../lib/api';
import { changeEmailProblems } from '../lib/emailCheck';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';
import { Field } from './Form';
import { space } from '../theme';

// A new email address, with the member's password (POST /api/email/change):
// on "Check your email" and from Profile. The new address has to be confirmed,
// so saving always ends on "Check your email" (the app's guards move there).
// onDone(email, sent): sent is false if the link couldn't be emailed.
export function ChangeEmailForm({ onDone, onCancel }) {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // A field's red error clears as soon as that field is right.
  const set = (key) => (value) => {
    const next = { ...form, [key]: value };
    setForm(next);
    if (errors[key] && !changeEmailProblems({ ...next, current: user?.email })[key]) setErrors({ ...errors, [key]: undefined });
  };

  const save = async () => {
    if (busy) return;
    const problems = changeEmailProblems({ ...form, current: user?.email });
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const reply = await api.changeEmail(form.email.trim(), form.password);
      const { email } = reply;
      const sent = reply.sent !== false;
      onDone?.(email, sent);
      await updateUser({ ...user, email, emailVerified: false, emailLinkSent: sent });
    } catch (e) {
      setBusy(false);
      if (e.status === 403) setErrors({ password: e.message });
      else if (e.status === 400 || e.status === 409) setErrors({ email: e.message });
      else Alert.alert('Couldn’t change your email address', e.message);
    }
  };

  return (
    <View style={styles.form}>
      <Field
        label="New email address"
        hint="We’ll send a link to it for you to confirm."
        value={form.email}
        onChangeText={set('email')}
        maxLength={254}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        error={errors.email}
      />
      <Field
        label="Your password"
        value={form.password}
        onChangeText={set('password')}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={save}
        error={errors.password}
      />
      <Button title="Change email address" onPress={save} loading={busy} />
      {onCancel ? <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.lg }
});
