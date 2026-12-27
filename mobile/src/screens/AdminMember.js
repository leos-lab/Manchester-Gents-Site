import { useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { api, privateImage } from '../lib/api';
import { useLoader } from '../lib/useLoader';
import { useSelection } from '../lib/duo';
import { firstName, guidelinesAccepted, memberSince } from '../lib/format';
import { dayLabel, lines, nightWhenLine, placeWords } from '../components/admin/overview';
import { SwitchRow } from '../components/admin/AdminUI';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Content } from '../components/Content';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Form';
import { ListGroup, ListRow } from '../components/ListGroup';
import { SheetScrollView } from '../components/SheetScrollView';
import { colors, radius, space, type } from '../theme';

// One member for admins: reference photo, contact details, nights (and adding
// him to one), agreements, chat ban, admin role, and editing his details
// (as on the website's member editor). Pushed as
// app/(tabs)/admin/member/[id].js, or `embedded` beside the Members list when
// the iPhone Duo is unfolded; there `onRemoved` replaces going back.
export function AdminMember({ id, embedded = false, onRemoved }) {
  const router = useRouter();
  const { user: me } = useAuth();
  const [gone, setGone] = useState(false); // removed (here or by another admin)
  const { data, error, refreshing, refresh, reload } = useLoader(() =>
    api.admin.member(id).catch((e) => {
      if (e.status === 404) setGone(true);
      throw e;
    })
  );
  // The member open beside the Members list (iPhone Duo): once he's removed
  // from a pushed page, unfolding mustn't open him there again.
  const [selectedMember, selectMember] = useSelection('members');
  const leave = () => {
    if (selectedMember?.id === id) selectMember(null);
    if (embedded) onRemoved?.();
    else if (router.canGoBack()) router.back();
    else router.replace('/home/admin/members');
  };
  useEffect(() => {
    if (gone) leave();
    // leave() reads the latest props; run it once, when he has gone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  // A photo full size: a full-screen route in the Admin tab (app/(tabs)/admin/photo.js).
  const openPhoto = (params) => router.push({ pathname: '/home/admin/photo', params });

  if (!data) {
    return (
      <View style={[styles.screen, styles.center]}>
        {error ? (
          gone ? (
            <EmptyState symbol="person.2" title="This member has been removed" />
          ) : (
            <EmptyState symbol="exclamationmark.triangle" title="Can’t load this member" message={error}>
              <Button title="Try again" variant="secondary" onPress={refresh} loading={refreshing} />
            </EmptyState>
          )
        ) : null}
      </View>
    );
  }
  const { member, events } = data;

  const startEditing = () =>
    setEditing({
      firstName: member.firstName || '',
      lastName: member.lastName || '',
      preferredName: member.preferredName || '',
      shareFirstName: member.shareFirstName !== false,
      email: member.email || '',
      phoneNumber: member.phoneNumber || ''
    });

  const save = async () => {
    setBusy(true);
    try {
      const fields = {
        firstName: editing.firstName.trim() || undefined,
        lastName: editing.lastName.trim() || undefined,
        preferredName: editing.preferredName.trim(),
        shareFirstName: editing.shareFirstName,
        phoneNumber: editing.phoneNumber.trim()
      };
      if (editing.email.trim() && editing.email.trim() !== member.email) fields.email = editing.email.trim();
      await api.admin.updateMember(member.id, fields);
      setEditing(null);
      await reload();
    } catch (e) {
      Alert.alert('Couldn’t save', e.message);
    } finally {
      setBusy(false);
    }
  };

  const unban = async () => {
    try {
      await api.admin.unbanFromChat(member.id);
      await reload();
    } catch (e) {
      Alert.alert('Couldn’t unban', e.message);
    }
  };

  // A reset link to send by hand (e.g. their email is out of date). After
  // using it they're signed in and asked to check their details.
  const shareResetLink = async () => {
    try {
      const { url, expiresAt } = await api.admin.resetLink(member.id);
      const until = new Date(expiresAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      await Share.share({
        message: `Hi ${member.name.split(' ')[0]}, here’s a link to set a new Manchester Gents password. It works until ${until}: ${url}`
      });
    } catch (e) {
      Alert.alert('Couldn’t make a reset link', e.message);
    }
  };

  const remove = () =>
    Alert.alert(`Remove ${member.name}?`, 'This deletes his account, his places on guest lists and his chats. It can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove member',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.admin.deleteMember(member.id);
            leave();
          } catch (e) {
            Alert.alert('Couldn’t remove', e.message);
          }
        }
      }
    ]);

  // They've said they're under 18: what's happened and what to do, in the
  // website's words (lib/under18.js). Null for everyone else.
  const box = member.under18 || null;
  const unblock = () =>
    Alert.alert(box.unblock.title, box.unblock.body, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: box.unblock.label,
        onPress: async () => {
          setBusy(true);
          try {
            const { notice } = await api.admin.unblockMember(member.id);
            await reload();
            if (notice) Alert.alert('Unblocked', notice);
          } catch (e) {
            Alert.alert('Couldn’t unblock', e.message);
          } finally {
            setBusy(false);
          }
        }
      }
    ]);

  const first = firstName(member.name);
  const isMe = member.id === me?.id;

  // Admins manage nights, members and reports on the website and here.
  // You can't remove yourself (another admin can).
  const setRole = (role) => {
    const making = role === 'ADMIN';
    Alert.alert(
      making ? `Make ${first} an admin?` : `Remove ${first} as an admin?`,
      making
        ? `${first} will be able to manage nights, guest lists, members and reports, on the website and in the app.`
        : `${first} stays a member but loses the admin tools.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: making ? 'Make admin' : 'Remove admin',
          style: making ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await api.admin.setRole(member.id, role);
              await reload();
            } catch (e) {
              Alert.alert(making ? `Couldn’t make ${first} an admin` : `Couldn’t remove ${first} as an admin`, e.message);
            }
          }
        }
      ]
    );
  };

  const set = (key) => (value) => setEditing((f) => ({ ...f, [key]: value }));

  return (
    <>
      {embedded ? null : <Stack.Screen options={{ title: member.name }} />}
      <SheetScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
      >
        <Content style={styles.content}>
          {/* Tap either photo to see it full size (the reference photo uncropped). */}
          <View style={styles.photos}>
            {member.referencePhotoUrl ? (
              <Pressable
                style={styles.photoBlock}
                onPress={() => openPhoto({ src: member.referenceFullUrl, private: '1', label: `${member.name}’s reference photo` })}
                accessibilityRole="imagebutton"
                accessibilityLabel="Reference photo. Open full size"
              >
                <Image source={privateImage(member.referencePhotoUrl)} style={styles.reference} contentFit="cover" />
                <Text style={styles.caption}>Reference photo (team only)</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.photoBlock}
              disabled={!member.avatarUrl}
              onPress={() => openPhoto({ src: member.avatarUrl, private: '0', label: `${member.name}’s profile photo` })}
              accessibilityRole="imagebutton"
              accessibilityLabel={member.avatarUrl ? 'Profile photo. Open full size' : 'No profile photo'}
            >
              <Avatar name={member.name} uri={member.avatarUrl} size={96} ring={member.isAdmin} />
              <Text style={styles.caption}>{member.avatarUrl ? 'Profile photo' : 'No profile photo'}</Text>
            </Pressable>
          </View>

          {member.photoLockedAt ? (
            <Text style={styles.caption}>
              The profile photo was locked on {dayLabel(member.photoLockedAt)}, because someone in it may be under 18. A reference photo from before then may be the same picture, so it isn’t shown here.
            </Text>
          ) : null}

          <View style={styles.header}>
            <Text style={styles.name}>{member.name}</Text>
            <View style={styles.chips}>
              {box ? <Chip label="Blocked" tone="danger" /> : null}
              {member.isAdmin ? <Chip label="Admin" tone="gold" /> : null}
              {member.isPlaceholder ? <Chip label="Not signed up yet" /> : <Chip label={`Joined in ${memberSince(member.memberSince)}`} />}
            </View>
            {member.bio ? <Text style={styles.bio}>{member.bio}</Text> : null}
          </View>

          {box ? (
            <View style={styles.box}>
              <Text style={styles.boxTitle} accessibilityRole="header">
                {box.title}
              </Text>
              <Text style={styles.boxText}>{box.lead}</Text>
              <View style={styles.points}>
                {box.points.map((point) => (
                  <View key={point} style={styles.point}>
                    <Text style={styles.boxText} accessible={false}>
                      •
                    </Text>
                    <Text style={[styles.boxText, styles.flex]}>{point}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.boxText}>
                {box.mistake} {box.remove}
              </Text>
              <Button title={box.unblock.label} variant="secondary" onPress={unblock} loading={busy} />
            </View>
          ) : null}

          {editing ? (
            <View style={styles.form}>
              <View style={styles.row}>
                <Field style={styles.flex} label="First name" value={editing.firstName} onChangeText={set('firstName')} />
                <Field style={styles.flex} label="Last name" value={editing.lastName} onChangeText={set('lastName')} />
              </View>
              <Field label="Preferred name" value={editing.preferredName} onChangeText={set('preferredName')} />
              <View style={styles.switchGroup}>
                {/* The same words as the website's member form (L3). */}
                <SwitchRow
                  title={editing.firstName.trim() ? `Show ${editing.firstName.trim()}’s full name to members` : 'Show his full name to members'}
                  description={`Off: members see only ${
                    editing.preferredName.trim()
                      ? editing.preferredName.trim()
                      : member.instagramHandle && !member.instagramHandle.startsWith('noinsta_')
                        ? `@${member.instagramHandle}`
                        : 'the name he goes by'
                  }.`}
                  value={editing.shareFirstName}
                  onValueChange={set('shareFirstName')}
                />
              </View>
              {!member.isPlaceholder ? (
                <Field label="Email" value={editing.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
              ) : null}
              <Field label="Phone" value={editing.phoneNumber} onChangeText={set('phoneNumber')} keyboardType="phone-pad" />
              <View style={styles.row}>
                <Button title="Cancel" variant="secondary" style={styles.flex} onPress={() => setEditing(null)} />
                <Button title="Save" style={styles.flex} onPress={save} loading={busy} />
              </View>
            </View>
          ) : (
            <ListGroup title="Contact">
              {member.instagramHandle ? (
                <ListRow
                  symbol="camera"
                  title={`@${member.instagramHandle}`}
                  onPress={() => Linking.openURL(`https://instagram.com/${encodeURIComponent(member.instagramHandle)}`)}
                />
              ) : null}
              {member.email ? <ListRow symbol="envelope" title={member.email} onPress={() => Linking.openURL(`mailto:${member.email}`)} /> : null}
              {member.phoneNumber ? (
                <ListRow symbol="phone" title={member.phoneNumber} onPress={() => Linking.openURL(`tel:${member.phoneNumber.replace(/\s/g, '')}`)} />
              ) : null}
              {member.preferredContactMethod ? <ListRow symbol="text.bubble" title={member.preferredContactMethod} /> : null}
              <ListRow symbol="pencil" title="Edit details" onPress={startEditing} />
              {!member.isPlaceholder ? (
                <ListRow symbol="key" title="Send a password reset link" subtitle="Valid for 3 days. Share it by message." onPress={shareResetLink} />
              ) : null}
            </ListGroup>
          )}

          <ListGroup title={events.length === 1 ? 'One night' : events.length ? `${events.length} nights` : 'Nights'}>
            {box ? null : (
              <ListRow
                symbol="plus.circle"
                title={`Add ${first} to a night`}
                onPress={() =>
                  router.push({
                    pathname: '/home/admin/add-to-event',
                    params: { userId: member.id, name: member.name, joined: events.map((e) => e.id).join(',') }
                  })
                }
              />
            )}
            {events.length ? (
              events.map((e) => (
                <ListRow
                  key={e.id}
                  title={e.title}
                  subtitle={lines(nightWhenLine(e), placeWords(e), e.specialRequests ? `Note: ${e.specialRequests}` : null)}
                  onPress={() => router.push(`/home/admin/event/${e.id}`)}
                />
              ))
            ) : (
              <ListRow title="No nights yet" />
            )}
          </ListGroup>

          {!member.isPlaceholder ? (
            <ListGroup title="Agreements">
              <ListRow
                symbol={member.photoNoticeAgreedAt ? 'checkmark.circle' : 'camera'}
                title="Photography notice"
                subtitle={
                  member.photoNoticeAgreedAt
                    ? `Accepted ${new Date(member.photoNoticeAgreedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
                    : 'Not accepted yet'
                }
              />
              <ListRow
                symbol={member.termsAgreed === false ? 'exclamationmark.triangle' : 'checkmark.circle'}
                title="Community guidelines"
                subtitle={guidelinesAccepted(member)}
              />
            </ListGroup>
          ) : null}

          <ListGroup
            title="Chat"
            footer={member.chatBanned ? 'Banned members can read their chats but can’t post. Bans are made from chat reports.' : undefined}
          >
            {member.chatBanned ? (
              <ListRow symbol="checkmark.bubble" title="Let them post again" onPress={unban} />
            ) : (
              <ListRow symbol="bubble.left.and.bubble.right" title="Can post in chats" chevron={false} />
            )}
          </ListGroup>

          {!member.isPlaceholder && !(member.isAdmin && isMe) ? (
            <ListGroup title="Admin" footer={member.isAdmin ? undefined : 'Admins manage nights, guest lists, members and reports.'}>
              {member.isAdmin ? (
                <ListRow symbol="lock.shield" title={`Remove ${first} as an admin`} destructive chevron={false} onPress={() => setRole('MEMBER')} />
              ) : (
                <ListRow symbol="lock.shield" title={`Make ${first} an admin`} chevron={false} onPress={() => setRole('ADMIN')} />
              )}
            </ListGroup>
          ) : null}

          {!member.isAdmin ? (
            <ListGroup>
              <ListRow title={`Remove ${first} from Manchester Gents`} destructive chevron={false} onPress={remove} />
            </ListGroup>
          ) : null}
        </Content>
      </SheetScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { justifyContent: 'center' },
  content: { padding: space.lg, gap: space.xl, paddingBottom: space.tabBarClearance },
  photos: { flexDirection: 'row', justifyContent: 'center', gap: space.xl },
  photoBlock: { alignItems: 'center', gap: space.sm },
  reference: { width: 96, height: 96, borderRadius: radius.md },
  caption: { ...type.caption, color: colors.textFaint },
  header: { alignItems: 'center', gap: space.sm },
  name: { ...type.title1, color: colors.text, fontWeight: '600', textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  bio: { ...type.subhead, color: colors.text, textAlign: 'center' },
  box: { gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg },
  boxTitle: { ...type.headline, color: colors.text },
  boxText: { ...type.callout, color: colors.text },
  points: { gap: space.xs },
  point: { flexDirection: 'row', gap: space.md, paddingLeft: space.xs },
  form: { gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  switchGroup: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' }
});
