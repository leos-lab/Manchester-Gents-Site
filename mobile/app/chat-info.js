import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../src/lib/api';
import { pickImage } from '../src/lib/pickImage';
import { useGutter } from '../src/lib/layout';
import { useAuth } from '../src/context/AuthContext';
import { useChat } from '../src/context/ChatContext';
import { Avatar } from '../src/components/Avatar';
import { Button } from '../src/components/Button';
import { Chip } from '../src/components/Chip';
import { Field } from '../src/components/Form';
import { ClubMark } from '../src/components/ClubMark';
import { Icon } from '../src/components/Icon';
import { ListGroup, ListRow } from '../src/components/ListGroup';
import { showActions } from '../src/lib/actionSheet';
import { roomTitle } from '../src/lib/chatNames';
import { withUpdate } from '../src/lib/chatDetails';
import { dropAvatar } from '../src/lib/chatMerge';
import { reportHref } from '../src/lib/report';
import { colors, DISPLAY_MAX_SCALE, space, type, radius } from '../src/theme';
import { plainError } from '../src/lib/plainError';

const choose = (title, actions) =>
  showActions({ title, items: actions.map((a) => ({ label: a.label, icon: a.icon, destructive: a.destructive, onPress: a.run })) });

// A chat's details and who's in it (groups, the community chat, event chats).
// Group admins change the picture and name, make others admins and remove
// people; site admins manage the community and event chats' pictures.
export default function ChatInfo() {
  const { roomId } = useLocalSearchParams();
  const router = useRouter();
  const gutter = useGutter(space.lg);
  const { user } = useAuth();
  const { client, refreshRooms } = useChat();
  const [room, setRoom] = useState(null);
  const [members, setMembers] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    if (!client) return;
    try {
      // Only its details: it isn't kept open, or the chat underneath would be
      // taken as in sight, and its pushes held back.
      const joined = await client.peek({ roomId });
      setRoom(joined);
      setName(joined.title || '');
      setMembers((await client.request('group_members', { roomId })).members);
    } catch (e) {
      Alert.alert('Couldn’t load this chat', plainError(e));
    }
  }, [client, roomId]);

  useEffect(() => {
    load();
  }, [load]);

  // The picture changed, or a member's was taken down, while this is open.
  useEffect(() => {
    if (!client) return undefined;
    const stops = [
      client.on('room_updated', (update) => setRoom((r) => withUpdate(r, update))),
      client.on('avatar_gone', ({ userId }) => setMembers((list) => dropAvatar(list, userId)))
    ];
    return () => stops.forEach((stop) => stop());
  }, [client]);

  const act = async (label, fn) => {
    setBusy(label);
    try {
      await fn();
      await load();
      refreshRooms();
    } catch (e) {
      Alert.alert('Something went wrong', plainError(e));
    } finally {
      setBusy(null);
    }
  };

  if (!room) return <View style={styles.screen} />;
  const isGroup = room.kind === 'GROUP';
  const canManage = room.canManage;

  const changePhoto = async () => {
    const asset = await pickImage({ title: 'Chat picture', message: 'Everyone in this chat sees it.' });
    if (asset) act('photo', () => api.setChatPhoto(roomId, asset));
  };

  const block = (m) =>
    Alert.alert(`Block ${m.name}?`, 'You won’t see their messages in group chats, and they can’t message you. You can unblock them from their profile.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        // An open chat drops their read receipt (src/screens/ChatRoom.js).
        onPress: () =>
          client
            .request('block', { userId: m.id })
            .then(() => client.emit('block_changed', { userId: m.id, blocked: true }))
            .catch((e) => Alert.alert('Couldn’t block', plainError(e)))
      }
    ]);

  const others = members.filter((m) => m.id !== user?.id);
  const chooseSomeone = (verb, run) =>
    choose(
      `${verb} someone`,
      others.slice(0, 12).map((m) => ({ label: m.name, run: () => run(m) }))
    );

  const memberActions = (m) => {
    const actions = [{ label: 'View profile', icon: 'person.crop.circle', run: () => router.push(`/member/${m.id}`) }];
    if (m.id !== user?.id) {
      actions.push(
        { label: `Report ${m.name}`, icon: 'flag', run: () => router.push(reportHref({ kind: 'member', targetId: m.id, name: m.name, picture: m.photoUrl })) },
        { label: `Block ${m.name}`, icon: 'nosign', run: () => block(m) }
      );
    }
    if (isGroup && canManage && m.id !== user?.id) {
      actions.push(
        m.isAdmin
          ? {
              label: 'Remove as admin',
              icon: 'lock.shield',
              run: () => act('admin', () => client.request('set_admin', { roomId, userId: m.id, isAdmin: false }))
            }
          : { label: 'Make admin', icon: 'lock.shield', run: () => act('admin', () => client.request('set_admin', { roomId, userId: m.id, isAdmin: true })) },
        {
          label: 'Remove from group',
          icon: 'xmark.circle.fill',
          destructive: true,
          run: () => act('remove', () => client.request('remove_member', { roomId, userId: m.id }))
        }
      );
    }
    choose(m.name, actions);
  };

  const leave = () =>
    Alert.alert('Leave this group?', 'You won’t see its messages any more unless someone adds you back.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave group',
        style: 'destructive',
        onPress: async () => {
          try {
            await client.request('leave_group', { roomId });
            refreshRooms();
            // The open chat closes itself once it's back in front (it waits,
            // so it doesn't close this screen instead): back to the Chats list,
            // or an empty pane on the unfolded Duo.
            client.emit('removed', { roomId, reason: 'left' });
            router.back();
          } catch (e) {
            Alert.alert('Couldn’t leave', plainError(e));
          }
        }
      }
    ]);

  return (
    <>
      <Stack.Screen options={{ title: isGroup ? 'Group info' : 'Chat info' }} />
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, gutter]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={canManage ? changePhoto : undefined}
          disabled={!canManage || busy === 'photo'}
          style={styles.photoWrap}
          accessibilityRole={canManage ? 'button' : 'image'}
          accessibilityLabel={canManage ? 'Change chat picture' : 'Chat picture'}
        >
          {room.photoUrl ? (
            <Image source={{ uri: room.photoUrl }} style={styles.photo} contentFit="cover" transition={150} />
          ) : (
            <View style={[styles.photo, styles.photoEmpty]}>
              {room.kind === 'COMMUNITY' ? <ClubMark size={64} /> : <Icon name={isGroup ? 'person.2.fill' : 'calendar'} size={40} color={colors.gold} />}
            </View>
          )}
          {canManage ? <Text style={styles.photoHint}>{busy === 'photo' ? 'Uploading…' : room.photoUrl ? 'Change picture' : 'Add a picture'}</Text> : null}
        </Pressable>
        {canManage && room.photoUrl ? <Button title="Remove picture" variant="ghost" onPress={() => act('photo', () => api.removeChatPhoto(roomId))} /> : null}

        {isGroup && canManage ? (
          <View style={styles.rename}>
            <Field label="Group name" value={name} onChangeText={setName} maxLength={60} />
            {name.trim() && name.trim() !== room.title ? (
              <Button
                title="Save name"
                variant="secondary"
                loading={busy === 'name'}
                onPress={() => act('name', () => client.request('rename_group', { roomId, title: name.trim() }))}
              />
            ) : null}
          </View>
        ) : (
          <Text style={room.kind === 'EVENT' ? styles.nightTitle : styles.title} maxFontSizeMultiplier={room.kind === 'EVENT' ? DISPLAY_MAX_SCALE : undefined}>
            {roomTitle(room)}
          </Text>
        )}
        {room.regarding ? (
          <Chip
            label={`About: ${room.regarding.title}`}
            tone="gold"
            symbol="calendar"
            style={{ alignSelf: 'center' }}
            onPress={() => router.push(`/event/${room.regarding.id}`)}
          />
        ) : null}

        {client?.canSearch ? (
          <ListGroup>
            <ListRow
              symbol="magnifyingglass"
              title="Search"
              onPress={() => router.push({ pathname: '/chat-search', params: { roomId, from: 'info' } })}
            />
          </ListGroup>
        ) : null}

        <ListGroup
          title={`${members.length} ${room.kind === 'EVENT' ? 'going' : 'members'}`}
          footer={
            isGroup && canManage
              ? 'Tap someone to make them an admin or remove them.'
              : room.kind === 'COMMUNITY'
                ? 'Every member of Manchester Gents is in the community chat. Site admins look after it.'
                : room.kind === 'EVENT'
                  ? 'Everyone going to this night is in its chat.'
                  : undefined
          }
        >
          {members.map((m) => (
            <ListRow
              key={m.id}
              left={<Avatar name={m.name} uri={m.photoUrl} size={36} />}
              title={m.id === user?.id ? `${m.name} (you)` : m.name}
              right={m.isAdmin ? 'Admin' : undefined}
              onPress={() => memberActions(m)}
            />
          ))}
          {isGroup ? (
            <ListRow symbol="person.badge.plus" title="Add people" onPress={() => router.push(`/new-group?roomId=${encodeURIComponent(roomId)}`)} />
          ) : null}
        </ListGroup>
        {/* Reporting and blocking, out in the open (they used to need a long
            press on a message). */}
        <ListGroup title="Report or block" footer="Reports go to the team. We aim to look at every one within 24 hours, and always within 48. Nobody else is told who sent it.">
          {/* A report about the chat itself, not a dead end (M5). A single
              message is reported by pressing and holding it. */}
          <ListRow
            symbol="flag"
            title={isGroup ? 'Report this group' : 'Report something in this chat'}
            subtitle={isGroup ? undefined : 'For one message, press and hold it in the chat instead.'}
            onPress={() => router.push(reportHref({ kind: 'room', targetId: roomId, name: room.title, what: isGroup ? 'this group' : 'this chat', picture: room.photoUrl }))}
          />
          {others.length ? (
            <ListRow
              symbol="flag"
              title="Report someone"
              onPress={() => chooseSomeone('Report', (m) => router.push(reportHref({ kind: 'member', targetId: m.id, name: m.name, picture: m.photoUrl })))}
            />
          ) : null}
          {others.length ? <ListRow symbol="nosign" title="Block someone" destructive onPress={() => chooseSomeone('Block', block)} /> : null}
        </ListGroup>
        {isGroup ? (
          <ListGroup>
            <ListRow title="Leave group" destructive chevron={false} onPress={leave} />
          </ListGroup>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingVertical: space.xl, gap: space.lg, paddingBottom: 80 },
  photoWrap: { alignItems: 'center', gap: space.sm },
  photo: { width: 120, height: 120, borderRadius: radius.pill },
  photoEmpty: { backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center' },
  photoHint: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  rename: { gap: space.sm },
  title: { ...type.title1, color: colors.text, textAlign: 'center' },
  nightTitle: { ...type.displayS, fontSize: 30, lineHeight: 32, color: colors.gold, textAlign: 'center' }
});
