import Constants from 'expo-constants';
import { StyleSheet, Text } from 'react-native';
import { API_URL } from '../../config';
import { colors, type } from '../../theme';
import { onlyTestMembers } from './testMembers';

// Dev and UAT builds talk to sites that hold the real member table and send
// real notifications and emails, so the admin send buttons say so.
const extra = Constants.expoConfig?.extra ?? {};
const PROD_HOST = /^https:\/\/(www\.)?manchestergents\.com$/i;

export const IS_TEST_SITE = (extra.variant && extra.variant !== 'production') || !PROD_HOST.test(API_URL);

// Shown above every admin send button on a test build, unless everyone it
// goes to is a test member (`recipients`: guests, members or requests as the
// admin APIs send them; src/components/admin/testMembers.js).
export function TestSiteNote({ style, recipients }) {
  if (!IS_TEST_SITE || onlyTestMembers(recipients)) return null;
  return (
    <Text style={[styles.note, style]} accessibilityRole="alert">
      Test site: this will notify real members.
    </Text>
  );
}

const styles = StyleSheet.create({
  note: { ...type.subhead, color: colors.danger, fontWeight: '600' }
});
