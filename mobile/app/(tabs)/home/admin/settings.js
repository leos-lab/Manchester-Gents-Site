import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { useRouter } from 'expo-router';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { Content } from '../../../../src/components/Content';
import { SwitchRow } from '../../../../src/components/admin/AdminUI';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { colors, space } from '../../../../src/theme';

// Site-wide settings, as on the website's admin Settings page.
export default function AdminSettings() {
  const router = useRouter();
  const { data, refreshing, refresh, reload } = useLoader(() => api.admin.settings());

  const [redraw, setRedraw] = useState(0);
  const change = async (fn) => {
    try {
      await fn();
      await reload();
    } catch (e) {
      setRedraw((n) => n + 1);
      Alert.alert('Couldn’t save', e.message);
    }
  };

  // Both switches change things for everyone, so each asks first (M9). A
  // cancelled switch is redrawn from the saved value (the key changes).
  const confirmSwitch = (title, message, action, run) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => setRedraw((n) => n + 1) },
      { text: action, onPress: () => change(run) }
    ]);

  const setPhotoNotice = (on) =>
    confirmSwitch(
      on ? 'Ask members to accept the photography notice?' : 'Stop asking members to accept the photography notice?',
      on
        ? 'Members who haven’t accepted the current notice will be asked to before they can say they’re coming, on the website and in the app.'
        : 'Members can say they’re coming without accepting the photography notice.',
      on ? 'Ask them' : 'Stop asking',
      () => api.admin.setPhotoNotice(on)
    );

  // The website shows the page while it's on and its switch-off time hasn't
  // passed (`active`, from the server; worked out here if it's missing).
  const soon = data?.comingSoon;
  const soonExpired = Boolean(soon?.disableAt) && Date.now() >= new Date(soon.disableAt).getTime();
  const soonActive = soon ? (typeof soon.active === 'boolean' ? soon.active : Boolean(soon.enabled) && !soonExpired) : false;

  const setComingSoon = (on) =>
    confirmSwitch(
      on ? 'Show the coming-soon page?' : 'Hide the coming-soon page?',
      on
        ? 'Visitors to the website will see the coming-soon page instead of the site. Admins still see the full site.'
        : 'Visitors to the website will see the full site again.',
      on ? 'Show it' : 'Hide it',
      // Switched on again after it switched itself off: no switch-off time,
      // or it would be off again straight away.
      () => api.admin.setComingSoon(on, on && soonExpired ? null : data.comingSoon.disableAt)
    );

  const signEveryoneOut = () =>
    Alert.alert(
      'Sign everyone out?',
      'Every member is signed out of the website and the app, including you. Use this if an account may have been compromised.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign everyone out', style: 'destructive', onPress: () => change(() => api.admin.signEveryoneOut()) }
      ]
    );

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      <Content style={styles.content} align="leading">
        {data ? (
          <>
            <ListGroup
              title="Photography notice"
              footer="When on, members accept the photography notice before they can say they’re coming, on the website and in the app."
            >
              <SwitchRow key={`notice-${redraw}`} title="Ask members to accept it" value={data.photoNotice.enabled} onValueChange={setPhotoNotice} />
            </ListGroup>
            <ListGroup
              title="Coming-soon page"
              footer={
                data.comingSoon.disableAt && !soonExpired
                  ? `Switches off automatically on ${new Date(data.comingSoon.disableAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`
                  : data.comingSoon.disableAt && data.comingSoon.enabled
                    ? `Switched itself off on ${new Date(data.comingSoon.disableAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Visitors see the full site.`
                    : 'Shows the coming-soon page to visitors of the website. Admins still see the full site.'
              }
            >
              <SwitchRow key={`soon-${redraw}`} title="Show the coming-soon page" value={soonActive} onValueChange={setComingSoon} />
            </ListGroup>
          </>
        ) : null}
        <ListGroup title="App access">
          <ListRow title="Requests to test the app" subtitle="Approve or decline gents who asked for the app." onPress={() => router.push('/home/admin/beta')} />
        </ListGroup>
        <ListGroup title="Sign-ins" footer="Signs every member out of the website and the app, you included. Use it if an account may have been taken over.">
          <ListRow title="Sign everyone out" destructive chevron={false} onPress={signEveryoneOut} />
        </ListGroup>
      </Content>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.xl, paddingBottom: space.tabBarClearance }
});
