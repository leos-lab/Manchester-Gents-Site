import { useContext, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { EmojiKeyboard, emojisByCategory, useRecentPicksPersistence } from 'rn-emoji-keyboard';
import { KeyboardContext } from 'rn-emoji-keyboard/src/contexts/KeyboardContext';
import { Alert } from '../src/lib/alert';
import { useChat } from '../src/context/ChatContext';
import { KeyboardRoom } from '../src/components/KeyboardRoom';
import { SheetCancel } from '../src/components/SheetCancel';
import { WHOLE_CATEGORY } from '../src/lib/emojiPages';
import { useSheetGutter } from '../src/lib/layout';
import { nextReaction, parseRecent, pushRecent, reactionError, RECENT_KEY } from '../src/lib/reactions';
import { colors, radius, space, type } from '../src/theme';

// Every emoji, to react to a message with (the + after the quick six).
// Opened as /emoji-picker?messageId=…&mine=…: a sheet on iOS, a modal on
// Android. `mine` is your current reaction (empty for none), for when no open
// chat has the message and the pick is sent from here.
// The static keyboard from rn-emoji-keyboard (its own Modal isn't used; see
// mobile/patches/rn-emoji-keyboard+1.7.0.patch for why it's patched), with
// search and recently used. A pick reacts and closes the sheet.
//
// Recently used: up to 24, most recent first, each once, kept on the phone
// (expo-secure-store, mg.emoji.recent) as the emojis alone, which keeps it
// well under Android's 2 KB secure-store limit; the picker's own entries are
// looked up from them.
const BY_EMOJI = new Map(emojisByCategory.flatMap((category) => category.data.map((e) => [e.emoji, e])));
const toEntry = (emoji) => BY_EMOJI.get(emoji) || { emoji, name: emoji, v: '0', toneEnabled: false };

async function readRecent() {
  return parseRecent(await SecureStore.getItemAsync(RECENT_KEY).catch(() => null));
}

// The library's words, in sentence case.
const TRANSLATION = {
  recently_used: 'Recently used',
  smileys_emotion: 'Smileys and emotion',
  people_body: 'People and body',
  animals_nature: 'Animals and nature',
  food_drink: 'Food and drink',
  travel_places: 'Travel and places',
  activities: 'Activities',
  objects: 'Objects',
  symbols: 'Symbols',
  flags: 'Flags',
  search: 'Search'
};

// Navy and gold, dark only.
const THEME = {
  container: colors.navy,
  header: colors.textMuted,
  skinTonesContainer: colors.steel,
  category: { icon: colors.textMuted, iconActive: colors.navy, container: colors.steel, containerActive: colors.gold },
  search: { background: colors.card, text: colors.text, placeholder: colors.textFaint, icon: colors.textFaint },
  customButton: { icon: colors.gold, iconPressed: colors.goldSoft, background: colors.card, backgroundPressed: colors.cardPressed },
  emoji: { selected: colors.goldWash }
};

const STYLES = {
  container: { borderRadius: 0, shadowOpacity: 0, elevation: 0 },
  searchBar: { container: { borderRadius: radius.sm, borderWidth: 0 } }
};

// A search with no match left an empty page. The library has nothing to say
// then, but it draws `customButtons` beside its search field, inside its own
// context: this sits there, takes no room, and shows below the field.
function NoMatches() {
  const { searchPhrase, renderList } = useContext(KeyboardContext);
  // It searches from the second letter.
  if (searchPhrase.length < 2 || renderList.find((c) => c.title === 'search')?.data.length !== 0) return null;
  return (
    <View style={styles.noMatches} pointerEvents="none">
      <Text style={styles.noMatchesText} accessibilityLiveRegion="polite">
        No emojis found
      </Text>
    </View>
  );
}

// Android only; the iPhone's picker is as it was.
const ON_ANDROID = process.env.EXPO_OS === 'android' ? { defaultHeight: WHOLE_CATEGORY, customButtons: <NoMatches /> } : null;

// Android's modal fills the screen, so it makes room for the keyboard. An iOS
// sheet doesn't: KeyboardAvoidingView measures it before it moves up with the
// keyboard, and takes off too much, up to all of it (as in edit-profile.js).
// The search field is at the top, clear of the keyboard, and the last rows
// are there once the keyboard is put away.
const Room = process.env.EXPO_OS === 'android' ? KeyboardRoom : View;

export default function EmojiPickerScreen() {
  const { messageId, mine } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const gutter = useSheetGutter();
  const { client } = useChat();
  // The stored list, read once. A pick waits for it, so a pick made before
  // it has loaded adds to it rather than replacing it.
  const [recentRead] = useState(readRecent);
  const picked = useRef(false);

  // Fills the picker's "Recently used" from the phone; what it adds itself on
  // a pick is ours to store (below), so its changes aren't saved.
  useRecentPicksPersistence({ initialization: async () => (await recentRead).map(toEntry), onStateChange: () => {} });

  const onEmojiSelected = ({ emoji }) => {
    if (picked.current || !emoji) return;
    picked.current = true;
    recentRead.then((list) => SecureStore.setItemAsync(RECENT_KEY, JSON.stringify(pushRecent(list, emoji)))).catch(() => {});
    // The open chat reacts (so it shows at once, and is put back if the
    // server says no); with no chat open, react from here, by the same rule
    // (picking the one you have takes it off).
    const pick = { messageId, emoji, handled: false };
    client?.emit('react_pick', pick);
    if (!pick.handled && client && messageId) {
      Haptics.selectionAsync().catch(() => {});
      client.react(messageId, nextReaction(mine || null, emoji)).catch((error) => Alert.alert('Couldn’t react', reactionError(error)));
    }
    router.back();
  };

  return (
    <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, space.sm) }, gutter]}>
      <SheetCancel />
      <Room style={styles.keyboard}>
        {/* Categories at the foot puts the search field at the top, clear of
            the keyboard (the library swaps the two ends round). */}
        <EmojiKeyboard
          onEmojiSelected={onEmojiSelected}
          enableSearchBar
          enableRecentlyUsed
          categoryPosition="bottom"
          disableSafeArea
          translation={TRANSLATION}
          theme={THEME}
          styles={STYLES}
          {...ON_ANDROID}
        />
      </Room>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy, paddingTop: space.sm },
  keyboard: { flex: 1 },
  // Clear of the "Search" heading under the field, large text included.
  noMatches: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: space.xxl * 2, alignItems: 'center' },
  noMatchesText: { ...type.callout, color: colors.textMuted }
});
