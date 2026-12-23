import { useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { dayLabel, lines } from '../../../../src/components/admin/overview';
import { TestSiteNote } from '../../../../src/components/admin/testSite';
import { TextAction } from '../../../../src/components/admin/AdminUI';
import { Button } from '../../../../src/components/Button';
import { Chip } from '../../../../src/components/Chip';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { colors, radius, space, type } from '../../../../src/theme';

const PHONE = { IOS: 'iPhone', ANDROID: 'Android' };

// App access: requests to test the app, from the website's Get the app pages.
// Approving lets the member into the dev/UAT site and app, and emails the
// install steps for their phone.
export default function AdminBeta() {
  const router = useRouter();
  const { data, refreshing, refresh, reload } = useLoader(() => api.admin.betaRequests());
  const [busy, setBusy] = useState(null);

  const act = (item, action) => {
    const approve = action === 'approve';
    Alert.alert(
      approve ? `Approve @${item.instagramHandle}?` : `Decline @${item.instagramHandle}?`,
      approve
        ? `We’ll email ${item.email} how to install the ${PHONE[item.platform]} app.${
            item.platform === 'ANDROID' ? ' Add this email to the Play Console testers list too.' : ''
          }`
        : 'They won’t be emailed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: approve ? 'Approve' : 'Decline',
          style: approve ? 'default' : 'destructive',
          onPress: async () => {
            setBusy(item.id);
            try {
              const result = await api.admin.actOnBetaRequest(item.id, action);
              await reload();
              // Approved, but their address refused the email.
              if (result?.notice) Alert.alert('Email not sent', result.notice);
            } catch (e) {
              Alert.alert('Couldn’t update the request', e.message);
            } finally {
              setBusy(null);
            }
          }
        }
      ]
    );
  };

  const resend = (item) =>
    Alert.alert(`Send the install email to @${item.instagramHandle} again?`, `To ${item.email}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send again',
        onPress: async () => {
          setBusy(item.id);
          try {
            const result = await api.admin.actOnBetaRequest(item.id, 'approve');
            await reload();
            if (result?.notice) Alert.alert('Email not sent', result.notice);
          } catch (e) {
            Alert.alert('Couldn’t send it again', e.message);
          } finally {
            setBusy(null);
          }
        }
      }
    ]);

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      <Content style={styles.content} align={data && !data.pending.length && !data.decided.length ? 'center' : 'leading'}>
        {data && !data.pending.length ? <EmptyState symbol="checkmark.seal" title="All caught up" message="No one is waiting for the app." /> : null}
        {data?.pending.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.handle}>@{item.instagramHandle}</Text>
              <Chip label={PHONE[item.platform]} tone="gold" />
            </View>
            <Pressable onPress={() => Linking.openURL(`mailto:${item.email}`)} accessibilityRole="link">
              <Text style={styles.email}>{item.email}</Text>
            </Pressable>
            {item.user ? (
              <Pressable onPress={() => router.push(`/home/admin/member/${item.user.id}`)} accessibilityRole="link">
                <Text style={styles.account}>
                  {item.user.instagramHandle !== item.instagramHandle ? `See his details (signed up as @${item.user.instagramHandle})` : 'See his details'}
                </Text>
              </Pressable>
            ) : null}
            {item.message ? <Text style={styles.message}>“{item.message}”</Text> : null}
            <Text style={styles.when}>Asked on {dayLabel(item.createdAt)}</Text>
            <TestSiteNote recipients={[item.user || item]} />
            <View style={styles.actions}>
              <Button title="Decline" variant="secondary" style={styles.flex} disabled={busy === item.id} onPress={() => act(item, 'decline')} />
              <Button title="Approve" style={styles.flex} loading={busy === item.id} onPress={() => act(item, 'approve')} />
            </View>
          </View>
        ))}

        {data?.decided.length ? (
          <ListGroup title="Decided">
            {data.decided.map((item) => (
              <ListRow
                key={item.id}
                title={`@${item.instagramHandle}`}
                subtitle={lines(
                  `${item.status === 'APPROVED' ? 'Approved' : 'Declined'} on ${dayLabel(item.decidedAt)}, for ${PHONE[item.platform]}.`,
                  item.email
                )}
                // Not a link: the row only says what happened. Resending is
                // its own small button, and still asks first (M15).
                chevron={false}
                right={
                  item.status === 'APPROVED' ? (
                    busy === item.id ? (
                      <ActivityIndicator color={colors.gold} />
                    ) : (
                      <TextAction title="Send again" onPress={() => resend(item)} />
                    )
                  ) : undefined
                }
              />
            ))}
          </ListGroup>
        ) : null}
      </Content>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.tabBarClearance },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  handle: { ...type.headline, color: colors.gold, fontWeight: '700', flexShrink: 1 },
  email: { ...type.subhead, color: colors.text, textDecorationLine: 'underline' },
  account: { ...type.subhead, color: colors.gold },
  message: { ...type.callout, color: colors.text, fontStyle: 'italic' },
  when: { ...type.footnote, color: colors.textFaint },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
  flex: { flex: 1 }
});
